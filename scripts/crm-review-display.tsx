import React from 'react';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClientProfileView } from '../src/components/manager/ClientProfileView';
import { isPackageExpired } from '../src/lib/packageRules';
import { buildClientBalances } from '../src/lib/paymentBalances';
// tsx uses the classic JSX transform for components that rely on Next.js automatic JSX.
(globalThis as any).React = React;
const client = { id: 'audit-display', centerId: 'center-2', firstName: 'Audit', lastName: 'Cliente', phone: '', email: '', createdAt: '2026-01-01', status: 'active' } as any;
const pack = { id: 'display-a', clientId: client.id, centerId: client.centerId, packageId: 'display-def', totalSessions: 12, sessionsRemaining: 4, purchaseDate: new Date().toISOString().slice(0, 10), status: 'active' } as any;
const render = (pkgs: any[]) => renderToStaticMarkup(<ClientProfileView client={client} appointments={[]} services={[]} clientPackages={pkgs} packages={[]} measurements={[]} onBack={() => {}} onAssignPackage={() => {}} onLogMeasurement={() => {}} />);
const summary = (html: string) => html.match(/Solde Restant<\/span>\s*<span[^>]*>(\d+)/)?.[1];
const two = [pack, { ...pack, id: 'display-b', sessionsRemaining: 7 }];
const expired = { ...pack, purchaseDate: '2022-01-01' };
assert.equal(isPackageExpired(expired), true);
const rows = buildClientBalances({ centerId: 'center-2', clients: [client], clientPackages: two, payments: [], appointments: [], now: new Date() });
const findings = [
  { id: 'D01', title: 'Solde de la fiche avec plusieurs forfaits actifs', expected: rows[0].totalRemaining, actual: Number(summary(render(two))), result: Number(summary(render(two))) === rows[0].totalRemaining ? 'PASS' : 'FAIL' },
  { id: 'D02', title: 'Solde de la fiche avec un forfait expiré par la date', expected: 0, actual: Number(summary(render([expired]))), result: Number(summary(render([expired]))) === 0 ? 'PASS' : 'FAIL' },
];
assert.equal(findings[0].expected, 11);
await fs.mkdir('db-audit/out/crm-review-2026-11-05', { recursive: true });
await fs.writeFile('db-audit/out/crm-review-2026-11-05/display-probes.json', JSON.stringify(findings, null, 2));
for (const finding of findings) assert.equal(finding.result, 'PASS', JSON.stringify(finding));
console.log(JSON.stringify(findings));
const { withPendingBookingHolds } = await import('../src/lib/pendingBookingCapacity');
const { getSlotAvailability } = await import('../src/lib/bookingCapacityRules');
const service = { id: 'hold-service', type: 'aq8' } as any;
const pending = { id: 'hold', centerId: 'center-2', status: 'pending', service: 'aq8', bookingDate: '2026-11-09', bookingTime: '10:00' } as any;
const originals: any[] = [];
const capacity = withPendingBookingHolds(originals, [pending, { ...pending, id: 'foreign', centerId: 'center-1' }, { ...pending, id: 'done', status: 'accepted' }], [service], 'center-2');
assert.equal(originals.length, 0);
assert.equal(capacity.length, 1);
assert.equal(getSlotAvailability(capacity, [service], 'center-2', '2026-11-09T10:00', 'aq8').booked, 1);
assert.equal(withPendingBookingHolds(capacity, [pending], [service], 'center-2').length, 1);
console.log('Pending holds consume capacity without modifying appointment records or counting accepted requests twice.');
process.exit(0);
