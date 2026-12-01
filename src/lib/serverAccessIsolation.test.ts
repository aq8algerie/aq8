import assert from 'node:assert/strict';
import { initializeApp as initializeClientApp, deleteApp as deleteClientApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
} from 'firebase/auth';

const PROJECT_ID = 'demo-aq8-security';
const FIRESTORE_HOST = '127.0.0.1:8085';
const AUTH_HOST = '127.0.0.1:9099';
const AUTH_URL = `http://${AUTH_HOST}`;

process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIREBASE_ADMIN_PROJECT_ID = PROJECT_ID;
process.env.GCLOUD_PROJECT = PROJECT_ID;
process.env.EMAIL_NOTIFICATIONS_ENABLED = 'false';

type TestIdentity = {
  uid: string;
  token: string;
};

async function createIdentity(
  auth: ReturnType<typeof getAuth>,
  email: string,
): Promise<TestIdentity> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    email,
    'Security-Test-Password-2026!',
  );
  return {
    uid: credential.user.uid,
    token: await credential.user.getIdToken(),
  };
}

function authenticatedRequest(token: string, body?: Record<string, unknown>) {
  return new Request('http://localhost/api/crm-clients', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body || {}),
  });
}

async function testCase(name: string, run: () => Promise<void>) {
  await run();
  console.log(`ok - ${name}`);
}

async function run() {
  const clientApp = initializeClientApp({
    apiKey: 'security-emulator-key',
    authDomain: 'localhost',
    projectId: PROJECT_ID,
  }, 'aq8-server-security');
  const auth = getAuth(clientApp);
  connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

  const {
    CrmAccessError,
    verifyServerCrmAccess,
  } = await import('./serverCrmAccess');
  const { getAdminDb } = await import('./serverFirebaseAdmin');
  const { POST: mutateClients } = await import('../../app/api/crm-clients/route');
  const { POST: mutateOperations } = await import('../../app/api/crm-operations/route');
  const { POST: readSession } = await import('../../app/api/crm-session/route');
  const { POST: readFinanceSummary } = await import('../../app/api/crm-financial-summary/route');
  const { POST: readHistory } = await import('../../app/api/crm-legacy-history/route');
  const { POST: readTimeline } = await import('../../app/api/crm-client-timeline/route');
  const { POST: readReconciliation } = await import('../../app/api/crm-reconciliation/route');
  const { POST: mutateManagers } = await import('../../app/api/crm-managers/route');
  const { POST: readPortal } = await import('../../app/api/client-portal/route');
  const { POST: registerPortal } = await import('../../app/api/client-portal/register/route');
  const { getAdminAuthInstance } = await import('./serverFirebaseAdmin');
  const { POST: mutateCenterSettings } = await import('../../app/api/crm-center-settings/route');
  const { POST: createPublicReservation } = await import('../../app/api/public-reservations/route');

  try {
    const managerA = await createIdentity(auth, 'manager-a@security.test');
    const managerSuspended = await createIdentity(auth, 'manager-suspended@security.test');
    const managerWithoutCenter = await createIdentity(auth, 'manager-orphan@security.test');
    const inactiveManager = await createIdentity(auth, 'manager-inactive@security.test');
    const superAdmin = await createIdentity(auth, 'super-admin@security.test');
    const sidiOwner = await createIdentity(auth, 'contact@sculptfitcenter.com');
    const sidiStaff = await createIdentity(auth, 'sidi-staff@security.test');
    const portalMember = await createIdentity(auth, 'portal-member@security.test');

    const db = getAdminDb();
    const batch = db.batch();
    batch.set(db.collection('centers').doc('center-a'), {
      id: 'center-a',
      name: 'Centre A',
      city: 'Alger',
      address: 'Adresse Centre A',
      phone: '0550000000',
      email: 'center-a@example.com',
      imageUrl: '',
      services: ['aq8'],
      schedule: '08:00 - 18:00',
      description: 'Centre de test',
      status: 'active',
      bookingCapacity: { aq8: 2, wonder: 1 },
      bookingHours: {
        '0': [{ start: '08:00', end: '18:00' }],
        '1': [{ start: '08:00', end: '18:00' }],
        '2': [{ start: '08:00', end: '18:00' }],
        '3': [{ start: '08:00', end: '18:00' }],
        '4': [{ start: '08:00', end: '18:00' }],
        '5': [{ start: '08:00', end: '18:00' }],
        '6': [{ start: '08:00', end: '18:00' }],
      },
    });
    batch.set(db.collection('centers').doc('center-b'), {
      id: 'center-b',
      name: 'Centre B',
      status: 'active',
    });
    batch.set(db.collection('centers').doc('center-suspended'), {
      id: 'center-suspended',
      name: 'Centre suspendu',
      status: 'suspended',
    });
    batch.set(db.collection('services').doc('service-aq8'), {
      id: 'service-aq8',
      name: 'AQ8',
      type: 'aq8',
      duration: 20,
      price: 3000,
      description: 'Service de test',
    });
    batch.set(db.collection('clients').doc('privacy-client'), {
      id: 'privacy-client',
      firstName: 'Client',
      lastName: 'Confidentiel',
      phone: '0550333444',
      email: 'privacy-client@example.com',
      centerId: 'center-a',
      createdAt: '2026-07-01',
      status: 'active',
    });
    batch.set(db.collection('client_packages').doc('privacy-package'), {
      id: 'privacy-package',
      clientId: 'privacy-client',
      packageId: 'package-aq8',
      centerId: 'center-a',
      sessionsRemaining: 0,
      totalSessions: 5,
      purchaseDate: '2026-06-01',
      status: 'completed',
    });
    batch.set(db.collection('appointments').doc('privacy-appointment'), {
      id: 'privacy-appointment',
      clientId: 'privacy-client',
      serviceId: 'service-aq8',
      centerId: 'center-a',
      dateTime: '2026-08-01T10:00',
      duration: 20,
      status: 'booked',
    });
    batch.set(db.collection('users').doc(managerA.uid), {
      uid: managerA.uid,
      email: 'manager-a@security.test',
      role: 'center_manager',
      centerId: 'center-a',
      active: true,
      name: 'Manager A',
    });
    batch.set(db.collection('users').doc(managerSuspended.uid), {
      uid: managerSuspended.uid,
      email: 'manager-suspended@security.test',
      role: 'center_manager',
      centerId: 'center-suspended',
      active: true,
      name: 'Manager suspendu',
    });
    batch.set(db.collection('users').doc(managerWithoutCenter.uid), {
      uid: managerWithoutCenter.uid,
      email: 'manager-orphan@security.test',
      role: 'center_manager',
      centerId: null,
      active: true,
      name: 'Manager sans centre',
    });
    batch.set(db.collection('users').doc(inactiveManager.uid), {
      uid: inactiveManager.uid,
      email: 'manager-inactive@security.test',
      role: 'center_manager',
      centerId: 'center-a',
      active: false,
      name: 'Manager inactif',
    });
    batch.set(db.collection('users').doc(superAdmin.uid), {
      uid: superAdmin.uid,
      email: 'super-admin@security.test',
      role: 'super_admin',
      centerId: null,
      active: true,
      name: 'Super Admin',
    });
    batch.set(db.collection('centers').doc('center-5'), {
      id: 'center-5', status: 'active', services: ['aq8'],
    });
    for (const [identity, email] of [
      [sidiOwner, 'contact@sculptfitcenter.com'],
      [sidiStaff, 'sidi-staff@security.test'],
    ] as const) {
      batch.set(db.collection('users').doc(identity.uid), {
        uid: identity.uid, email, role: 'center_manager', centerId: 'center-5', active: true,
      });
    }
    await batch.commit();
    await testCase('financial aggregates include reversals and enforce center permissions', async () => {
      const date = new Date().toISOString().slice(0, 10);
      const before = await (await readFinanceSummary(authenticatedRequest(managerA.token, { centerId: 'center-a' }))).json();
      await db.collection('payments').doc('summary-payment').set({ centerId: 'center-a', clientId: 'privacy-client', date, amount: 12000 });
      await db.collection('payments').doc('summary-reversal').set({ centerId: 'center-a', clientId: 'privacy-client', date, amount: -2000 });
      await db.collection('payments').doc('legacy-payment-summary').set({ centerId: 'center-a', clientId: 'privacy-client', date, amount: 900000 });
      await db.collection('payments').doc('flagged-summary').set({ centerId: 'center-a', clientId: 'privacy-client', date, amount: 800000, historicalOnly: true });
      await db.collection('payments').doc('demo-summary').set({ centerId: 'center-a', clientId: 'privacy-client', date, amount: 107000, reportingExcluded: true });
      const response = await readFinanceSummary(authenticatedRequest(managerA.token, { centerId: 'center-a' }));
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.month, before.month + 10000);
      assert.equal(result.year, before.year + 10000);
      assert.equal(result.trend.at(-1).value, result.month);
      await db.collection('clients').doc('privacy-client').update({ gender: 'F' });
      const women = await (await readFinanceSummary(authenticatedRequest(managerA.token, { centerId: 'center-a', gender: 'F' }))).json();
      assert.equal(women.month, 10000);
      assert.equal((await readFinanceSummary(authenticatedRequest(managerA.token, { centerId: 'center-5' }))).status, 403);
      assert.equal((await readFinanceSummary(authenticatedRequest(sidiStaff.token, { centerId: 'center-5' }))).status, 403);
      await db.collection('users').doc(managerA.uid).update({ financeRead: false });
      assert.equal((await readFinanceSummary(authenticatedRequest(managerA.token, { centerId: 'center-a' }))).status, 403);
      await db.collection('users').doc(managerA.uid).update({ financeRead: true });
    });
    await testCase('historical journals preserve signs, isolate centers, paginate and enforce owner privacy', async () => {
      const source = { file: 'history.pdf', sha256: 'test', page: 3, technicalPage: 10, legacyId: '1' };
      await db.collection('legacy_financial_operations').doc('hist-a').set({ centerId: 'center-a', clientId: 'privacy-client', clientName: 'Amélie', date: '2026-01-01', type: 'Paiement', amount: -7000, comment: 'Débit ancien', source });
      await db.collection('legacy_financial_operations').doc('hist-b').set({ centerId: 'center-b', clientId: 'foreign', clientName: 'FOREIGN_PRIVATE', date: '2026-01-01', type: 'Bonus', amount: 1000, comment: '', source });
      const historyBatch = db.batch();
      for (let i = 0; i < 55; i++) historyBatch.set(db.collection('legacy_reservations').doc(`history-${i}`), { centerId: 'center-a', clientId: 'privacy-client', clientName: 'A', date: '2026-01-01', type: 'Annulée', source: { ...source, legacyId: String(i) } });
      await historyBatch.commit();
      const payload = { centerId: 'center-a', kind: 'finance', search: 'amelie', from: '2026-01-01', to: '2026-01-01' };
      assert.equal((await readHistory(authenticatedRequest('', payload))).status, 401);
      assert.equal((await readHistory(authenticatedRequest(managerA.token, { ...payload, centerId: 'center-b' }))).status, 403);
      assert.equal((await readHistory(authenticatedRequest(sidiStaff.token, { centerId: 'center-5', kind: 'finance' }))).status, 403);
      assert.equal((await readHistory(authenticatedRequest(sidiOwner.token, { centerId: 'center-5', kind: 'finance' }))).status, 200);
      const response = await readHistory(authenticatedRequest(managerA.token, payload));
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.total, 1); assert.equal(data.rows[0].amount, -7000);
      assert.equal(data.summary.types.Paiement.negative, -7000);
      assert.equal(data.rows[0].source.page, 3);
      assert.equal(JSON.stringify(data).includes('FOREIGN_PRIVATE'), false);
      // The cache must not bypass a permission change.
      await db.collection('users').doc(managerA.uid).update({ financeRead: false });
      assert.equal((await readHistory(authenticatedRequest(managerA.token, payload))).status, 403);
      assert.equal((await readHistory(authenticatedRequest(managerA.token, { centerId: 'center-a', kind: 'reservations' }))).status, 200);
      await db.collection('users').doc(managerA.uid).update({ financeRead: true });
      assert.equal((await readHistory(authenticatedRequest(managerA.token, { ...payload, from: 'wrong' }))).status, 400);
      const firstPage = await (await readHistory(authenticatedRequest(managerA.token, { centerId: 'center-a', kind: 'reservations', page: 1 }))).json();
      const secondPage = await (await readHistory(authenticatedRequest(managerA.token, { centerId: 'center-a', kind: 'reservations', page: 2 }))).json();
      assert.equal(firstPage.total, 55); assert.equal(firstPage.rows.length, 50); assert.equal(secondPage.rows.length, 5);
      assert.equal(new Set([...firstPage.rows, ...secondPage.rows].map(r => r.id)).size, 55);
      const adminPage = await (await readHistory(authenticatedRequest(superAdmin.token, { centerId: 'center-b', kind: 'finance' }))).json();
      assert.equal(adminPage.total, 1);
      assert.equal(adminPage.rows[0].amount, 1000);
      await db.collection('appointments').doc('legacy-reservation-test').set({ id: 'legacy-reservation-test', centerId: 'center-a', status: 'booked' });
      assert.equal((await mutateOperations(authenticatedRequest(managerA.token, { action: 'complete_appointment', centerId: 'center-a', appointmentId: 'legacy-reservation-test' }))).status, 409);
    });
    await testCase('client timeline paginates both origins and redacts finances before serialization', async () => {
      const payload = { centerId: 'center-a', clientId: 'privacy-client' };
      assert.equal((await readTimeline(authenticatedRequest('', payload))).status, 401);
      assert.equal((await readTimeline(authenticatedRequest(managerA.token, { ...payload, centerId: 'center-b' }))).status, 403);
      assert.equal((await readTimeline(authenticatedRequest(managerA.token, { ...payload, clientId: 'foreign' }))).status, 404);
      assert.equal((await readTimeline(authenticatedRequest(managerA.token, { ...payload, from: '2026-02-30' }))).status, 400);
      const first = await (await readTimeline(authenticatedRequest(managerA.token, { ...payload, kind: 'reservation', origin: 'legacy' }))).json();
      const second = await (await readTimeline(authenticatedRequest(managerA.token, { ...payload, kind: 'reservation', origin: 'legacy', page: 2 }))).json();
      assert.equal(first.total, 55); assert.equal(first.rows.length, 30); assert.equal(second.rows.length, 25);
      assert.equal(new Set([...first.rows, ...second.rows].map(r => r.id)).size, 55);
      const finance = await (await readTimeline(authenticatedRequest(managerA.token, { ...payload, kind: 'payment' }))).json();
      assert.ok(finance.rows.some(r => r.amount === -7000 && r.origin === 'legacy'));
      assert.ok(!JSON.stringify(finance).includes('FOREIGN_PRIVATE'));
      await db.collection('users').doc(managerA.uid).update({ financeRead: false });
      const staff = await (await readTimeline(authenticatedRequest(managerA.token, { ...payload, kind: 'payment' }))).json();
      assert.equal(staff.financialVisible, false); assert.equal(staff.total, 0);
      await db.collection('users').doc(managerA.uid).update({ financeRead: true });
      await db.collection('clients').doc('sidi-timeline').set({ centerId: 'center-5' });
      await db.collection('payments').doc('sidi-timeline-payment').set({ centerId: 'center-5', clientId: 'sidi-timeline', amount: 987654, date: '2026-10-21', reason: 'OWNER_ONLY_SECRET' });
      const sidiPayload = { centerId: 'center-5', clientId: 'sidi-timeline' };
      const hidden = await (await readTimeline(authenticatedRequest(sidiStaff.token, sidiPayload))).json();
      assert.equal(hidden.financialVisible, false); assert.ok(!JSON.stringify(hidden).includes('987654')); assert.ok(!JSON.stringify(hidden).includes('OWNER_ONLY_SECRET'));
      const visible = await (await readTimeline(authenticatedRequest(sidiOwner.token, sidiPayload))).json();
      assert.equal(visible.financialVisible, true); assert.equal(visible.rows[0].amount, 987654);
      assert.equal((await readTimeline(authenticatedRequest(superAdmin.token, sidiPayload))).status, 200);
      const statement = await (await readTimeline(authenticatedRequest(managerA.token, { ...payload, mode: 'statement' }))).json();
      assert.ok(statement.statement.events.filter(e => e.origin === 'legacy' && e.kind === 'reservation').length === 55, 'The statement includes all pages');
      assert.equal((await readTimeline(authenticatedRequest(managerA.token, { ...payload, mode: 'statement', origin: 'legacy' }))).status, 400);
      const hiddenStatement = await (await readTimeline(authenticatedRequest(sidiStaff.token, { ...sidiPayload, mode: 'statement' }))).json();
      assert.equal(hiddenStatement.statement.financialVisible, false);
      assert.ok(!('netReceipts' in hiddenStatement.statement.summary));
      assert.ok(!JSON.stringify(hiddenStatement).includes('987654'));
      assert.ok(!JSON.stringify(hiddenStatement).includes('OWNER_ONLY_SECRET'));
      assert.equal((await readTimeline(authenticatedRequest(managerA.token, { ...sidiPayload, mode: 'statement' }))).status, 403);
    });
    await testCase('reconciliation enforces center and financial permissions even after cache warm-up', async () => {
      const payload = { centerId: 'center-a' };
      assert.equal((await readReconciliation(authenticatedRequest('', payload))).status, 401);
      assert.equal((await readReconciliation(authenticatedRequest(managerA.token, { centerId: 'center-b' }))).status, 403);
      assert.equal((await readReconciliation(authenticatedRequest(sidiStaff.token, { centerId: 'center-5' }))).status, 403);
      const response = await readReconciliation(authenticatedRequest(managerA.token, payload));
      assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
      const data = await response.json(); assert.ok(Array.isArray(data.rows)); assert.ok(!JSON.stringify(data).includes('FOREIGN_PRIVATE'));
      await db.collection('users').doc(managerA.uid).update({ financeRead: false });
      assert.equal((await readReconciliation(authenticatedRequest(managerA.token, payload))).status, 403);
      await db.collection('users').doc(managerA.uid).update({ financeRead: true });
      assert.equal((await readReconciliation(authenticatedRequest(managerA.token, { ...payload, problem: '__proto__' }))).status, 400);
      assert.equal((await readReconciliation(authenticatedRequest(sidiOwner.token, { centerId: 'center-5' }))).status, 200);
    });
    await testCase('manager provisioning cannot overwrite a super admin or invent a center', async () => {
      const payload = { action: 'upsert', name: 'Test', email: 'super-admin@security.test', centerId: 'center-a', active: true };
      assert.equal((await mutateManagers(authenticatedRequest(superAdmin.token, payload))).status, 409);
      assert.equal((await db.collection('users').doc(superAdmin.uid).get()).data()?.role, 'super_admin');
      assert.equal((await mutateManagers(authenticatedRequest(superAdmin.token, { ...payload, email: 'new-manager@security.test', centerId: 'missing-center' }))).status, 404);
    });

    await db.collection('clients').doc('portal-member').set({
      email: 'portal-member@security.test', centerId: 'center-a', status: 'active',
      firstName: 'Test', lastName: 'Adhérent', notes: 'INTERNAL_SECRET', pin: 'SECRET_PIN',
      followUps: [{ notes: 'INTERNAL_SECRET' }],
    });
    await db.collection('client_packages').doc('portal-package').set({
      clientId: 'portal-member', centerId: 'center-a', status: 'active', sessionsRemaining: 4,
      cancellationNotes: 'INTERNAL_SECRET', activatedByUserId: 'staff-private-id',
    });
    await db.collection('payments').doc('portal-foreign').set({
      clientId: 'portal-member', centerId: 'center-b', amount: 999,
    });
    await testCase('portal rejects unverified identities before returning member data', async () => {
      const response = await readPortal(authenticatedRequest(portalMember.token));
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'EMAIL_VERIFICATION_REQUIRED');
    });
    await getAdminAuthInstance().updateUser(portalMember.uid, { emailVerified: true });
    const verifiedCredential = await signInWithEmailAndPassword(auth, 'portal-member@security.test', 'Security-Test-Password-2026!');
    const verifiedToken = await verifiedCredential.user.getIdToken(true);
    await testCase('portal reads canonical packages and excludes foreign and internal data', async () => {
      const response = await readPortal(authenticatedRequest(verifiedToken));
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.ok, true);
      assert.equal(body.clientPackages[0].sessionsRemaining, 4);
      assert.equal(body.payments.length, 0);
      assert.equal(JSON.stringify(body).includes('INTERNAL_SECRET'), false);
      assert.equal('pin' in body.client, false);
    });
    await testCase('payment activation, reservation, attendance and cancellation keep exact credits through the API', async () => {
      const offer = { id: 'api-target-offer', name: '8 AQ8 + 1 Wonder', type: 'mix', sessionsCount: 9, aq8Sessions: 8, wonderSessions: 1, price: 15000 };
      await db.doc('centers/center-2').set({ status: 'active', services: ['aq8', 'wonder'], customPackages: [offer], customActivePackages: [offer.id], customActiveServices: ['api-target-aq8'], bookingCapacity: { aq8: 10, wonder: 10 }, bookingHours: { '1': [{ start: '09:00', end: '19:00' }] } });
      await db.doc('clients/api-target-client').set({ centerId: 'center-2', firstName: 'Test', lastName: 'Cliente', status: 'active' });
      await db.doc('services/api-target-aq8').set({ name: 'AQ8', type: 'aq8', duration: 20 });
      const call = async (body: Record<string, unknown>) => {
        const response = await mutateOperations(authenticatedRequest(superAdmin.token, { centerId: 'center-2', ...body }));
        const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data;
      };
      await call({ action: 'record_payment', paymentId: 'api-target-payment', clientPackageId: 'api-target-pack', clientId: 'api-target-client', packageId: offer.id, amount: 15000,
        method: 'cash', receiptNumber: 'TEST-TARGET-RECEIPT', date: new Date().toISOString().slice(0, 10), autoActivatePackage: true });
      assert.deepEqual((await db.doc('client_packages/api-target-pack').get()).data()?.technologyCredits, { aq8: 8, wonder: 1 });
      const booking = { action: 'book_appointment', clientId: 'api-target-client', serviceId: 'api-target-aq8', appointmentId: 'api-target-appointment', dateTime: '2026-11-09T10:00' };
      await call(booking); await call(booking);
      await call({ action: 'complete_appointment', appointmentId: booking.appointmentId, clientPackageId: 'none' });
      await call({ action: 'complete_appointment', appointmentId: booking.appointmentId, clientPackageId: 'none' });
      assert.equal((await db.doc('client_packages/api-target-pack').get()).data()?.sessionsRemaining, 8);
      await call({ ...booking, appointmentId: 'api-target-cancelled', dateTime: '2026-11-09T11:00' });
      await call({ action: 'cancel_appointment', appointmentId: 'api-target-cancelled' });
      await call({ action: 'cancel_appointment', appointmentId: 'api-target-cancelled' });
      assert.equal((await db.doc('client_packages/api-target-pack').get()).data()?.sessionsRemaining, 8);
      const forbidden = await mutateOperations(authenticatedRequest(managerA.token, { ...booking, centerId: 'center-2', appointmentId: 'api-forbidden' }));
      assert.equal(forbidden.status, 403);
    });
    await testCase('portal follows only a reciprocal confirmed merge to the canonical profile', async () => {
      await db.doc('centers/center-2').set({ status: 'active', customPackages: [{ id: 'portal-canonical-offer', name: '8 AQ8 + 1 Wonder', type: 'mix' }] });
      await db.doc('clients/portal-canonical').set({ email: 'canonical@security.test', centerId: 'center-2', status: 'active', firstName: 'Canonical',
        mergedClientIds: ['portal-member'], mergedProfiles: { 'portal-member': { auditId: 'confirmed-portal-merge' } } });
      await db.doc('clients/portal-member').update({ status: 'archived', mergedIntoClientId: 'portal-canonical', mergeAuditId: 'confirmed-portal-merge' });
      await db.doc('client_packages/portal-canonical-package').set({ clientId: 'portal-canonical', centerId: 'center-2', packageId: 'portal-canonical-offer', sessionsRemaining: 9, totalSessions: 9, technologyCredits: { aq8: 8, wonder: 1 } });
      const response = await readPortal(authenticatedRequest(verifiedToken));
      const body = await response.json();
      assert.equal(body.ok, true); assert.equal(body.client.id, 'portal-canonical');
      assert.equal(body.clientPackages[0].packageName, '8 AQ8 + 1 Wonder');
      assert.deepEqual(body.clientPackages[0].technologyCredits, { aq8: 8, wonder: 1 });
      await db.doc('clients/portal-canonical').update({ mergedProfiles: {} });
      assert.equal((await (await readPortal(authenticatedRequest(verifiedToken))).json()).ok, false);
      await db.doc('clients/portal-member').set({ email: 'portal-member@security.test', centerId: 'center-a', status: 'active', firstName: 'Test', lastName: 'Adhérent' });
      await db.doc('clients/portal-canonical').delete();
      await db.doc('client_packages/portal-canonical-package').delete();
    });
    await testCase('portal refuses ambiguous, suspended and revoked member access', async () => {
      await db.collection('clients').doc('portal-duplicate').set({ email: 'portal-member@security.test', centerId: 'center-b', status: 'active' });
      assert.equal((await readPortal(authenticatedRequest(verifiedToken))).status, 409);
      await db.collection('clients').doc('portal-duplicate').delete();
      await db.collection('clients').doc('portal-member').update({ status: 'suspended' });
      assert.equal((await readPortal(authenticatedRequest(verifiedToken))).status, 200);
      await db.collection('clients').doc('portal-member').update({ status: 'active' });
      await getAdminAuthInstance().updateUser(portalMember.uid, { emailVerified: false });
      assert.equal((await readPortal(authenticatedRequest(verifiedToken))).status, 403);
    });
    await testCase('registration reveals no CRM membership or member name', async () => {
      const response = await registerPortal(new Request('http://localhost/api/client-portal/register', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'unknown-member@security.test', password: 'Security-Test-Password-2026!' }),
      }));
      assert.equal(response.status, 200);
      const user = await getAdminAuthInstance().getUserByEmail('unknown-member@security.test');
      assert.equal(user.emailVerified, false);
      assert.equal(user.displayName, 'Adhérent');
    });

    await testCase('CRM session login checks role, center and financial privacy without exposing internal data', async () => {
      assert.equal((await readSession(authenticatedRequest(''))).status, 401);
      const staff = await readSession(authenticatedRequest(sidiStaff.token));
      assert.equal(staff.status, 200);
      assert.match(staff.headers.get('Cache-Control') || '', /no-store/);
      const { profile } = await staff.json();
      assert.deepEqual(Object.keys(profile).sort(), ['uid', 'role', 'centerId', 'name', 'canReadFinances'].sort());
      assert.equal(profile.uid, sidiStaff.uid);
      assert.equal(profile.centerId, 'center-5');
      assert.equal(profile.canReadFinances, false);
      const owner = await (await readSession(authenticatedRequest(sidiOwner.token))).json();
      assert.equal(owner.profile.canReadFinances, true);
      assert.equal((await readSession(authenticatedRequest(managerSuspended.token))).status, 403);
      assert.equal((await readSession(authenticatedRequest(inactiveManager.token))).status, 403);
    });

    await testCase('a temporary Auth verification outage returns retryable service unavailable', async () => {
      const adminAuth = getAdminAuthInstance();
      const original = adminAuth.verifyIdToken;
      adminAuth.verifyIdToken = async () => { throw Object.assign(new Error('Temporary Auth outage'), { code: 'auth/internal-error' }); };
      try {
        assert.equal((await readSession(authenticatedRequest(sidiStaff.token))).status, 503);
      } finally {
        adminAuth.verifyIdToken = original;
      }
    });

    await testCase('Sidi Yahia financial permissions are verified on the server', async () => {
      const owner = await verifyServerCrmAccess(authenticatedRequest(sidiOwner.token), ['center_manager']);
      const staff = await verifyServerCrmAccess(authenticatedRequest(sidiStaff.token), ['center_manager']);
      assert.equal(owner.canReadFinances, true);
      assert.equal(staff.canReadFinances, false);
      const response = await mutateOperations(authenticatedRequest(sidiStaff.token, {
        action: 'reverse_payment', centerId: 'center-5', paymentId: 'sidi-payment',
      }));
      assert.equal(response.status, 403);
      const offer = { id: 'sidi-test-offer', name: 'Forfait test', type: 'aq8', sessionsCount: 8, price: 15000 };
      await db.doc('centers/center-5').set({ customPackages: [offer], customActivePackages: [offer.id] }, { merge: true });
      await db.doc('clients/sidi-payment-client').set({ centerId: 'center-5', firstName: 'Test', lastName: 'Cliente', status: 'active' });
      const payment = {
        action: 'record_payment', centerId: 'center-5', paymentId: 'sidi-staff-payment',
        clientId: 'sidi-payment-client', packageId: offer.id, amount: offer.price, method: 'cash',
        receiptNumber: 'TEST-SIDI-STAFF', date: new Date().toISOString().slice(0, 10),
        autoActivatePackage: true, clientPackageId: 'sidi-staff-client-package',
      };
      const recorded = await mutateOperations(authenticatedRequest(sidiStaff.token, payment));
      const data = await recorded.json();
      assert.equal(recorded.status, 200, JSON.stringify(data));
      assert.equal(data.packageActivated, true);
      assert.equal((await db.doc('payments/sidi-staff-payment').get()).data()?.recordedByUserId, sidiStaff.uid);
      assert.equal((await readFinanceSummary(authenticatedRequest(sidiStaff.token, { centerId: 'center-5' }))).status, 403);
    });


    await testCase('valid active manager tokens are accepted by the server', async () => {
      const profile = await verifyServerCrmAccess(
        authenticatedRequest(managerA.token),
        ['center_manager'],
      );
      assert.equal(profile.uid, managerA.uid);
      assert.equal(profile.centerId, 'center-a');
    });

    await testCase('suspended centers are denied by server APIs, not only the UI', async () => {
      await assert.rejects(
        verifyServerCrmAccess(
          authenticatedRequest(managerSuspended.token),
          ['center_manager'],
        ),
        (error: unknown) => (
          error instanceof CrmAccessError
          && error.statusCode === 403
          && error.message.includes('suspendu')
        ),
      );

      const response = await mutateClients(authenticatedRequest(managerSuspended.token, {
        action: 'upsert',
        centerId: 'center-suspended',
        client: {},
      }));
      assert.equal(response.status, 403);
    });

    await testCase('manager profiles without a center are denied', async () => {
      await assert.rejects(
        verifyServerCrmAccess(
          authenticatedRequest(managerWithoutCenter.token),
          ['center_manager'],
        ),
        (error: unknown) => error instanceof CrmAccessError && error.statusCode === 403,
      );
    });

    await testCase('inactive manager profiles are denied', async () => {
      await assert.rejects(
        verifyServerCrmAccess(
          authenticatedRequest(inactiveManager.token),
          ['center_manager'],
        ),
        (error: unknown) => error instanceof CrmAccessError && error.statusCode === 403,
      );
    });

    await testCase('manager APIs reject cross-center payloads', async () => {
      const response = await mutateClients(authenticatedRequest(managerA.token, {
        action: 'upsert',
        centerId: 'center-b',
        client: {
          firstName: 'Intrus',
          lastName: 'Centre B',
          phone: '0550000000',
        },
      }));
      assert.equal(response.status, 403);
    });

    await testCase('follow-up writes are isolated, audited, idempotent and reject stale edits', async () => {
      const payload = { action: 'log_follow_up', centerId: 'center-a', clientId: 'privacy-client', operationId: 'follow-up-1', expectedLastId: null, outcome: 'no_answer', notes: 'Rappeler', nextContactDate: null };
      const response = await mutateClients(authenticatedRequest(managerA.token, payload));
      assert.equal(response.status, 201);
      assert.equal((await mutateClients(authenticatedRequest(managerA.token, payload))).status, 200);
      const saved = (await db.collection('clients').doc('privacy-client').get()).data();
      assert.equal(saved?.followUps.length, 1);
      assert.equal(saved?.followUps[0].createdByUserId, managerA.uid);
      const audit = await db.collection('audit_logs').where('action', '==', 'LOG_CLIENT_FOLLOW_UP').get();
      assert.equal(audit.docs.filter(doc => doc.data().followUp?.id === 'follow-up-1').length, 1);
      const clientIdentity = await createIdentity(auth, 'privacy-client@example.com');
      await getAdminAuthInstance().updateUser(clientIdentity.uid, { emailVerified: true });
      const privacyCredential = await signInWithEmailAndPassword(auth, 'privacy-client@example.com', 'Security-Test-Password-2026!');
      const privacyToken = await privacyCredential.user.getIdToken(true);
      const { POST: readClientPortal } = await import('../../app/api/client-portal/route');
      const portalResponse = await readClientPortal(authenticatedRequest(privacyToken));
      assert.equal(portalResponse.status, 200);
      const portalBody = await portalResponse.json();
      assert.equal(portalBody.ok, true);
      assert.equal('followUps' in portalBody.client, false);
      assert.equal(JSON.stringify(portalBody).includes('Rappeler'), false);
      assert.equal((await mutateClients(authenticatedRequest(managerA.token, { ...payload, operationId: 'follow-up-2' }))).status, 409);
      assert.equal((await mutateClients(authenticatedRequest(managerA.token, { ...payload, centerId: 'center-b' }))).status, 403);
      assert.equal((await mutateClients(authenticatedRequest(managerA.token, { ...payload, operationId: 'follow-up-3', clientId: 'unknown-client' }))).status, 404);
      await db.collection('clients').doc('privacy-client').update({ status: 'suspended' });
      assert.equal((await mutateClients(authenticatedRequest(managerA.token, { ...payload, operationId: 'follow-up-4', expectedLastId: 'follow-up-1' }))).status, 409);
      await db.collection('clients').doc('privacy-client').update({ status: 'active' });
    });

    await testCase('center settings use the authenticated API with strict isolation', async () => {
      const ownCenterResponse = await mutateCenterSettings(new Request(
        'http://localhost/api/crm-center-settings',
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${managerA.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            centerId: 'center-a',
            updates: { phone: '0550111111' },
          }),
        },
      ));
      assert.equal(ownCenterResponse.status, 200);
      const crossCenterResponse = await mutateCenterSettings(new Request(
        'http://localhost/api/crm-center-settings',
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${managerA.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            centerId: 'center-b',
            updates: { phone: '0550222222' },
          }),
        },
      ));
      assert.equal(crossCenterResponse.status, 403);
      const externalImageResponse = await mutateCenterSettings(new Request(
        'http://localhost/api/crm-center-settings',
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${managerA.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            centerId: 'center-a',
            updates: { imageUrl: 'https://tracker.example/center.png' },
          }),
        },
      ));
      assert.equal(externalImageResponse.status, 400);
    });

    await testCase('public reservations honor configured Friday hours without revealing CRM data', async () => {
      const bookingDate = new Date();
      bookingDate.setDate(bookingDate.getDate() + ((5 - bookingDate.getDay() + 7) % 7 || 7));
      const date = bookingDate.toISOString().slice(0, 10);
      const response = await createPublicReservation(new Request(
        'http://localhost/api/public-reservations',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            centerId: 'center-a',
            centerName: 'Centre A',
            firstName: 'Visiteur',
            lastName: 'Test',
            phone: '0550333444',
            email: 'visitor@example.com',
            service: 'aq8',
            bookingDate: date,
            bookingTime: '10:00',
          }),
        },
      ));
      assert.equal(response.status, 201);
      const body = await response.json() as Record<string, unknown>;
      const serialized = JSON.stringify(body).toLowerCase();
      assert.equal('warning' in body, false);
      assert.equal(serialized.includes('forfait'), false);
      assert.equal(serialized.includes('client existant'), false);
      await db.collection('centers').doc('center-a').update({ 'bookingHours.5': [] });
      const closedResponse = await createPublicReservation(new Request('http://localhost/api/public-reservations', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ centerId: 'center-a', centerName: 'Centre A', firstName: 'Visiteur', lastName: 'Test', phone: '0550333444', email: 'visitor@example.com', service: 'aq8', bookingDate: date, bookingTime: '11:00' }),
      }));
      assert.equal(closedResponse.status, 400);
      assert.match((await closedResponse.json()).error, /horaires/);
    });

    await testCase('super admin tokens retain the explicit network role', async () => {
      const profile = await verifyServerCrmAccess(
        authenticatedRequest(superAdmin.token),
        ['super_admin'],
      );
      assert.equal(profile.role, 'super_admin');
      assert.equal(profile.centerId, null);
    });

    await testCase('missing and forged bearer tokens are rejected', async () => {
      await assert.rejects(
        verifyServerCrmAccess(
          new Request('http://localhost/api/crm-clients'),
          ['center_manager'],
        ),
        (error: unknown) => error instanceof CrmAccessError && error.statusCode === 401,
      );
      await assert.rejects(
        verifyServerCrmAccess(
          authenticatedRequest('forged-token'),
          ['center_manager'],
        ),
        (error: unknown) => error instanceof CrmAccessError && error.statusCode === 401,
      );
    });
  } finally {
    await deleteClientApp(clientApp);
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
