// Superadmin "Download backup": every site (details, look, deadline, guests, replies, who manages
// it), the home page setting, and superadmins added by email, as one JSON file. The free Firebase
// plan has no restore, so keep these somewhere safe, especially close to a wedding.
// Dates are written as { "__time": "<ISO date>" } so a restore can turn them back into timestamps.
import { Timestamp, collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { app } from './firebase.js';

function encode(v) {
  if (v instanceof Timestamp) return { __time: v.toDate().toISOString() };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
  return v;
}

const data = (snap) => (snap.exists() ? encode(snap.data()) : null);
const byId = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, encode(d.data())]));

async function backupSite(db, slug) {
  const [site, siteConfig, content, invites, rsvps, photos] = await Promise.all([
    getDoc(doc(db, 'sites', slug)),
    getDoc(doc(db, 'sites', slug, 'config', 'site')),
    getDoc(doc(db, 'sites', slug, 'config', 'content')),
    getDocs(collection(db, 'sites', slug, 'invites')),
    getDocs(collection(db, 'sites', slug, 'rsvps')),
    getDocs(collection(db, 'sites', slug, 'photos')),
  ]);
  return {
    site: data(site), config: { site: data(siteConfig), content: data(content) },
    invites: byId(invites), rsvps: byId(rsvps), photos: byId(photos),
  };
}

export async function downloadBackup({ db, getSites, setStatus }) {
  const slugs = getSites().map((s) => s.slug);
  const sites = {};
  for (let i = 0; i < slugs.length; i++) {
    setStatus(`Backing up ${i + 1} of ${slugs.length} sites…`);
    sites[slugs[i]] = await backupSite(db, slugs[i]);
  }
  const [platform, supers] = await Promise.all([
    getDoc(doc(db, 'platform', 'settings')),
    getDocs(collection(db, 'superadminEmails')).catch(() => null),
  ]);
  const backup = {
    format: 'wedding-sites-backup',
    version: 1,
    project: app.options.projectId,
    exportedAt: new Date().toISOString(),
    platform: data(platform),
    superadminEmails: supers ? byId(supers) : {},
    sites,
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Manila' });
  const a = Object.assign(document.createElement('a'), { href: url, download: `wedding-sites-backup-${day}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  const guests = Object.values(sites).reduce((n, s) => n + Object.keys(s.invites).length, 0);
  const replies = Object.values(sites).reduce((n, s) => n + Object.keys(s.rsvps).length, 0);
  return { sites: slugs.length, guests, replies };
}
