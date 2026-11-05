import { Appointment, BookingRequest, Service } from '../types';

// Capacity only: these holds must never be rendered as confirmed appointments.
export function withPendingBookingHolds(appointments: Appointment[], requests: BookingRequest[], services: Service[], centerId: string): Appointment[] {
  if (!['center-1', 'center-2'].includes(centerId)) return appointments;
  const holds: Appointment[] = [];
  for (const request of requests) {
    if (request.centerId !== centerId || request.status !== 'pending') continue;
    if (request.appointmentId && appointments.some(a => a.id === request.appointmentId)) continue;
    const id = `request-${request.id}`;
    if (appointments.some(a => a.id === id || a.id === request.id)) continue;
    const service = services.find(s => s.type === request.service);
    if (!service) continue;
    holds.push({ id, centerId, clientId: request.clientId || id, serviceId: service.id,
      dateTime: `${request.bookingDate}T${request.bookingTime}`, duration: 20, status: 'booked' });
  }
  return [...appointments, ...holds];
}
