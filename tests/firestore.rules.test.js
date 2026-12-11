// Security rules tests. Run with: npm run test:rules (starts the Firestore emulator).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { content as defaults } from '../src/content.js';
import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';

const SITE = 'paolo-and-bea';
const OTHER = 'juan-and-maria';
const CODE = 'ABCD2345';
const ONE_SEAT = 'WXYZ6789';
const DAY = 864e5;

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-wedding',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(() => env?.cleanup());

async function seed({ deadline = new Date(Date.now() + 30 * DAY) } = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const s = (...p) => doc(db, 'sites', SITE, ...p);
    await setDoc(doc(db, 'superadmins', 'kerwin'), {});
    await setDoc(doc(db, 'sites', SITE), { name: 'Paolo & Bea', adminEmails: ['bea@example.com'], createdAt: Timestamp.now() });
    await setDoc(doc(db, 'sites', OTHER), { name: 'Juan & Maria', adminEmails: ['juan@example.com'], createdAt: Timestamp.now() });
    await setDoc(s('invites', CODE), { name: 'Maria Santos', maxSeats: 2, table: '', createdAt: Timestamp.now() });
    await setDoc(s('invites', ONE_SEAT), { name: 'Jun Dela Cruz', maxSeats: 1, table: '3', createdAt: Timestamp.now() });
    await setDoc(s('rsvps', ONE_SEAT), { attending: true, seats: 1, phone: '0918', message: '', submittedAt: Timestamp.now() });
    await setDoc(s('config', 'site'), { deadline: Timestamp.fromDate(deadline) });
    await setDoc(doc(db, 'sites', OTHER, 'config', 'site'), { deadline: Timestamp.fromDate(deadline) });
    await setDoc(doc(db, 'platform', 'settings'), { homeSite: SITE, sites: [SITE, OTHER] });
    // The original single-couple data, from before sites existed.
    await setDoc(doc(db, 'invites', CODE), { name: 'Maria Santos', maxSeats: 2, table: '', createdAt: Timestamp.now() });
    await setDoc(doc(db, 'admins', 'old-admin'), { email: 'bea@example.com' });
  });
}

beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

const guest = () => env.unauthenticatedContext().firestore();
const stranger = () => env.authenticatedContext('stranger', { email: 'stranger@example.com', email_verified: true }).firestore();
// The couple: a site admin, named by verified email on sites/paolo-and-bea.
const admin = () => env.authenticatedContext('bea', { email: 'bea@example.com', email_verified: true }).firestore();
const unverified = () => env.authenticatedContext('fake-bea', { email: 'bea@example.com', email_verified: false }).firestore();
const otherCouple = () => env.authenticatedContext('juan', { email: 'Juan@Example.com', email_verified: true }).firestore();
const superadmin = () => env.authenticatedContext('kerwin', { email: 'kerwin@example.com', email_verified: false }).firestore();

const s = (db, ...p) => doc(db, 'sites', SITE, ...p);
const sc = (db, name) => collection(db, 'sites', SITE, name);

const rsvp = (over = {}) => ({
  attending: true, seats: 2, phone: '0917 555 0142', message: 'So happy for you!', submittedAt: serverTimestamp(), ...over,
});
const invite = (over = {}) => ({ name: 'Rico & Lea Tan', maxSeats: 2, table: '', createdAt: serverTimestamp(), ...over });
const newSite = (over = {}) => ({ name: 'Ana & Ben', adminEmails: ['ana@example.com'], createdAt: serverTimestamp(), ...over });

describe('invites', () => {
  test('guest can get an invite by code', () => assertSucceeds(getDoc(s(guest(), 'invites', CODE))));
  test('guest gets "not found" for an unknown code (no error)', () => assertSucceeds(getDoc(s(guest(), 'invites', 'ZZZZ2222'))));
  test('guest cannot list invites', () => assertFails(getDocs(sc(guest(), 'invites'))));
  test('signed-in non-admin cannot list invites', () => assertFails(getDocs(sc(stranger(), 'invites'))));
  test('guest cannot create an invite', () => assertFails(setDoc(s(guest(), 'invites', 'NEWC2345'), invite())));
  test('guest cannot raise their own seat count', () => assertFails(updateDoc(s(guest(), 'invites', CODE), { maxSeats: 10 })));
  test('guest cannot delete an invite', () => assertFails(deleteDoc(s(guest(), 'invites', CODE))));
  test('non-admin cannot create an invite', () => assertFails(setDoc(s(stranger(), 'invites', 'NEWC2345'), invite())));

  test('admin can list invites', () => assertSucceeds(getDocs(sc(admin(), 'invites'))));
  test('admin can create a valid invite', () => assertSucceeds(setDoc(s(admin(), 'invites', 'NEWC2345'), invite())));
  test('admin can assign a table', () => assertSucceeds(updateDoc(s(admin(), 'invites', CODE), { table: '5' })));
  test('admin can delete an invite', () => assertSucceeds(deleteDoc(s(admin(), 'invites', CODE))));
  test('admin cannot use a code with ambiguous characters', () => assertFails(setDoc(s(admin(), 'invites', 'ABCO1234'), invite())));
  test('admin cannot set maxSeats to 0', () => assertFails(setDoc(s(admin(), 'invites', 'NEWC2345'), invite({ maxSeats: 0 }))));
  test('admin cannot set maxSeats as a string', () => assertFails(setDoc(s(admin(), 'invites', 'NEWC2345'), invite({ maxSeats: '2' }))));
  test('admin cannot add unknown fields', () => assertFails(setDoc(s(admin(), 'invites', 'NEWC2345'), invite({ vip: true }))));
  test('admin cannot leave the name empty', () => assertFails(setDoc(s(admin(), 'invites', 'NEWC2345'), invite({ name: '' }))));
});

describe('rsvps: guest writes', () => {
  test('guest can RSVP attending within maxSeats', () => assertSucceeds(setDoc(s(guest(), 'rsvps', CODE), rsvp())));
  test('guest can RSVP declining with 0 seats', () => assertSucceeds(setDoc(s(guest(), 'rsvps', CODE), rsvp({ attending: false, seats: 0, phone: '' }))));
  test('guest can update an existing RSVP', async () => {
    await assertSucceeds(setDoc(s(guest(), 'rsvps', CODE), rsvp()));
    await assertSucceeds(setDoc(s(guest(), 'rsvps', CODE), rsvp({ seats: 1, message: 'Changed plans' })));
  });

  test('more seats than maxSeats is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ seats: 3 }))));
  test('attending with 0 seats is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ seats: 0 }))));
  test('negative seats is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ seats: -1 }))));
  test('declining with seats is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ attending: false, seats: 2 }))));
  test('fractional seats are denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ seats: 1.5 }))));
  test('RSVP for a code with no invite is denied', () => assertFails(setDoc(s(guest(), 'rsvps', 'ZZZZ2222'), rsvp())));
  test('RSVP using a code from another site is denied', () => assertFails(setDoc(doc(guest(), 'sites', OTHER, 'rsvps', CODE), rsvp())));
  test('extra fields are denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ table: '1' }))));
  test('missing fields are denied', () => {
    const { message, ...partial } = rsvp();
    return assertFails(setDoc(s(guest(), 'rsvps', CODE), partial));
  });
  test('attending as a string is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ attending: 'yes' }))));
  test('seats as a string is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ seats: '2' }))));
  test('phone over 20 characters is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ phone: '0'.repeat(21) }))));
  test('phone with letters is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ phone: '<script>' }))));
  test('message of 500 characters is allowed', () => assertSucceeds(setDoc(s(guest(), 'rsvps', CODE), rsvp({ message: 'a'.repeat(500) }))));
  test('message over 500 characters is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ message: 'a'.repeat(501) }))));
  test('client-chosen submittedAt is denied', () => assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp({ submittedAt: Timestamp.now() }))));

  test('RSVP after the deadline is denied', async () => {
    await seed({ deadline: new Date(Date.now() - DAY) });
    await assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp()));
  });
  test('RSVP is denied when config/site is missing', async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'sites', SITE, 'config', 'site')));
    await assertFails(setDoc(s(guest(), 'rsvps', CODE), rsvp()));
  });
});

describe('rsvps: privacy', () => {
  test('guest cannot read an RSVP, even their own', () => assertFails(getDoc(s(guest(), 'rsvps', ONE_SEAT))));
  test('guest cannot list RSVPs', () => assertFails(getDocs(sc(guest(), 'rsvps'))));
  test('signed-in non-admin cannot list RSVPs', () => assertFails(getDocs(sc(stranger(), 'rsvps'))));
  test('guest cannot delete an RSVP', () => assertFails(deleteDoc(s(guest(), 'rsvps', ONE_SEAT))));
  test('admin can list RSVPs', () => assertSucceeds(getDocs(sc(admin(), 'rsvps'))));
  test('admin can delete an RSVP', () => assertSucceeds(deleteDoc(s(admin(), 'rsvps', ONE_SEAT))));
});

describe('rsvps: admin writes', () => {
  test('admin can record a reply after the deadline', async () => {
    await seed({ deadline: new Date(Date.now() - DAY) });
    await assertSucceeds(setDoc(s(admin(), 'rsvps', CODE), rsvp()));
  });
  test('admin is still held to maxSeats', () => assertFails(setDoc(s(admin(), 'rsvps', CODE), rsvp({ seats: 3 }))));
  test('admin can keep an earlier reply time (moving replies)', () =>
    assertSucceeds(setDoc(s(admin(), 'rsvps', CODE), rsvp({ submittedAt: Timestamp.fromMillis(Date.now() - DAY) }))));
  test('admin cannot date a reply in the future', () =>
    assertFails(setDoc(s(admin(), 'rsvps', CODE), rsvp({ submittedAt: Timestamp.fromMillis(Date.now() + DAY) }))));
});

describe('site admins', () => {
  test("a couple cannot see another couple's guest list", () => assertFails(getDocs(sc(otherCouple(), 'invites'))));
  test("a couple cannot read another couple's replies", () => assertFails(getDocs(sc(otherCouple(), 'rsvps'))));
  test("a couple cannot change another couple's details", () => assertFails(updateDoc(s(otherCouple(), 'config', 'site'), { theme: 'garden' })));
  test('an unverified email is not trusted', () => assertFails(getDocs(sc(unverified(), 'invites'))));
  test('email matching ignores capital letters', () => assertSucceeds(getDocs(collection(otherCouple(), 'sites', OTHER, 'invites'))));
  test('a couple can read their own site doc', () => assertSucceeds(getDoc(doc(admin(), 'sites', SITE))));
  test("a couple cannot read another couple's site doc", () => assertFails(getDoc(doc(admin(), 'sites', OTHER))));
  test('a couple can list the sites that name them', () =>
    assertSucceeds(getDocs(query(collection(admin(), 'sites'), where('adminEmails', 'array-contains', 'bea@example.com')))));
  test('a couple cannot list every site', () => assertFails(getDocs(collection(admin(), 'sites'))));
  test("a couple cannot ask for sites under someone else's email", () =>
    assertFails(getDocs(query(collection(admin(), 'sites'), where('adminEmails', 'array-contains', 'juan@example.com')))));
  test('a couple cannot add admins to their own site', () =>
    assertFails(updateDoc(doc(admin(), 'sites', SITE), { adminEmails: ['bea@example.com', 'friend@example.com'] })));
  test('a couple cannot create a site', () => assertFails(setDoc(doc(admin(), 'sites', 'ana-and-ben'), newSite())));
});

describe('superadmin', () => {
  test('can list every site', () => assertSucceeds(getDocs(collection(superadmin(), 'sites'))));
  test('can create a site', () => assertSucceeds(setDoc(doc(superadmin(), 'sites', 'ana-and-ben'), newSite())));
  test('can create a site with its config in one batch', async () => {
    const db = superadmin();
    const b = writeBatch(db);
    b.set(doc(db, 'sites', 'ana-and-ben'), newSite());
    b.set(doc(db, 'sites', 'ana-and-ben', 'config', 'site'), { deadline: Timestamp.now() });
    b.set(doc(db, 'platform', 'settings'), { homeSite: SITE, sites: [SITE, OTHER, 'ana-and-ben'] });
    await assertSucceeds(b.commit());
  });
  test('cannot use a reserved address', () => assertFails(setDoc(doc(superadmin(), 'sites', 'admin'), newSite())));
  test('cannot use an address with capitals or spaces', () => assertFails(setDoc(doc(superadmin(), 'sites', 'Ana Ben'), newSite())));
  test('cannot use a too-short address', () => assertFails(setDoc(doc(superadmin(), 'sites', 'ab'), newSite())));
  test('cannot add unknown fields to a site', () => assertFails(setDoc(doc(superadmin(), 'sites', 'ana-and-ben'), newSite({ paid: true }))));
  test('can change who manages a site', () => assertSucceeds(updateDoc(doc(superadmin(), 'sites', SITE), { adminEmails: ['paolo@example.com'] })));
  test('can manage any guest list', () => assertSucceeds(setDoc(s(superadmin(), 'invites', 'NEWC2345'), invite())));
  test('can delete a site', () => assertSucceeds(deleteDoc(doc(superadmin(), 'sites', OTHER))));
  test('can pick the home site', () => assertSucceeds(setDoc(doc(superadmin(), 'platform', 'settings'), { homeSite: OTHER, sites: [SITE, OTHER] })));
  test('cannot add unknown platform settings', () =>
    assertFails(setDoc(doc(superadmin(), 'platform', 'settings'), { homeSite: '', sites: [], extra: 1 })));
  test('a couple cannot pick the home site', () => assertFails(setDoc(doc(admin(), 'platform', 'settings'), { homeSite: SITE, sites: [] })));
  test('anyone can read the platform settings', () => assertSucceeds(getDoc(doc(guest(), 'platform', 'settings'))));
  test('user can check their own superadmin doc', () => assertSucceeds(getDoc(doc(stranger(), 'superadmins', 'stranger'))));
  test("user cannot read someone else's superadmin doc", () => assertFails(getDoc(doc(stranger(), 'superadmins', 'kerwin'))));
  test('nobody can make themselves a superadmin', () => assertFails(setDoc(doc(superadmin(), 'superadmins', 'stranger'), {})));
  test("the owner's Google account is a superadmin without any setup", () =>
    assertSucceeds(getDocs(collection(env.authenticatedContext('owner', { email: 'kerwingelasing@gmail.com', email_verified: true }).firestore(), 'sites'))));
  test("the owner's email is not trusted unverified", () =>
    assertFails(getDocs(collection(env.authenticatedContext('fake-owner', { email: 'kerwingelasing@gmail.com', email_verified: false }).firestore(), 'sites'))));
});

describe('superadmins added by email (Accounts tab)', () => {
  const owner = () => env.authenticatedContext('owner', { email: 'kerwingelasing@gmail.com', email_verified: true }).firestore();
  const ana = (verified = true) => env.authenticatedContext('ana', { email: 'ana@example.com', email_verified: verified }).firestore();
  const add = (db, email, over = {}) => setDoc(doc(db, 'superadminEmails', email), { addedBy: 'kerwingelasing@gmail.com', createdAt: serverTimestamp(), ...over });

  test('the owner can add a superadmin by email', () => assertSucceeds(add(owner(), 'ana@example.com')));
  test('an added email becomes a superadmin', async () => {
    await assertSucceeds(add(owner(), 'ana@example.com'));
    await assertSucceeds(getDocs(collection(ana(), 'sites')));
  });
  test('an added email is not trusted unverified', async () => {
    await assertSucceeds(add(owner(), 'ana@example.com'));
    await assertFails(getDocs(collection(ana(false), 'sites')));
  });
  test('a person can check their own superadmin email doc', () => assertSucceeds(getDoc(doc(ana(), 'superadminEmails', 'ana@example.com'))));
  test("a person cannot read someone else's", () => assertFails(getDoc(doc(ana(), 'superadminEmails', 'bea@example.com'))));
  test('a couple cannot add a superadmin', () => assertFails(add(admin(), 'bea@example.com', { addedBy: 'bea@example.com' })));
  test('cannot add an email with capitals', () => assertFails(add(owner(), 'Ana@example.com')));
  test('cannot add something that is not an email', () => assertFails(add(owner(), 'not-an-email')));
  test("cannot record someone else as the one who added it", () => assertFails(add(owner(), 'ana@example.com', { addedBy: 'x@example.com' })));
  test('superadmins can list and remove them', async () => {
    await assertSucceeds(add(owner(), 'ana@example.com'));
    await assertSucceeds(getDocs(collection(owner(), 'superadminEmails')));
    await assertSucceeds(deleteDoc(doc(owner(), 'superadminEmails', 'ana@example.com')));
  });
  test('superadmins can list console-made superadmins', () => assertSucceeds(getDocs(collection(owner(), 'superadmins'))));
  test('a couple cannot list superadmins', () => assertFails(getDocs(collection(admin(), 'superadminEmails'))));
});

describe('original single-couple data', () => {
  test('superadmin can read it to move it', () => assertSucceeds(getDocs(collection(superadmin(), 'invites'))));
  test('superadmin can read the old admin list', () => assertSucceeds(getDocs(collection(superadmin(), 'admins'))));
  test('superadmin can delete it', () => assertSucceeds(deleteDoc(doc(superadmin(), 'invites', CODE))));
  test('guests can no longer reach it', () => assertFails(getDoc(doc(guest(), 'invites', CODE))));
  test('couples can no longer reach it', () => assertFails(getDocs(collection(admin(), 'invites'))));
  test('nobody can write to it', () => assertFails(setDoc(doc(superadmin(), 'invites', 'NEWC2345'), invite())));
});

describe('config', () => {
  test('anyone can read config/site', () => assertSucceeds(getDoc(s(guest(), 'config', 'site'))));
  test('guest cannot move the deadline', () => assertFails(setDoc(s(guest(), 'config', 'site'), { deadline: Timestamp.now() })));
  test('non-admin cannot move the deadline', () => assertFails(setDoc(s(stranger(), 'config', 'site'), { deadline: Timestamp.now() })));
  test('admin can move the deadline', () => assertSucceeds(updateDoc(s(admin(), 'config', 'site'), { deadline: Timestamp.now() })));
  test('admin cannot set a non-date deadline', () => assertFails(setDoc(s(admin(), 'config', 'site'), { deadline: 'Jan 10' })));
  test('admin can pick a site look', () => assertSucceeds(updateDoc(s(admin(), 'config', 'site'), { theme: 'golden' })));
  test('admin can pick the tropical disco look', () => assertSucceeds(updateDoc(s(admin(), 'config', 'site'), { theme: 'disco' })));
  test('admin cannot pick an unknown look', () => assertFails(updateDoc(s(admin(), 'config', 'site'), { theme: 'neon' })));
  test('guest cannot change the site look', () => assertFails(updateDoc(s(guest(), 'config', 'site'), { theme: 'garden' })));
  test('non-admin cannot change the site look', () => assertFails(updateDoc(s(stranger(), 'config', 'site'), { theme: 'garden' })));
  test('admin cannot add other config docs', () => assertFails(setDoc(s(admin(), 'config', 'extra'), { a: 1 })));
  test('admin cannot delete config/site', () => assertFails(deleteDoc(s(admin(), 'config', 'site'))));
});

describe('config/content (wedding details)', () => {
  const { rsvpDeadline, ...base } = defaults;
  const details = (over = {}) => ({ ...base, updatedAt: serverTimestamp(), ...over });

  test('anyone can read the wedding details', () => assertSucceeds(getDoc(s(guest(), 'config', 'content'))));
  test('guest cannot change the wedding details', () => assertFails(setDoc(s(guest(), 'config', 'content'), details())));
  test('non-admin cannot change the wedding details', () => assertFails(setDoc(s(stranger(), 'config', 'content'), details())));
  test('admin can save the wedding details', () => assertSucceeds(setDoc(s(admin(), 'config', 'content'), details())));
  test('admin cannot leave a name empty', () => assertFails(setDoc(s(admin(), 'config', 'content'), details({ couple: { ...base.couple, first: '' } }))));
  test('admin cannot save a bad ceremony date', () => assertFails(setDoc(s(admin(), 'config', 'content'), details({ ceremonyStart: 'next Saturday' }))));
  test('admin cannot remove every venue', () => assertFails(setDoc(s(admin(), 'config', 'content'), details({ venues: [] }))));
  test('admin cannot add unknown fields', () => assertFails(setDoc(s(admin(), 'config', 'content'), details({ photos: [] }))));
  test('admin can save attire photos', () => assertSucceeds(setDoc(s(admin(), 'config', 'content'), details({ attirePhotos: [{ id: 'abc12345def', caption: 'Ladies' }] }))));
  test('details saved before attire photos existed still save', () => {
    const { attirePhotos, ...older } = details();
    return assertSucceeds(setDoc(s(admin(), 'config', 'content'), older));
  });
  test('at most 6 attire photos', () => assertFails(setDoc(s(admin(), 'config', 'content'), details({ attirePhotos: Array(7).fill({ id: 'abc12345def', caption: 'Ladies' }) }))));
  test('admin cannot leave out a field', () => {
    const { faq, ...partial } = details();
    return assertFails(setDoc(s(admin(), 'config', 'content'), partial));
  });
  test('client-chosen updatedAt is denied', () => assertFails(setDoc(s(admin(), 'config', 'content'), details({ updatedAt: Timestamp.now() }))));
});

describe('photos (attire reference photos)', () => {
  const PIC = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  const photo = (over = {}) => ({ data: PIC, createdAt: serverTimestamp(), ...over });
  const p = (db, id = 'photo12345abc') => s(db, 'photos', id);

  test('the couple can add a photo', () => assertSucceeds(setDoc(p(admin()), photo())));
  test('anyone can view a photo by id', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(p(ctx.firestore()), { data: PIC, createdAt: Timestamp.now() }));
    await assertSucceeds(getDoc(p(guest())));
  });
  test('guests cannot list the photos', () => assertFails(getDocs(sc(guest(), 'photos'))));
  test('the couple can list their photos', () => assertSucceeds(getDocs(sc(admin(), 'photos'))));
  test('superadmins can add a photo', () => assertSucceeds(setDoc(p(superadmin()), photo())));
  test('guests cannot add a photo', () => assertFails(setDoc(p(guest()), photo())));
  test('strangers cannot add a photo', () => assertFails(setDoc(p(stranger()), photo())));
  test('an unverified account cannot add a photo', () => assertFails(setDoc(p(unverified()), photo())));
  test('another couple cannot add a photo', () => assertFails(setDoc(p(otherCouple()), photo())));
  test('no photos for a site that doesn\'t exist', () => assertFails(setDoc(doc(superadmin(), 'sites', 'no-such-site', 'photos', 'photo12345abc'), photo())));
  test('only JPEG data', () => assertFails(setDoc(p(admin()), photo({ data: 'data:text/html;base64,PGgxPg==' }))));
  test('no odd ids', () => assertFails(setDoc(p(admin(), 'bad-id!'), photo())));
  test('no extra fields', () => assertFails(setDoc(p(admin()), photo({ caption: 'x' }))));
  test('client-chosen time is denied', () => assertFails(setDoc(p(admin()), photo({ createdAt: Timestamp.now() }))));
  test('no oversized photos', () => assertFails(setDoc(p(admin()), photo({ data: `data:image/jpeg;base64,${'A'.repeat(700000)}` }))));
  test('photos cannot be changed', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(p(ctx.firestore()), { data: PIC, createdAt: Timestamp.now() }));
    await assertFails(setDoc(p(admin()), photo()));
  });
  test('the couple can delete a photo', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(p(ctx.firestore()), { data: PIC, createdAt: Timestamp.now() }));
    await assertSucceeds(deleteDoc(p(admin())));
  });
  test('another couple cannot delete it', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(p(ctx.firestore()), { data: PIC, createdAt: Timestamp.now() }));
    await assertFails(deleteDoc(p(otherCouple())));
  });
});
