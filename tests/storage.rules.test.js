// Storage rules tests (attire reference photos). Run with: npm run test:rules
// (starts the Firestore and Storage emulators; Storage reads who the admins are from Firestore).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, listAll, ref, uploadBytes } from 'firebase/storage';

const SITE = 'paolo-and-bea';
const OTHER = 'juan-and-maria';
const PHOTO = `sites/${SITE}/attire/abc123def456.jpg`;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-wedding',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});
afterAll(() => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'superadmins', 'kerwin'), {});
    await setDoc(doc(db, 'superadminEmails', 'helper@example.com'), { addedBy: 'kerwin@example.com', createdAt: Timestamp.now() });
    await setDoc(doc(db, 'sites', SITE), { name: 'Paolo & Bea', adminEmails: ['bea@example.com'], createdAt: Timestamp.now() });
    await setDoc(doc(db, 'sites', OTHER), { name: 'Juan & Maria', adminEmails: ['juan@example.com'], createdAt: Timestamp.now() });
    await uploadBytes(ref(ctx.storage(), PHOTO), JPEG, { contentType: 'image/jpeg' });
  });
});

const who = {
  guest: () => env.unauthenticatedContext().storage(),
  admin: () => env.authenticatedContext('bea', { email: 'Bea@Example.com', email_verified: true }).storage(),
  unverified: () => env.authenticatedContext('fake', { email: 'bea@example.com', email_verified: false }).storage(),
  otherCouple: () => env.authenticatedContext('juan', { email: 'juan@example.com', email_verified: true }).storage(),
  stranger: () => env.authenticatedContext('x', { email: 'x@example.com', email_verified: true }).storage(),
  superByDoc: () => env.authenticatedContext('kerwin', { email: 'kerwin@example.com', email_verified: false }).storage(),
  superByEmail: () => env.authenticatedContext('helper', { email: 'helper@example.com', email_verified: true }).storage(),
  owner: () => env.authenticatedContext('owner', { email: 'kerwingelasing@gmail.com', email_verified: true }).storage(),
};

// A fresh file name per upload, so tests never trip over each other's files.
let n = 0;
const fresh = (ext = 'jpg') => `sites/${SITE}/attire/photo${Date.now()}x${n++}.${ext}`;
const put = (st, path = fresh(), data = JPEG, contentType = 'image/jpeg') =>
  uploadBytes(ref(st, path), data, { contentType });

describe('attire photos', () => {
  test('anyone can view a photo', () => assertSucceeds(getBytes(ref(who.guest(), PHOTO))));
  test('guests cannot list the photos', () => assertFails(listAll(ref(who.guest(), `sites/${SITE}/attire`))));
  test('the couple can list their photos', () => assertSucceeds(listAll(ref(who.admin(), `sites/${SITE}/attire`))));

  test('the couple can upload a photo', () => assertSucceeds(put(who.admin())));
  test('PNG and WebP are allowed', async () => {
    await assertSucceeds(put(who.admin(), fresh('png'), JPEG, 'image/png'));
    await assertSucceeds(put(who.admin(), fresh('webp'), JPEG, 'image/webp'));
  });
  test('superadmins can upload (console doc, by email, and the owner)', async () => {
    await assertSucceeds(put(who.superByDoc()));
    await assertSucceeds(put(who.superByEmail()));
    await assertSucceeds(put(who.owner()));
  });
  test('guests cannot upload', () => assertFails(put(who.guest())));
  test('strangers cannot upload', () => assertFails(put(who.stranger())));
  test('an unverified account with the couple\'s email cannot upload', () => assertFails(put(who.unverified())));
  test('a couple cannot upload to another couple\'s site', () => assertFails(put(who.otherCouple())));
  test('no uploads to a site that doesn\'t exist', () => assertFails(put(who.superByDoc(), 'sites/no-such-site/attire/newphoto1234.jpg')));
  test('only images', () => assertFails(put(who.admin(), fresh(), JPEG, 'text/html')));
  test('no odd file names', () => assertFails(put(who.admin(), `sites/${SITE}/attire/../evil.jpg`)));
  test('no files outside the attire folder', () => assertFails(put(who.admin(), `sites/${SITE}/other/newphoto1234.jpg`)));
  test('5 MB at most', () => assertFails(put(who.admin(), fresh(), new Uint8Array(5 * 1024 * 1024 + 1))));
  test('photos cannot be overwritten', () => assertFails(put(who.admin(), PHOTO)));

  test('the couple can delete their photo', () => assertSucceeds(deleteObject(ref(who.admin(), PHOTO))));
  test('another couple cannot delete it', () => assertFails(deleteObject(ref(who.otherCouple(), PHOTO))));
  test('guests cannot delete it', () => assertFails(deleteObject(ref(who.guest(), PHOTO))));
});
