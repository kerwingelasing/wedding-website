// Firebase Storage for the dashboard (attire reference photos). Created on first use; on
// localhost it talks to the Storage emulator, like Auth and Firestore.
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { app, useEmulators } from './firebase.js';

let storage = null;

export function siteStorage() {
  if (!storage) {
    storage = getStorage(app);
    if (useEmulators) connectStorageEmulator(storage, '127.0.0.1', 9199);
  }
  return storage;
}
