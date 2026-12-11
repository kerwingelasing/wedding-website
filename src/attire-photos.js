// Attire reference photos on the dashboard's Wedding details tab.
// No Firebase Storage (that needs the paid plan): each photo is shrunk in the browser to a small
// JPEG and saved as its own Firestore doc, sites/{slug}/photos/{id} = { data: 'data:image/jpeg;base64,…' }.
// The list shown to guests ({ id, caption }) is saved with the rest of the wedding details, so
// guests see changes only after Save details. A photo taken off the list is deleted when the
// details are saved; photos added and then discarded are deleted right away.
import { deleteDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { escapeHtml as esc } from './codes.js';

export const MAX_PHOTOS = 6; // keep in step with validContent() in firestore.rules
const MAX_SIDE = 900;
const MAX_CHARS = 600000; // keep under the limit on photos/{id}.data in firestore.rules

const $ = (id) => document.getElementById(id);
let opts; // { photoRef: (id) => DocumentReference, toast, friendlyError, onChange }
let items = []; // [{ id, caption, src }]
let uploading = []; // [{ name }]
const uploaded = new Set(); // ids added since the last save
const removed = new Set(); // saved ids taken off the list since the last save
const cache = new Map(); // id -> data URL, so re-filling the form doesn't refetch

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

const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9]{8,40}$/.test(id);

export function setPhotos(list) {
  items = (Array.isArray(list) ? list : []).filter((p) => p && validId(p.id))
    .map((p) => ({ id: p.id, caption: p.caption || '', src: cache.get(p.id) || '' }));
  uploaded.clear();
  removed.clear();
  render();
  // Load the pictures we don't have yet.
  for (const p of items.filter((x) => !x.src)) {
    opts.loadPhoto(p.id).then((src) => {
      if (!src) return;
      cache.set(p.id, src);
      p.src = src;
      const img = document.querySelector(`#ph-list [data-id="${p.id}"] img`);
      if (img) img.src = src;
    }).catch(() => {});
  }
}

export const getPhotos = () => items.map((p) => ({ id: p.id, caption: p.caption.trim().slice(0, 60) }));
export const photosBusy = () => uploading.length > 0;

const remove = (id) => deleteDoc(opts.photoRef(id)).catch(() => {});

// After the details are saved: the removed photos can go.
export async function photosSaved() {
  const gone = [...removed];
  removed.clear();
  uploaded.clear();
  await Promise.all(gone.map(remove));
}

// "Discard changes": delete what was added since the last save.
export async function discardPhotos() {
  const extra = [...uploaded];
  uploaded.clear();
  removed.clear();
  await Promise.all(extra.map(remove));
}

function render() {
  const n = items.length + uploading.length;
  $('ph-list').innerHTML = items.map((p, i) => `
    <div class="ph" data-i="${i}" data-id="${esc(p.id)}">
      <img${p.src ? ` src="${esc(p.src)}"` : ''} alt="Attire photo ${i + 1}">
      <input class="ph-cap" maxlength="60" value="${esc(p.caption)}" placeholder="Caption, e.g. Ladies" aria-label="Caption for photo ${i + 1}">
      <div class="ph-acts">
        <button class="linkbtn small" type="button" data-ph="-1" aria-label="Move photo ${i + 1} earlier"${i === 0 ? ' disabled' : ''}>Earlier</button>
        <button class="linkbtn small" type="button" data-ph="1" aria-label="Move photo ${i + 1} later"${i === items.length - 1 ? ' disabled' : ''}>Later</button>
        <button class="linkbtn small danger" type="button" data-ph="x" aria-label="Remove photo ${i + 1}">Remove</button>
      </div>
    </div>`).join('') + uploading.map((u) => `
    <div class="ph uploading" aria-live="polite">
      <div class="ph-wait"><span>Adding ${esc(u.name)}…</span></div>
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
    if (uploaded.has(p.id)) {
      uploaded.delete(p.id);
      remove(p.id);
    } else removed.add(p.id);
  } else {
    const j = i + Number(act);
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
  }
  render();
  opts.onChange();
}

// Shrink to at most 900 px on the long side and re-save as JPEG (also drops phone metadata such
// as location). Lower the quality, then the size, until it fits in a Firestore doc.
async function shrink(file) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`Couldn't open ${file.name}. Use a JPG or PNG photo.`);
  }
  try {
    for (const side of [MAX_SIDE, 720, 560]) {
      const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; // transparent PNGs get a white background
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.7, 0.58]) {
        const url = c.toDataURL('image/jpeg', q);
        if (url.length <= MAX_CHARS) return url;
      }
    }
  } finally {
    bmp.close?.();
  }
  throw new Error(`${file.name} is too detailed to add. Try a different photo.`);
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, '').slice(0, 24);

async function upload(file) {
  const u = { name: file.name.slice(0, 40) };
  uploading.push(u);
  render();
  try {
    const src = await shrink(file);
    const id = newId();
    await setDoc(opts.photoRef(id), { data: src, createdAt: serverTimestamp() });
    cache.set(id, src);
    uploaded.add(id);
    items.push({ id, caption: '', src });
    opts.onChange();
  } catch (ex) {
    opts.toast(ex.code === 'permission-denied' ? "You can't add photos to this site." : ex.code ? opts.friendlyError(ex) : ex.message);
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
