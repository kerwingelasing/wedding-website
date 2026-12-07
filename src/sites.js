// Each couple's site lives at /<slug> (guest site) and /admin/<slug> (dashboard).
// Keep the pattern and reserved words in step with validSlug() in firestore.rules.
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const RESERVED_SLUGS = [
  'admin', 'assets', 'og', 'index', 'favicon', 'api', 'www', 'login', 'super', 'superadmin', 'platform', 'sites', 'og-image',
];

export function isSlug(s) {
  return typeof s === 'string' && SLUG_PATTERN.test(s) && s.length >= 3 && s.length <= 40 && !RESERVED_SLUGS.includes(s);
}

// "Paolo & Bea" -> "paolo-and-bea"
export function slugify(text) {
  return String(text || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

// The first path segment after an optional prefix: "/paolo-and-bea" -> "paolo-and-bea",
// "/admin/paolo-and-bea" with prefix "admin" -> "paolo-and-bea". Empty when there is none.
export function slugFromPath(pathname = location.pathname, prefix = '') {
  const parts = pathname.split('/').filter(Boolean);
  if (prefix) {
    if (parts[0] !== prefix) return '';
    parts.shift();
  }
  const s = decodeURIComponent(parts[0] || '').toLowerCase();
  return isSlug(s) ? s : '';
}

// Per-site keys for things this browser remembers.
export const siteKey = (slug, name) => `${name}:${slug}`;

export const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// The owner's account(s): superadmin as soon as they sign in with this verified email.
// Keep in step with isSuper() in firestore.rules (the rules are what actually grant access).
export const SUPERADMIN_EMAILS = ['kerwingelasing@gmail.com'];
