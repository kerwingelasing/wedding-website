// Superadmin Accounts tab: superadmins (by email) and the couple accounts on each site.
// Firebase only lets the website see the emails given access here, not every account that has
// ever signed in (that needs the Admin SDK on a server).
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import {
  arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, updateDoc,
} from 'firebase/firestore';
import { app, useEmulators } from './firebase.js';
import { escapeHtml as esc } from './codes.js';
import { SUPERADMIN_EMAILS, isEmail, normalizeEmail } from './sites.js';

const $ = (id) => document.getElementById(id);
let ctx; // { db, toast, friendlyError, getSites, onSitesChanged, me }
let byEmail = []; // superadmins added on this page: [{ email, addedBy }]
let byConsole = []; // superadmins/{uid} docs made in the console: [{ uid, email }]

export function initAccounts(opts) {
  ctx = opts;
  $('saForm').addEventListener('submit', addSuper);
  $('caForm').addEventListener('submit', addCouple);
  $('sa-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-remove-super]');
    if (b) removeSuper(b.dataset.removeSuper, b.dataset.kind);
  });
  $('ca-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-unassign]');
    if (b) unassign(b.dataset.unassign, b.dataset.slug);
  });
}

export async function loadAccounts() {
  const { db } = ctx;
  const [emails, consoleDocs] = await Promise.all([
    getDocs(collection(db, 'superadminEmails')).catch(() => null),
    getDocs(collection(db, 'superadmins')).catch(() => null),
  ]);
  byEmail = emails ? emails.docs.map((d) => ({ email: d.id, addedBy: d.data().addedBy || '' })) : [];
  byConsole = consoleDocs ? consoleDocs.docs.map((d) => ({ uid: d.id, email: normalizeEmail(d.data().email) })) : [];
  render();
}

const myEmail = () => normalizeEmail(ctx.me().email);

export function render() {
  const me = myEmail();
  const you = (e) => (e === me ? ' <span class="acct-meta">(you)</span>' : '');

  const supers = [
    ...SUPERADMIN_EMAILS.map((email) => `<li><span class="acct-email">${esc(email)}${you(email)}</span><span class="tag-owner">Owner</span></li>`),
    ...byEmail.map((a) => `<li><span class="acct-email">${esc(a.email)}${you(a.email)}</span>
      ${a.addedBy ? `<span class="acct-meta">added by ${esc(a.addedBy)}</span>` : ''}
      <button class="linkbtn small danger" type="button" data-remove-super="${esc(a.email)}" data-kind="email">Remove</button></li>`),
    ...byConsole.map((a) => `<li><span class="acct-email">${esc(a.email || `Account ${a.uid.slice(0, 8)}…`)}${you(a.email)}</span>
      <span class="acct-meta">added in the Firebase console</span>
      <button class="linkbtn small danger" type="button" data-remove-super="${esc(a.uid)}" data-kind="console">Remove</button></li>`),
  ];
  $('sa-list').innerHTML = supers.join('');

  // Couple accounts: every email named on a site, with the sites it manages.
  const sites = ctx.getSites();
  const map = new Map();
  for (const s of sites) for (const e of s.adminEmails) map.set(e, [...(map.get(e) || []), s]);
  $('ca-list').innerHTML = map.size
    ? [...map].sort(([a], [b]) => a.localeCompare(b)).map(([email, list]) => `<li>
        <span class="acct-email">${esc(email)}</span>
        <span class="acct-meta">${list.length} ${list.length === 1 ? 'site' : 'sites'}</span>
        <span class="chips">${list.map((s) => `<span class="chip">${esc(s.name)}
          <button type="button" data-unassign="${esc(email)}" data-slug="${s.slug}" aria-label="Remove ${esc(email)} from ${esc(s.name)}">×</button></span>`).join('')}</span>
      </li>`).join('')
    : '<li class="muted small">No couple accounts yet. Add one below, or when you create a site.</li>';

  const keep = $('ca-site').value;
  $('ca-site').innerHTML = [...sites].sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => `<option value="${s.slug}">${esc(s.name)} (/${s.slug})</option>`).join('');
  if (sites.some((s) => s.slug === keep)) $('ca-site').value = keep;
  $('ca-save').disabled = !sites.length;
}

// ---------- Superadmins ----------
async function addSuper(e) {
  e.preventDefault();
  const email = normalizeEmail($('sa-email').value);
  const err = $('sa-err');
  err.textContent = '';
  if (!isEmail(email)) return void (err.textContent = 'Enter their email address.');
  if (SUPERADMIN_EMAILS.includes(email) || byEmail.some((a) => a.email === email)) {
    return void (err.textContent = `${email} is already a superadmin.`);
  }
  $('sa-save').disabled = true;
  try {
    await setDoc(doc(ctx.db, 'superadminEmails', email), { addedBy: myEmail(), createdAt: serverTimestamp() });
    byEmail.push({ email, addedBy: myEmail() });
    render();
    $('sa-email').value = '';
    ctx.toast(`${email} is now a superadmin. They sign in at /admin with that Google account.`);
  } catch (ex) {
    err.textContent = ctx.friendlyError(ex);
  } finally {
    $('sa-save').disabled = false;
  }
}

async function removeSuper(id, kind) {
  const label = kind === 'email' ? id : byConsole.find((a) => a.uid === id)?.email || 'this account';
  const self = kind === 'email' ? id === myEmail() : id === ctx.me().uid;
  if (!confirm(self
    ? 'Remove yourself as a superadmin? You lose access to this page as soon as you leave it.'
    : `Remove ${label} as a superadmin? They'll no longer see the wedding sites.`)) return;
  try {
    await deleteDoc(doc(ctx.db, kind === 'email' ? 'superadminEmails' : 'superadmins', id));
    if (kind === 'email') byEmail = byEmail.filter((a) => a.email !== id);
    else byConsole = byConsole.filter((a) => a.uid !== id);
    render();
    ctx.toast(`Removed ${label}`);
  } catch (ex) {
    ctx.toast(ctx.friendlyError(ex));
  }
}

// ---------- Couple accounts ----------
// Making an email and password login signs the new user in, so it's done on a second, throwaway
// Firebase app: the superadmin stays signed in on this page.
async function createLogin(email, password) {
  const second = initializeApp(app.options, `account-maker-${Date.now()}`);
  try {
    const auth = getAuth(second);
    if (useEmulators) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      await signOut(auth);
      return 'created';
    } catch (ex) {
      if (ex.code === 'auth/email-already-in-use') return 'exists';
      if (ex.code === 'auth/weak-password') throw new Error('Choose a longer password: at least 8 characters.');
      if (ex.code === 'auth/operation-not-allowed') throw new Error('Email and password sign-in is turned off for this project.');
      throw ex;
    }
  } finally {
    deleteApp(second).catch(() => {});
  }
}

async function addCouple(e) {
  e.preventDefault();
  const email = normalizeEmail($('ca-email').value);
  const slug = $('ca-site').value;
  const password = $('ca-pass').value;
  const err = $('ca-err');
  err.textContent = '';
  const site = ctx.getSites().find((s) => s.slug === slug);
  if (!isEmail(email)) return void (err.textContent = 'Enter their email address.');
  if (!site) return void (err.textContent = 'Choose their site.');
  if (password && password.length < 8) return void (err.textContent = 'Use a password of at least 8 characters, or leave it blank.');
  const already = site.adminEmails.includes(email);
  if (already && !password) return void (err.textContent = `${email} already manages ${site.name}.`);
  if (!already && site.adminEmails.length >= 10) return void (err.textContent = `${site.name} already has 10 accounts. Remove one first.`);

  $('ca-save').disabled = true;
  try {
    const login = password ? await createLogin(email, password) : null;
    if (!already) {
      await updateDoc(doc(ctx.db, 'sites', slug), { adminEmails: arrayUnion(email) });
      site.adminEmails = [...site.adminEmails, email];
      ctx.onSitesChanged();
    }
    $('caForm').reset();
    $('ca-site').value = slug;
    render();
    ctx.toast(login === 'created'
      ? `Added ${email} to ${site.name} with the password you set. Share it with them privately.`
      : login === 'exists'
        ? `Added ${email} to ${site.name}. They already had a login, so their password wasn't changed.`
        : `Added ${email} to ${site.name}. They sign in at /admin with Google.`);
  } catch (ex) {
    err.textContent = ctx.friendlyError(ex);
  } finally {
    $('ca-save').disabled = false;
  }
}

async function unassign(email, slug) {
  const site = ctx.getSites().find((s) => s.slug === slug);
  if (!site || !confirm(`Remove ${email} from ${site.name}? They'll no longer be able to manage it.`)) return;
  try {
    await updateDoc(doc(ctx.db, 'sites', slug), { adminEmails: arrayRemove(email) });
    site.adminEmails = site.adminEmails.filter((x) => x !== email);
    ctx.onSitesChanged();
    render();
    ctx.toast(`Removed ${email} from ${site.name}`);
  } catch (ex) {
    ctx.toast(ctx.friendlyError(ex));
  }
}
