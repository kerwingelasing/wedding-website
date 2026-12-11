// Superadmin "Restore from backup": puts sites back from a file made by Download backup
// (src/admin-backup.js). The superadmin picks which sites to restore; for each one the site,
// its look and deadline, wedding details, invitations, and replies are written back.
// Guests and replies added since the backup stay, unless "Remove anything not in the backup"
// is ticked. Superadmins in the file are not restored: a file should never hand out access.
// Every write goes through the normal security rules, so a damaged or edited file can't put in
// anything the dashboard itself couldn't.
import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc,
} from 'firebase/firestore';
import { app } from './firebase.js';
import { escapeHtml as esc } from './codes.js';
import { isSlug } from './sites.js';
import { downloadBackup } from './admin-backup.js';

const $ = (id) => document.getElementById(id);
let ctx; // { db, toast, friendlyError, getSites, getSettings, onRestored }
let backup = null;

export function initRestore(opts) {
  ctx = opts;
  $('ov-restore').addEventListener('click', () => $('rs-file').click());
  $('rs-file').addEventListener('change', pickFile);
  $('restoreForm').addEventListener('submit', restore);
  $('rs-list').addEventListener('change', updateButton);
}

// { "__time": ISO } back to a Firestore timestamp.
function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0] === '__time' && typeof v.__time === 'string') {
      const d = new Date(v.__time);
      if (Number.isNaN(d.getTime())) throw new Error('The file has a date it can\'t read.');
      return Timestamp.fromDate(d);
    }
    return Object.fromEntries(keys.map((k) => [k, decode(v[k])]));
  }
  return v;
}

function readBackup(text) {
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('That file isn\'t a backup from this dashboard.');
  }
  if (!b || b.format !== 'wedding-sites-backup' || !b.sites || typeof b.sites !== 'object') {
    throw new Error('That file isn\'t a backup from this dashboard.');
  }
  if (b.version !== 1) throw new Error('That backup was made by a newer version of the dashboard.');
  const slugs = Object.keys(b.sites).filter(isSlug);
  if (!slugs.length) throw new Error('That backup has no wedding sites in it.');
  return { ...b, slugs };
}

const count = (o) => (o && typeof o === 'object' ? Object.keys(o).length : 0);
const when = (iso) => new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

async function pickFile(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    backup = readBackup(await file.text());
  } catch (ex) {
    ctx.toast(ex.message);
    return;
  }
  const current = new Set(ctx.getSites().map((s) => s.slug));
  const other = backup.project && backup.project !== app.options.projectId;
  $('rs-summary').textContent = `Made ${backup.exportedAt ? when(backup.exportedAt) : 'on an unknown date'}`
    + `${other ? ` in another Firebase project (${backup.project})` : ''}. Tick the sites to put back.`;
  $('rs-list').innerHTML = backup.slugs.map((slug) => {
    const s = backup.sites[slug];
    const name = s.site?.name || slug;
    return `<li><label class="chk">
        <input type="checkbox" value="${slug}" checked>
        <span><b>${esc(name)}</b> <span class="muted">/${slug}</span>
        <span class="muted small">${count(s.invites)} invitations, ${count(s.rsvps)} replies ·
          ${current.has(slug) ? 'replaces what\'s there now' : 'site no longer exists, will be made again'}</span></span>
      </label></li>`;
  }).join('');
  $('rs-exact').checked = false;
  $('rs-safety').checked = true;
  $('rs-err').textContent = '';
  $('rs-status').textContent = '';
  updateButton();
  $('restoreDlg').showModal();
}

function chosen() {
  return [...$('rs-list').querySelectorAll('input:checked')].map((i) => i.value);
}

function updateButton() {
  const n = chosen().length;
  $('rs-save').disabled = !n;
  $('rs-save').textContent = n === 1 ? 'Restore 1 site' : `Restore ${n} sites`;
}

// A few writes at a time: quick, without flooding a phone's connection.
async function pool(items, fn, size = 6) {
  let i = 0;
  const failed = [];
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      try {
        await fn(item);
      } catch (ex) {
        failed.push({ item, ex });
      }
    }
  }));
  return failed;
}

async function restoreSite(slug, exact, status) {
  const { db } = ctx;
  const src = backup.sites[slug];
  const ref = (...p) => doc(db, 'sites', slug, ...p);
  const problems = [];

  // The site itself first: everything under it checks who its admins are.
  const site = src.site ? decode(src.site) : null;
  if (site) {
    await setDoc(ref(), {
      name: String(site.name || slug).slice(0, 120),
      adminEmails: Array.isArray(site.adminEmails) ? site.adminEmails.slice(0, 10) : [],
      createdAt: site.createdAt instanceof Timestamp ? site.createdAt : serverTimestamp(),
    });
  } else if (!(await getDoc(ref())).exists()) {
    throw new Error('the backup doesn\'t have the site itself, and it no longer exists');
  }

  if (src.config?.site) await setDoc(ref('config', 'site'), decode(src.config.site));
  // Attire photos before the details that list them. The rules stamp each with the time it's saved.
  const photos = Object.entries(src.photos || {});
  if (exact) {
    const now = await getDocs(collection(db, 'sites', slug, 'photos'));
    const keep = new Set(photos.map(([id]) => id));
    await pool(now.docs.filter((d) => !keep.has(d.id)), (d) => deleteDoc(d.ref));
  }
  const badP = await pool(photos, ([id, d]) => setDoc(ref('photos', id), { data: d.data, createdAt: serverTimestamp() }));
  if (badP.length) problems.push(`${badP.length} attire ${badP.length === 1 ? 'photo' : 'photos'}`);

  if (src.config?.content) {
    // The rules stamp wedding details with the time they're saved.
    await setDoc(ref('config', 'content'), { ...decode(src.config.content), updatedAt: serverTimestamp() })
      .catch(() => problems.push('wedding details'));
  }

  const invites = Object.entries(src.invites || {});
  const rsvps = Object.entries(src.rsvps || {});
  if (exact) {
    // Remove what isn't in the backup: replies first, then invitations.
    status('Removing guests added after the backup…');
    const [nowR, nowI] = await Promise.all([getDocs(collection(db, 'sites', slug, 'rsvps')), getDocs(collection(db, 'sites', slug, 'invites'))]);
    const keepR = new Set(rsvps.map(([c]) => c));
    const keepI = new Set(invites.map(([c]) => c));
    await pool(nowR.docs.filter((d) => !keepR.has(d.id)), (d) => deleteDoc(d.ref));
    await pool(nowI.docs.filter((d) => !keepI.has(d.id)), (d) => deleteDoc(d.ref));
  }

  // Invitations before replies: a reply needs its invitation.
  let done = 0;
  const total = invites.length + rsvps.length;
  const tick = () => status(`${++done} of ${total} guests and replies`);
  const badI = await pool(invites, ([code, d]) => setDoc(ref('invites', code), decode(d)).then(tick));
  const badR = await pool(rsvps, ([code, d]) => setDoc(ref('rsvps', code), decode(d)).then(tick));
  if (badI.length) problems.push(`${badI.length} ${badI.length === 1 ? 'invitation' : 'invitations'}`);
  if (badR.length) problems.push(`${badR.length} ${badR.length === 1 ? 'reply' : 'replies'}`);
  return { site, problems };
}

async function restore(e) {
  e.preventDefault();
  const slugs = chosen();
  if (!slugs.length) return;
  const exact = $('rs-exact').checked;
  const names = slugs.map((s) => backup.sites[s].site?.name || s);
  if (!confirm(`Restore ${names.join(', ')} from the backup?${exact
    ? '\n\nInvitations and replies added since the backup will be deleted.'
    : '\n\nInvitations and replies in the backup replace the current ones; newer ones stay.'}`)) return;

  const btn = $('rs-save');
  const setStatus = (t) => ($('rs-status').textContent = t);
  btn.disabled = true;
  $('rs-err').textContent = '';
  try {
    if ($('rs-safety').checked && ctx.getSites().length) {
      await downloadBackup({ db: ctx.db, getSites: ctx.getSites, setStatus });
    }
    const restored = [];
    const failed = [];
    for (let i = 0; i < slugs.length; i++) {
      const slug = slugs[i];
      const label = names[i];
      try {
        const r = await restoreSite(slug, exact, (t) => setStatus(`${label} (${i + 1} of ${slugs.length}): ${t}`));
        restored.push({ slug, name: r.site?.name || label, adminEmails: r.site?.adminEmails || null });
        if (r.problems.length) failed.push(`${label}: couldn't put back ${r.problems.join(' and ')}`);
      } catch (ex) {
        failed.push(`${label}: ${ctx.friendlyError(ex)}`);
      }
    }

    // Sites made again need to be on the platform list (link previews) and maybe the home page.
    if (restored.length) {
      const settings = ctx.getSettings();
      const list = [...new Set([...(settings.sites || []), ...restored.map((r) => r.slug)])];
      const homeSite = settings.homeSite || (restored.some((r) => r.slug === backup.platform?.homeSite) ? backup.platform.homeSite : '');
      if (list.length !== (settings.sites || []).length || homeSite !== settings.homeSite) {
        await setDoc(doc(ctx.db, 'platform', 'settings'), { homeSite, sites: list });
        Object.assign(settings, { homeSite, sites: list });
      }
      ctx.onRestored(restored);
    }

    setStatus('');
    if (failed.length) {
      $('rs-err').textContent = failed.join('. ');
    } else {
      $('restoreDlg').close();
      ctx.toast(`Restored ${restored.length} ${restored.length === 1 ? 'site' : 'sites'} from the backup.`);
    }
  } catch (ex) {
    setStatus('');
    $('rs-err').textContent = ctx.friendlyError(ex);
  } finally {
    btn.disabled = false;
  }
}
