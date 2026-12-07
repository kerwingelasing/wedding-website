// Fills the local emulators with sample data. Never touches production:
// it always targets the emulator hosts and the demo-wedding project.
//
//   npm run emulators   (in one terminal)
//   npm run seed        (in another)
//
// Local logins (emulator only):
//   superadmin  super@example.com / local-super-pass   sees every site at /admin
//   couple      admin@example.com / local-admin-pass   manages /paolo-and-bea
// Also leaves a small copy of the original single-couple data, to try "Move the original site".
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { content } from '../src/content.js';

const SUPER = { email: 'super@example.com', password: 'local-super-pass' };
const COUPLE = { email: 'admin@example.com', password: 'local-admin-pass', emailVerified: true };

initializeApp({ projectId: 'demo-wedding' });
const auth = getAuth();
const db = getFirestore();

async function user(u) {
  try {
    const found = await auth.getUserByEmail(u.email);
    return auth.updateUser(found.uid, u);
  } catch {
    return auth.createUser(u);
  }
}

// [code, name, maxSeats, table, reply]  reply: [attending, seats, phone, message] or null for pending
const guests = [
  ['7KQ4MXRP', 'Maria Santos', 2, '3', [true, 2, '0917 555 0142', 'So happy for you both!']],
  ['JDC2RUZ9', 'Jun Dela Cruz', 1, '', [true, 1, '0918 555 0199', '']],
  ['ANGR3YES', 'Angela Reyes', 1, '', [false, 0, '0927 555 0110', "Sorry I'll be abroad. Congrats!"]],
  ['TANFAM22', 'Rico & Lea Tan', 2, '5', [true, 2, '0995 555 0183', 'See you in Tagaytay!']],
  ['BABYV222', 'Tita Baby Villanueva', 2, '1', [true, 2, '0920 555 0127', 'God bless your marriage.']],
  ['MARK6GZS', 'Mark Gonzales', 1, '', [true, 1, '0906 555 0164', '']],
  ['PENDNG42', 'Carlos & Nina Pascual', 3, '', null],
  ['HUSAYFAM', 'Husay Family', 4, '', null],
];

const superUser = await user(SUPER);
await user(COUPLE);

const deadline = Timestamp.fromDate(new Date(content.rsvpDeadline));
const { rsvpDeadline, ...details } = content;
const batch = db.batch();

batch.set(db.doc(`superadmins/${superUser.uid}`), { email: SUPER.email });
batch.set(db.doc('superadminEmails/helper@example.com'), { addedBy: SUPER.email, createdAt: FieldValue.serverTimestamp() });
batch.set(db.doc('platform/settings'), { homeSite: 'paolo-and-bea', sites: ['paolo-and-bea', 'juan-and-maria'] });

// Site 1: the sample couple, with guests
batch.set(db.doc('sites/paolo-and-bea'), { name: 'Paolo & Bea', adminEmails: [COUPLE.email], createdAt: FieldValue.serverTimestamp() });
batch.set(db.doc('sites/paolo-and-bea/config/site'), { deadline });
batch.set(db.doc('sites/paolo-and-bea/config/content'), { ...details, updatedAt: FieldValue.serverTimestamp() });
for (const [code, name, maxSeats, table, reply] of guests) {
  batch.set(db.doc(`sites/paolo-and-bea/invites/${code}`), { name, maxSeats, table, createdAt: FieldValue.serverTimestamp() });
  if (reply) {
    const [attending, seats, phone, message] = reply;
    batch.set(db.doc(`sites/paolo-and-bea/rsvps/${code}`), { attending, seats, phone, message, submittedAt: FieldValue.serverTimestamp() });
  }
}

// Site 2: another couple, golden look, no guests yet
batch.set(db.doc('sites/juan-and-maria'), { name: 'Juan & Maria', adminEmails: ['juan@example.com'], createdAt: FieldValue.serverTimestamp() });
batch.set(db.doc('sites/juan-and-maria/config/site'), { deadline, theme: 'golden' });
batch.set(db.doc('sites/juan-and-maria/config/content'), {
  ...details, couple: { first: 'Juan', second: 'Maria', monogram: 'J & M' }, updatedAt: FieldValue.serverTimestamp(),
});

// The original single-couple layout (before sites), for trying the move
batch.set(db.doc('config/site'), { deadline, theme: 'garden' });
batch.set(db.doc('config/content'), {
  ...details, couple: { first: 'Leo', second: 'Ana', monogram: 'L & A' }, updatedAt: FieldValue.serverTimestamp(),
});
batch.set(db.doc('admins/old-couple'), { email: 'ana@example.com' });
batch.set(db.doc('invites/PREVGS22'), { name: 'Old Guest', maxSeats: 2, table: '', createdAt: FieldValue.serverTimestamp() });
batch.set(db.doc('invites/PREVGS33'), { name: 'Another Old Guest', maxSeats: 1, table: '2', createdAt: FieldValue.serverTimestamp() });
batch.set(db.doc('rsvps/PREVGS22'), { attending: true, seats: 2, phone: '0917 000 0000', message: 'Hi!', submittedAt: FieldValue.serverTimestamp() });

await batch.commit();

console.log(`Seeded 2 sites (${guests.length} invites on /paolo-and-bea) and the original data.`);
console.log(`Superadmin: ${SUPER.email} / ${SUPER.password}   Couple: ${COUPLE.email} / ${COUPLE.password}`);
console.log('Try: http://localhost:5173/paolo-and-bea?code=PENDNG42  and  http://localhost:5173/admin');
