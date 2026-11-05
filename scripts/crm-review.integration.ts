import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
const host = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8095';
assert(/^127\.0\.0\.1:\d+$/.test(host), 'Local emulator required');
process.env.FIRESTORE_EMULATOR_HOST = host;
process.env.FIREBASE_ADMIN_PROJECT_ID = 'demo-aq8-security';
process.env.EMAIL_NOTIFICATIONS_ENABLED = 'false';
const { getAdminDb } = await import('../src/lib/serverFirebaseAdmin');
const { mutateSessionBooking, rescheduleSessionBooking, rejectSessionBookingRequest } = await import('../src/lib/serverSessionBooking');
const { POST: publicReservation } = await import('../app/api/public-reservations/route');
const { getBookingSlotId } = await import('../src/lib/bookingCapacityRules');
const db = getAdminDb();
const env = await initializeTestEnvironment({ projectId: 'demo-aq8-security', firestore: { host: '127.0.0.1', port: Number(host.split(':')[1]), rules: await fs.readFile('firestore.rules', 'utf8') } });
const actor = { uid: 'audit-manager', name: 'Audit', role: 'center_manager', centerId: 'center-2' } as any;
const offer = { id: 'audit-offer', name: 'Audit AQ8', type: 'aq8', sessionsCount: 12, aq8Sessions: 12, wonderSessions: 0, price: 22000 };
const date = new Date(); date.setUTCDate(date.getUTCDate() + ((1 - date.getUTCDay() + 7) % 7 || 7) + 7);
const day = date.toISOString().slice(0, 10), at = (hour: string) => `${day}T${hour}`;
const slotPath = (hour: string) => `appointment_slots/center-2/slots/${getBookingSlotId(at(hour))}`;
const balance = async () => (await db.doc('client_packages/audit-pack').get()).data()!.sessionsRemaining;
const results: { name: string; result: 'PASS' }[] = [];
const test = async (name: string, run: () => Promise<void>) => { await run(); results.push({ name, result: 'PASS' }); console.log('ok - ' + name); };
const book = (id: string, hour: string) => mutateSessionBooking(actor, { action: 'book_appointment', centerId: 'center-2', clientId: 'audit-a', serviceId: 'audit-aq8', appointmentId: id, dateTime: at(hour) });
const cancel = (id: string) => mutateSessionBooking(actor, { action: 'cancel_appointment', centerId: 'center-2', appointmentId: id });
async function submitPublic(phone: string, hour: string) {
  const r = await publicReservation(new Request('http://localhost/api/public-reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ centerId: 'center-2', centerName: 'Audit OF', firstName: 'Audit', lastName: 'Client', phone, email: '', service: 'aq8', bookingDate: day, bookingTime: hour }) }));
  assert.equal(r.status, 201, await r.clone().text()); return (await r.json()).reservation;
}
try {
  await db.doc('centers/center-2').set({ id: 'center-2', name: 'Audit OF', status: 'active', services: ['aq8'], customPackages: [offer], bookingCapacity: { aq8: 10, wonder: 1 }, bookingHours: { '1': [{ start: '09:00', end: '19:00' }] } });
  await db.doc('users/audit-manager').set({ role: 'center_manager', centerId: 'center-2', active: true });
  for (const [id, phone] of [['audit-a', '0555000001'], ['audit-b', '0555000002']]) await db.doc('clients/' + id).set({ id, centerId: 'center-2', status: 'active', firstName: 'Audit', lastName: 'Client', phone });
  await db.doc('services/audit-aq8').set({ id: 'audit-aq8', type: 'aq8', name: 'AQ8', duration: 20 });
  await db.doc('client_packages/audit-pack').set({ id: 'audit-pack', clientId: 'audit-a', centerId: 'center-2', packageId: offer.id, totalSessions: 12, sessionsRemaining: 12, technologyCredits: { aq8: 12, wonder: 0 }, purchaseDate: new Date().toISOString().slice(0, 10), status: 'active' });
  const browser = env.authenticatedContext('audit-manager').firestore();
  await test('anonymous reads remain denied', async () => { await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'clients', 'audit-a'))); });
  await db.doc('booking_requests/audit-foreign').set({ centerId: 'center-1', firstName: 'Audit', lastName: 'Client', phone: '0555000001', service: 'aq8', bookingDate: day, bookingTime: '10:00', status: 'pending' });
  await test('requestId cannot bypass action or centre isolation', async () => {
    await assert.rejects(mutateSessionBooking(actor, { action: 'book_appointment', centerId: 'center-2', clientId: 'audit-a', appointmentId: 'audit-forbidden', serviceId: 'audit-aq8', dateTime: at('10:00'), requestId: 'audit-foreign' }));
    await assert.rejects(mutateSessionBooking(actor, { action: 'accept_booking_request', centerId: 'center-2', clientId: 'audit-a', appointmentId: 'audit-forbidden', serviceId: 'audit-aq8', dateTime: at('10:00'), requestId: 'audit-foreign' }));
    assert.equal((await db.doc('booking_requests/audit-foreign').get()).data()!.status, 'pending'); assert.equal(await balance(), 12);
  });
  await test('direct creation cannot bypass credits or slots', async () => {
    await assertFails(setDoc(doc(browser, 'appointments', 'audit-direct'), { id: 'audit-direct', clientId: 'audit-a', centerId: 'center-2', serviceId: 'audit-aq8', dateTime: at('11:00'), duration: 20, status: 'booked' }));
  });
  await book('audit-booked', '10:00');
  await test('direct reassignment and cancellation of debited bookings are denied', async () => {
    await assertFails(updateDoc(doc(browser, 'appointments', 'audit-booked'), { clientId: 'audit-b' }));
    await assertFails(updateDoc(doc(browser, 'appointments', 'audit-booked'), { status: 'cancelled', cancelledAt: new Date().toISOString(), cancelledByUserId: actor.uid, cancellationReason: 'Test' }));
    assert.equal(await balance(), 11); await cancel('audit-booked'); await cancel('audit-booked'); assert.equal(await balance(), 12);
  });
  await test('both slot registries are server-write-only in the target centres', async () => {
    for (const collection of ['appointment_slots', 'public_booking_slots']) await assertFails(setDoc(doc(browser, collection, 'center-2', 'slots', 'forged'), { centerId: 'center-2', counts: { aq8: 0, wonder: 0 } }));
  });
  let newRequest: any;
  await test('new visitor receives a pending request and a correctly scoped profile', async () => {
    newRequest = await submitPublic('0555999999', '12:00'); assert.equal(newRequest.status, 'pending');
    const request = (await db.doc('booking_requests/' + newRequest.reservationId).get()).data()!;
    assert.equal(request.status, 'pending'); assert.equal((await db.doc('clients/' + request.clientId).get()).data()!.centerId, 'center-2');
    assert.equal((await db.doc('appointments/' + newRequest.reservationId).get()).exists, false);
  });
  await test('malformed public input is rejected without a server failure', async () => {
    for (const value of [{}, null]) { const r = await publicReservation(new Request('http://localhost/api/public-reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) })); assert.equal(r.status, 400); }
  });
  let approvedId = '';
  await test('pending public request has no debit; manager confirmation debits exactly once', async () => {
    const before = await balance(), request = await submitPublic('0555000001', '13:00'); assert.equal(request.status, 'pending'); assert.equal(await balance(), before);
    approvedId = 'apt-' + request.reservationId;
    const input = { action: 'accept_booking_request', centerId: 'center-2', clientId: 'audit-a', appointmentId: approvedId, serviceId: 'audit-aq8', dateTime: at('13:00'), requestId: request.reservationId };
    await mutateSessionBooking(actor, input); await mutateSessionBooking(actor, input); assert.equal(await balance(), before - 1);
  });
  await test('cancelling a confirmed public request refunds once and releases its place', async () => {
    await cancel(approvedId); await cancel(approvedId); assert.equal(await balance(), 12);
    assert.equal((await db.doc(slotPath('13:00')).get()).exists, false);
  });
  await test('old request-prefixed public slot keys are released without inventing credits', async () => {
    await db.doc('appointments/audit-legacy-web').set({ id: 'audit-legacy-web', clientId: 'audit-a', centerId: 'center-2', serviceId: 'audit-aq8', serviceType: 'aq8', dateTime: at('11:00'), duration: 20, status: 'booked' });
    await db.doc(slotPath('11:00')).set({ appointments: { 'request-audit-legacy-web': { appointmentId: 'request-audit-legacy-web', requestId: 'audit-legacy-web', serviceId: 'audit-aq8', serviceType: 'aq8', source: 'booking_request', createdAt: '' } } });
    await cancel('audit-legacy-web'); assert.equal((await db.doc(slotPath('11:00')).get()).exists, false); assert.equal(await balance(), 12);
  });
  await test('foreign identity stays in its original centre and is sent for review', async () => {
    await db.doc('clients/audit-other-centre').set({ id: 'audit-other-centre', centerId: 'center-1', status: 'active', firstName: 'Audit', lastName: 'Client', phone: '0555888888' });
    const result = await submitPublic('0555888888', '14:00'), request = (await db.doc('booking_requests/' + result.reservationId).get()).data()!;
    assert.equal(result.status, 'pending'); assert.equal(request.clientId, null); assert.equal(request.identityReviewRequired, true);
    assert.equal((await db.doc('clients/audit-other-centre').get()).data()!.centerId, 'center-1');
  });
  await test('rescheduling moves capacity and never consumes a second credit', async () => {
    await book('audit-reschedule', '15:00'); const before = await balance();
    await rescheduleSessionBooking(actor, { centerId: 'center-2', appointmentId: 'audit-reschedule', clientId: 'audit-a', serviceId: 'audit-aq8', dateTime: at('16:00') });
    assert.equal(await balance(), before); assert.equal((await db.doc(slotPath('15:00')).get()).exists, false); assert.equal((await db.doc(slotPath('16:00')).get()).data()!.counts.aq8, 1);
    await assert.rejects(rescheduleSessionBooking(actor, { centerId: 'center-2', appointmentId: 'audit-reschedule', clientId: 'audit-b', serviceId: 'audit-aq8', dateTime: at('17:00') }));
    await cancel('audit-reschedule'); assert.equal(await balance(), 12);
  });
  await test('rejecting a pending request releases capacity and is idempotent', async () => {
    const input = { centerId: 'center-2', requestId: newRequest.reservationId };
    await rejectSessionBookingRequest(actor, input); await rejectSessionBookingRequest(actor, input);
    assert.equal((await db.doc(slotPath('12:00')).get()).exists, false); assert.equal(await balance(), 12);
  });
  await fs.mkdir('db-audit/out/crm-review-2026-11-05', { recursive: true });
  await fs.writeFile('db-audit/out/crm-review-2026-11-05/fixes-regression-results.json', JSON.stringify({ environment: 'emulator only', results }, null, 2));
} finally { await env.cleanup(); await db.terminate(); }
process.exit(0);
