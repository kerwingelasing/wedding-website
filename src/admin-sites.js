// The /admin site picker. Couples with more than one site choose one here; the superadmin also
// creates sites, names each couple's admins, picks the home site, and moves the original
// single-couple data into a site.
import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import { content as defaults } from './content.js';
import { CODE_PATTERN, escapeHtml as esc } from './codes.js';
import { deleteObject, listAll, ref } from 'firebase/storage';
import { siteStorage } from './storage.js';
import { initOverview, loadOverview } from './admin-overview.js';
import { initRestore } from './admin-restore.js';
import { initAccounts, loadAccounts, render as renderAccounts } from './admin-accounts.js';
import { isEmail, isSlug, normalizeEmail, slugify } from './sites.js';

const $ = (id) => document.getElementById(id);

let db, toast, friendlyError, me;
let sites = []; // [{ slug, name, adminEmails }]
let settings = { homeSite: '', sites: [] };
let editing = null;

// Superadmin tabs: Dashboard, Sites, Accounts (the last tab is remembered in the address, #accounts).
const STABS = ['overview', 'sites', 'accounts'];
let isSuperView = false;
let overviewStale = true;

function showSuperTab(name, { focus = false } = {}) {
  for (const t of STABS) {
    const on = t === name;
    $(`stab-${t}`).hidden = !on;
    $(`stabbtn-${t}`).setAttribute('aria-selected', String(on));
    $(`stabbtn-${t}`).tabIndex = on ? 0 : -1;
  }
  if (focus) $(`stabbtn-${name}`).focus();
  history.replaceState(null, '', name === 'overview' ? location.pathname : `#${name}`);
  if (name === 'overview' && overviewStale) {
    overviewStale = false;
    loadOverview(true);
  }
}

// Sites were added, edited, or removed: refresh the lists that show them.
function sitesChanged() {
  render();
  if (isSuperView) {
    renderAccounts();
    overviewStale = true;
    if (!$('stab-overview').hidden) showSuperTab('overview');
  }
}

export function initSites(opts) {
  ({ db, toast, friendlyError } = opts);
  initOverview({ db, toast, friendlyError, getSites: () => sites, getHomeSite: () => settings.homeSite });
  initRestore({
    db, toast, friendlyError, getSites: () => sites, getSettings: () => settings,
    onRestored: (list) => {
      for (const r of list) {
        const s = sites.find((x) => x.slug === r.slug);
        const next = { slug: r.slug, name: r.name, adminEmails: r.adminEmails || s?.adminEmails || [] };
        if (s) Object.assign(s, next);
        else sites.push(next);
      }
      sitesChanged();
    },
  });
  initAccounts({ db, toast, friendlyError, getSites: () => sites, onSitesChanged: () => sitesChanged(), me: () => me });
  for (const t of STABS) $(`stabbtn-${t}`).addEventListener('click', () => showSuperTab(t));
  $('super-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = STABS.findIndex((t) => $(`stabbtn-${t}`).getAttribute('aria-selected') === 'true');
    showSuperTab(STABS[(i + (e.key === 'ArrowRight' ? 1 : STABS.length - 1)) % STABS.length], { focus: true });
  });
  const origin = `${location.host}/`;
  $('ns-origin').textContent = origin;
  $('home-origin').textContent = location.host;

  // Suggest the address from the couple's names until it's typed by hand.
  let slugTouched = false;
  $('ns-slug').addEventListener('input', () => (slugTouched = true));
  $('ns-name').addEventListener('input', () => {
    if (!slugTouched) $('ns-slug').value = slugify($('ns-name').value);
  });
  $('newSiteForm').addEventListener('submit', createSite);
  $('homeForm').addEventListener('submit', saveHome);
  $('legacyForm').addEventListener('submit', moveLegacy);
  $('lg-delete').addEventListener('click', deleteLegacy);
  $('site-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-site]');
    if (b) openSite(b.dataset.editSite);
  });
  $('siteForm').addEventListener('submit', saveSite);
  $('sd-delete').addEventListener('click', deleteSite);
}

// "Juan & Maria" -> ['Juan', 'Maria']
function splitNames(name) {
  const parts = name.split(/\s+(?:&|and|\+)\s+|\s*&\s*/i).map((p) => p.trim()).filter(Boolean);
  return [parts[0] || name, parts[1] || ''];
}

function parseEmails(text) {
  const list = [...new Set(String(text).split(/[\s,;]+/).map(normalizeEmail).filter(Boolean))];
  const bad = list.find((e) => !isEmail(e));
  if (bad) throw new Error(`${bad} doesn't look like an email address.`);
  if (list.length > 10) throw new Error('Add up to 10 emails per site.');
  return list;
}

export async function showSites({ user, isSuper, list, message = '' }) {
  me = user;
  sites = list;
  $('sites-title').textContent = isSuper ? 'Wedding sites' : 'Your wedding sites';
  document.title = 'Wedding sites · dashboard';
  // Plain neutral colors here, not a couple's look.
  document.documentElement.dataset.admin = 'plain';
  $('sites-msg').hidden = !message;
  $('sites-msg').textContent = message;
  $('super-tools').hidden = !isSuper;
  $('super-tabs').hidden = !isSuper;
  isSuperView = isSuper;
  if (isSuper) {
    try {
      const snap = await getDoc(doc(db, 'platform', 'settings'));
      settings = { homeSite: '', sites: [], ...(snap.exists() ? snap.data() : {}) };
    } catch { /* keep the defaults */ }
    checkLegacy();
    loadAccounts();
  }
  render(isSuper);
  if (isSuper) {
    const tab = location.hash.slice(1);
    showSuperTab(STABS.includes(tab) ? tab : 'overview');
  } else {
    // A couple with several sites: just the list.
    for (const t of STABS) $(`stab-${t}`).hidden = t !== 'sites';
  }
}

function render(isSuper = !$('super-tools').hidden) {
  sites.sort((a, b) => a.name.localeCompare(b.name));
  $('sites-empty').hidden = sites.length > 0;
  $('site-list').innerHTML = sites.map((s) => `<li>
      <a class="site-name" href="/admin/${s.slug}">${esc(s.name)}</a>
      <span class="site-addr">${esc(location.host)}/${s.slug}${settings.homeSite === s.slug && isSuper ? ' · home page' : ''}${
        isSuper && !s.adminEmails.length ? ' · no couple added yet' : ''}</span>
      <span class="site-acts">
        <a class="linkbtn small" href="/admin/${s.slug}">Dashboard</a>
        <a class="linkbtn small" href="/${s.slug}" target="_blank" rel="noopener">View site</a>
        ${isSuper ? `<button class="linkbtn small" type="button" data-edit-site="${s.slug}">Edit</button>` : ''}
      </span>
    </li>`).join('');

  if (isSuper) {
    $('home-site').innerHTML = `<option value="">A plain page (no wedding)</option>${
      sites.map((s) => `<option value="${s.slug}">${esc(s.name)} (/${s.slug})</option>`).join('')}`;
    $('home-site').value = sites.some((s) => s.slug === settings.homeSite) ? settings.homeSite : '';
  }
}

async function slugTaken(slug) {
  return sites.some((s) => s.slug === slug) || (await getDoc(doc(db, 'sites', slug))).exists();
}

function slugProblem(slug) {
  if (!slug) return 'Choose a web address.';
  if (!isSlug(slug)) return 'Use 3 to 40 lowercase letters, numbers, and single hyphens, like juan-and-maria.';
  return '';
}

// A new site starts from the sample details with the couple's names filled in.
function startingContent(name) {
  const [first, second] = splitNames(name);
  const { rsvpDeadline, ...details } = defaults;
  const sec = second || first;
  return {
    ...details,
    couple: { first: first.slice(0, 60), second: sec.slice(0, 60), monogram: `${first[0]} & ${sec[0]}`.toUpperCase() },
    updatedAt: serverTimestamp(),
  };
}

const settingsWrite = (over) => ({ homeSite: settings.homeSite || '', sites: settings.sites || [], ...over });

async function createSite(e) {
  e.preventDefault();
  const err = $('ns-err');
  const name = $('ns-name').value.trim().replace(/\s+/g, ' ');
  const slug = $('ns-slug').value.trim().toLowerCase();
  err.textContent = '';
  try {
    if (!name) throw new Error("Enter the couple's names.");
    const bad = slugProblem(slug);
    if (bad) throw new Error(bad);
    const adminEmails = parseEmails($('ns-emails').value);
    $('ns-save').disabled = true;
    if (await slugTaken(slug)) throw new Error(`${location.host}/${slug} is already taken. Choose another address.`);

    const batch = writeBatch(db);
    batch.set(doc(db, 'sites', slug), { name, adminEmails, createdAt: serverTimestamp() });
    batch.set(doc(db, 'sites', slug, 'config', 'site'), { deadline: Timestamp.fromDate(new Date(defaults.rsvpDeadline)) });
    batch.set(doc(db, 'sites', slug, 'config', 'content'), startingContent(name));
    const next = settingsWrite({ sites: [...new Set([...(settings.sites || []), slug])] });
    batch.set(doc(db, 'platform', 'settings'), next);
    await batch.commit();

    settings = next;
    sites.push({ slug, name, adminEmails });
    sitesChanged();
    $('newSiteForm').reset();
    toast(`Created ${location.host}/${slug}. Open its dashboard to fill in the details.`);
  } catch (ex) {
    err.textContent = friendlyError(ex);
  } finally {
    $('ns-save').disabled = false;
  }
}

async function saveHome(e) {
  e.preventDefault();
  const homeSite = $('home-site').value;
  try {
    const next = settingsWrite({ homeSite });
    await setDoc(doc(db, 'platform', 'settings'), next);
    settings = next;
    sitesChanged();
    toast(homeSite ? `${location.host} now opens /${homeSite}` : `${location.host} now shows a plain page`);
  } catch (ex) {
    toast(friendlyError(ex));
  }
}

// ---------- Edit or delete a site ----------
function openSite(slug) {
  editing = sites.find((s) => s.slug === slug);
  if (!editing) return;
  $('sd-address').textContent = `${location.host}/${slug}`;
  $('sd-name').value = editing.name;
  $('sd-emails').value = editing.adminEmails.join('\n');
  $('sd-err').textContent = '';
  $('siteDlg').showModal();
}

async function saveSite(e) {
  e.preventDefault();
  const name = $('sd-name').value.trim().replace(/\s+/g, ' ');
  try {
    if (!name) throw new Error("Enter the couple's names.");
    const adminEmails = parseEmails($('sd-emails').value);
    $('sd-save').disabled = true;
    await updateDoc(doc(db, 'sites', editing.slug), { name, adminEmails });
    Object.assign(editing, { name, adminEmails });
    sitesChanged();
    $('siteDlg').close();
    toast(`Saved ${name}`);
  } catch (ex) {
    $('sd-err').textContent = friendlyError(ex);
  } finally {
    $('sd-save').disabled = false;
  }
}

async function deleteDocs(snap) {
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
    await batch.commit();
  }
}

async function deleteSite() {
  const { slug, name } = editing;
  const typed = prompt(`This deletes ${name}'s site, guest list, and every reply. It can't be undone.\n\nType ${slug} to confirm.`);
  if (typed === null) return;
  if (typed.trim().toLowerCase() !== slug) return void ($('sd-err').textContent = "The address didn't match, so nothing was deleted.");
  $('sd-delete').disabled = true;
  try {
    // Attire photos first: Storage checks the site doc to know who may delete them.
    const photos = await listAll(ref(siteStorage(), `sites/${slug}/attire`)).catch(() => ({ items: [] }));
    await Promise.all(photos.items.map((r) => deleteObject(r).catch(() => {})));
    await deleteDocs(await getDocs(collection(db, 'sites', slug, 'rsvps')));
    await deleteDocs(await getDocs(collection(db, 'sites', slug, 'invites')));
    const batch = writeBatch(db);
    batch.delete(doc(db, 'sites', slug, 'config', 'site'));
    batch.delete(doc(db, 'sites', slug, 'config', 'content'));
    batch.delete(doc(db, 'sites', slug));
    const next = settingsWrite({
      sites: (settings.sites || []).filter((s) => s !== slug),
      homeSite: settings.homeSite === slug ? '' : settings.homeSite,
    });
    batch.set(doc(db, 'platform', 'settings'), next);
    await batch.commit();
    settings = next;
    sites = sites.filter((s) => s.slug !== slug);
    sitesChanged();
    $('siteDlg').close();
    toast(`Deleted ${name}'s site`);
  } catch (ex) {
    $('sd-err').textContent = friendlyError(ex);
  } finally {
    $('sd-delete').disabled = false;
  }
}

// ---------- The original single-couple data ----------
let legacy = null; // { content, site, invites, rsvps, admins }

async function checkLegacy() {
  try {
    const [content, site, invites, rsvps, admins] = await Promise.all([
      getDoc(doc(db, 'config', 'content')), getDoc(doc(db, 'config', 'site')),
      getDocs(collection(db, 'invites')), getDocs(collection(db, 'rsvps')), getDocs(collection(db, 'admins')),
    ]);
    if (!content.exists() && !site.exists() && invites.empty) return void ($('legacy').hidden = true);
    legacy = { content, site, invites, rsvps, admins };
    const c = content.exists() ? content.data().couple : null;
    if (!$('lg-slug').value) $('lg-slug').value = c ? slugify(`${c.first} and ${c.second}`) : '';
    $('lg-status').textContent = `${invites.size} ${invites.size === 1 ? 'invitation' : 'invitations'} and ${rsvps.size} ${
      rsvps.size === 1 ? 'reply' : 'replies'} at the old location.`;
    // Offer to delete it only once it has somewhere to live.
    $('lg-delete').hidden = sites.length === 0;
    $('legacy').hidden = false;
  } catch {
    $('legacy').hidden = true;
  }
}

async function moveLegacy(e) {
  e.preventDefault();
  if (!legacy) return;
  const slug = $('lg-slug').value.trim().toLowerCase();
  const status = $('lg-status');
  try {
    const bad = slugProblem(slug);
    if (bad) throw new Error(bad);
    $('lg-go').disabled = true;

    const c = legacy.content.exists() ? legacy.content.data() : null;
    const name = c ? `${c.couple.first} & ${c.couple.second}` : 'Our wedding';
    const next = settingsWrite({ homeSite: slug, sites: [...new Set([...(settings.sites || []), slug])] });

    // A site already at that address (say, from a move that was interrupted): copy the guest
    // list into it, but leave its details alone.
    const existing = await getDoc(doc(db, 'sites', slug));
    if (existing.exists()) {
      if (!confirm(`${location.host}/${slug} already exists. Copy the original guest list and replies into it?`)) {
        status.textContent = 'Nothing was moved.';
        return;
      }
      await setDoc(doc(db, 'platform', 'settings'), next);
    } else {
      // The couple's admin accounts, as far as the old admins list knows their emails.
      const adminEmails = [...new Set(legacy.admins.docs.map((d) => normalizeEmail(d.data().email))
        .filter((m) => isEmail(m) && m !== normalizeEmail(me.email)))].slice(0, 10);
      status.textContent = 'Creating the site…';
      const batch = writeBatch(db);
      batch.set(doc(db, 'sites', slug), { name, adminEmails, createdAt: serverTimestamp() });
      const oldSite = legacy.site.exists() ? legacy.site.data() : {};
      batch.set(doc(db, 'sites', slug, 'config', 'site'), {
        ...oldSite, deadline: oldSite.deadline || Timestamp.fromDate(new Date(defaults.rsvpDeadline)),
      });
      batch.set(doc(db, 'sites', slug, 'config', 'content'), c ? { ...c, updatedAt: serverTimestamp() } : startingContent(name));
      batch.set(doc(db, 'platform', 'settings'), next);
      await batch.commit();
      sites.push({ slug, name, adminEmails });
    }
    settings = next;
    sitesChanged();

    // Codes the rules would refuse can't have come from the dashboard; leave them behind.
    const invites = legacy.invites.docs.filter((d) => CODE_PATTERN.test(d.id));
    const skipped = legacy.invites.size - invites.length;
    for (let i = 0; i < invites.length; i += 400) {
      status.textContent = `Copying invitations (${Math.min(i + 400, invites.length)} of ${invites.length})…`;
      const b = writeBatch(db);
      for (const d of invites.slice(i, i + 400)) b.set(doc(db, 'sites', slug, 'invites', d.id), d.data());
      await b.commit();
    }
    // Replies one at a time (a few in parallel): each is checked against its own invitation.
    const replies = legacy.rsvps.docs.filter((d) => invites.some((inv) => inv.id === d.id));
    for (let i = 0; i < replies.length; i += 10) {
      status.textContent = `Copying replies (${Math.min(i + 10, replies.length)} of ${replies.length})…`;
      await Promise.all(replies.slice(i, i + 10).map((d) => setDoc(doc(db, 'sites', slug, 'rsvps', d.id), d.data())));
    }

    status.textContent = `Moved to ${location.host}/${slug}: ${invites.length} ${invites.length === 1 ? 'invitation' : 'invitations'} and ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}. ` +
      (skipped ? `${skipped} with unusable codes were left behind. ` : '') +
      'The bare address now opens it. Check the new site, then delete the old copy.';
    $('lg-delete').hidden = false;
    toast(`Moved the original site to /${slug}`);
  } catch (ex) {
    status.textContent = friendlyError(ex);
  } finally {
    $('lg-go').disabled = false;
  }
}

async function deleteLegacy() {
  if (!legacy) return;
  if (!confirm('Delete the old copy of the guest list, replies, and wedding details? The moved site keeps its own copy. This can\'t be undone.')) return;
  $('lg-delete').disabled = true;
  try {
    await deleteDocs(legacy.rsvps);
    await deleteDocs(legacy.invites);
    await deleteDocs(legacy.admins);
    await Promise.all(['content', 'site'].map((id) => deleteDoc(doc(db, 'config', id))));
    legacy = null;
    $('legacy').hidden = true;
    toast('Deleted the old copy');
  } catch (ex) {
    toast(friendlyError(ex));
  } finally {
    $('lg-delete').disabled = false;
  }
}
