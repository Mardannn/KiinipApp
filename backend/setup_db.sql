-- Run this in DataGrip connected to kiinip database
-- Add missing columns and tables

-- Add columns to users if not exist
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS style VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bg_color VARCHAR(20) DEFAULT '#161616';
ALTER TABLE users ADD COLUMN IF NOT EXISTS premium BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bonus INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS height INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS weight INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS age_range TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS gender TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS style_tags TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS climate_temp INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS climate_humidity INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS climate_uv INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS quiz_completed BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS yearly_spend TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS body_shape TEXT;

-- Claimed missions table
CREATE TABLE IF NOT EXISTS claimed_missions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  mission_id INTEGER NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(user_id, mission_id)
);

-- Tickets table
CREATE TABLE IF NOT EXISTS tickets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(100),
  status VARCHAR(50) DEFAULT 'open',
  created_at TIMESTAMP DEFAULT NOW()
);

-- Ticket messages table
CREATE TABLE IF NOT EXISTS ticket_messages (
  id SERIAL PRIMARY KEY,
  ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
  sender VARCHAR(20) NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Outfits table (if not exists)
CREATE TABLE IF NOT EXISTS outfits (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  clothes TEXT[],
  taste TEXT,
  advice TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Store city coordinates so weather lookups don't need to re-geocode
-- the composite "City, Region, Country" label (which the geocoder can't match).
ALTER TABLE users ADD COLUMN IF NOT EXISTS city_lat DOUBLE PRECISION;
ALTER TABLE users ADD COLUMN IF NOT EXISTS city_lon DOUBLE PRECISION;

-- Google Sign-In support: store Google's stable account id and allow
-- password-less accounts for users who only ever sign in with Google.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(64) UNIQUE;
ALTER TABLE users ALTER COLUMN password DROP NOT NULL;

-- Avatar background is now a curated gradient (e.g. "linear-gradient(...)")
-- instead of a flat hex color, so it needs more than 20 chars.
ALTER TABLE users ALTER COLUMN bg_color TYPE VARCHAR(120);

-- Cost-per-wear analytics: price on each wardrobe item, and which item ids
-- went into each saved outfit (so wear counts can be computed per item).
-- NOTE: server.js now runs these two statements itself on every boot
-- (see ensureSchema()), so this file is kept only as a reference / for
-- running by hand if you ever need to skip the app's own migration step.
ALTER TABLE wardrobe ADD COLUMN IF NOT EXISTS price NUMERIC;
ALTER TABLE outfits ADD COLUMN IF NOT EXISTS item_ids INTEGER[];

-- Bonus points economy: timed Premium bought with points, extra AI
-- generations, a free AI Shopper trial, and unlockable cosmetic perks.
ALTER TABLE users ADD COLUMN IF NOT EXISTS premium_bonus_until TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_credits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS shopping_trial_until TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS unlocked_perks TEXT[] NOT NULL DEFAULT '{}';
