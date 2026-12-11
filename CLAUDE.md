# Wedding Website System

Freelance project, started for one couple and now hosting many: each couple gets a wedding website at its own address, with a guest-facing site and a private admin dashboard. Built by Kerwin (developer). Target: Filipino wedding (Catholic Mass + reception), guests mostly on phones.

## Starting point

`wedding-sample.html` is an approved visual and flow prototype (placeholder couple "Paolo & Bea", Tagaytay). Keep its look, sections, and copy style. It currently stores RSVPs in localStorage and has an unprotected demo admin view; both must be replaced with Firebase.

## Tech stack

- Vanilla HTML, CSS, and JavaScript, bundled with Vite (no framework needed)
- Firebase modular SDK (v10+), installed via npm
- Firebase Authentication (email/password) for the admin
- Cloud Firestore for invites and RSVPs
- Firebase Hosting for deployment (custom domain added later)
- SheetJS (`xlsx`) for Excel export in the browser
- Stay on the free Spark plan. No Cloud Storage (it needs the Blaze plan, not set up yet): attire photos are small JPEGs saved in Firestore.

Keep secrets out of the repo. Firebase web config can live in `src/firebase.js`; anything else goes in `.env` (gitignored).

## Pages

1. `/<slug>` guest site (e.g. `/paolo-and-bea`): hero with countdown, our story, ceremony and reception details with Google Maps links, program, entourage (principal sponsors, secondary sponsors: candle/veil/cord, wedding party), attire with motif swatches, gifts note, RSVP, FAQ
2. `/admin/<slug>` dashboard: login screen, then stats, guest table, search and filter, table assignment, Excel export, invite management. `/admin` alone lists the sites you can manage (a couple with one site goes straight to it).
3. `/` sends visitors (and old `/?code=` links) to the home site the superadmin picked; with none, a plain page. Unknown addresses show "We couldn't find this wedding".

## Data model (Firestore)

Each couple's data lives under `sites/{slug}`. `slug` is lowercase words joined by hyphens, 3 to 40 characters, not a reserved word (`src/sites.js`, `validSlug()` in the rules).

- `sites/{slug}`: `{ name, adminEmails, createdAt }`. Private. `adminEmails` (lowercase) are the couple's accounts; they must sign in with a verified email (Google is; email/password accounts get a verification link on first sign-in).
- `sites/{slug}/invites/{code}`: `{ name, maxSeats, table, createdAt }`. One doc per invitation/household. `code` is a random 6 to 8 character string (avoid ambiguous characters like 0/O, 1/l).
- `sites/{slug}/rsvps/{code}`: `{ attending: bool, seats: number, phone, message, submittedAt }`. Doc ID matches the invite code.
- `sites/{slug}/photos/{id}`: `{ data, createdAt }`. One attire reference photo, shrunk in the browser to at most 900px and saved as a `data:image/jpeg;base64,` string (under Firestore's 1 MB doc limit). Listed by id in `config/content.attirePhotos`.
- `sites/{slug}/config/site`: `{ deadline, theme }`: the RSVP deadline (rules enforce it) and the site look picked on the dashboard (`blush`, `golden`, `garden`, or `disco`; see `src/looks.js`).
- `sites/{slug}/config/content`: everything guests see (names, date, venues, story, program, entourage, attire, FAQ, contact), plus optional `attirePhotos` (up to 6 `{ id, caption }`, `src/attire-photos.js`). The couple edits it on the dashboard's Wedding details tab; `src/content.js` holds the defaults used until it's saved. Link previews (Messenger, Viber) can't run JavaScript, so `vite build` reads every site in `platform/settings.sites` and writes `dist/<slug>.html` (names, date, place) and draws `dist/og/<slug>.png` (1200x630, in the saved look's colors; `scripts/og-image.mjs`, Satori + resvg). Previews change only after a deploy (falls back to the defaults if Firestore is unreachable). The image URL is absolute: set `SITE_URL` when a custom domain is added.
- Superadmins: the owner (Kerwin) by the verified email in `ownerEmails()` (`firestore.rules`) and `SUPERADMIN_EMAILS` (`src/sites.js`); others added by email on the Accounts tab (`superadminEmails/{email}`, verified email required), or a `superadmins/{uid}` doc made in the console. Creates and deletes sites, sets `adminEmails`, picks the home site.
- `platform/settings`: `{ homeSite, sites }`. Public. Where `/` goes, and the slugs the build makes link previews for. A site created after a deploy works right away with a generic preview until the next deploy.
- The original single-couple layout (`invites`, `rsvps`, `config`, `admins` at the top level) is read-only for superadmins, so the dashboard's "Move the original site" can copy it into a site and then delete it.

## RSVP flow

- Each guest receives a personal link `/<slug>?code=XXXXXX` (or enters the code manually). The code is remembered per site.
- Site fetches `sites/{slug}/invites/{code}` and greets the guest by name; seat dropdown is limited to `maxSeats`.
- Guest submits or updates their RSVP until the deadline.
- Invalid code shows a friendly error with the couple's contact.

## Security rules (must have)

- A site admin is a superadmin, or a signed-in user with a verified email listed in `sites/{slug}.adminEmails`. A couple can never reach another couple's data.
- `invites`: public `get` only (no `list`); write site admin only.
- `rsvps`: create/update only if the site's `invites/{code}` exists, `seats <= maxSeats`, fields are valid types and lengths; guests only before the deadline with `submittedAt` = server time; no public read or list; site admins can read all.
- `config`: public read; write site admin only (`site` and `content` docs only).
- `sites/{slug}`: get by its admins; list only filtered to your own email (or all, for superadmins); write superadmin only.
- `photos`: public `get` (no `list`); create (JPEG data URL up to 700k characters, server time, into an existing site) and delete by site admins; never updated.
- Write rules tests with the Firebase emulator before deploying (`tests/firestore.rules.test.js`).

## Admin features

- Login with Google or email and password (email accounts created manually in Firebase console)
- Superadmin (`/admin`), three tabs:
  - Dashboard: totals across sites and one row per couple (wedding date, RSVP deadline, invitations, replies, seats), using count/sum aggregation queries (`src/admin-overview.js`)
  - Download backup (Dashboard tab): one JSON file with every site, guest, reply, and setting; timestamps as `{ "__time": ISO }` (`src/admin-backup.js`). Attire photos are included.
  - Restore from backup (Dashboard tab): pick the file, tick sites; puts back each site, its config, invites, and replies through the normal rules (invites before replies), recreating deleted sites and re-adding them to `platform/settings`. Newer guests stay unless "Remove anything not in the backup" is ticked; downloads a safety backup first by default. Superadmins in the file are never restored (`src/admin-restore.js`).
  - Sites: add a site (couple, address, their emails), edit or delete a site, pick the home site, move the original single-couple data into a site (`src/admin-sites.js`)
  - Accounts: add or remove superadmins by email (`superadminEmails/{email}`), see couple accounts and their sites, add a couple to a site, optionally creating an email and password login (made on a second Firebase app so the superadmin stays signed in) (`src/admin-accounts.js`). Only emails given access are listed; listing every Auth user would need the Admin SDK on a server.
- Stats: invites, responses, seats confirmed, declined, pending, attending without a table
- Guest table with search, filter (attending/declined/pending), table assignment
- Add, edit, and delete invites; bulk import from CSV (name, maxSeats)
- Generate and copy each guest's personal link
- Export to .xlsx (guest, reply, seats, table, mobile, message)

## Optional upgrades (only if the client buys them)

Prenup photo gallery (needs Blaze and Storage), email/SMS notification on new RSVP, QR check-in at reception, visual seating chart, Tagalog/English toggle. (Couple-editable content is built.)

## Design rules

- Keep the prototype's sections, layout, and copy style. Bodoni Moda (display) + Figtree (body).
- Four site looks, switchable on the dashboard (Site look), each with light and dark mode and matching opening doors. Default is "champagne and blush" (`styles.css`, `intro.css`): blush/champagne glows, drifting petals, gold sparkles; plum ink #3A2A2C, ivory #FBF6EF, gold #B08A4F, rose #9A5560; dark is candlelit rose #221A1C. "Golden hour over Taal", "garden arch" and "tropical disco" live in `looks.css`. Tropical disco (marbled hot pink and orange, a pink card with hibiscus and lilies, a mirror ball and a coupe) draws its artwork from `src/disco-art.js`, shared with the link-preview image; its marble backgrounds in `looks.css` are generated from `marbleSvg()`. The admin dashboard follows the saved look too. Preview any look with `/?look=<id>`; add a new look in `src/looks.js`, `looks.css`, and the list in `firestore.rules`.
- Mobile first; test at 360px wide
- Support light and dark mode via CSS variables
- Respect `prefers-reduced-motion`
- Plain, warm copy; sentence case; no all-caps labels

## Working conventions

- Explain Firebase steps that need the console (project creation, enabling Auth, adding the admin user) as a short checklist for Kerwin
- Use the Firebase emulator suite for local development
- Small, reviewable commits
- Before deploying, confirm security rules tests pass and the site works on a phone
- `firebase.json` sends a Content-Security-Policy (scripts only from this site and apis.google.com, no inline scripts; Firebase and Google Fonts allowed), `X-Frame-Options: DENY`, and a Permissions-Policy. Scripts that must run before first paint live in `public/boot-site.js` and `public/boot-admin.js`. Adding a new outside service (analytics, maps embed, etc.) means adding its domain to the CSP.
- Deploys are blocked until everything is committed and pushed to GitHub (`scripts/check-pushed.mjs`, run as a predeploy hook in `firebase.json`). Push first, then `npm run deploy`.
- Live: project `wedding-site-2027`, guest site https://wedding-rsvp-site.web.app (Hosting site `wedding-rsvp-site`). Admins sign in with Google or email/password. A couple is added on the superadmin's /admin page (their email on the site); Kerwin is superadmin by signing in with his Google account; another superadmin needs a `superadmins/{uid}` doc in the console or an email added to both lists. Local logins and sample sites: `npm run emulators`, then `npm run seed`.
