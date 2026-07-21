// A curated palette of avatar background gradients (Slack/Notion-style),
// used instead of a flat single-color picker.
export const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #b5652f 0%, #d68a54 100%)', // brand terracotta
  'linear-gradient(135deg, #7a5cc9 0%, #a98ce8 100%)', // premium violet
  'linear-gradient(135deg, #4a9155 0%, #7fc98a 100%)', // sage green
  'linear-gradient(135deg, #c94f3f 0%, #e8836f 100%)', // warm red
  'linear-gradient(135deg, #2b6a8f 0%, #5fa8d3 100%)', // ocean blue
  'linear-gradient(135deg, #b08a3e 0%, #e3c265 100%)', // gold
  'linear-gradient(135deg, #6b4f6b 0%, #a582a5 100%)', // plum
  'linear-gradient(135deg, #2b2620 0%, #5a5148 100%)', // charcoal
  'linear-gradient(135deg, #c9707e 0%, #f0a8b4 100%)', // rose
  'linear-gradient(135deg, #3f7c6e 0%, #74b8a4 100%)', // teal
];

// Exclusive gradients, unlockable in the bonus shop by spending points.
// Each entry's id matches a BONUS_SHOP perk id on the backend.
export const PERK_GRADIENTS = [
  { id: 'perk_aurora', gradient: 'linear-gradient(135deg, #1e5f74 0%, #57c2e9 50%, #a6f1ce 100%)' },
  { id: 'perk_midnight', gradient: 'linear-gradient(135deg, #0b0f2b 0%, #2b1a4a 50%, #5a2a7a 100%)' },
  { id: 'perk_sunset', gradient: 'linear-gradient(135deg, #ff7a5c 0%, #ff4d8d 50%, #7b2ff7 100%)' },
];

// Deterministic pick so the same user always gets the same default
// gradient (based on email/name) until they choose one themselves.
export function gradientForSeed(seed) {
  const str = String(seed || 'kiinip');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

// bg_color historically stored a flat hex color. Treat anything that
// isn't already a gradient/legacy-hex string as needing a fallback.
export function resolveAvatarBackground(bgColor, seed) {
  if (bgColor && bgColor.trim().startsWith('linear-gradient')) return bgColor;
  if (bgColor && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(bgColor.trim()) && bgColor.toLowerCase() !== '#161616') return bgColor;
  return gradientForSeed(seed);
}
