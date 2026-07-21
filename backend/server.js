const express = require('express');
const path = require('path');
const cors = require('cors');
const fetch = require('node-fetch');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const rateLimit = require('express-rate-limit');

require('dotenv').config();

const googleClient = process.env.GOOGLE_CLIENT_ID ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID) : null;

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Brute-force protection on auth endpoints.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

// Abuse protection on paid Gemini calls.
const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please try again later.' },
});

function isBcryptHash(value) {
  return typeof value === 'string' && /^\$2[aby]\$\d{2}\$/.test(value);
}

// A user's Premium can come from three independent sources: the paid
// subscription flag, bonus points redeemed for timed Premium, or a free
// trial redeemed for AI Shopper only. "Effective" premium is subscription
// OR bonus-time; the shopping trial only unlocks AI Shopper, not the rest.
function isBonusPremiumActive(user) {
  return Boolean(user?.premium_bonus_until && new Date(user.premium_bonus_until) > new Date());
}
function isShoppingTrialActive(user) {
  return Boolean(user?.shopping_trial_until && new Date(user.shopping_trial_until) > new Date());
}
function isPremiumActive(user) {
  return Boolean(user?.premium) || isBonusPremiumActive(user);
}

function sanitizeUser(user) {
  if (!user || typeof user !== 'object') return user;
  const { password, ...safe } = user;
  return {
    ...safe,
    premiumActive: isPremiumActive(user),
    bonusPremiumActive: isBonusPremiumActive(user),
    shoppingTrialActive: isShoppingTrialActive(user),
    aiCredits: Number(user.ai_credits) || 0,
    unlockedPerks: Array.isArray(user.unlocked_perks) ? user.unlocked_perks : [],
  };
}

async function migratePlaintextPasswords(pool) {
  try {
    const r = await pool.query('SELECT id, password FROM users');
    const toMigrate = r.rows.filter(u => u.password && !isBcryptHash(u.password));
    if (toMigrate.length === 0) return;

    for (const u of toMigrate) {
      const passwordHash = await bcrypt.hash(u.password, 10);
      await pool.query('UPDATE users SET password=$1 WHERE id=$2', [passwordHash, u.id]);
    }
    console.log(`Migrated ${toMigrate.length} user password(s) to bcrypt hashes.`);
  } catch (err) {
    console.error('Password migration failed:', err.message);
  }
}

function normalizeStylistItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map(item => ({
      id: Number(item?.id),
      name: String(item?.name || '').trim(),
      category: String(item?.category || '').trim(),
    }))
    .filter(item => item.name && Number.isInteger(item.id));
}

function buildProfileContextLine({ ageRange, gender, styleTags, city, climateTemp, yearlySpend, bodyShape }, language) {
  const parts = [];
  if (ageRange) parts.push(language === 'ru' ? `возраст: ${ageRange}` : `age: ${ageRange}`);
  if (gender) parts.push(language === 'ru' ? `пол: ${gender}` : `gender: ${gender}`);
  if (bodyShape) parts.push(language === 'ru' ? `форма тела: ${bodyShape}` : `body shape: ${bodyShape}`);
  if (styleTags) parts.push(language === 'ru' ? `любимые стили: ${styleTags}` : `preferred styles: ${styleTags}`);
  if (yearlySpend) parts.push(language === 'ru' ? `годовой бюджет на одежду: ${yearlySpend}` : `yearly clothing budget: ${yearlySpend}`);
  if (city) parts.push(language === 'ru' ? `город: ${city}` : `city: ${city}`);
  if (Number.isFinite(climateTemp)) parts.push(language === 'ru' ? `текущая температура: ${climateTemp}°C` : `current temperature: ${climateTemp}°C`);
  if (parts.length === 0) return '';
  return language === 'ru' ? `Данные профиля: ${parts.join(', ')}.` : `Profile info: ${parts.join(', ')}.`;
}

function buildStylistPrompt({ items, taste, premium, language, profile }) {
  const itemList = items.map(item => `#${item.id} — ${item.name}${item.category ? ` (${item.category})` : ''}`).join('\n');
  const styleLine = taste ? `Occasion / style preference: ${taste}.` : 'Occasion / style preference: not specified, choose the best balanced direction.';
  const premiumLine = premium ? 'The user has Premium: include one extra concise styling secret in the "tips" field.' : '';
  const profileLine = profile ? buildProfileContextLine(profile, language) : '';
  const languageLine = language === 'ru'
    ? 'Write all text field values in Russian (русский язык).'
    : 'Write all text field values in English.';

  return [
    'You are Kiinip, a professional AI fashion stylist.',
    'The user selected these wardrobe items (id — name (category)):',
    itemList,
    styleLine,
    profileLine,
    premiumLine,
    'Take the profile info (age, gender, preferred styles, climate) into account where relevant, without repeating it verbatim.',
    profile?.climateTemp !== null && profile?.climateTemp !== undefined
      ? `The current real temperature where the user lives is ${profile.climateTemp}°C — the outfit you pick MUST be appropriate for this exact temperature (avoid heavy layers in hot weather, avoid light layers in cold weather).`
      : '',
    'Your job: from the selected items above, pick ONE single best item per relevant category to form one complete, coherent outfit for the occasion (e.g. exactly one top, one bottom/outerwear as fits, one pair of shoes, at most one hat, at most one bag). Do not pick more than one item of the same category unless they are meant to layer (e.g. jacket + tee). Never pick an item id that is not in the list above.',
    languageLine,
    'Respond with ONLY raw JSON, no markdown fences, no extra text, matching exactly this shape:',
    '{"selectedIds": [<item ids you picked, as numbers>], "vibe": "<short name & vibe>", "combine": "<how to combine, 1-2 sentences>", "tips": "<1-2 concise tips>", "when": "<when to wear it>"}',
  ].filter(Boolean).join('\n');
}

function pickFallbackOutfitItems(items) {
  const seen = new Set();
  const picked = [];
  for (const item of items) {
    const key = item.category || item.name;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(item);
  }
  return picked.length ? picked : items.slice(0, 1);
}

function formatAdviceText({ vibe, combine, tips, when }, language) {
  const headers = language === 'ru'
    ? ['1. 🎯 Название и настроение', '2. 👗 Как сочетать', '3. 💡 Советы', '4. 🌟 Когда носить']
    : ['1. 🎯 Name & vibe', '2. 👗 How to combine', '3. 💡 Tips', '4. 🌟 When to wear'];
  return [
    `${headers[0]}\n${vibe}`,
    `${headers[1]}\n${combine}`,
    `${headers[2]}\n${tips}`,
    `${headers[3]}\n${when}`,
  ].join('\n\n');
}

function buildFallbackStylistRecommendation({ items, taste, premium, language }) {
  const chosen = pickFallbackOutfitItems(items);
  const itemNames = chosen.map(item => item.category ? `${item.name} (${item.category})` : item.name);
  const itemsLine = itemNames.length ? itemNames.join(', ') : (language === 'ru' ? 'выбранные вещи' : 'your selected items');
  const selectedIds = chosen.map(item => item.id).filter(Number.isInteger);

  if (language === 'ru') {
    const vibe = taste || 'чистая повседневность';
    const extraTip = premium ? ' Секрет для Premium: повторите один цвет из образа в маленьком аксессуаре для более цельного вида.' : '';
    return {
      selectedIds,
      vibe: `Продуманный образ «${vibe}» — собран вокруг: ${itemsLine}.`,
      combine: 'Возьмите самую сильную вещь за основу, оставьте базу простой и добавьте один контраст в текстуре или силуэте, чтобы образ выглядел продуманно, а не случайно.',
      tips: `Оставьте один акцентный элемент, а остальное сделайте спокойнее. Балансируйте объёмы: свободный верх с чётким низом или структурный верх со свободным низом.${extraTip}`,
      when: 'Отлично подойдёт для работы, учёбы, встреч с друзьями, дел по городу или лёгкого свидания.',
    };
  }

  const vibe = taste || 'clean casual';
  const extraTip = premium ? ' Premium secret: repeat one color from the outfit in a small accessory for a more intentional finish.' : '';
  return {
    selectedIds,
    vibe: `Smart ${vibe} - built around ${itemsLine}.`,
    combine: 'Use the strongest selected item as the anchor, keep the base simple, and add one contrast in texture or silhouette so the outfit feels styled rather than random.',
    tips: `Keep one statement piece and let the rest stay quieter. Balance volumes: loose top with cleaner bottoms, or structured top with relaxed bottoms.${extraTip}`,
    when: 'Great for work, school, coffee, errands, or an easy casual date.',
  };
}

function parseStylistJson(rawText) {
  const cleaned = rawText.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(cleaned);
  const selectedIds = Array.isArray(parsed.selectedIds) ? parsed.selectedIds.map(Number).filter(Number.isInteger) : [];
  return {
    selectedIds,
    vibe: String(parsed.vibe || '').trim(),
    combine: String(parsed.combine || '').trim(),
    tips: String(parsed.tips || '').trim(),
    when: String(parsed.when || '').trim(),
  };
}

async function generateStylistAdvice({ items, taste, premium, language, profile }) {
  const prompt = buildStylistPrompt({ items, taste, premium, language, profile });
  const apiKey = process.env.GEMINI_API_KEY || '';
  const validIds = new Set(items.map(item => item.id));

  if (!apiKey) {
    const fb = buildFallbackStylistRecommendation({ items, taste, premium, language });
    return {
      fallback: true,
      warning: 'Missing GEMINI_API_KEY. Returning fallback recommendation.',
      advice: formatAdviceText(fb, language),
      selectedIds: fb.selectedIds,
    };
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }
  );

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    if (response.status === 429) {
      const fb = buildFallbackStylistRecommendation({ items, taste, premium, language });
      return {
        fallback: true,
        warning: 'Gemini quota error (429). Returning fallback recommendation.',
        details,
        advice: formatAdviceText(fb, language),
        selectedIds: fb.selectedIds,
      };
    }

    const error = new Error(`Gemini API error (${response.status})`);
    error.status = response.status;
    error.details = details;
    throw error;
  }

  const data = await response.json();
  const rawText = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim() || '';

  try {
    const parsed = parseStylistJson(rawText);
    const selectedIds = parsed.selectedIds.filter(id => validIds.has(id));
    return {
      fallback: false,
      advice: formatAdviceText(parsed, language),
      selectedIds: selectedIds.length ? selectedIds : pickFallbackOutfitItems(items).map(i => i.id),
    };
  } catch {
    // Model didn't return valid JSON; fall back to a deterministic pick with the raw text as advice.
    const fb = buildFallbackStylistRecommendation({ items, taste, premium, language });
    return {
      fallback: false,
      advice: rawText || formatAdviceText(fb, language),
      selectedIds: fb.selectedIds,
    };
  }
}

function buildShoppingPrompt({ items, taste, height, weight, language, profile }) {
  const itemList = items.length
    ? items.map(item => `${item.name}${item.category ? ` (${item.category})` : ''}`).join(', ')
    : (language === 'ru' ? 'гардероб пока пуст' : 'wardrobe is currently empty');
  const bodyLine = (height || weight)
    ? `Height: ${height ? `${height} cm` : 'not specified'}, weight: ${weight ? `${weight} kg` : 'not specified'}.`
    : '';
  const styleLine = taste ? `Style preference: ${taste}.` : 'Style preference: not specified, infer from the wardrobe.';
  const languageLine = language === 'ru'
    ? 'Respond entirely in Russian (русский язык). Keep the numbered headers and emojis exactly as given below, but translate everything else into Russian.'
    : 'Respond in English.';

  const profileLine = profile ? buildProfileContextLine(profile, language) : '';

  return [
    'You are Kiinip, a professional AI personal shopper.',
    `Current wardrobe: ${itemList}.`,
    bodyLine,
    styleLine,
    profileLine,
    languageLine,
    'Analyze what categories or key pieces are missing or would meaningfully expand outfit combinations, considering body proportions and the profile info (age, gender, body shape, preferred styles, climate, yearly clothing budget) for fit and silhouette advice where relevant. If a yearly budget is given, keep suggestions realistic for that budget tier, but never mention specific brands or prices.',
    profile?.climateTemp !== null && profile?.climateTemp !== undefined
      ? `The current real temperature where the user lives is ${profile.climateTemp}°C — factor this into what's actually missing from their wardrobe for the current season.`
      : '',
    'Respond in this exact structure:',
    '1. 🛍️ What to buy',
    '2. 📐 Fit & silhouette notes',
    '3. 🔗 Why it works with what you already own',
    '4. 💰 Priority order (most to least important)',
    'Keep it under 220 words.',
  ].filter(Boolean).join('\n');
}

function buildFallbackShoppingRecommendation({ items, taste, language }) {
  const categories = Array.from(new Set(items.map(i => i.category).filter(Boolean)));
  const have = categories.length ? categories.join(', ') : (language === 'ru' ? 'пока ничего не добавлено' : 'nothing added yet');

  if (language === 'ru') {
    return (
      `1. 🛍️ Что купить\n` +
      `Судя по гардеробу (${have}), есть смысл добавить базовые вещи в тех категориях, которых не хватает: нейтральную верхнюю одежду, универсальный низ и один акцентный аксессуар.\n\n` +
      `2. 📐 Посадка и силуэт\n` +
      `Отдавайте предпочтение вещам классической посадки — они проще всего комбинируются и подходят под разные образы.\n\n` +
      `3. 🔗 Почему это сработает\n` +
      `Новые базовые вещи создадут больше комбинаций с тем, что уже есть в гардеробе${taste ? `, особенно в стиле «${taste}»` : ''}.\n\n` +
      `4. 💰 Порядок приоритета\n` +
      `Сначала база (верх/низ), затем обувь, в конце — аксессуары.`
    );
  }

  return (
    `1. 🛍️ What to buy\n` +
    `Based on your wardrobe (${have}), it's worth adding basics in the categories you're missing: a neutral outer layer, a versatile bottom, and one statement accessory.\n\n` +
    `2. 📐 Fit & silhouette notes\n` +
    `Favor classic-fit pieces - they combine most easily and suit a range of looks.\n\n` +
    `3. 🔗 Why it works\n` +
    `New basics will multiply the combinations with what you already own${taste ? `, especially for a ${taste} style` : ''}.\n\n` +
    `4. 💰 Priority order\n` +
    `Start with basics (top/bottom), then shoes, then accessories.`
  );
}

async function generateShoppingAdvice({ items, taste, height, weight, language, profile }) {
  const prompt = buildShoppingPrompt({ items, taste, height, weight, language, profile });
  const apiKey = process.env.GEMINI_API_KEY || '';

  if (!apiKey) {
    return {
      fallback: true,
      warning: 'Missing GEMINI_API_KEY. Returning fallback recommendation.',
      advice: buildFallbackShoppingRecommendation({ items, taste, language }),
    };
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    }
  );

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    if (response.status === 429) {
      return {
        fallback: true,
        warning: 'Gemini quota error (429). Returning fallback recommendation.',
        details,
        advice: buildFallbackShoppingRecommendation({ items, taste, language }),
      };
    }

    const error = new Error(`Gemini API error (${response.status})`);
    error.status = response.status;
    error.details = details;
    throw error;
  }

  const data = await response.json();
  return {
    fallback: false,
    advice: data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim() || 'Could not generate recommendation.',
  };
}

// Hosted Postgres providers (Neon, Render, Railway...) hand you one
// connection string instead of separate host/user/password vars, and
// require SSL. Local dev keeps using the old DB_HOST/DB_USER/etc vars.
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    })
  : new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || 'kiinip',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
    });

// Safe, additive schema migration — runs on every boot so wardrobe/outfits
// columns needed for cost-per-wear analytics exist without a manual
// DataGrip step (see setup_db.sql for the same statements, kept for reference).
async function ensureSchema(pool) {
  try {
    await pool.query('ALTER TABLE wardrobe ADD COLUMN IF NOT EXISTS price NUMERIC');
    await pool.query('ALTER TABLE outfits ADD COLUMN IF NOT EXISTS item_ids INTEGER[]');
    // Bonus points economy: timed Premium bought with points, extra AI
    // generations bought with points, a free AI Shopper trial, and
    // cosmetic perks (avatar backgrounds) unlocked with points.
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS premium_bonus_until TIMESTAMPTZ');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_credits INTEGER NOT NULL DEFAULT 0');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS shopping_trial_until TIMESTAMPTZ');
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS unlocked_perks TEXT[] NOT NULL DEFAULT '{}'");
    console.log('Schema check ok.');
  } catch (err) {
    console.error('Schema migration failed:', err.message);
  }
}

// Missions: rewards and completion goals live only on the server. The
// client used to send its own `reward` value with the claim request,
// which meant anyone could POST an arbitrary number of bonus points —
// this catalog plus a server-side progress check closes that hole.
const MISSION_CATALOG = [
  { id: 1, reward: 50, goal: 1, key: 'outfit' },
  { id: 2, reward: 100, goal: 5, key: 'wardrobe' },
  { id: 3, reward: 200, goal: 5, key: 'outfit' },
  { id: 4, reward: 500, goal: 10, key: 'outfit' },
];

// Bonus shop: what points can actually buy. Each redemption is applied
// server-side too — nothing here is trusted from the client except the
// chosen itemId.
const BONUS_SHOP = [
  { id: 'premium_1d', type: 'premium_days', days: 1, cost: 100 },
  { id: 'premium_7d', type: 'premium_days', days: 7, cost: 500 },
  { id: 'premium_30d', type: 'premium_days', days: 30, cost: 1800 },
  { id: 'ai_credits_3', type: 'ai_credits', amount: 3, cost: 60 },
  { id: 'shopping_trial_24h', type: 'shopping_trial', hours: 24, cost: 180 },
  { id: 'perk_aurora', type: 'perk', cost: 150 },
  { id: 'perk_midnight', type: 'perk', cost: 150 },
  { id: 'perk_sunset', type: 'perk', cost: 300 },
];

async function getMissionProgress(userId) {
  const wardrobeCount = await pool.query('SELECT COUNT(*)::int AS count FROM wardrobe WHERE user_id=$1', [userId]);
  const outfitCount = await pool.query('SELECT COUNT(*)::int AS count FROM outfits WHERE user_id=$1', [userId]);
  return { wardrobe: wardrobeCount.rows[0].count, outfit: outfitCount.rows[0].count };
}

// Password strength rule: 8+ chars, at least one uppercase letter, at least one digit
function getPasswordError(password) {
  if (!password || password.length < 8) return 'Password must be at least 8 characters long';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one digit';
  return null;
}

// AUTH
app.post('/api/register', authLimiter, async (req, res) => {
  const { email, password, name } = req.body;
  const height = Number.isFinite(Number(req.body.height)) && req.body.height !== '' ? Number(req.body.height) : null;
  const weight = Number.isFinite(Number(req.body.weight)) && req.body.weight !== '' ? Number(req.body.weight) : null;
  const passwordError = getPasswordError(password);
  if (passwordError) return res.status(400).json({ error: passwordError });
  try {
    const exists = await pool.query('SELECT id FROM users WHERE email=$1', [email]);
    if (exists.rows.length > 0) return res.status(400).json({ error: 'Email already registered' });
    const passwordHash = await bcrypt.hash(password, 10);
    const r = await pool.query(
      'INSERT INTO users (email,password,name,premium,bonus,height,weight) VALUES ($1,$2,$3,false,0,$4,$5) RETURNING *',
      [email, passwordHash, name, height, weight]
    );
    res.json({ user: sanitizeUser(r.rows[0]) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/login', authLimiter, async (req, res) => {
  const { email, password } = req.body;
  try {
    const r = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
    if (r.rows.length === 0) return res.status(401).json({ error: 'Wrong email or password' });

    const user = r.rows[0];
    const stored = user.password || '';

    let ok = false;
    if (isBcryptHash(stored)) {
      ok = await bcrypt.compare(password, stored);
    } else {
      ok = stored === password;
      if (ok) {
        const passwordHash = await bcrypt.hash(password, 10);
        await pool.query('UPDATE users SET password=$1 WHERE id=$2', [passwordHash, user.id]);
        user.password = passwordHash;
      }
    }

    if (!ok) return res.status(401).json({ error: 'Wrong email or password' });

    const claimed = await pool.query('SELECT mission_id FROM claimed_missions WHERE user_id=$1', [user.id]);
    res.json({ user: { ...sanitizeUser(user), claimed: claimed.rows.map(c => c.mission_id) } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Google Sign-In: verify the ID token Google issued to the frontend,
// then find an existing account by google_id/email or create a new one.
app.post('/api/auth/google', authLimiter, async (req, res) => {
  if (!googleClient) return res.status(500).json({ error: 'Google sign-in is not configured on the server' });
  const { credential } = req.body;
  if (!credential) return res.status(400).json({ error: 'Missing Google credential' });

  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;
    if (!email) return res.status(400).json({ error: 'Google account has no email' });

    let user;
    const byGoogleId = await pool.query('SELECT * FROM users WHERE google_id=$1', [googleId]);
    if (byGoogleId.rows.length > 0) {
      user = byGoogleId.rows[0];
    } else {
      const byEmail = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
      if (byEmail.rows.length > 0) {
        // Existing email/password account — link the Google id to it.
        const r = await pool.query('UPDATE users SET google_id=$1 WHERE id=$2 RETURNING *', [googleId, byEmail.rows[0].id]);
        user = r.rows[0];
      } else {
        const r = await pool.query(
          'INSERT INTO users (email,google_id,name,avatar,premium,bonus) VALUES ($1,$2,$3,$4,false,0) RETURNING *',
          [email, googleId, name || null, picture || null]
        );
        user = r.rows[0];
      }
    }

    const claimed = await pool.query('SELECT mission_id FROM claimed_missions WHERE user_id=$1', [user.id]);
    res.json({ user: { ...sanitizeUser(user), claimed: claimed.rows.map(c => c.mission_id) } });
  } catch (err) {
    console.error('Google auth failed:', err.message);
    res.status(401).json({ error: 'Invalid Google credential' });
  }
});

app.put('/api/profile/:userId', async (req, res) => {
  const { name, bio, style, avatar, bgColor, city } = req.body;
  const height = Number.isFinite(Number(req.body.height)) && req.body.height !== '' ? Number(req.body.height) : null;
  const weight = Number.isFinite(Number(req.body.weight)) && req.body.weight !== '' ? Number(req.body.weight) : null;
  // Coordinates for the selected city, so weather lookups can skip
  // re-geocoding the composite "City, Region, Country" label later.
  const cityLat = Number.isFinite(Number(req.body.cityLat)) && req.body.cityLat !== '' ? Number(req.body.cityLat) : null;
  const cityLon = Number.isFinite(Number(req.body.cityLon)) && req.body.cityLon !== '' ? Number(req.body.cityLon) : null;
  try {
    const r = await pool.query(
      `UPDATE users SET name=$1,bio=$2,style=$3,avatar=$4,bg_color=$5,height=$6,weight=$7,city=$8,city_lat=$9,city_lon=$10
       WHERE id=$11 RETURNING *`,
      [name, bio, style, avatar, bgColor, height, weight, city || null, cityLat, cityLon, req.params.userId]
    );
    res.json({ user: sanitizeUser(r.rows[0]) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

function mapProfileRow(row) {
  if (!row) return null;
  return {
    ageRange: row.age_range || null,
    gender: row.gender || null,
    styleTags: row.style_tags || null,
    city: row.city || null,
    cityLat: row.city_lat ?? null,
    cityLon: row.city_lon ?? null,
    climateTemp: row.climate_temp ?? null,
    yearlySpend: row.yearly_spend || null,
    bodyShape: row.body_shape || null,
  };
}

// Fetches weather directly from known coordinates — no geocoding round-trip,
// so it works even for composite "City, Region, Country" labels that the
// geocoder can't match back to a single place.
async function fetchLiveClimateByCoords(lat, lon, resolvedName) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  try {
    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,uv_index`
    );
    const wData = await wRes.json();

    return {
      resolvedName: resolvedName || null,
      temp: Math.round(wData.current?.temperature_2m ?? 0),
      humidity: Math.round(wData.current?.relative_humidity_2m ?? 0),
      uv: Math.round(wData.current?.uv_index ?? 0),
    };
  } catch {
    return null;
  }
}

// Fallback path: geocode a plain city name first. Only reliable for simple
// names — a composite label like "Kyzylorda, Kyzylorda, Kazakhstan" often
// won't match, which is why callers should prefer fetchLiveClimateByCoords
// whenever stored coordinates are available.
async function fetchLiveClimate(city) {
  if (!city) return null;
  try {
    // Stored labels from autocomplete look like "City, Region, Country".
    // Open-Meteo may not resolve that full label, so retry using the city name.
    const queries = [city];
    const cityName = city.split(',')[0].trim();
    if (cityName && cityName !== city) queries.push(cityName);

    let place = null;
    for (const query of queries) {
      const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1`);
      const geoData = await geoRes.json();
      place = geoData.results?.[0];
      if (place) break;
    }
    if (!place) return null;

    return fetchLiveClimateByCoords(
      place.latitude,
      place.longitude,
      [place.name, place.admin1, place.country].filter(Boolean).join(', ')
    );
  } catch {
    return null;
  }
}

// Resolves the best available climate reading for a stored profile:
// coordinates first (accurate, no geocoding needed), city name as fallback
// (e.g. for older accounts saved before we started storing lat/lon).
async function resolveLiveClimateForProfile(profile) {
  if (!profile) return null;
  if (Number.isFinite(profile.cityLat) && Number.isFinite(profile.cityLon)) {
    return fetchLiveClimateByCoords(profile.cityLat, profile.cityLon, profile.city);
  }
  if (profile.city) {
    return fetchLiveClimate(profile.city);
  }
  return null;
}

app.get('/api/climate', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    const climate = await fetchLiveClimateByCoords(lat, lon, String(req.query.city || '').trim() || null);
    if (!climate) return res.status(404).json({ error: 'City not found' });
    return res.json(climate);
  }

  const city = String(req.query.city || '').trim();
  if (!city) return res.status(400).json({ error: 'City is required' });

  const climate = await fetchLiveClimate(city);
  if (!climate) return res.status(404).json({ error: 'City not found' });
  res.json(climate);
});

app.get('/api/city-search', async (req, res) => {
  const query = String(req.query.query || '').trim();
  if (query.length < 2) return res.json({ results: [] });

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=en`
    );
    const geoData = await geoRes.json();
    const results = (geoData.results || []).map(place => ({
      label: [place.name, place.admin1, place.country].filter(Boolean).join(', '),
      name: place.name,
      admin1: place.admin1 || null,
      country: place.country || null,
      latitude: place.latitude,
      longitude: place.longitude,
    }));
    res.json({ results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/quiz/:userId', async (req, res) => {
  const { ageRange, gender, styles, city, climateTemp, climateHumidity, climateUv, yearlySpend, bodyShape } = req.body;
  const styleTags = Array.isArray(styles) ? styles.join(',') : '';
  // Coordinates picked alongside the city, so weather lookups can skip
  // re-geocoding the composite "City, Region, Country" label later.
  const cityLat = Number.isFinite(Number(req.body.cityLat)) && req.body.cityLat !== '' ? Number(req.body.cityLat) : null;
  const cityLon = Number.isFinite(Number(req.body.cityLon)) && req.body.cityLon !== '' ? Number(req.body.cityLon) : null;
  try {
    const r = await pool.query(
      `UPDATE users SET age_range=$1, gender=$2, style_tags=$3, city=$4, climate_temp=$5, climate_humidity=$6, climate_uv=$7,
       yearly_spend=$8, body_shape=$9, quiz_completed=true, city_lat=$10, city_lon=$11
       WHERE id=$12 RETURNING *`,
      [ageRange || null, gender || null, styleTags, city || null, climateTemp ?? null, climateHumidity ?? null, climateUv ?? null,
       yearlySpend || null, bodyShape || null, cityLat, cityLon, req.params.userId]
    );
    res.json({ user: sanitizeUser(r.rows[0]) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/premium/:userId', async (req, res) => {
  try {
    const r = await pool.query('UPDATE users SET premium=true WHERE id=$1 RETURNING *', [req.params.userId]);
    res.json({ user: sanitizeUser(r.rows[0]) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/premium/:userId/cancel', async (req, res) => {
  try {
    const r = await pool.query('UPDATE users SET premium=false WHERE id=$1 RETURNING *', [req.params.userId]);
    if (!r.rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json({ user: sanitizeUser(r.rows[0]) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Missions are open to every user (not just Premium) — bonus points are
// the whole point of the free-tier progression loop.
app.get('/api/missions/:userId', async (req, res) => {
  try {
    const userId = req.params.userId;
    const progress = await getMissionProgress(userId);
    const claimed = await pool.query('SELECT mission_id FROM claimed_missions WHERE user_id=$1', [userId]);
    res.json({
      missions: MISSION_CATALOG.map(m => ({ id: m.id, reward: m.reward, goal: m.goal, key: m.key, progress: progress[m.key] })),
      claimed: claimed.rows.map(c => c.mission_id),
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/claim/:userId', async (req, res) => {
  const userId = req.params.userId;
  const missionId = Number(req.body.missionId);
  const mission = MISSION_CATALOG.find(m => m.id === missionId);
  if (!mission) return res.status(400).json({ error: 'Unknown mission' });
  try {
    const already = await pool.query('SELECT 1 FROM claimed_missions WHERE user_id=$1 AND mission_id=$2', [userId, missionId]);
    if (already.rows.length > 0) return res.status(400).json({ error: 'Mission already claimed' });

    const progress = await getMissionProgress(userId);
    if ((progress[mission.key] || 0) < mission.goal) {
      return res.status(400).json({ error: 'Mission not complete yet' });
    }

    await pool.query('UPDATE users SET bonus=bonus+$1 WHERE id=$2', [mission.reward, userId]);
    await pool.query('INSERT INTO claimed_missions (user_id,mission_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [userId, missionId]);
    const r = await pool.query('SELECT * FROM users WHERE id=$1', [userId]);
    const claimed = await pool.query('SELECT mission_id FROM claimed_missions WHERE user_id=$1', [userId]);
    res.json({ reward: mission.reward, user: sanitizeUser(r.rows[0]), claimed: claimed.rows.map(c => c.mission_id) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Bonus shop: read-only catalog, safe to expose in full.
app.get('/api/bonus-shop', (req, res) => {
  res.json({ items: BONUS_SHOP });
});

app.post('/api/redeem/:userId', async (req, res) => {
  const userId = req.params.userId;
  const item = BONUS_SHOP.find(i => i.id === req.body.itemId);
  if (!item) return res.status(400).json({ error: 'Unknown shop item' });
  try {
    const userRow = await pool.query('SELECT * FROM users WHERE id=$1', [userId]);
    const user = userRow.rows[0];
    if (!user) return res.status(404).json({ error: 'User not found' });
    if ((user.bonus || 0) < item.cost) return res.status(400).json({ error: 'Not enough bonus points' });
    if (item.type === 'perk' && (user.unlocked_perks || []).includes(item.id)) {
      return res.status(400).json({ error: 'Perk already unlocked' });
    }

    const now = new Date();
    let updated;
    if (item.type === 'premium_days') {
      // Stacks on top of an existing subscription or previously bought
      // bonus time, and survives a subscription cancellation.
      const base = isBonusPremiumActive(user) ? new Date(user.premium_bonus_until) : now;
      const until = new Date(base.getTime() + item.days * 24 * 60 * 60 * 1000);
      updated = await pool.query(
        'UPDATE users SET bonus=bonus-$1, premium_bonus_until=$2 WHERE id=$3 RETURNING *',
        [item.cost, until, userId]
      );
    } else if (item.type === 'ai_credits') {
      updated = await pool.query(
        'UPDATE users SET bonus=bonus-$1, ai_credits=ai_credits+$2 WHERE id=$3 RETURNING *',
        [item.cost, item.amount, userId]
      );
    } else if (item.type === 'shopping_trial') {
      const base = isShoppingTrialActive(user) ? new Date(user.shopping_trial_until) : now;
      const until = new Date(base.getTime() + item.hours * 60 * 60 * 1000);
      updated = await pool.query(
        'UPDATE users SET bonus=bonus-$1, shopping_trial_until=$2 WHERE id=$3 RETURNING *',
        [item.cost, until, userId]
      );
    } else if (item.type === 'perk') {
      updated = await pool.query(
        'UPDATE users SET bonus=bonus-$1, unlocked_perks=array_append(unlocked_perks,$2) WHERE id=$3 RETURNING *',
        [item.cost, item.id, userId]
      );
    } else {
      return res.status(400).json({ error: 'Unsupported item type' });
    }

    res.json({ user: sanitizeUser(updated.rows[0]) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// WARDROBE
app.get('/api/wardrobe/:userId', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM wardrobe WHERE user_id=$1 ORDER BY created_at DESC', [req.params.userId]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

function parseOptionalPrice(raw) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return { ok: false };
  return { ok: true, value };
}

app.post('/api/wardrobe', async (req, res) => {
  const { userId, name, category, image } = req.body;
  const price = parseOptionalPrice(req.body.price);
  if (!price.ok) return res.status(400).json({ error: 'Invalid price' });
  try {
    const r = await pool.query(
      'INSERT INTO wardrobe (user_id,name,category,image,price) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [userId, name, category, image, price.value]
    );
    res.json(r.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Partial update — used for inline price/name/category edits from the
// wardrobe grid (cost-per-wear analytics needs a price on each item).
app.put('/api/wardrobe/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });

  const fields = [];
  const values = [];
  let idx = 1;

  if (req.body.name !== undefined) {
    const name = String(req.body.name).trim();
    if (!name) return res.status(400).json({ error: 'Name cannot be empty' });
    fields.push(`name=$${idx++}`); values.push(name);
  }
  if (req.body.category !== undefined) {
    fields.push(`category=$${idx++}`); values.push(String(req.body.category).trim());
  }
  if (req.body.price !== undefined) {
    const price = parseOptionalPrice(req.body.price);
    if (!price.ok) return res.status(400).json({ error: 'Invalid price' });
    fields.push(`price=$${idx++}`); values.push(price.value);
  }
  if (fields.length === 0) return res.status(400).json({ error: 'No fields to update' });

  values.push(id);
  try {
    const r = await pool.query(`UPDATE wardrobe SET ${fields.join(', ')} WHERE id=$${idx} RETURNING *`, values);
    if (!r.rows[0]) return res.status(404).json({ error: 'Item not found' });
    res.json(r.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/wardrobe/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM wardrobe WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Cost-per-wear analytics: wear count comes from how many saved outfits
// reference each wardrobe item id (outfits.item_ids), cost-per-wear is
// price / wears for items that have both a price and at least one wear.
app.get('/api/wardrobe/:userId/analytics', async (req, res) => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) return res.status(400).json({ error: 'Invalid userId' });
  try {
    const itemsRes = await pool.query('SELECT id, name, price FROM wardrobe WHERE user_id=$1', [userId]);
    const outfitsRes = await pool.query('SELECT item_ids FROM outfits WHERE user_id=$1 AND item_ids IS NOT NULL', [userId]);

    const wearCounts = {};
    for (const row of outfitsRes.rows) {
      for (const id of row.item_ids || []) {
        wearCounts[id] = (wearCounts[id] || 0) + 1;
      }
    }

    let totalValue = 0;
    let cpwSum = 0, cpwCount = 0;
    let neverWornCount = 0;
    let bestValue = null, worstValue = null;

    for (const item of itemsRes.rows) {
      const price = item.price !== null ? Number(item.price) : null;
      const wears = wearCounts[item.id] || 0;
      if (price !== null) totalValue += price;
      if (wears === 0) neverWornCount++;
      if (price !== null && wears > 0) {
        const costPerWear = price / wears;
        cpwSum += costPerWear; cpwCount++;
        if (!bestValue || costPerWear < bestValue.costPerWear) bestValue = { id: item.id, name: item.name, wears, costPerWear };
        if (!worstValue || costPerWear > worstValue.costPerWear) worstValue = { id: item.id, name: item.name, wears, costPerWear };
      }
    }

    res.json({
      totalItems: itemsRes.rows.length,
      totalValue,
      avgCostPerWear: cpwCount ? cpwSum / cpwCount : null,
      neverWornCount,
      bestValue,
      worstValue,
      wearCounts,
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// OUTFITS
app.get('/api/outfits/:userId', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM outfits WHERE user_id=$1 ORDER BY created_at DESC', [req.params.userId]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/outfits', async (req, res) => {
  const { userId, clothes, taste, advice, itemIds } = req.body;
  const item_ids = Array.isArray(itemIds) ? itemIds.map(Number).filter(Number.isInteger) : null;
  try {
    const r = await pool.query(
      'INSERT INTO outfits (user_id,clothes,taste,advice,item_ids) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [userId, clothes, taste, advice, item_ids]
    );
    res.json(r.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/outfits/item/:id', async (req, res) => {
  const userId = Number(req.query.userId);
  const outfitId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(outfitId) || outfitId <= 0) {
    return res.status(400).json({ error: 'Invalid user or outfit id' });
  }
  try {
    const r = await pool.query('DELETE FROM outfits WHERE id=$1 AND user_id=$2 RETURNING id', [outfitId, userId]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Outfit not found' });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/outfits/:userId', async (req, res) => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) return res.status(400).json({ error: 'Invalid userId' });
  try {
    await pool.query('DELETE FROM outfits WHERE user_id=$1', [userId]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// AI STYLIST
app.post('/api/stylist', aiLimiter, async (req, res) => {
  const FREE_STYLIST_DAILY_LIMIT = 3;
  const userId = Number(req.body.userId);
  const items = normalizeStylistItems(req.body.items);
  const taste = String(req.body.taste || '').trim();
  const language = req.body.language === 'ru' ? 'ru' : 'en';

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid userId' });
  }

  if (items.length === 0) {
    return res.status(400).json({ error: 'Select at least one valid item' });
  }

  const GENERATION_BONUS_POINTS = 5;
  try {
    const userRow = await pool.query('SELECT * FROM users WHERE id=$1', [userId]);
    const user = userRow.rows[0];
    if (!user) return res.status(404).json({ error: 'User not found' });
    const premium = isPremiumActive(user);
    let usedCredit = false;
    if (!premium) {
      const usage = await pool.query(
        "SELECT COUNT(*)::int AS count FROM outfits WHERE user_id=$1 AND created_at >= date_trunc('day', NOW())", [userId]
      );
      if (usage.rows[0].count >= FREE_STYLIST_DAILY_LIMIT) {
        // Daily limit reached, but bonus-bought AI credits can cover it
        // instead of a hard stop.
        if ((user.ai_credits || 0) > 0) {
          usedCredit = true;
        } else {
          return res.status(429).json({ error: 'Daily free limit reached', code: 'DAILY_LIMIT', limit: FREE_STYLIST_DAILY_LIMIT });
        }
      }
    }
    const profile = mapProfileRow(user);

    const liveClimate = await resolveLiveClimateForProfile(profile);
    if (liveClimate) profile.climateTemp = liveClimate.temp;

    const ai = await generateStylistAdvice({ items, taste, premium, language, profile });
    const chosenItems = items.filter(item => (ai.selectedIds || []).includes(item.id));
    const finalItems = chosenItems.length ? chosenItems : items;
    const clothes = finalItems.map(item => item.name);
    const itemIds = finalItems.map(item => item.id);
    const saved = await pool.query(
      'INSERT INTO outfits (user_id,clothes,taste,advice,item_ids) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [userId, clothes, taste, ai.advice, itemIds]
    );

    const updates = usedCredit
      ? await pool.query('UPDATE users SET bonus=bonus+$1, ai_credits=ai_credits-1 WHERE id=$2 RETURNING *', [GENERATION_BONUS_POINTS, userId])
      : await pool.query('UPDATE users SET bonus=bonus+$1 WHERE id=$2 RETURNING *', [GENERATION_BONUS_POINTS, userId]);

    res.json({
      advice: ai.advice,
      outfit: saved.rows[0],
      selectedIds: ai.selectedIds || [],
      climate: liveClimate,
      city: profile?.city || null,
      fallback: ai.fallback,
      warning: ai.warning,
      bonusEarned: GENERATION_BONUS_POINTS,
      usedCredit,
      user: sanitizeUser(updates.rows[0]),
    });
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.message,
      details: err.details,
    });
  }
});

app.post('/api/shopping', aiLimiter, async (req, res) => {
  const userId = Number(req.body.userId);
  const taste = String(req.body.taste || '').trim();
  const language = req.body.language === 'ru' ? 'ru' : 'en';

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid userId' });
  }

  try {
    const userRow = await pool.query('SELECT * FROM users WHERE id=$1', [userId]);
    const row = userRow.rows[0];
    if (!row) return res.status(404).json({ error: 'User not found' });
    if (!isPremiumActive(row) && !isShoppingTrialActive(row)) {
      return res.status(403).json({ error: 'Premium subscription required', code: 'PREMIUM_REQUIRED' });
    }
    const { height, weight } = row;
    const profile = mapProfileRow(row);
    const wardrobeRow = await pool.query('SELECT name, category FROM wardrobe WHERE user_id=$1 ORDER BY created_at DESC', [userId]);
    const items = wardrobeRow.rows;

    const liveClimate = await resolveLiveClimateForProfile(profile);
    if (liveClimate) profile.climateTemp = liveClimate.temp;

    const ai = await generateShoppingAdvice({ items, taste, height, weight, language, profile });

    res.json({
      advice: ai.advice,
      climate: liveClimate,
      city: profile?.city || null,
      fallback: ai.fallback,
      warning: ai.warning,
    });
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.message,
      details: err.details,
    });
  }
});

// Backward-compatible alias for older clients.
app.post('/api/claude', aiLimiter, async (req, res) => {
  try {
    const prompt = req.body.messages?.[0]?.content || '';
    const itemsMatch = prompt.match(/Items:\s*([^\n]+)\.?/i);
    const styleMatch = prompt.match(/Style:\s*([^\n]+)/i);
    const items = normalizeStylistItems(
      (itemsMatch?.[1] || '').split(',').map(value => {
        const match = value.trim().match(/^(.+?)(?:\s*\((.+)\))?$/);
        return { name: match?.[1] || '', category: match?.[2] || '' };
      })
    );
    const ai = await generateStylistAdvice({
      items,
      taste: (styleMatch?.[1] || '').trim(),
      premium: /premium/i.test(prompt),
    });
    res.json({
      fallback: ai.fallback,
      warning: ai.warning,
      content: [{ type: 'text', text: ai.advice }],
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

// TICKETS
app.get('/api/tickets/:userId', async (req, res) => {
  try {
    const tickets = await pool.query('SELECT * FROM tickets WHERE user_id=$1 ORDER BY created_at DESC', [req.params.userId]);
    const result = [];
    for (const t of tickets.rows) {
      const msgs = await pool.query('SELECT * FROM ticket_messages WHERE ticket_id=$1 ORDER BY created_at ASC', [t.id]);
      result.push({ ...t, messages: msgs.rows });
    }
    res.json(result);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/tickets', async (req, res) => {
  const { userId, title, category, message } = req.body;
  try {
    const ticket = await pool.query('INSERT INTO tickets (user_id,title,category,status) VALUES ($1,$2,$3,$4) RETURNING *', [userId, title, category, 'open']);
    const msg = await pool.query('INSERT INTO ticket_messages (ticket_id,sender,text) VALUES ($1,$2,$3) RETURNING *', [ticket.rows[0].id, 'user', message]);
    res.json({ ...ticket.rows[0], messages: [msg.rows[0]] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/tickets/:ticketId/messages', async (req, res) => {
  const { sender, text } = req.body;
  try {
    const msg = await pool.query('INSERT INTO ticket_messages (ticket_id,sender,text) VALUES ($1,$2,$3) RETURNING *', [req.params.ticketId, sender, text]);
    if (sender === 'user') await pool.query('UPDATE tickets SET status=$1 WHERE id=$2', ['progress', req.params.ticketId]);
    res.json(msg.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// In production, this server also serves the React build — one free
// host, no separate frontend deploy, no CORS/API-base-URL setup needed.
// All API routes are registered above under /api/... so this catch-all
// only ever matches page loads (React Router routes, refreshes, etc).
if (process.env.NODE_ENV === 'production') {
  const buildPath = path.join(__dirname, '../frontend/build');
  app.use(express.static(buildPath));
  app.get(/^(?!\/api).*/, (req, res) => {
    res.sendFile(path.join(buildPath, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, async () => {
  console.log(`Kiinip server: http://localhost:${PORT}`);
  await ensureSchema(pool);
  await migratePlaintextPasswords(pool);
});
