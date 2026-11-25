// Firebase web config from the console (Project settings > Your apps), shared by the site and
// the build. These values identify the project; they are not secrets. Access is controlled by
// firestore.rules, and by App Check once it's enforced.
export const firebaseConfig = {
  apiKey: 'AIzaSyDUZnLtOFXp8cSjFQuRNfHjg4w4O1hOruo',
  authDomain: 'wedding-site-2027.firebaseapp.com',
  projectId: 'wedding-site-2027',
  storageBucket: 'wedding-site-2027.firebasestorage.app',
  messagingSenderId: '50585727644',
  appId: '1:50585727644:web:be4131c29590b93fdcb359',
};

// App Check: the public reCAPTCHA v3 *site* key (the secret key goes only in the Firebase
// console). App Check stays off until this is filled in.
export const RECAPTCHA_SITE_KEY = 'REPLACE_ME';
