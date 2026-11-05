import { getAdminDb } from './serverFirebaseAdmin';
import { CrmAccessError, isOperationalCrmCenterStatus, type ServerCrmProfile } from './serverCrmAccess';
import { getBookingSlotId, getCenterBookingCapacity, isCenterOpenForDateTime } from './bookingCapacityRules';
import { findActivePackageForClientAndService } from './packageRules';
import { changeSessionCredit } from './sessionCredits';
import type { Appointment, Center, ClientPackage, Package, Service } from '../types';

const TARGETS = ['center-1', 'center-2'];
export async function mutateSessionBooking(actor: ServerCrmProfile, input: {
  action?: string; centerId?: string; appointmentId?: string; clientId?: string; serviceId?: string; dateTime?: string; notes?: string; requestId?: string;
}) {
  const { centerId = '', appointmentId = '' } = input;
  if (!TARGETS.includes(centerId) || (actor.role === 'center_manager' && actor.centerId !== centerId)) throw new CrmAccessError('Centre non autorisé.', 403);
  if (!/^[\w-]{1,120}$/.test(appointmentId)) throw new CrmAccessError('Réservation invalide.', 400);
  const db = getAdminDb();
  return db.runTransaction(async tx => {
    const ref = db.collection('appointments').doc(appointmentId);
    const [centerDoc, existing] = await Promise.all([tx.get(db.collection('centers').doc(centerId)), tx.get(ref)]);
    const center = { ...centerDoc.data(), id: centerId } as Center;
    if (!centerDoc.exists || !isOperationalCrmCenterStatus(center.status)) throw new CrmAccessError('Centre indisponible.', 409);
    const cancelling = input.action === 'cancel_appointment';
    const requestRef = input.requestId && /^[\w-]{1,120}$/.test(input.requestId) ? db.collection('booking_requests').doc(input.requestId) : null;
    const requestDoc = requestRef ? await tx.get(requestRef) : null;
    const request = requestDoc?.data();
    if (input.action === 'accept_booking_request' && (!request || request.centerId !== centerId || !['pending', 'accepted'].includes(request.status))) throw new CrmAccessError('Demande introuvable ou déjà traitée.', 409);
    const previous = existing.exists ? { ...existing.data(), id: appointmentId } as Appointment : null;
    if (cancelling && (!previous || previous.centerId !== centerId)) throw new CrmAccessError('Réservation introuvable.', 404);
    if (previous?.historicalOnly || /^(legacy-reservation|legacy-event)-/.test(appointmentId)) throw new CrmAccessError('Historique en lecture seule.', 409);
    if (cancelling && previous?.status === 'cancelled') return { ok: true, created: false };
    if (!cancelling && previous) {
      if (previous.centerId !== centerId || previous.clientId !== input.clientId || previous.serviceId !== input.serviceId || previous.dateTime !== input.dateTime) throw new CrmAccessError('Identifiant déjà utilisé.', 409);
      return { ok: true, created: false };
    }
    if (cancelling && !['booked', 'confirmed'].includes(previous!.status)) throw new CrmAccessError('Seules les séances planifiées peuvent être annulées.', 409);
    const dateTime = cancelling ? previous!.dateTime : input.dateTime || '';
    if (request && (dateTime !== `${request.bookingDate}T${request.bookingTime}` || request.status !== 'pending')) throw new CrmAccessError('La réservation doit correspondre à la demande.', 409);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(dateTime) || Number.isNaN(Date.parse(dateTime)) || new Date(dateTime + 'Z').toISOString().slice(0, 16) !== dateTime) throw new CrmAccessError('Date ou heure invalide.', 400);
    if (!cancelling && !isCenterOpenForDateTime(centerId, dateTime, center)) throw new CrmAccessError('Centre fermé sur ce créneau.', 409);
    const serviceId = cancelling ? previous!.serviceId : input.serviceId || '';
    const clientId = cancelling ? previous!.clientId : input.clientId || '';
    if (!serviceId || !clientId || /\//.test(serviceId + clientId)) throw new CrmAccessError('Client ou prestation invalide.', 400);
    const slotId = getBookingSlotId(dateTime);
    const slotRef = db.collection('appointment_slots').doc(centerId).collection('slots').doc(slotId);
    const publicRef = db.collection('public_booking_slots').doc(centerId).collection('slots').doc(slotId);
    const [slotDoc, serviceDoc, clientDoc] = await Promise.all([tx.get(slotRef), tx.get(db.collection('services').doc(serviceId)), tx.get(db.collection('clients').doc(clientId))]);
    const service = center.customServices?.find(s => s.id === serviceId) || (serviceDoc.exists ? { ...serviceDoc.data(), id: serviceId } as Service : undefined);
    if (!service || !['aq8', 'wonder'].includes(service.type)) throw new CrmAccessError('Prestation introuvable.', 409);
    if (request) {
      const phone = (v: unknown) => String(v || '').replace(/\D/g, '').replace(/^213/, '0');
      const name = (a: unknown, b: unknown) => `${a || ''} ${b || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().split(/\s+/).sort().join(' ');
      if (!phone(request.phone) || phone(clientDoc.data()?.phone) !== phone(request.phone) || request.service !== service.type) throw new CrmAccessError('Vérifiez la cliente et la prestation de cette demande.', 409);
      if (name(request.firstName, request.lastName) !== name(clientDoc.data()?.firstName, clientDoc.data()?.lastName)) throw new CrmAccessError('Le téléphone correspond mais le nom diffère : vérifiez l’identité, puis planifiez depuis la fiche cliente.', 409);
    }
    if (!cancelling && (!clientDoc.exists || clientDoc.data()?.centerId !== centerId || ['archived', 'suspended'].includes(clientDoc.data()?.status))) throw new CrmAccessError('Adhérent indisponible dans ce centre.', 409);
    if (!cancelling && (center.customActiveServices ? !center.customActiveServices.includes(serviceId) : !center.services.includes(service.type))) throw new CrmAccessError('Prestation désactivée.', 409);
    const now = new Date().toISOString();
    const raw = slotDoc.data() || {};
    const entries = { ...(raw.appointments || {}) };
    if (request) for (const [id, entry] of Object.entries(entries) as [string, any][]) if (entry.requestId === input.requestId) delete entries[id];
    // Do not overwrite old slot formats whose contents cannot be safely reconstructed.
    if (raw.appointmentId && !Object.keys(entries).length) throw new CrmAccessError('Ce créneau ancien doit être vérifié par le centre avant modification.', 409);
    if (Object.values(entries).some((e: any) => !['aq8', 'wonder'].includes(e.serviceType))) throw new CrmAccessError('Créneau à vérifier : prestation manquante.', 409);
    const capacities = getCenterBookingCapacity(centerId, center);
    let pkg: ClientPackage | undefined;
    if (cancelling && previous!.deductedCredits === 1 && previous!.completedWithClientPackageId) {
      const doc = await tx.get(db.collection('client_packages').doc(previous!.completedWithClientPackageId));
      pkg = doc.exists ? { ...doc.data(), id: doc.id } as ClientPackage : undefined;
      if (!pkg || pkg.centerId !== centerId || pkg.clientId !== clientId || pkg.status === 'cancelled') throw new CrmAccessError('Forfait à vérifier avant restitution.', 409);
    } else if (!cancelling) {
      const [packagesDoc, catalogDoc] = await Promise.all([tx.get(db.collection('client_packages').where('clientId', '==', clientId)), tx.get(db.collection('packages'))]);
      const catalog = [...catalogDoc.docs.map(d => ({ ...d.data(), id: d.id } as Package))];
      for (const p of center.customPackages || []) { const i = catalog.findIndex(x => x.id === p.id); if (i < 0) catalog.push(p); else catalog[i] = p; }
      pkg = findActivePackageForClientAndService(clientId, service, packagesDoc.docs.map(d => ({ ...d.data(), id: d.id } as ClientPackage)).filter(p => p.centerId === centerId), catalog);
      if (!pkg) throw new CrmAccessError(`Aucun crédit ${service.type === 'aq8' ? 'AQ8' : 'Wonder'} actif disponible. Enregistrez le paiement et activez le forfait.`, 409);
      if (Object.values(entries).filter((e: any) => e.serviceType === service.type).length >= capacities[service.type]) throw new CrmAccessError('Ce créneau est complet.', 409);
      const duplicate = await tx.get(db.collection('appointments').where('clientId', '==', clientId));
      if (duplicate.docs.some(d => d.data().centerId === centerId && d.data().dateTime === dateTime && ['booked', 'confirmed', 'completed'].includes(d.data().status) && !d.data().historicalOnly)) throw new CrmAccessError('Cette cliente a déjà un rendez-vous à cette heure.', 409);
    }
    const creditType = cancelling && (previous!.serviceType === 'aq8' || previous!.serviceType === 'wonder') ? previous!.serviceType : service.type;
    const creditUpdate = pkg ? changeSessionCredit(pkg, creditType, cancelling ? 1 : -1) : null;
    if (requestRef) tx.update(requestRef, { status: 'accepted', clientId, appointmentId, processedAt: now, acceptedAt: now, processedByUserId: actor.uid, processedByUserName: actor.name });
    if (creditUpdate && pkg) tx.update(db.collection('client_packages').doc(pkg.id), { ...creditUpdate, updatedAt: now });
    if (cancelling) {
      delete entries[appointmentId];
      tx.update(ref, { status: 'cancelled', cancelledAt: now, cancelledByUserId: actor.uid, cancelledByUserName: actor.name,
        cancellationReason: 'Annulation manager', refundedCredits: creditUpdate ? 1 : 0, updatedAt: now });
    } else {
      entries[appointmentId] = { appointmentId, serviceId, serviceType: service.type, source: 'manual', createdAt: now };
      tx.create(ref, { id: appointmentId, centerId, clientId, serviceId, serviceName: service.name, serviceType: service.type,
        dateTime, duration: service.duration, notes: String(input.notes || '').trim().slice(0, 2000), status: 'booked',
        deductedCredits: 1, completedWithClientPackageId: pkg!.id, validationModeAtBooking: 'auto', createdAt: now });
    }
    const counts = { aq8: 0, wonder: 0 };
    for (const e of Object.values(entries) as { serviceType: 'aq8' | 'wonder' }[]) counts[e.serviceType]++;
    if (!Object.keys(entries).length) { tx.delete(slotRef); tx.delete(publicRef); }
    else {
      tx.set(slotRef, { id: slotId, centerId, dateTime, status: 'held', capacities, counts, appointments: entries, createdAt: raw.createdAt || now, updatedAt: now });
      const [date, time] = dateTime.split('T');
      tx.set(publicRef, { id: slotId, centerId, dateTime, date, time, capacities, counts,
        remaining: { aq8: Math.max(0, capacities.aq8 - counts.aq8), wonder: Math.max(0, capacities.wonder - counts.wonder) }, updatedAt: now });
    }
    tx.create(db.collection('audit_logs').doc(), { timestamp: now, userId: actor.uid, userName: actor.name, role: actor.role,
      action: cancelling ? 'CANCEL_APPOINTMENT' : 'CREATE_APPOINTMENT', targetId: appointmentId, targetType: 'appointment', centerId,
      details: `${cancelling ? 'Annulation' : 'Réservation'} ${dateTime}, ${service.name}. ${creditUpdate ? (cancelling ? '1 crédit restitué.' : '1 crédit déduit.') : 'Aucun crédit à restituer.'}` });
    return { ok: true, created: true, sessionsRemaining: creditUpdate?.sessionsRemaining, appointmentId };
  });
}
