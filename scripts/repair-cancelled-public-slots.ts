import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { Firestore } from 'firebase-admin/firestore';
import { OAuth2Client } from 'google-auth-library';
import { getBookingSlotId, getCenterBookingCapacity } from '../src/lib/bookingCapacityRules';
import { removeBookingEntries, readBookingEntries } from '../src/lib/serverBookingSlots';
import type { Center } from '../src/types';

const execute = process.argv.includes('--execute');
assert(process.argv.slice(2).every(a => a === '--execute'));
const require = createRequire(import.meta.url);
const auth = require(path.join(process.env.APPDATA!, 'npm/node_modules/firebase-tools/lib/auth.js'));
const owner = auth.getAllAccounts().find((a: any) => a.user.email === 'aq8algerie@gmail.com');
assert(owner, 'Reconnexion du propriétaire nécessaire');
const token = await auth.getAccessToken(owner.tokens.refresh_token, []);
const project = 'aq8algerie-4f675';
const oauth = new OAuth2Client();
oauth.setCredentials({ access_token: token.access_token });
const db = new Firestore({ projectId: project, authClient: oauth });
const out = path.resolve('db-audit/out/crm-review-2026-11-05/slot-repair');
await fs.mkdir(out, { recursive: true });
const results: unknown[] = [];
for (const centerId of ['center-1', 'center-2']) {
  const appointments = await db.collection('appointments').where('centerId', '==', centerId).where('createdSource', '==', 'web_public').get();
  for (const candidate of appointments.docs.filter(d => d.data().status === 'cancelled')) {
    const result = await db.runTransaction(async tx => {
      const aDoc = await tx.get(candidate.ref), a = aDoc.data();
      if (!a || a.status !== 'cancelled' || a.centerId !== centerId || a.createdSource !== 'web_public') return null;
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(a.dateTime || '')) return null;
      const slotId = getBookingSlotId(a.dateTime);
      const slotRef = db.doc(`appointment_slots/${centerId}/slots/${slotId}`), publicRef = db.doc(`public_booking_slots/${centerId}/slots/${slotId}`);
      const [slotDoc, publicDoc, centerDoc] = await Promise.all([tx.get(slotRef), tx.get(publicRef), tx.get(db.doc('centers/' + centerId))]);
      if (!slotDoc.exists || !centerDoc.exists) return null;
      const before = slotDoc.data()!;
      const entries = await readBookingEntries(tx, db, before);
      const next = removeBookingEntries(entries, aDoc.id);
      const removedKeys = Object.keys(entries).filter(key => !Object.hasOwn(next, key));
      if (!removedKeys.length) return null;
      const center = { ...centerDoc.data(), id: centerId } as Center;
      const capacities = getCenterBookingCapacity(centerId, center), counts = { aq8: 0, wonder: 0 };
      for (const entry of Object.values(next)) counts[entry.serviceType]++;
      const now = new Date().toISOString(), auditId = `repair-cancelled-slot-${randomUUID()}`;
      const repair = { centerId, appointmentId: aDoc.id, dateTime: a.dateTime, removedKeys, beforeCounts: before.counts, afterCounts: counts, creditChanges: 0 };
      if (!execute) return repair;
      // Preimage is durable before the first write; retries create another backup.
      await fs.writeFile(path.join(out, auditId + '-backup.json'), JSON.stringify({ appointment: { id: aDoc.id, ...a }, slot: before, publicSlot: publicDoc.data() || null, center: centerDoc.data(), repair }, null, 2));
      tx.set(slotRef, { ...before, id: slotId, centerId, dateTime: a.dateTime, appointments: next, capacities, counts, status: Object.keys(next).length ? 'held' : 'available', updatedAt: now });
      tx.set(publicRef, { id: slotId, centerId, dateTime: a.dateTime, date: a.dateTime.slice(0, 10), time: a.dateTime.slice(11), capacities, counts,
        remaining: { aq8: Math.max(0, capacities.aq8 - counts.aq8), wonder: Math.max(0, capacities.wonder - counts.wonder) }, updatedAt: now });
      tx.create(db.doc('audit_logs/' + auditId), { timestamp: now, userId: 'firebase-owner-maintenance', userName: 'Maintenance confirmée', role: 'super_admin', action: 'REPAIR_CANCELLED_PUBLIC_SLOT', centerId,
        targetId: aDoc.id, targetType: 'appointment_slot', details: 'Suppression uniquement des occupations correspondant à un rendez-vous public explicitement annulé. Aucun crédit, paiement ni rendez-vous modifié.', removedKeys });
      return repair;
    });
    if (result) results.push(result);
  }
}
await fs.writeFile(path.join(out, execute ? 'execution.json' : 'dry-run.json'), JSON.stringify({ project, execute, repairs: results, financialChanges: 0 }, null, 2));
console.log(JSON.stringify({ execute, slotsRepairedOrPlanned: results.length, financialChanges: 0 }));
await db.terminate();
process.exit(0);
