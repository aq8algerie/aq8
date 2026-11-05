import type { Transaction, Firestore, DocumentReference } from 'firebase-admin/firestore';
import { getBookingSlotId, getCenterBookingCapacity } from './bookingCapacityRules';
import type { Center } from '../types';

export type BookingEntry = { appointmentId: string; serviceId: string; serviceType: 'aq8' | 'wonder'; source: string; createdAt: string; requestId?: string };
export type BookingEntries = Record<string, BookingEntry>;

export function slotReferences(db: Firestore, centerId: string, dateTime: string) {
  const id = getBookingSlotId(dateTime);
  return { privateRef: db.collection('appointment_slots').doc(centerId).collection('slots').doc(id),
    publicRef: db.collection('public_booking_slots').doc(centerId).collection('slots').doc(id) };
}

// Old public bookings used request-<id> as their slot key. Remove only entries
// whose stored identity proves that they belong to this appointment/request.
export function removeBookingEntries(entries: BookingEntries, appointmentId: string, requestId?: string) {
  const next = { ...entries };
  for (const [key, entry] of Object.entries(next)) {
    if (key === appointmentId || entry.appointmentId === appointmentId ||
      (requestId && entry.requestId === requestId) ||
      (key === `request-${appointmentId}` && entry.requestId === appointmentId)) delete next[key];
  }
  return next;
}

export async function readBookingEntries(tx: Transaction, db: Firestore, raw: FirebaseFirestore.DocumentData) {
  const entries: BookingEntries = { ...(raw.appointments || {}) };
  if (raw.appointmentId && !Object.keys(entries).length) {
    const appointment = await tx.get(db.collection('appointments').doc(raw.appointmentId));
    if (appointment.exists && appointment.data()?.status !== 'cancelled') {
      const a = appointment.data()!;
      const service = await tx.get(db.collection('services').doc(a.serviceId));
      const type = a.serviceType || service.data()?.type;
      if (type !== 'aq8' && type !== 'wonder') throw new Error('Ancien créneau : prestation à vérifier.');
      entries[appointment.id] = { appointmentId: appointment.id, serviceId: a.serviceId, serviceType: type, source: 'legacy', createdAt: raw.createdAt || '' };
    }
  }
  for (const entry of Object.values(entries)) {
    if (!['aq8', 'wonder'].includes(entry.serviceType)) {
      const service = await tx.get(db.collection('services').doc(entry.serviceId));
      const type = service.data()?.type;
      if (type !== 'aq8' && type !== 'wonder') throw new Error('Créneau : prestation à vérifier.');
      entry.serviceType = type;
    }
  }
  return entries;
}

export function writeBookingEntries(tx: Transaction, refs: { privateRef: DocumentReference; publicRef: DocumentReference },
  center: Center, dateTime: string, entries: BookingEntries, now: string, createdAt = now, original: FirebaseFirestore.DocumentData = {}) {
  if (!Object.keys(entries).length) { tx.delete(refs.privateRef); tx.delete(refs.publicRef); return; }
  const capacities = getCenterBookingCapacity(center.id, center);
  const counts = { aq8: 0, wonder: 0 };
  for (const entry of Object.values(entries)) counts[entry.serviceType]++;
  const id = getBookingSlotId(dateTime), [date, time] = dateTime.split('T');
  tx.set(refs.privateRef, { ...original, id, centerId: center.id, dateTime, status: 'held', capacities, counts, appointments: entries, createdAt, updatedAt: now });
  tx.set(refs.publicRef, { id, centerId: center.id, dateTime, date, time, capacities, counts,
    remaining: { aq8: Math.max(0, capacities.aq8 - counts.aq8), wonder: Math.max(0, capacities.wonder - counts.wonder) }, updatedAt: now });
}
