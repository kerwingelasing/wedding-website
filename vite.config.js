import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { readFileSync } from 'node:fs';
import { longDate, mergeContent } from './src/content.js';
import { renderOgImage } from './scripts/og-image.mjs';
import { firebaseConfig } from './src/firebase-config.js';

// Link previews (Messenger, Viber, Facebook) read only the raw HTML and never run JavaScript,
// so the couple's names, date and place have to be written into the HTML at build time.
// Production builds read the live wedding details (config/content, public) so the preview matches
// what the couple saved on the dashboard; changes they make later show in previews after the next
// deploy. If Firestore can't be reached, the defaults in content.js are used; if App Check refuses
// the read, the build stops instead (see readConfigDoc).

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

// Reads one config doc over Firestore's REST API, like any visitor would. Once App Check is
// enforced, anonymous reads are rejected; then the build trades the private debug token in .env
// (APPCHECK_DEBUG_TOKEN, registered in the console under App Check > Manage debug tokens) for an
// App Check token. Returns null when the doc doesn't exist.
let appCheckToken;
async function readConfigDoc(name, env) {
  const { projectId, appId, apiKey } = firebaseConfig;
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/config/${name}`;
  const get = (headers = {}) => fetch(url, { headers, signal: AbortSignal.timeout(8000) });

  let res = await get();
  if ((res.status === 401 || res.status === 403) && env.APPCHECK_DEBUG_TOKEN) {
    appCheckToken ??= (async () => {
      const ex = await fetch(
        `https://firebaseappcheck.googleapis.com/v1/projects/${projectId}/apps/${appId}:exchangeDebugToken?key=${apiKey}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ debugToken: env.APPCHECK_DEBUG_TOKEN }), signal: AbortSignal.timeout(8000) },
      );
      if (!ex.ok) throw new Error(`App Check debug token was refused (HTTP ${ex.status}); check APPCHECK_DEBUG_TOKEN in .env`);
      return (await ex.json()).token;
    })();
    res = await get({ 'X-Firebase-AppCheck': await appCheckToken });
  }
  if (res.status === 404) return null;
  if (res.status === 401 || res.status === 403) {
    // Don't quietly publish placeholder names: stop the build so the deploy doesn't go out.
    throw new Error(`Firestore refused to share config/${name} (HTTP ${res.status}). App Check is probably enforced: `
      + 'add APPCHECK_DEBUG_TOKEN to .env (see .env.example), then build again.');
  }
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { soft: true });
  return fieldsFromRest((await res.json()).fields);
}

// Network trouble falls back to the defaults with a warning; an App Check refusal stops the build.
async function liveContent(env) {
  try {
    const c = mergeContent(await readConfigDoc('content', env));
    console.log(`Link preview: ${c.couple.first} & ${c.couple.second} (live wedding details)`);
    return c;
  } catch (ex) {
    if (/refused/.test(ex.message)) throw ex;
    console.warn(`Link preview: couldn't read the live wedding details (${ex.message}); using the defaults in content.js.`);
    return mergeContent(null);
  }
}

// The saved site look (config/site.theme), so the preview image uses the same colors.
async function liveLook(env) {
  try {
    const theme = (await readConfigDoc('site', env))?.theme;
    return ['blush', 'golden', 'garden'].includes(theme) ? theme : 'blush';
  } catch (ex) {
    if (/refused/.test(ex.message)) throw ex;
    return 'blush';
  }
}

// Shared links need an absolute image URL. Set SITE_URL (in .env or the shell) when a custom domain is added.
const firebaseSite = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting.site;
const SITE_URL = (process.env.SITE_URL || loadEnv('production', process.cwd(), '').SITE_URL
  || `https://${firebaseSite}.web.app`).replace(/\/$/, '');

const htmlContent = (c) => ({
  name: 'html-content',
  transformIndexHtml(html) {
    return html
      .replaceAll('%TITLE%', `${c.couple.first} and ${c.couple.second}'s Wedding`)
      .replaceAll('%DESCRIPTION%', `${c.couple.first} & ${c.couple.second} · ${longDate(c.ceremonyStart)} · ${c.place}`)
      .replaceAll('%SITE_URL%', SITE_URL);
  },
});

// Draws the 1200 x 630 preview image into the build as /og-image.png (production builds only).
const ogImage = (c, look) => ({
  name: 'og-image',
  apply: 'build',
  async generateBundle() {
    const source = await renderOgImage({
      first: c.couple.first, second: c.couple.second, dateText: longDate(c.ceremonyStart), place: c.place, look,
    });
    this.emitFile({ type: 'asset', fileName: 'og-image.png', source });
    console.log(`Link preview image: ${look} look`);
  },
});

async function plugins(command, mode) {
  if (command !== 'build' || process.env.VITEST) return [htmlContent(mergeContent(null))];
  const env = loadEnv(mode, process.cwd(), ''); // .env values, including the non-VITE_ debug token
  const [c, look] = await Promise.all([liveContent(env), liveLook(env)]);
  return [htmlContent(c), ogImage(c, look)];
}

export default defineConfig(async ({ command, mode }) => ({
  plugins: await plugins(command, mode),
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
