// Attire reference photos on the dashboard's Wedding details tab.
// Photos upload to Firebase Storage (sites/{slug}/attire/) as soon as they're picked, shrunk in
// the browser first so they load quickly on guests' phones. The list ({ url, path, caption }) is
// saved with the rest of the wedding details, so guests see changes only after Save details.
// A photo removed from the list is deleted from Storage when the details are saved; photos
// uploaded and then discarded are deleted right away.
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { escapeHtml as esc } from './codes.js';
import { siteStorage } from './storage.js';

export const MAX_PHOTOS = 6; // keep in step with validContent() in firestore.rules
const MAX_SIDE = 1600;

const $ = (id) => document.getElementById(id);
let opts; // { slug: () => string, toast, friendlyError, onChange }
let items = []; // [{ url, path, caption }]
let uploading = []; // [{ id, name, pct }]
const uploaded = new Set(); // paths uploaded since the last save
const removed = new Set(); // saved paths taken off the list since the last save

export function initPhotos(o) {
  opts = o;
  $('ph-add').addEventListener('click', () => $('ph-file').click());
  $('ph-file').addEventListener('change', pick);
  $('ph-list').addEventListener('click', onClick);
  $('ph-list').addEventListener('input', (e) => {
    const i = Number(e.target.closest('[data-i]')?.dataset.i);
    if (e.target.classList.contains('ph-cap') && items[i]) items[i].caption = e.target.value;
  });
}

const isPhoto = (p) => p && typeof p.url === 'string' && typeof p.path === 'string';

export function setPhotos(list) {
  items = (Array.isArray(list) ? list : []).filter(isPhoto).map((p) => ({ url: p.url, path: p.path, caption: p.caption || '' }));
  uploaded.clear();
  removed.clear();
  render();
}

export const getPhotos = () => items.map((p) => ({ url: p.url, path: p.path, caption: p.caption.trim().slice(0, 60) }));
export const photosBusy = () => uploading.length > 0;

const remove = (path) => deleteObject(ref(siteStorage(), path)).catch(() => {});

// After the details are saved: the removed photos can go.
export async function photosSaved() {
  const gone = [...removed];
  removed.clear();
  uploaded.clear();
  await Promise.all(gone.map(remove));
}

// "Discard changes": delete what was uploaded since the last save.
export async function discardPhotos() {
  const extra = [...uploaded];
  uploaded.clear();
  removed.clear();
  await Promise.all(extra.map(remove));
}

function render() {
  const n = items.length + uploading.length;
  $('ph-list').innerHTML = items.map((p, i) => `
    <div class="ph" data-i="${i}">
      <a href="${esc(p.url)}" target="_blank" rel="noopener"><img src="${esc(p.url)}" alt="Attire photo ${i + 1}" loading="lazy"></a>
      <input class="ph-cap" maxlength="60" value="${esc(p.caption)}" placeholder="Caption, e.g. Ladies" aria-label="Caption for photo ${i + 1}">
      <div class="ph-acts">
        <button class="linkbtn small" type="button" data-ph="-1" aria-label="Move photo ${i + 1} earlier"${i === 0 ? ' disabled' : ''}>Earlier</button>
        <button class="linkbtn small" type="button" data-ph="1" aria-label="Move photo ${i + 1} later"${i === items.length - 1 ? ' disabled' : ''}>Later</button>
        <button class="linkbtn small danger" type="button" data-ph="x" aria-label="Remove photo ${i + 1}">Remove</button>
      </div>
    </div>`).join('') + uploading.map((u) => `
    <div class="ph uploading" aria-live="polite">
      <div class="ph-wait"><progress max="100" value="${u.pct}"></progress><span>Uploading ${esc(u.name)}…</span></div>
    </div>`).join('');
  $('ph-add').disabled = n >= MAX_PHOTOS;
  $('ph-count').textContent = n ? `${n} of ${MAX_PHOTOS} photos` : `Up to ${MAX_PHOTOS} photos`;
}

function onClick(e) {
  const b = e.target.closest('button[data-ph]');
  if (!b) return;
  const i = Number(b.closest('[data-i]').dataset.i);
  const act = b.dataset.ph;
  if (act === 'x') {
    const [p] = items.splice(i, 1);
    if (uploaded.has(p.path)) {
      uploaded.delete(p.path);
      remove(p.path);
    } else removed.add(p.path);
  } else {
    const j = i + Number(act);
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
  }
  render();
  opts.onChange();
}

// Shrink to at most 1600 px on the long side and re-save as JPEG (also drops phone metadata such as location).
async function shrink(file) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`Couldn't open ${file.name}. Use a JPG or PNG photo.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; // transparent PNGs get a white background
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error(`Couldn't read ${file.name}.`))), 'image/jpeg', 0.85));
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, '').slice(0, 24);

async function upload(file) {
  const u = { id: newId(), name: file.name.slice(0, 40), pct: 0 };
  uploading.push(u);
  render();
  try {
    const blob = await shrink(file);
    const path = `sites/${opts.slug()}/attire/${u.id}.jpg`;
    const task = uploadBytesResumable(ref(siteStorage(), path), blob, {
      contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable',
    });
    task.on('state_changed', (s) => {
      u.pct = Math.round((s.bytesTransferred / s.totalBytes) * 100);
      const bar = document.querySelectorAll('#ph-list .uploading progress')[uploading.indexOf(u)];
      if (bar) bar.value = u.pct;
    });
    await task;
    const url = await getDownloadURL(task.snapshot.ref);
    uploaded.add(path);
    items.push({ url, path, caption: '' });
    opts.onChange();
  } catch (ex) {
    opts.toast(ex.code === 'storage/unauthorized' ? "You can't add photos to this site." : ex.code ? opts.friendlyError(ex) : ex.message);
  } finally {
    uploading = uploading.filter((x) => x !== u);
    render();
  }
}

async function pick(e) {
  const files = [...e.target.files];
  e.target.value = '';
  const room = MAX_PHOTOS - items.length - uploading.length;
  if (files.length > room) opts.toast(`Only ${MAX_PHOTOS} photos fit. Added the first ${Math.max(0, room)}.`);
  // One at a time keeps phones responsive.
  for (const f of files.slice(0, Math.max(0, room))) await upload(f);
}
