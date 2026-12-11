// Runs before first paint on the guest site (kept as a file, not inline, so the
// Content-Security-Policy can forbid inline scripts).
// Show the opening scene once per browser session (add ?intro to the URL to see it again).
try { if (!sessionStorage.getItem('intro-seen') || new URLSearchParams(location.search).has('intro')) document.documentElement.classList.add('intro-on'); }
catch (e) { document.documentElement.classList.add('intro-on'); }
// Apply the site look before first paint: a ?look= preview, else the look this browser last saw
// for this couple's site (/<slug>).
try {
  var slug = location.pathname.split('/').filter(Boolean)[0] || '';
  var look = new URLSearchParams(location.search).get('look') || (JSON.parse(localStorage.getItem('site-content:' + slug.toLowerCase())) || {}).theme;
  if (/^(blush|golden|garden|disco)$/.test(look)) document.documentElement.dataset.look = look;
} catch (e) {}
