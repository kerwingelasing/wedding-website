// Superadmin Dashboard tab: totals across every wedding site and one row per couple.
// Uses count/sum aggregation queries, so it reads a handful of documents per site, not every guest.
import {
  collection, count, doc, getAggregateFromServer, getCountFromServer, getDoc, query, sum, where,
} from 'firebase/firestore';
import { mergeContent } from './content.js';
import { escapeHtml as esc } from './codes.js';
import { downloadBackup } from './admin-backup.js';

const $ = (id) => document.getElementById(id);
const DAY = 864e5;
let ctx; // { db, toast, friendlyError, getSites, getHomeSite }
let loading = null;

export function initOverview(opts) {
  ctx = opts;
  $('ov-refresh').addEventListener('click', () => loadOverview(true));
  $('ov-backup').addEventListener('click', backup);
}

async function backup() {
  const btn = $('ov-backup');
  btn.disabled = true;
  try {
    const n = await downloadBackup({ db: ctx.db, getSites: ctx.getSites, setStatus: (t) => ($('ov-status').textContent = t) });
    $('ov-status').textContent = '';
    ctx.toast(`Backup downloaded: ${n.sites} ${n.sites === 1 ? 'site' : 'sites'}, ${n.guests} invitations, ${n.replies} replies.`);
  } catch (ex) {
    $('ov-status').textContent = `Backup failed: ${ctx.friendlyError(ex)}`;
  } finally {
    btn.disabled = false;
  }
}

const shortDate = (d) => d.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });

async function siteRow(s) {
  const { db } = ctx;
  const base = ['sites', s.slug];
  try {
    const [content, site, invites, replies, yes] = await Promise.all([
      getDoc(doc(db, ...base, 'config', 'content')),
      getDoc(doc(db, ...base, 'config', 'site')),
      getAggregateFromServer(collection(db, ...base, 'invites'), { n: count(), reserved: sum('maxSeats') }),
      // Declined replies have 0 seats, so the sum over all replies is the seats attending.
      getAggregateFromServer(collection(db, ...base, 'rsvps'), { n: count(), seats: sum('seats') }),
      getCountFromServer(query(collection(db, ...base, 'rsvps'), where('attending', '==', true))),
    ]);
    const c = mergeContent(content.exists() ? content.data() : null);
    return {
      ...s,
      start: new Date(c.ceremonyStart),
      place: c.place,
      deadline: site.data()?.deadline?.toDate?.() || null,
      invites: invites.data().n,
      reserved: invites.data().reserved || 0,
      replies: replies.data().n,
      seats: replies.data().seats || 0,
      attending: yes.data().count,
    };
  } catch (ex) {
    return { ...s, error: ctx.friendlyError(ex) };
  }
}

export function loadOverview(force = false) {
  if (loading && !force) return loading;
  $('ov-status').textContent = 'Counting guests and replies…';
  $('ov-refresh').disabled = true;
  loading = Promise.all(ctx.getSites().map(siteRow))
    .then(render)
    .finally(() => { $('ov-refresh').disabled = false; });
  return loading;
}

function render(rows) {
  const now = Date.now();
  const ok = rows.filter((r) => !r.error);
  const total = (k) => ok.reduce((n, r) => n + r[k], 0);
  const emails = new Set(ctx.getSites().flatMap((s) => s.adminEmails));

  $('ov-sites').textContent = rows.length;
  $('ov-upcoming').textContent = ok.filter((r) => r.start.getTime() > now).length;
  $('ov-invites').textContent = total('invites');
  $('ov-replies').textContent = total('replies');
  $('ov-replies-of').textContent = `replies of ${total('invites')} invitations`;
  $('ov-seats').textContent = total('seats');
  $('ov-accounts').textContent = emails.size;

  const failed = rows.length - ok.length;
  $('ov-status').textContent = failed ? `Couldn't count ${failed} ${failed === 1 ? 'site' : 'sites'}. Try Refresh.` : '';

  if (!rows.length) {
    $('ov-rows').innerHTML = '<tr><td colspan="7" class="muted empty-cell">No wedding sites yet. Add one on the Sites tab.</td></tr>';
    return;
  }

  // Soonest wedding first; weddings already past go last, most recent first.
  const key = (r) => (r.error ? Infinity : r.start.getTime() >= now ? r.start.getTime() : 1e15 - r.start.getTime());
  const home = ctx.getHomeSite();
  $('ov-rows').innerHTML = [...rows].sort((a, b) => key(a) - key(b)).map((r) => {
    const name = `<td class="first"><div>${esc(r.name)}<span class="sub">/${r.slug}${r.slug === home ? ' · home page' : ''}</span></div></td>`;
    const acts = `<td class="acts-cell"><div class="acts">
        <a class="linkbtn small" href="/admin/${r.slug}">Dashboard</a>
        <a class="linkbtn small" href="/${r.slug}" target="_blank" rel="noopener">View site</a>
      </div></td>`;
    if (r.error) return `<tr>${name}<td colspan="5" class="muted">${esc(r.error)}</td>${acts}</tr>`;

    const days = Math.ceil((r.start.getTime() - now) / DAY);
    const when = days > 1 ? `in ${days} days` : days === 1 ? 'tomorrow' : days === 0 ? 'today' : 'done';
    const open = r.deadline && r.deadline.getTime() > now;
    const rsvp = !r.deadline ? 'No deadline' : open ? `Open until ${shortDate(r.deadline)}` : `Closed ${shortDate(r.deadline)}`;
    const pct = r.invites ? Math.round((r.replies / r.invites) * 100) : 0;
    return `<tr>
      ${name}
      <td data-label="Wedding"><div>${shortDate(r.start)}<span class="sub">${when}${r.place ? ` · ${esc(r.place)}` : ''}</span></div></td>
      <td data-label="RSVPs"><div>${rsvp}</div></td>
      <td data-label="Invitations"><div>${r.invites}<span class="sub">${r.reserved} seats reserved</span></div></td>
      <td data-label="Replied"><div>${r.replies} of ${r.invites}<span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span></div></td>
      <td data-label="Seats"><div>${r.seats}<span class="sub">from ${r.attending} ${r.attending === 1 ? 'invitation' : 'invitations'}</span></div></td>
      ${acts}
    </tr>`;
  }).join('');
}
