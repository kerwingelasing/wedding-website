import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { longDate, mergeContent } from './src/content.js';
import { renderOgImage } from './scripts/og-image.mjs';
import { firebaseConfig } from './src/firebase-config.js';
import { isSlug } from './src/sites.js';

// Link previews (Messenger, Viber, Facebook) read only the raw HTML and never run JavaScript,
// so each couple's names, date and place have to be written into the HTML at build time.
// Production builds read the live wedding details of every site (public config docs) and write
// dist/<slug>.html plus dist/og/<slug>.png for each, so /<slug> previews as that couple. Sites
// created after a deploy are still served (by the catch-all rewrite to index.html) with a
// generic preview until the next deploy.

// Firestore's REST format wraps every value ({ stringValue: 'x' }, { mapValue: { fields } }, ...).
function fromRest(v) {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromRest);
  if ('mapValue' in v) return fieldsFromRest(v.mapValue.fields);
  return undefined;
}
const fieldsFromRest = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fromRest(v)]));

// Reads one public doc over Firestore's REST API, like any visitor would. Null when it doesn't exist.
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npm run build  tries it against the local emulator.
async function readDoc(path) {
  const emu = process.env.FIRESTORE_EMULATOR_HOST;
  const url = emu
    ? `http://${emu}/v1/projects/demo-wedding/databases/(default)/documents/${path}`
    : `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/${path}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return fieldsFromRest((await res.json()).fields);
}

const LOOK_IDS = ['blush', 'golden', 'garden', 'disco'];

// Every site listed in platform/settings, with its details and look. Unreachable sites are skipped.
async function liveSites() {
  let settings;
  try {
    settings = (await readDoc('platform/settings')) || {};
  } catch (ex) {
    console.warn(`Link previews: couldn't read the site list (${ex.message}); only the generic preview is built.`);
    return { homeSite: '', sites: [] };
  }
  const slugs = [...new Set((settings.sites || []).filter(isSlug))];
  const sites = [];
  for (const slug of slugs) {
    try {
      const [content, site] = await Promise.all([readDoc(`sites/${slug}/config/content`), readDoc(`sites/${slug}/config/site`)]);
      if (!site) continue; // deleted
      sites.push({ slug, c: mergeContent(content), look: LOOK_IDS.includes(site.theme) ? site.theme : 'blush' });
    } catch (ex) {
      console.warn(`Link preview for /${slug}: skipped (${ex.message})`);
    }
  }
  return { homeSite: isSlug(settings.homeSite) ? settings.homeSite : '', sites };
}

// Shared links need an absolute image URL. Set SITE_URL (in .env or the shell) when a custom domain is added.
const firebaseSite = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting.site;
const SITE_URL = (process.env.SITE_URL || loadEnv('production', process.cwd(), '').SITE_URL
  || `https://${firebaseSite}.web.app`).replace(/\/$/, '');

const GENERIC = { title: 'Wedding websites', description: 'Open the link from your invitation to see the wedding site.' };

function meta(site) {
  if (!site) return { ...GENERIC, url: `${SITE_URL}/`, image: `${SITE_URL}/og-image.png` };
  const { c, slug } = site;
  return {
    title: `${c.couple.first} and ${c.couple.second}'s Wedding`,
    description: `${c.couple.first} & ${c.couple.second} · ${longDate(c.ceremonyStart)} · ${c.place}`,
    url: `${SITE_URL}/${slug}`,
    image: `${SITE_URL}/og/${slug}.png`,
  };
}

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function fillMeta(html, m) {
  return html
    .replaceAll('%TITLE%', escAttr(m.title))
    .replaceAll('%DESCRIPTION%', escAttr(m.description))
    .replaceAll('%OG_URL%', m.url)
    .replaceAll('%OG_IMAGE%', m.image);
}

// Dev server and `vite preview`: /<slug> is the guest page, /admin/<slug> the dashboard
// (Firebase Hosting does the same with rewrites in firebase.json).
const routes = () => {
  const rewrite = (req, _res, next) => {
    const path = (req.url || '').split('?')[0];
    if (/^\/admin(\/[^/.]+)?\/?$/.test(path)) req.url = '/admin/index.html' + req.url.slice(path.length);
    next();
  };
  return {
    name: 'site-routes',
    configureServer(server) { server.middlewares.use(rewrite); },
    configurePreviewServer(server) { server.middlewares.use(rewrite); },
  };
};

// Dev: the sample couple. The admin page title also uses %TITLE%.
const devMeta = () => ({
  name: 'html-meta-dev',
  apply: 'serve',
  transformIndexHtml: (html) => fillMeta(html, meta({ slug: 'preview', c: mergeContent(null) })),
});

// Build: the bare address previews as the home site (old /?code= links land there), then one
// page and image per site. The admin page gets a neutral title.
const buildPages = (live) => ({
  name: 'site-pages',
  apply: 'build',
  async writeBundle(options) {
    const out = options.dir;
    const index = readFileSync(resolve(out, 'index.html'), 'utf8');
    const home = live.sites.find((s) => s.slug === live.homeSite);
    writeFileSync(resolve(out, 'index.html'), fillMeta(index, meta(home)));

    const adminPath = resolve(out, 'admin/index.html');
    writeFileSync(adminPath, readFileSync(adminPath, 'utf8').replaceAll('%TITLE%', 'Wedding sites'));

    mkdirSync(resolve(out, 'og'), { recursive: true });
    const draw = (s) => renderOgImage({
      first: s.c.couple.first, second: s.c.couple.second, dateText: longDate(s.c.ceremonyStart), place: s.c.place, look: s.look,
    });
    // The bare address's own image: the home site's, or the sample couple's.
    writeFileSync(resolve(out, 'og-image.png'), await draw(home || { c: mergeContent(null), look: 'blush' }));
    for (const s of live.sites) {
      writeFileSync(resolve(out, `${s.slug}.html`), fillMeta(index, meta(s)));
      writeFileSync(resolve(out, 'og', `${s.slug}.png`), await draw(s));
      console.log(`Link preview: /${s.slug} (${s.c.couple.first} & ${s.c.couple.second}, ${s.look} look)`);
    }
    if (!live.sites.length) console.log('Link previews: no sites yet, only the generic preview.');
  },
});

async function plugins(command) {
  if (command !== 'build' || process.env.VITEST) return [routes(), devMeta()];
  return [routes(), buildPages(await liveSites())];
}

export default defineConfig(async ({ command }) => ({
  plugins: await plugins(command),
  test: {
    include: ['tests/**/*.test.js'],
    testTimeout: 20000,
    hookTimeout: 30000,
  },
  build: {
    chunkSizeWarningLimit: 700, // admin page bundles the full Firestore SDK
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin/index.html'),
      },
    },
  },
}));
