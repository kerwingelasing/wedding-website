import {
  GoogleAuthProvider, getAuth, connectAuthEmulator, onAuthStateChanged, sendEmailVerification, signInWithEmailAndPassword, signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp, collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, onSnapshot, query, serverTimestamp, setDoc,
  updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { FIRESTORE_EMULATOR, app, useEmulators } from './firebase.js';
import { content, fullDate, mergeContent, namesOf } from './content.js';
import { escapeHtml as esc, generateCode, inviteLink } from './codes.js';
import { parseInviteCsv } from './csv.js';
import { exportXlsx, replyLabel } from './export.js';
import { DEFAULT_LOOK, LOOKS, applyLook, isLook } from './looks.js';
import { hasUnsavedDetails, initDetails, startDetails, stopDetails } from './details-editor.js';
import { initSites, showSites } from './admin-sites.js';
import { SUPERADMIN_EMAILS, normalizeEmail, siteKey, slugFromPath } from './sites.js';

const $ = (id) => document.getElementById(id);
const auth = getAuth(app);
const db = getFirestore(app);
if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, ...FIRESTORE_EMULATOR);
}

let invites = new Map(); // code -> invite data
let rsvps = new Map(); // code -> rsvp data
let unsubs = [];
let editing = null; // code being edited, or null when adding
let site = content; // wedding details, kept live from config/content

// /admin/<slug> manages one couple's site (sites/<slug> in Firestore); /admin alone lists sites.
let slug = slugFromPath(location.pathname, 'admin');
const sdoc = (...path) => doc(db, 'sites', slug, ...path);
const scol = (name) => collection(db, 'sites', slug, name);

// ---------- Helpers ----------
let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function friendlyError(ex) {
  if (ex?.code === 'permission-denied') return 'Not allowed. Your account may not have admin access.';
  if (ex?.code === 'unavailable') return "Can't reach the database. Check your connection.";
  return ex?.message || 'Something went wrong. Try again.';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove();
    return ok;
  }
}

const seatsText = (n) => `${n} ${n === 1 ? 'seat' : 'seats'}`;

function show(view) {
  for (const id of ['boot', 'login', 'sites', 'dash']) $(id).hidden = id !== view;
}

// ---------- Auth ----------
for (const el of document.querySelectorAll('[data-emu]')) el.hidden = !useEmulators;
for (const el of document.querySelectorAll('[data-signout]')) {
  el.addEventListener('click', () => {
    if (hasUnsavedDetails() && !confirm('You have unsaved wedding details. Sign out anyway?')) return;
    signOut(auth);
  });
}

// config/content and config/site are public, so the sign-in screen can show the couple's names
// and dress itself in the site's look.
function loadSiteLook() {
  getDoc(sdoc('config', 'content'))
    .then((snap) => { if (snap.exists()) showNames(snap.data()); })
    .catch(() => {});
  getDoc(sdoc('config', 'site'))
    .then((snap) => useLook(snap.data()?.theme))
    .catch(() => {});
}
if (slug) {
  $('l-back').href = `/${slug}`;
  loadSiteLook();
} else {
  $('login-names').textContent = 'Wedding sites';
  $('l-back').hidden = true;
  document.title = 'Wedding sites · dashboard';
}

function showNames(c) {
  site = { ...site, ...c };
  const names = namesOf(site);
  $('login-names').textContent = names;
  document.title = `Guest dashboard · ${site.couple.first} and ${site.couple.second}'s Wedding`;
}

initDetails({
  contentRef: () => sdoc('config', 'content'),
  photoRef: (id) => sdoc('photos', id),
  loadPhoto: async (id) => (await getDoc(sdoc('photos', id))).data()?.data,
  toast, friendlyError, onNames: showNames,
});
initSites({ db, toast, friendlyError });

// ---------- Tabs ----------
const TABS = ['guests', 'details'];
function showTab(name) {
  for (const t of TABS) {
    const on = t === name;
    $(`tab-${t}`).hidden = !on;
    $(`tabbtn-${t}`).setAttribute('aria-selected', String(on));
    $(`tabbtn-${t}`).tabIndex = on ? 0 : -1;
  }
}
for (const t of TABS) $(`tabbtn-${t}`).addEventListener('click', () => showTab(t));
document.querySelector('#dash .tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const i = TABS.findIndex((t) => $(`tabbtn-${t}`).getAttribute('aria-selected') === 'true');
  const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
  showTab(next);
  $(`tabbtn-${next}`).focus();
});

// Who may manage what: superadmins (superadmins/{uid}, added in the console) see every site;
// a couple sees the sites that list their (verified) email.
async function mySites(user, isSuper) {
  const q = isSuper
    ? collection(db, 'sites')
    : query(collection(db, 'sites'), where('adminEmails', 'array-contains', normalizeEmail(user.email)));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ slug: d.id, name: d.data().name, adminEmails: d.data().adminEmails || [] }));
}

async function refuse(message) {
  await signOut(auth);
  $('l-err').textContent = message;
  show('login');
}

onAuthStateChanged(auth, async (user) => {
  stopListening();
  if (!user) return show('login');
  show('boot');

  let isSuper = user.emailVerified && SUPERADMIN_EMAILS.includes(normalizeEmail(user.email));
  if (!isSuper) {
    // Added on the Accounts tab (by email) or in the console (by uid).
    const checks = [getDoc(doc(db, 'superadmins', user.uid))];
    if (user.emailVerified) checks.push(getDoc(doc(db, 'superadminEmails', normalizeEmail(user.email))));
    const found = await Promise.all(checks.map((p) => p.then((snap) => snap.exists()).catch(() => false)));
    isSuper = found.some(Boolean);
  }

  // Couples are recognized by email, so it has to be one they've proven they own.
  if (!isSuper && !user.emailVerified) {
    try { await sendEmailVerification(user); } catch { /* sent recently; the message still applies */ }
    return refuse(`We sent a link to ${user.email} to confirm it's yours. Open it, then sign in again.`);
  }

  let list = [];
  try {
    list = await mySites(user, isSuper);
  } catch (ex) {
    return refuse(friendlyError(ex));
  }
  if (!isSuper && list.length === 0) {
    return refuse(`${user.email} isn't set up to manage a wedding site yet. Ask Kerwin to add it.`);
  }

  for (const el of document.querySelectorAll('[data-who]')) el.textContent = user.email;

  if (!slug && !isSuper && list.length === 1) {
    // Only one site: skip the list.
    slug = list[0].slug;
    history.replaceState(null, '', `/admin/${slug}`);
    delete document.documentElement.dataset.admin;
    loadSiteLook();
  }
  if (!list.some((s) => s.slug === slug)) {
    const message = slug ? `There's no site at /${slug} that ${user.email} can manage.` : '';
    if (slug) history.replaceState(null, '', '/admin');
    slug = '';
    show('sites');
    return showSites({ user, isSuper, list, message });
  }

  const name = list.find((s) => s.slug === slug).name;
  $('allSites').hidden = !(isSuper || list.length > 1);
  $('site-line').innerHTML = `${esc(name)} · <a href="/${slug}" target="_blank" rel="noopener">${esc(location.host)}/${slug}</a>`;
  $('d-open').href = `/${slug}`;
  show('dash');
  startListening();
  startDetails();
  ensureConfig();
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('l-email').value.trim();
  const pass = $('l-pass').value;
  const err = $('l-err');
  if (!email || !pass) return void (err.textContent = 'Enter your email and password.');
  err.textContent = '';
  $('l-submit').disabled = true;
  try {
    await signInWithEmailAndPassword(auth, email, pass);
    $('l-pass').value = '';
  } catch (ex) {
    err.textContent = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(ex.code)
      ? 'That email and password don’t match. Try again.'
      : ex.code === 'auth/too-many-requests'
        ? 'Too many attempts. Wait a few minutes, then try again.'
        : friendlyError(ex);
  } finally {
    $('l-submit').disabled = false;
  }
});

// Google sign-in. Any Google account can sign in; only those with an admins/{uid} doc get the dashboard.
$('l-google').addEventListener('click', async () => {
  const err = $('l-err');
  err.textContent = '';
  $('l-google').disabled = true;
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (ex) {
    if (ex.code === 'auth/popup-closed-by-user' || ex.code === 'auth/cancelled-popup-request') return;
    err.textContent = ex.code === 'auth/popup-blocked'
      ? 'Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.'
      : ex.code === 'auth/unauthorized-domain' || ex.code === 'auth/operation-not-allowed'
        ? 'Google sign-in isn’t set up for this site yet. Ask Kerwin to finish the setup.'
        : friendlyError(ex);
  } finally {
    $('l-google').disabled = false;
  }
});


// ---------- Live data ----------
function startListening() {
  const onErr = (ex) => toast(friendlyError(ex));
  unsubs = [
    onSnapshot(scol('invites'), (snap) => {
      invites = new Map(snap.docs.map((d) => [d.id, d.data()]));
      render();
    }, onErr),
    onSnapshot(scol('rsvps'), (snap) => {
      rsvps = new Map(snap.docs.map((d) => [d.id, d.data()]));
      render();
    }, onErr),
    onSnapshot(sdoc('config', 'site'), (snap) => {
      currentDeadline = snap.data()?.deadline?.toDate() || null;
      showDeadline(currentDeadline);
      showLook(snap.data()?.theme);
    }, onErr),
    // The wedding date, so the deadline can't be set after it.
    onSnapshot(sdoc('config', 'content'), (snap) => {
      weddingStart = new Date(mergeContent(snap.exists() ? snap.data() : null).ceremonyStart);
      showDeadline(currentDeadline);
    }, onErr),
  ];
}

function stopListening() {
  stopDetails();
  unsubs.forEach((u) => u());
  unsubs = [];
  invites = new Map();
  rsvps = new Map();
}

function guests() {
  return [...invites].map(([code, inv]) => ({ code, ...inv, rsvp: rsvps.get(code) || null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const status = (g) => (!g.rsvp ? 'pending' : g.rsvp.attending ? 'yes' : 'no');

// ---------- Render ----------
function render() {
  const all = guests();
  const yes = all.filter((g) => status(g) === 'yes');
  $('st-invites').textContent = all.length;
  $('st-resp').textContent = all.filter((g) => g.rsvp).length;
  $('st-seats').textContent = yes.reduce((n, g) => n + (g.rsvp.seats || 0), 0);
  $('st-seats-of').textContent = `seats confirmed of ${all.reduce((n, g) => n + g.maxSeats, 0)} reserved`;
  $('st-no').textContent = all.filter((g) => status(g) === 'no').length;
  $('st-pending').textContent = all.filter((g) => status(g) === 'pending').length;
  $('st-unseated').textContent = yes.filter((g) => !g.table).length;

  const q = $('q').value.trim().toLowerCase();
  const f = $('filt').value;
  const rows = all.filter((g) => {
    const s = status(g);
    if (f === 'unseated' ? !(s === 'yes' && !g.table) : f !== 'all' && s !== f) return false;
    if (!q) return true;
    return [g.name, g.code, g.rsvp?.phone, g.table].some((v) => String(v || '').toLowerCase().includes(q));
  });

  $('count-line').textContent = rows.length === all.length
    ? `${all.length} invitations`
    : `Showing ${rows.length} of ${all.length} invitations`;

  const tb = $('rows');
  if (!all.length) {
    tb.innerHTML = '<tr><td colspan="7" class="muted empty-cell">No invitations yet. Add one, or import a CSV of your guest list.</td></tr>';
    return;
  }
  if (!rows.length) {
    tb.innerHTML = '<tr><td colspan="7" class="muted empty-cell">No guests match. Clear the search or change the filter.</td></tr>';
    return;
  }

  // Keep focus on a table input while live updates re-render.
  const active = document.activeElement?.dataset?.table;

  tb.innerHTML = rows.map((g) => {
    const s = status(g);
    const seats = s === 'yes' ? `${g.rsvp.seats} of ${g.maxSeats}` : s === 'no' ? '–' : `${g.maxSeats} reserved`;
    const tableCell = s === 'no'
      ? '–'
      : `<input class="table-in" data-table="${g.code}" value="${esc(g.table)}" maxlength="20" placeholder="None" aria-label="Table for ${esc(g.name)}">`;
    return `<tr>
      <td class="first">${esc(g.name)}<span class="code">${g.code}</span></td>
      <td data-label="Reply"><span class="tag ${s}">${replyLabel(g)}</span></td>
      <td data-label="Seats">${seats}</td>
      <td data-label="Table">${tableCell}</td>
      <td data-label="Mobile">${esc(g.rsvp?.phone || '–')}</td>
      <td data-label="Message" class="msg">${esc(g.rsvp?.message || '')}</td>
      <td class="acts-cell"><div class="acts">
        <button class="linkbtn small" data-copy="${g.code}">Copy link</button>
        <button class="linkbtn small" data-edit="${g.code}">Edit</button>
        <button class="linkbtn small danger" data-del="${g.code}">Delete</button>
      </div></td>
    </tr>`;
  }).join('');

  if (active) tb.querySelector(`[data-table="${active}"]`)?.focus();
}

$('q').addEventListener('input', render);
$('filt').addEventListener('change', render);

// Row actions
$('rows').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.copy) {
    const ok = await copyText(inviteLink(slug, b.dataset.copy));
    toast(ok ? 'Link copied. Paste it into Messenger or Viber.' : 'Copy failed. The link is ' + inviteLink(slug, b.dataset.copy));
  } else if (b.dataset.edit) openInvite(b.dataset.edit);
  else if (b.dataset.del) deleteInvite(b.dataset.del);
});

// Table assignment saves when the field loses focus or Enter is pressed.
$('rows').addEventListener('change', async (e) => {
  const code = e.target.dataset.table;
  if (!code) return;
  const table = e.target.value.trim().slice(0, 20);
  if (table === (invites.get(code)?.table || '')) return;
  try {
    await updateDoc(sdoc('invites', code), { table });
    toast(table ? `Table ${table} assigned` : 'Table removed');
  } catch (ex) {
    toast(friendlyError(ex));
  }
});
$('rows').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset.table) e.target.blur();
});

async function deleteInvite(code) {
  const g = invites.get(code);
  if (!g) return;
  const extra = rsvps.has(code) ? ' Their reply will be deleted too.' : '';
  if (!confirm(`Delete the invitation for ${g.name}?${extra} Their link will stop working.`)) return;
  try {
    const batch = writeBatch(db);
    batch.delete(sdoc('invites', code));
    batch.delete(sdoc('rsvps', code));
    await batch.commit();
    toast(`Deleted ${g.name}`);
  } catch (ex) {
    toast(friendlyError(ex));
  }
}

// ---------- Add / edit dialog ----------
const inviteDlg = $('inviteDlg');
for (const btn of document.querySelectorAll('[data-close]')) {
  btn.addEventListener('click', () => btn.closest('dialog').close());
}

$('addBtn').addEventListener('click', () => openInvite(null));

function openInvite(code) {
  editing = code;
  const inv = code ? invites.get(code) : null;
  const r = code ? rsvps.get(code) : null;
  $('inviteDlgTitle').textContent = code ? 'Edit invitation' : 'Add invitation';
  $('inv-code-line').hidden = !code;
  $('inv-code-line').textContent = code ? `Code ${code}` : '';
  $('inv-name').value = inv?.name || '';
  $('inv-seats').value = inv?.maxSeats || 1;
  $('inv-table').value = inv?.table || '';
  $('inv-reply-set').hidden = !code;
  $('inv-reply').value = !r ? 'pending' : r.attending ? 'yes' : 'no';
  $('inv-rseats').value = r?.attending ? r.seats : inv?.maxSeats || 1;
  $('inv-phone').value = r?.phone || '';
  $('inv-msg').value = r?.message || '';
  $('inv-err').textContent = '';
  syncReplyFields();
  inviteDlg.showModal();
  $('inv-name').focus();
}

function syncReplyFields() {
  const v = $('inv-reply').value;
  $('inv-reply-fields').hidden = v === 'pending';
  $('inv-msg').closest('label').hidden = v === 'pending';
  $('inv-rseats').closest('label').hidden = v !== 'yes';
}
$('inv-reply').addEventListener('change', syncReplyFields);

async function uniqueCode() {
  for (let i = 0; i < 5; i++) {
    const code = generateCode();
    if (!invites.has(code) && !(await getDoc(sdoc('invites', code))).exists()) return code;
  }
  throw new Error('Could not create a unique code. Try again.');
}

$('inviteForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('inv-err');
  const name = $('inv-name').value.trim().replace(/\s+/g, ' ');
  const maxSeats = Number($('inv-seats').value);
  const table = $('inv-table').value.trim();
  if (!name) return void (err.textContent = 'Enter the name on the invitation.');
  if (!Number.isInteger(maxSeats) || maxSeats < 1 || maxSeats > 20) {
    return void (err.textContent = 'Seats reserved must be a whole number from 1 to 20.');
  }

  // Reply recorded by the couple (edit only)
  let reply;
  if (editing) {
    const v = $('inv-reply').value;
    const phone = $('inv-phone').value.trim();
    if (phone && !/^[0-9+() -]{1,20}$/.test(phone)) return void (err.textContent = 'Mobile can only have digits, spaces, +, and brackets.');
    if (v === 'yes') {
      const seats = Number($('inv-rseats').value);
      if (!Number.isInteger(seats) || seats < 1 || seats > maxSeats) {
        return void (err.textContent = `Seats attending must be from 1 to ${maxSeats}.`);
      }
      reply = { attending: true, seats, phone, message: $('inv-msg').value.trim() };
    } else if (v === 'no') {
      reply = { attending: false, seats: 0, phone, message: $('inv-msg').value.trim() };
    } else reply = null;
  }

  err.textContent = '';
  $('inv-save').disabled = true;
  try {
    if (!editing) {
      const code = await uniqueCode();
      await setDoc(sdoc('invites', code), { name, maxSeats, table, createdAt: serverTimestamp() });
      inviteDlg.close();
      const ok = await copyText(inviteLink(slug, code));
      toast(ok ? `Added ${name}. Their link is copied.` : `Added ${name}.`);
    } else {
      const code = editing;
      const prev = rsvps.get(code);
      const writeReply = reply && replyChanged(prev, reply);
      // Don't leave a reply with more seats than the invitation allows.
      if (prev?.attending && prev.seats > maxSeats && reply?.attending && !writeReply) {
        throw new Error(`Their reply has ${seatsText(prev.seats)}. Lower the seats attending too, or keep at least ${prev.seats} seats reserved.`);
      }
      const batch = writeBatch(db);
      batch.update(sdoc('invites', code), { name, maxSeats, table });
      if (writeReply) batch.set(sdoc('rsvps', code), { ...reply, submittedAt: serverTimestamp() });
      if (!reply && prev) batch.delete(sdoc('rsvps', code));
      await batch.commit();
      inviteDlg.close();
      toast(`Saved ${name}`);
    }
  } catch (ex) {
    err.textContent = friendlyError(ex);
  } finally {
    $('inv-save').disabled = false;
  }
});

function replyChanged(prev, r) {
  return !prev || prev.attending !== r.attending || prev.seats !== r.seats || prev.phone !== r.phone || prev.message !== r.message;
}

// ---------- CSV import ----------
const importDlg = $('importDlg');
let parsed = [];

$('importBtn').addEventListener('click', () => {
  $('csv-file').value = '';
  $('csv-text').value = '';
  $('csv-err').textContent = '';
  parsed = [];
  previewCsv();
  importDlg.showModal();
});

$('csv-file').addEventListener('change', async () => {
  const file = $('csv-file').files[0];
  if (!file) return;
  if (file.size > 1_000_000) return void ($('csv-err').textContent = 'That file is too large. Use a CSV under 1 MB.');
  $('csv-text').value = await file.text();
  previewCsv();
});
$('csv-text').addEventListener('input', previewCsv);

function previewCsv() {
  const text = $('csv-text').value;
  parsed = text.trim() ? parseInviteCsv(text, [...invites.values()].map((i) => i.name)) : [];
  const ok = parsed.filter((r) => r.status === 'ok').length;
  const bad = parsed.filter((r) => r.status === 'bad').length;
  const skip = parsed.filter((r) => r.status === 'skip').length;
  $('csv-go').disabled = ok === 0;
  $('csv-go').textContent = ok ? `Import ${ok} ${ok === 1 ? 'invitation' : 'invitations'}` : 'Import';
  if (!parsed.length) return void ($('csv-preview').innerHTML = '');

  const summary = [`${ok} ready`, bad && `${bad} with problems (won't be imported)`, skip && `${skip} skipped`]
    .filter(Boolean).join(', ');
  $('csv-preview').innerHTML = `<p class="small" style="margin:0 0 8px">${summary}</p>
    <table><thead><tr><th>Row</th><th>Name</th><th>Seats</th><th></th></tr></thead><tbody>
    ${parsed.map((r) => `<tr class="${r.status}"><td>${r.line}</td><td>${esc(r.name)}</td><td>${esc(r.maxSeats)}</td><td>${esc(r.reason)}</td></tr>`).join('')}
    </tbody></table>`;
}

$('csv-go').addEventListener('click', async () => {
  const rows = parsed.filter((r) => r.status === 'ok');
  if (!rows.length) return;
  $('csv-go').disabled = true;
  $('csv-err').textContent = '';
  try {
    const used = new Set(invites.keys());
    // Firestore batches hold up to 500 writes.
    for (let i = 0; i < rows.length; i += 400) {
      const batch = writeBatch(db);
      for (const r of rows.slice(i, i + 400)) {
        let code;
        do code = generateCode(); while (used.has(code));
        used.add(code);
        batch.set(sdoc('invites', code), { name: r.name, maxSeats: r.maxSeats, table: '', createdAt: serverTimestamp() });
      }
      await batch.commit();
    }
    importDlg.close();
    toast(`Imported ${rows.length} ${rows.length === 1 ? 'invitation' : 'invitations'}`);
  } catch (ex) {
    $('csv-err').textContent = friendlyError(ex);
    $('csv-go').disabled = false;
  }
});

// ---------- Excel export ----------
$('exportBtn').addEventListener('click', async () => {
  const all = guests();
  if (!all.length) return toast('No guests to export yet.');
  $('exportBtn').disabled = true;
  try {
    const prefix = `${site.couple.first}-${site.couple.second}-guests`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    await exportXlsx(all, prefix);
    toast('Excel file downloaded');
  } catch (ex) {
    toast(friendlyError(ex));
  } finally {
    $('exportBtn').disabled = false;
  }
});

// ---------- RSVP deadline ----------
let currentDeadline = null;
let weddingStart = new Date(content.ceremonyStart);

const manila = (d) => d.toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }).slice(0, 16).replace(' ', 'T');

function showDeadline(d) {
  if (!d) return void ($('deadline-label').textContent = 'not set');
  $('deadline-label').textContent = d.toLocaleString('en-PH', {
    timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
  }) + (d >= weddingStart ? ' (after the wedding, please change it)' : d < new Date() ? ' (closed)' : '');
  if (document.activeElement !== $('deadline-input')) $('deadline-input').value = manila(d);
}

// The rules need config/site to accept RSVPs. Create it from content.js the first time.
// The wedding details themselves live in config/content (Wedding details tab).
async function ensureConfig() {
  try {
    const ref = sdoc('config', 'site');
    if ((await getDoc(ref)).exists()) return;
    await setDoc(ref, { deadline: Timestamp.fromDate(new Date(content.rsvpDeadline)) });
  } catch (ex) {
    toast(friendlyError(ex));
  }
}

$('deadlineForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('deadline-input').value;
  if (!v) return toast('Choose a date and time.');
  const d = new Date(`${v}:00+08:00`);
  if (d >= weddingStart) return toast(`The deadline has to be before the wedding on ${fullDate(weddingStart)}.`);
  try {
    await updateDoc(sdoc('config', 'site'), { deadline: Timestamp.fromDate(d) });
    toast('Deadline saved');
  } catch (ex) {
    toast(friendlyError(ex));
  }
});

// ---------- Site look ----------
let savedLook = DEFAULT_LOOK;

$('look-options').insertAdjacentHTML('beforeend', LOOKS.map((l) => `
  <label class="look">
    <input type="radio" name="look" value="${l.id}">
    <b>${esc(l.name)}<span class="now" data-now="${l.id}" hidden>In use</span></b>
    <small>${esc(l.desc)}</small>
    <span class="look-sw">${l.swatches.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
  </label>`).join(''));

// The dashboard follows the site's saved look. Remembered in this browser so the next visit
// doesn't flash the default first (the inline script in admin/index.html reads it).
function useLook(id) {
  const look = isLook(id) ? id : DEFAULT_LOOK;
  applyLook(look);
  try { localStorage.setItem(siteKey(slug, 'site-look'), look); } catch { /* ignore */ }
}

function showLook(id) {
  savedLook = isLook(id) ? id : DEFAULT_LOOK;
  useLook(savedLook);
  $('look-label').textContent = LOOKS.find((l) => l.id === savedLook).name;
  for (const el of document.querySelectorAll('[data-now]')) el.hidden = el.dataset.now !== savedLook;
  // Don't undo a choice the couple is in the middle of making.
  if (!document.querySelector('input[name=look]:checked') || !$('lookForm').contains(document.activeElement)) {
    document.querySelector(`input[name=look][value="${savedLook}"]`).checked = true;
  }
}

const chosenLook = () => document.querySelector('input[name=look]:checked')?.value || savedLook;

// Opens the guest site in the chosen look without saving it.
$('lookPreview').addEventListener('click', () => {
  window.open(`/${slug}?look=${chosenLook()}&intro`, '_blank', 'noopener');
});

$('lookForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = chosenLook();
  if (id === savedLook) return toast('That look is already in use.');
  $('lookSave').disabled = true;
  try {
    await updateDoc(sdoc('config', 'site'), { theme: id });
    toast(`The site now uses ${LOOKS.find((l) => l.id === id).name}. The shared-link image updates after the next deploy.`);
  } catch (ex) {
    toast(friendlyError(ex));
  } finally {
    $('lookSave').disabled = false;
  }
});
