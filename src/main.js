import { connectFirestoreEmulator, doc, getDoc, getFirestore } from 'firebase/firestore/lite';
import { FIRESTORE_EMULATOR, app, useEmulators } from './firebase.js';
import {
  content as defaults, fullDate, isHex, longDate, mapsUrl, mergeContent, monthDay, namesOf,
} from './content.js';
import { escapeHtml as esc } from './codes.js';
import { initRsvp } from './rsvp.js';
import { initIntro, initReveals } from './intro.js';
import { drawBlooms, drawDisco, drawRidge, scatter } from './decor.js';
import { DEFAULT_LOOK, applyLook, isLook } from './looks.js';
import { isSlug, siteKey, slugFromPath } from './sites.js';

initIntro();

const $ = (id) => document.getElementById(id);
// Each couple's site is at /<slug>; its data lives under sites/<slug> in Firestore.
const slug = slugFromPath();
const CACHE_KEY = siteKey(slug, 'site-content');

const db = getFirestore(app);
if (useEmulators) connectFirestoreEmulator(db, ...FIRESTORE_EMULATOR);

const cache = {
  get() { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; } },
  set(v) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(v)); } catch { /* ignore */ } },
};

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

// Hero petals and sparkles, kept to the edges so they never cross the names or countdown
scatter($('hero-confetti'), { petals: 14, sparkles: 34, keepClear: (x, y) => x > 16 && x < 84 && y > 8 && y < 92 });
drawRidge('.ridge');
drawBlooms('.blooms');
drawDisco('.dz');

// ?look=golden previews a look without saving it (the dashboard's Preview button uses this).
const previewLook = new URLSearchParams(location.search).get('look');

// Countdown
let target = new Date(defaults.ceremonyStart).getTime();
function tick() {
  const d = Math.max(0, target - Date.now());
  $('cd-d').textContent = Math.floor(d / 864e5);
  $('cd-h').textContent = Math.floor(d / 36e5) % 24;
  $('cd-m').textContent = Math.floor(d / 6e4) % 60;
}
setInterval(tick, 30000);

function render(c, deadline) {
  const names = namesOf(c);
  document.title = `${c.couple.first} and ${c.couple.second}'s Wedding`;

  // Hero
  $('monogram').textContent = c.couple.monogram;
  $('hero-pre').textContent = c.invitationLine;
  $('hero-names').innerHTML =
    `<span class="nm">${esc(c.couple.first)}</span> <span class="amp">&amp;</span> <span class="nm">${esc(c.couple.second)}</span>`;
  $('hero-date').textContent = longDate(c.ceremonyStart);
  $('hero-place').textContent = c.place;
  $('hero-rsvp').textContent = `RSVP by ${monthDay(deadline)}`;
  target = new Date(c.ceremonyStart).getTime();
  tick();

  // Sections
  $('story-body').innerHTML = c.story.map((p) => `<p>${esc(p)}</p>`).join('');

  $('venues').innerHTML = c.venues
    .map(
      (v) => `<div class="venue">
        <h3>${esc(v.title)}</h3>
        <p class="time">${esc(v.time)}</p>
        <p>${esc(v.name)}<br>${esc(v.address)}</p>
        <a href="${esc(mapsUrl(v))}" target="_blank" rel="noopener">Open in Google Maps</a>
      </div>`,
    )
    .join('');

  $('program-list').innerHTML = c.program
    .map((p) => `<li><time>${esc(p.time)}</time><span>${esc(p.what)}</span></li>`)
    .join('');

  $('principal').innerHTML = c.principalSponsors
    .map((p) => `<span>${esc(p.a)}</span><span>${esc(p.b)}</span>`)
    .join('');
  const roles = (list) => list.map((r) => `<div><small>${esc(r.role)}</small>${esc(r.who)}</div>`).join('');
  $('secondary').innerHTML = roles(c.secondarySponsors);
  $('party').innerHTML = roles(c.weddingParty);

  $('attire-text').textContent = c.attire;
  $('attire-note').textContent = c.attireNote;
  $('swatches').innerHTML = c.swatches
    .filter((s) => isHex(s.hex))
    .map((s) => `<div class="sw"><i style="background:${s.hex}"></i>${esc(s.name)}</div>`)
    .join('');
  // Reference photos from the dashboard, shown only if they're on this project's Storage.
  const photos = (Array.isArray(c.attirePhotos) ? c.attirePhotos : [])
    .filter((p) => p && typeof p.url === 'string' && /^(https:\/\/firebasestorage\.googleapis\.com|http:\/\/127\.0\.0\.1:9199)\//.test(p.url))
    .slice(0, 6);
  $('attire-photos').hidden = !photos.length;
  $('attire-photos').innerHTML = photos.map((p, i) => `<figure>
      <a href="${esc(p.url)}" target="_blank" rel="noopener"><img src="${esc(p.url)}" alt="${esc(p.caption || `What to wear, example ${i + 1}`)}" loading="lazy" decoding="async"></a>
      ${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('');
  $('gifts').textContent = c.gifts;

  $('faq-list').innerHTML = c.faq
    .map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`)
    .join('');

  $('sig').textContent = names;
  $('signoff').textContent = c.signoff;
  document.body.classList.remove('loading-content');
}

// The couple edits the details from the dashboard (config/content). Show the last copy this
// browser saw right away, then the live one. First visits wait briefly so the defaults don't flash.
async function load() {
  const cached = cache.get();
  const siteDoc = (...path) => doc(db, 'sites', slug, ...path);
  let deadline = new Date(cached?.deadline || defaults.rsvpDeadline);
  if (cached?.content) render(mergeContent(cached.content), deadline);

  let saved = cached?.content ?? null;
  try {
    const [contentSnap, siteSnap] = await withTimeout(
      Promise.all([getDoc(siteDoc('config', 'content')), getDoc(siteDoc('config', 'site'))]),
      8000,
    );
    // Every site gets config/site when it's created, so no config/site means no such wedding.
    if (!siteSnap.exists()) return noSite();
    saved = contentSnap.exists() ? contentSnap.data() : null;
    const d = siteSnap.exists() && siteSnap.data().deadline;
    if (d?.toDate) deadline = d.toDate();
    const theme = siteSnap.exists() && siteSnap.data().theme;
    const look = isLook(theme) ? theme : DEFAULT_LOOK;
    if (!isLook(previewLook)) applyLook(look);
    cache.set({ content: saved, deadline: deadline.toISOString(), theme: look });
  } catch { /* offline or slow: keep the cached copy or the defaults */ }

  const c = mergeContent(saved);
  render(c, deadline);
  initReveals(); // after the final render, so it tracks the elements that stay
  initRsvp({ db, slug, content: c, deadline, deadlineLabel: fullDate(deadline), thanksLine: `See you on ${monthDay(c.ceremonyStart)}!` });
}

// "We couldn't find this wedding" (or, at the bare address, a plain note).
function noSite({ title = "We couldn't find this wedding", text } = {}) {
  document.documentElement.classList.remove('intro-on');
  $('intro')?.remove();
  document.body.classList.remove('loading-content');
  document.body.classList.add('no-site');
  document.title = title;
  $('nosite-title').textContent = title;
  if (text) $('nosite-text').textContent = text;
  $('nosite').inert = false;
  $('nosite').hidden = false;
}

// The bare address sends guests to the home site the superadmin picked, keeping ?code= so
// personal links sent before sites existed still work.
async function goHome() {
  try {
    const snap = await withTimeout(getDoc(doc(db, 'platform', 'settings')), 8000);
    const home = snap.exists() ? snap.data().homeSite : '';
    if (isSlug(home)) return location.replace(`/${home}${location.search}${location.hash}`);
    noSite({ title: 'Wedding websites', text: 'Open the link from your invitation to see the wedding site.' });
  } catch {
    noSite({ title: 'Wedding websites', text: "We couldn't load this page. Check your connection, or open the link from your invitation." });
  }
}

if (slug) load();
else if (location.pathname.split('/').filter(Boolean).length === 0) goHome();
else noSite();
