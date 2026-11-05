/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClientSearchField } from './ClientSearchField';
import { Appointment, Center, Client, Service } from '../../../types';
import { getTodayDateString } from '../../../lib/centerManagerUtils';
import { getBookingHoursForDate, getServiceTypeById, getSlotAvailability } from '../../../lib/bookingCapacityRules';

interface AppointmentModalProps {
  clients: Client[];
  services: Service[];
  appointments: Appointment[];
  centerId: string;
  onClose: () => void;
  onSubmit: (data: { clientId: string; serviceId: string; date: string; time: string; notes: string; appointmentId?: string }) => void | Promise<void>;
  initialDate?: string;
  initialTime?: string;
  initialServiceId?: string;
  center: Center;
}

export function AppointmentModal({
  clients,
  services,
  appointments,
  centerId,
  onClose,
  onSubmit,
  initialDate,
  initialTime,
  initialServiceId,
  center
}: AppointmentModalProps) {
  // Filtrer les prestations pour exclure "AQ8-EMS coaching privé" et "cure combinée AQ8"
  const filteredServices = useMemo(() => {
    return services.filter(s => {
      const name = (s?.name || '').toLowerCase();
      return !name.includes('coaching privé') && !name.includes('cure combinée');
    });
  }, [services]);

  const [clientId, setClientId] = useState('');
  const [serviceId, setServiceId] = useState(() => {
    const available = services.filter(s => {
      const name = (s?.name || '').toLowerCase();
      return !name.includes('coaching privé') && !name.includes('cure combinée');
    });
    return available.find(service => service.id === initialServiceId)?.id || available[0]?.id || '';
  });
  const [date, setDate] = useState(initialDate || getTodayDateString());
  const [time, setTime] = useState(initialTime || '10:00');
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const appointmentIdRef = useRef(`apt-${crypto.randomUUID()}`);
  const submittingRef = useRef(false);
  useEffect(() => {
    if (!filteredServices.some(s => s.id === serviceId)) setServiceId(filteredServices[0]?.id || '');
  }, [filteredServices, serviceId]);

  const allowedHours = useMemo(() => getBookingHoursForDate(centerId, date, center), [centerId, date, center]);
  const selectedServiceType = useMemo(() => getServiceTypeById(filteredServices, serviceId), [filteredServices, serviceId]);

  useEffect(() => {
    if (allowedHours.length > 0 && !allowedHours.includes(time)) {
      setTime(allowedHours[0]);
    } else if (allowedHours.length === 0 && time !== '') {
      setTime('');
    }
  }, [allowedHours, time]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !serviceId || !date || !time) {
      return;
    }
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try { await onSubmit({
      clientId,
      serviceId,
      date,
      time,
      notes: notes.trim()
      , appointmentId: appointmentIdRef.current
    }); } catch { /* Parent displays the actionable error. */ } finally { submittingRef.current = false; setIsSubmitting(false); }
  };

  return (
    <div id="modal-appointment" className="fixed inset-0 bg-black/50 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 relative overflow-visible my-8 sm:my-0">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50 rounded-t-2xl">
          <h4 className="font-bold text-slate-800 text-sm font-display">Planifier une séance</h4>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer">✕</button>
        </div>
        {['center-1', 'center-2'].includes(centerId) && <p className="mx-5 mt-4 rounded-xl bg-sky-50 p-3 text-xs text-sky-800">Une séance AQ8 ou Wonder sera déduite à la réservation. L’annulation par le centre restitue le crédit.</p>}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="space-y-1">
            <label htmlFor="appointment-client" className="font-semibold text-slate-600 block">Choisir l'adhérente *</label>
            <ClientSearchField inputId="appointment-client" clients={clients} value={clientId} onChange={setClientId} />
          </div>

          <div className="space-y-1">
            <label htmlFor="appointment-service" className="font-semibold text-slate-600 block">Prestation *</label>
            <select id="appointment-service"
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:outline-none"
              required
            >
              {!filteredServices.length && <option value="">Aucune prestation disponible</option>}
              {filteredServices.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.duration} min)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="appointment-date" className="font-semibold text-slate-600 block">Date</label>
              <input id="appointment-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:outline-none"
                required
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="appointment-time" className="font-semibold text-slate-600 block">Créneau Horaire *</label>
              <select id="appointment-time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:outline-none"
                required
                disabled={allowedHours.length === 0}
              >
                {allowedHours.length === 0 && (
                  <option value="">Centre ferme ce jour</option>
                )}
                {allowedHours.map(h => {
                  const availability = selectedServiceType
                    ? getSlotAvailability(appointments, filteredServices, centerId, `${date}T${h}`, selectedServiceType, undefined, center)
                    : null;
                  const label = availability
                    ? `${h} - ${availability.remaining}/${availability.capacity} place(s)`
                    : h;
                  return <option key={h} value={h}>{label}</option>;
                })}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="appointment-notes" className="font-semibold text-slate-600 block">Instructions spécifiques</label>
            <input id="appointment-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Focus fessiers ou soulagement lombaires..."
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !clientId || !serviceId || allowedHours.length === 0}
              className="px-4 py-2 bg-[#0284c7] hover:bg-[#0369a1] font-semibold text-white rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Réservation…' : 'Planifier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
