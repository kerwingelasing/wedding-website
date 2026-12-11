// Runs before first paint on the dashboard (kept as a file, not inline, so the
// Content-Security-Policy can forbid inline scripts).
// Apply the site look this browser last saw for this site (/admin/<slug>) before first paint;
// admin.js confirms it from Firestore.
// /admin alone (the superadmin's site list) uses plain neutral colors instead.
try { var site = (location.pathname.split('/').filter(Boolean)[1] || '').toLowerCase();
  if (!site) document.documentElement.dataset.admin = 'plain';
  var look = site && localStorage.getItem('site-look:' + site); if (/^(blush|golden|garden|disco)$/.test(look)) document.documentElement.dataset.look = look; } catch (e) {}
