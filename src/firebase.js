import { initializeApp } from 'firebase/app';
import { ReCaptchaV3Provider, initializeAppCheck } from 'firebase/app-check';
import { RECAPTCHA_SITE_KEY, firebaseConfig } from './firebase-config.js';

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const notConfigured = firebaseConfig.projectId === 'REPLACE_ME';

// On localhost we talk to the emulator suite with a demo project, so nothing touches production.
// Set VITE_USE_PROD=1 in .env to point a local build at the real project.
export const useEmulators = notConfigured || (isLocal && import.meta.env.VITE_USE_PROD !== '1');

export const app = initializeApp(
  useEmulators ? { apiKey: 'demo-key', projectId: 'demo-wedding', authDomain: 'localhost' } : firebaseConfig,
);

// App Check proves requests come from this site (reCAPTCHA v3, invisible to guests). It has to
// start before any Firestore or Auth call. The emulators don't need it. On localhost against the
// real project, reCAPTCHA won't pass, so use a debug token (VITE_APPCHECK_DEBUG_TOKEN in .env,
// registered in the console under App Check > Manage debug tokens).
export const appCheckOn = !useEmulators && RECAPTCHA_SITE_KEY !== 'REPLACE_ME';
if (appCheckOn) {
  if (isLocal) self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
  initializeAppCheck(app, { provider: new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
  // The reCAPTCHA badge is hidden in styles.css, so show the notice Google asks for instead.
  const showNote = () => document.querySelectorAll('.recaptcha-note').forEach((el) => (el.hidden = false));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showNote);
  else showNote();
}

// Each page creates its own Firestore instance: the guest page uses the much smaller
// firebase/firestore/lite, the dashboard uses the full SDK for live updates.
export const FIRESTORE_EMULATOR = ['127.0.0.1', 8085];
