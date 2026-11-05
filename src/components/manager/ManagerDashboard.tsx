import { withPendingBookingHolds } from '../../lib/pendingBookingCapacity';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Users,
  DollarSign,
  Calendar,
  Scale,
  Clock,
  Filter,
  Layers,
  Award,
  Venus,
  Mars,
  Activity,
  CheckCircle2,
  CheckCircle,
  HelpCircle,
  AlertTriangle,
  TrendingDown,
  Zap
} from 'lucide-react';
import { motion } from 'motion/react';
import { Client, Appointment, Payment, Measurement, Service, Package, ClientPackage, Center, BookingRequest } from '../../types';
import { auth } from '../../lib/firebase';
import { ManagerActionCenter } from './ManagerActionCenter';
import { ManagerAvailableSlots } from './ManagerAvailableSlots';
import type { ManagerAvailableSlot } from '../../lib/managerDashboardMetrics';
import { getLatestFollowUp, isFollowUpDeferred } from '../../lib/clientFollowUpRules';
import { getTodayDateString } from '../../lib/centerManagerUtils';
import { StatCard } from './cards/StatCard';
import { QuickActionsCard } from './cards/QuickActionsCard';
import { formatDZD } from '../../lib/centerManagerUtils';
import { SubTabId } from './ManagerTabs';
import { AppointmentMutationOptions, CrmActionResult } from '../../lib/crmTransactions';
import { isPackageExpired } from '../../lib/packageRules';
import { analyzeClientRetention } from '../../lib/crmRetention';
import { getMonthToDateOccupancy } from '../../lib/managerDashboardMetrics';

interface ManagerDashboardProps {
  canReadFinances: boolean;
  onBookSlot: (slot: ManagerAvailableSlot) => void;
  bookingRequests: BookingRequest[];
  onOpenClient: (clientId: string) => void;
  onAssignPackage: (clientId: string) => void;
  centerId: string;
  center?: Center;
  clients: Client[];
  appointments: Appointment[];
  payments: Payment[];
  measurements: Measurement[];
  services: Service[];
  packages: Package[];
  clientPackages: ClientPackage[];
  bookingDateFilter: string;
  onCompleteAppointment: (id: string, options?: AppointmentMutationOptions) => Promise<CrmActionResult>;
  onCancelAppointment: (id: string, options?: AppointmentMutationOptions) => Promise<CrmActionResult>;
  onOpenTab: (tab: SubTabId) => void;
  onRegisterClientClick: () => void;
  onBookAppointmentClick: () => void;
  onLogPaymentClick: () => void;
  onLogMeasurementsClick: () => void;
}

export function ManagerDashboard({
  canReadFinances,
  onBookSlot,
  bookingRequests,
  onOpenClient,
  onAssignPackage,
  centerId,
  center,
  clients,
  appointments,
  payments,
  measurements,
  services,
  packages,
  clientPackages,
  bookingDateFilter,
  onCompleteAppointment,
  onCancelAppointment,
  onOpenTab,
  onRegisterClientClick,
  onBookAppointmentClick,
  onLogPaymentClick,
  onLogMeasurementsClick
}: ManagerDashboardProps) {
  // 1. Gender filtering state & Affluence Tab state
  const [genderFilter, setGenderFilter] = useState<'All' | 'F' | 'H'>('All');
  const [financeSummary, setFinanceSummary] = useState<{ month: number; year: number; previousMonth: number; trend: Array<{ label: string; value: number }> } | null>(null);
  const [financeError, setFinanceError] = useState(false);
  useEffect(() => {
    if (!canReadFinances) { setFinanceSummary(null); return; }
    let cancelled = false;
    setFinanceSummary(null);
    setFinanceError(false);
    const refresh = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) throw new Error('Session absente');
        const response = await fetch('/api/crm-financial-summary', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ centerId, gender: genderFilter }),
        });
        const body = await response.json();
        if (!response.ok || !body.ok) throw new Error('Statistiques indisponibles');
        if (!cancelled) { setFinanceSummary(body); setFinanceError(false); }
      } catch { if (!cancelled) { setFinanceSummary(null); setFinanceError(true); } }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [centerId, genderFilter, canReadFinances]);
  const [affluenceTab, setAffluenceTab] = useState<'weekday' | 'hourly' | 'monthly' | 'revenue'>('weekday');
  const [hoveredManagerRevenuePoint, setHoveredManagerRevenuePoint] = useState<number | null>(null);

  // Filter core lists
  const centerClients = clients.filter(c => c.centerId === centerId);
  const centerAppointments = appointments.filter(a => a.centerId === centerId);
  const capacityAppointments = withPendingBookingHolds(centerAppointments, bookingRequests, services, centerId);
  const todayBookings = centerAppointments.filter(a => a.dateTime.startsWith(bookingDateFilter));

  // Filter based on selected gender
  const filteredClients = centerClients.filter(c => genderFilter === 'All' || c.gender === genderFilter);

  const filteredAppointments = centerAppointments.filter(a => {
    const cl = centerClients.find(c => c.id === a.clientId);
    return genderFilter === 'All' || (cl && cl.gender === genderFilter);
  });

  const filteredPayments = payments.filter(p => p.centerId === centerId).filter(p => {
    const cl = centerClients.find(c => c.id === p.clientId);
    return genderFilter === 'All' || (cl && cl.gender === genderFilter);
  });

  const filteredMeasurements = measurements.filter(m => {
    const cl = centerClients.find(c => c.id === m.clientId);
    return cl && cl.centerId === centerId && (genderFilter === 'All' || cl.gender === genderFilter);
  });

  // Filtered computed values
  const filteredClientsCount = filteredClients.length;
  const filteredAppointmentsCount = filteredAppointments.length;
  const filteredMeasurementsCount = filteredMeasurements.length;
  const now = new Date();
  const monthToDateOccupancy = getMonthToDateOccupancy({
    appointments: centerAppointments,
    services,
    centerId,
    center,
    now,
  });
  const isInMonth = (value: string | undefined, monthOffset = 0) => {
    if (!value) return false;
    const date = new Date(value);
    const target = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    return !Number.isNaN(date.getTime())
      && date.getFullYear() === target.getFullYear()
      && date.getMonth() === target.getMonth();
  };
  const newClientsThisMonth = filteredClients.filter(client => isInMonth(client.createdAt)).length;
  const revenueThisMonth = financeSummary?.month ?? 0;
  const revenueThisYear = financeSummary?.year ?? 0;
  const revenuePreviousMonth = financeSummary?.previousMonth ?? 0;
  const currentMonthLabel = now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const revenueDelta = revenuePreviousMonth === 0
    ? null
    : Math.round(((revenueThisMonth - revenuePreviousMonth) / Math.abs(revenuePreviousMonth)) * 100);
  const bookingsThisMonth = filteredAppointments.filter(appointment => isInMonth(appointment.dateTime)).length;
  const measurementsThisMonth = filteredMeasurements.filter(measurement => isInMonth(measurement.date)).length;

  // --- ALERTES METIER ---

  // 1. Forfaits sur le point d'expirer (< 7 jours restants, actifs)
  const centerClientIds = new Set(centerClients.map(c => c.id));
  const centerClientPackages = clientPackages.filter(cp => centerClientIds.has(cp.clientId));
  
  const expiringPackages = centerClientPackages.filter(cp => {
    if (cp.status !== 'active' || cp.sessionsRemaining <= 0) return false;
    if (!cp.purchaseDate) return false;
    const purchase = new Date(cp.purchaseDate);
    if (isNaN(purchase.getTime())) return false;
    const diffDays = (Date.now() - purchase.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays >= 38 && diffDays <= 45; // Entre 38 et 45 jours = expire dans < 7j
  });

  const expiringCount = expiringPackages.length;
  const expiredPackages = centerClientPackages.filter(cp => isPackageExpired(cp) && cp.status !== 'expired' && cp.status !== 'completed');
  const expiredCount = expiredPackages.length;

  // 2. Clients en solde négatif (aucun forfait actif valide, ni expiré réglé)
  const negativeBalanceClients = centerClients.filter(client => {
    const clientPkgs = centerClientPackages.filter(cp => cp.clientId === client.id);
    const hasValidPackage = clientPkgs.some(cp =>
      cp.status === 'active' &&
      cp.sessionsRemaining > 0 &&
      !isPackageExpired(cp)
    );
    return !hasValidPackage;
  });
  const negativeBalanceCount = negativeBalanceClients.length;

  // 4. Analysis Retention & Inactivité (> 30 jours)
  const retentionAnalysis = analyzeClientRetention(clients, appointments, clientPackages, centerId);
  const inactive30dClients = retentionAnalysis.filter(r => r.isInactive30Days);
  const inactive30dCount = inactive30dClients.length;
  const dueFollowUps = centerClients.filter(client => {
    const latest = getLatestFollowUp(client);
    return client.status !== 'archived' && client.status !== 'suspended'
      && latest?.nextContactDate && latest.nextContactDate <= getTodayDateString()
      && (genderFilter === 'All' || client.gender === genderFilter);
  }).sort((a, b) => (getLatestFollowUp(a)?.nextContactDate || '').localeCompare(getLatestFollowUp(b)?.nextContactDate || ''));
  const priorityFollowUps = inactive30dClients
    .filter(({ client }) => !isFollowUpDeferred(client, getTodayDateString()))
    .filter(({ client }) => genderFilter === 'All' || client.gender === genderFilter)
    .sort((a, b) => b.daysInactive - a.daysInactive)
    .slice(0, 5);

  // 3. Résumé journalier des séances du jour
  const todayCompleted = todayBookings.filter(a => a.status === 'completed').length;
  const todayBooked = todayBookings.filter(a => a.status === 'booked').length;
  const todayTotal = todayBookings.length;
  const todayCompletionRate = todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0;

  // Global static breakdowns (for the visual breakdown panels)
  const totalClients = centerClients.length || 1;
  const womenCount = centerClients.filter(c => c.gender === 'F' || !c.gender).length;
  const menCount = centerClients.filter(c => c.gender === 'H').length;
  const womenPercent = Math.round((womenCount / totalClients) * 100);
  const menPercent = Math.round((menCount / totalClients) * 100);

  // Scheduled session technology breakdown (AQ8 vs Wonder)
  let aq8SessionsCount = 0;
  let wonderSessionsCount = 0;
  let mixSessionsCount = 0;

  filteredAppointments.forEach(apt => {
    if (apt.status === 'cancelled') return;

    const service = services.find(s => s.id === apt.serviceId);
    if (service?.type === 'aq8') aq8SessionsCount++;
    else if (service?.type === 'wonder') wonderSessionsCount++;
    else mixSessionsCount++;
  });

  const totalActiveSessions = aq8SessionsCount + wonderSessionsCount + mixSessionsCount || 1;
  const aq8SubPercent = Math.round((aq8SessionsCount / totalActiveSessions) * 100);
  const wonderSubPercent = Math.round((wonderSessionsCount / totalActiveSessions) * 100);
  const mixSubPercent = Math.round((mixSessionsCount / totalActiveSessions) * 100);

  // Weekday distribution (Sun=0, Mon=1, etc.)
  const weekDaysFr = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  const weekdayCounts = Array(7).fill(0);
  filteredAppointments.forEach(apt => {
    if (apt.status !== 'cancelled') {
      const datePart = apt.dateTime.split('T')[0];
      if (datePart) {
        const d = new Date(datePart);
        if (!isNaN(d.getTime())) {
          weekdayCounts[d.getDay()]++;
        }
      }
    }
  });
  const maxWeekdayVal = Math.max(...weekdayCounts, 1);

  // Hourly distribution
  const hourlyLabels = ['Matinée (08h-12h)', 'Midi (12h-15h)', 'Après-midi (15h-18h)', 'Soirée (18h-21h)'];
  const hourlyCounts = [0, 0, 0, 0]; // Matin, Midi, Après-midi, Soirée
  filteredAppointments.forEach(apt => {
    if (apt.status !== 'cancelled') {
      const timePart = apt.dateTime.split('T')[1];
      if (timePart) {
        const hour = parseInt(timePart.split(':')[0], 10);
        if (hour >= 8 && hour < 12) hourlyCounts[0]++;
        else if (hour >= 12 && hour < 15) hourlyCounts[1]++;
        else if (hour >= 15 && hour < 18) hourlyCounts[2]++;
        else if (hour >= 18 && hour <= 21) hourlyCounts[3]++;
      }
    }
  });
  const maxHourlyVal = Math.max(...hourlyCounts, 1);

  // Monthly distribution
  const monthsFr = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
  const monthlyCounts = Array(12).fill(0);
  filteredAppointments.forEach(apt => {
    if (apt.status !== 'cancelled') {
      const datePart = apt.dateTime.split('T')[0];
      if (datePart) {
        const d = new Date(datePart);
        if (!isNaN(d.getTime())) {
          monthlyCounts[d.getMonth()]++;
        }
      }
    }
  });
  const maxMonthlyVal = Math.max(...monthlyCounts, 1);
  // Local revenue trend for this center
  const getLocalRevenueTrendData = () => financeSummary?.trend || [];

  return (
    <div id="manager-dashboard" className="space-y-6">
      {/* Upper filter bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-100">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-500" />
          <span className="text-xs font-semibold text-slate-700">Filtre Analytique Sexe / Genre :</span>
        </div>
        <div className="flex bg-white rounded-xl p-1 border border-slate-200 w-full sm:w-auto">
          <button
            onClick={() => setGenderFilter('All')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              genderFilter === 'All' ? 'bg-[#353535] text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Tous ({centerClients.length})
          </button>
          <button
            onClick={() => setGenderFilter('F')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              genderFilter === 'F' ? 'bg-rose-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Venus className="h-3.5 w-3.5 shrink-0" />
            Femmes ({womenCount})
          </button>
          <button
            onClick={() => setGenderFilter('H')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              genderFilter === 'H' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Mars className="h-3.5 w-3.5 shrink-0" />
            Hommes ({menCount})
          </button>
        </div>
      </div>

      {/* Stat metrics */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${canReadFinances ? 'xl:grid-cols-5' : ''} gap-4`}>
        <StatCard
          id="stat-clients"
          title="Membres Abonnés"
          value={filteredClientsCount}
          icon={Users}
          iconBgClass={genderFilter === 'F' ? 'bg-rose-50' : genderFilter === 'H' ? 'bg-blue-50' : 'bg-slate-100'}
          iconColorClass={genderFilter === 'F' ? 'text-rose-600' : genderFilter === 'H' ? 'text-blue-600' : 'text-slate-700'}
          trend={{ text: `${newClientsThisMonth} nouveau(x) ce mois`, isPositive: true }}
          borderLeftClass={genderFilter === 'F' ? 'border-l-4 border-l-rose-500' : genderFilter === 'H' ? 'border-l-4 border-l-blue-500' : 'border-l-4 border-l-blue-500'}
        />
        {canReadFinances && <StatCard
          id="stat-revenue-month"
          title="Chiffre d'affaires mensuel"
          value={financeSummary ? formatDZD(revenueThisMonth) : financeError ? "Indisponible" : "…"}
          icon={DollarSign}
          iconBgClass="bg-emerald-50"
          iconColorClass="text-emerald-600"
          trend={{
            text: revenueDelta === null
              ? currentMonthLabel
              : `${currentMonthLabel} · ${revenueDelta >= 0 ? "+" : ""}${revenueDelta}% vs mois précédent`,
            isPositive: revenueDelta === null || revenueDelta >= 0,
          }}
          borderLeftClass="border-l-4 border-l-emerald-500"
        />}
        {canReadFinances && <StatCard
          id="stat-revenue-year"
          title="Chiffre d'affaires annuel"
          value={financeSummary ? formatDZD(revenueThisYear) : financeError ? "Indisponible" : "…"}
          icon={DollarSign}
          iconBgClass="bg-emerald-50"
          iconColorClass="text-emerald-600"
          trend={{ text: `Année ${now.getFullYear()}`, isPositive: true }}
          borderLeftClass="border-l-4 border-l-emerald-500"
        />}
        <StatCard
          id="stat-bookings"
          title="Nombre de Réservations"
          value={filteredAppointmentsCount}
          icon={Calendar}
          iconBgClass="bg-amber-50"
          iconColorClass="text-amber-600"
          trend={{ text: `${bookingsThisMonth} ce mois`, isPositive: true }}
          borderLeftClass="border-l-4 border-l-amber-500"
        />
        <StatCard
          id="stat-measurements"
          title="Suivis Mensurations"
          value={filteredMeasurementsCount}
          icon={Scale}
          iconBgClass="bg-rose-50 text-rose-500"
          iconColorClass="text-[#0284c7]"
          trend={{ text: `${measurementsThisMonth} nouveau(x) ce mois`, isPositive: true }}
          borderLeftClass="border-l-4 border-l-rose-500"
        />
      </div>

      <ManagerAvailableSlots centerId={centerId} center={center} appointments={capacityAppointments} services={services} onBook={onBookSlot} />
      {canReadFinances && <p className="text-xs text-slate-500">Le chiffre d’affaires affiché couvre les encaissements du CRM actuel. Les écritures de l’ancienne base restent consultables dans Paiements → Historique ancienne base et sont exclues de ces indicateurs tant que leur qualification n’est pas validée.</p>}

      <ManagerActionCenter
        requests={bookingRequests.filter(request => request.centerId === centerId)}
        renewals={retentionAnalysis.filter(item => item.needsPackageRenewal && !isFollowUpDeferred(item.client, getTodayDateString()) && (genderFilter === 'All' || item.client.gender === genderFilter))}
        onOpenSchedule={() => onOpenTab('schedule')}
        onOpenClient={onOpenClient}
        onAssignPackage={onAssignPackage}
      />

      {dueFollowUps.length > 0 && <section aria-label="Rappels à effectuer" className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <h3 className="text-sm font-bold text-amber-900">Rappels à effectuer</h3>
        <ul className="mt-3 divide-y divide-amber-200">
          {dueFollowUps.map(client => <li key={client.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="text-sm font-semibold text-amber-900">{client.firstName} {client.lastName}</p><p className="text-xs text-amber-800">Prévu le {getLatestFollowUp(client)?.nextContactDate?.split('-').reverse().join('/')}</p></div>
            <button type="button" onClick={() => onOpenClient(client.id)} className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-amber-900 cursor-pointer">Ouvrir le suivi →</button>
          </li>)}
        </ul>
      </section>}

      {/* === ALERTES MÉTIER & RELANCES PROACTIVES === */}
      {(expiringCount > 0 || expiredCount > 0 || negativeBalanceCount > 0 || inactive30dCount > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Alerte: Inactifs > 30j */}
          {inactive30dCount > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-3 p-4 bg-purple-50 border border-purple-200 rounded-2xl"
            >
              <div className="h-9 w-9 shrink-0 bg-purple-100 text-purple-700 rounded-xl flex items-center justify-center">
                <Clock className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-purple-900">Relance inactivité (&gt; 30j)</p>
                <p className="text-[11px] text-purple-800 font-medium leading-snug mt-0.5">
                  <span className="font-mono font-black text-sm text-purple-950">{inactive30dCount}</span> membre{inactive30dCount > 1 ? 's' : ''} sans séance depuis plus de 30 jours.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTab('clients')}
                  className="text-[10px] font-bold text-purple-800 hover:text-purple-950 underline mt-1 cursor-pointer"
                >
                  Relancer par téléphone/WhatsApp →
                </button>
              </div>
            </motion.div>
          )}

          {/* Alerte: Forfaits sur le point d'expirer */}
          {expiringCount > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl"
            >
              <div className="h-9 w-9 shrink-0 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center">
                <AlertTriangle className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-800">Forfaits expirant bientôt</p>
                <p className="text-[11px] text-amber-700 font-medium leading-snug mt-0.5">
                  <span className="font-mono font-black text-sm text-amber-900">{expiringCount}</span> forfait{expiringCount > 1 ? 's' : ''} arrive{expiringCount > 1 ? 'nt' : ''} à échéance dans moins de 7 jours.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTab('clients')}
                  className="text-[10px] font-bold text-amber-700 hover:text-amber-900 underline mt-1 cursor-pointer"
                >
                  Voir les membres →
                </button>
              </div>
            </motion.div>
          )}

          {/* Alerte: Forfaits déjà expirés non clôturés */}
          {expiredCount > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
              className="flex items-start gap-3 p-4 bg-rose-50 border border-rose-200 rounded-2xl"
            >
              <div className="h-9 w-9 shrink-0 bg-rose-100 text-rose-600 rounded-xl flex items-center justify-center">
                <Zap className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-rose-800">Forfaits expirés détectés</p>
                <p className="text-[11px] text-rose-700 font-medium leading-snug mt-0.5">
                  <span className="font-mono font-black text-sm text-rose-900">{expiredCount}</span> forfait{expiredCount > 1 ? 's' : ''} dépassé{expiredCount > 1 ? 's' : ''} la limite de 45 jours — séances bloquées.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTab('clients')}
                  className="text-[10px] font-bold text-rose-700 hover:text-rose-900 underline mt-1 cursor-pointer"
                >
                  Régulariser →
                </button>
              </div>
            </motion.div>
          )}

          {/* Alerte: Clients sans forfait valide */}
          {negativeBalanceCount > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="flex items-start gap-3 p-4 bg-slate-100 border border-slate-200 rounded-2xl"
            >
              <div className="h-9 w-9 shrink-0 bg-slate-200 text-slate-600 rounded-xl flex items-center justify-center">
                <TrendingDown className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800">Sans crédit / forfait</p>
                <p className="text-[11px] text-slate-600 font-medium leading-snug mt-0.5">
                  <span className="font-mono font-black text-sm text-slate-900">{negativeBalanceCount}</span> client{negativeBalanceCount > 1 ? 's' : ''} n'{negativeBalanceCount > 1 ? 'ont' : 'a'} aucun forfait actif disponible.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTab('clients')}
                  className="text-[10px] font-bold text-slate-700 hover:text-slate-900 underline mt-1 cursor-pointer"
                >
                  Proposer un forfait →
                </button>
              </div>
            </motion.div>
          )}
        </div>
      )}

      {priorityFollowUps.length > 0 && (
        <section aria-label="Relances prioritaires" className="bg-white rounded-2xl border border-slate-100 shadow-xs p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-bold text-slate-800 text-sm">Vos relances prioritaires</h3>
              <p className="text-xs text-slate-500 mt-1">Jusqu’à 5 adhérents à recontacter, classés par durée d’inactivité.</p>
            </div>
            <button type="button" onClick={() => onOpenTab('clients')} className="text-xs font-semibold text-[#0284c7] hover:underline cursor-pointer">Ouvrir les clients →</button>
          </div>
          <ul className="divide-y divide-slate-100">
            {priorityFollowUps.map(({ client, daysInactive, lastAppointmentDate, needsPackageRenewal }) => {
              const phone = client.phone?.replace(/[^+\d]/g, '');
              return (
                <li key={client.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <button type="button" onClick={() => onOpenClient(client.id)} className="text-sm font-semibold text-slate-800 hover:underline cursor-pointer">{client.firstName} {client.lastName}</button>
                    <p className="text-xs text-slate-500 mt-1">
                      {lastAppointmentDate ? `${daysInactive} jours sans séance` : `Aucune séance réalisée · inscrit depuis ${daysInactive} jours`}
                      {needsPackageRenewal ? ' · Forfait à renouveler' : ''}
                    </p>
                  </div>
                  {phone ? (
                    <a href={`tel:${phone}`} aria-label={`Appeler ${client.firstName} ${client.lastName}`} className="rounded-xl bg-[#0284c7]/10 px-3 py-2 text-xs font-semibold text-[#0284c7] hover:bg-[#0284c7]/20">Appeler · {client.phone}</a>
                  ) : <span className="text-xs text-slate-400">Téléphone non renseigné</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Résumé journalier en haut du tableau de bord */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 bg-[#0284c7]/10 rounded-lg flex items-center justify-center">
              <Activity className="h-4 w-4 text-[#0284c7]" />
            </div>
            <div>
              <h3 className="font-bold font-display text-slate-800 text-xs uppercase tracking-wider">Résumé de la Journée</h3>
              <p className="text-[10px] text-slate-400 font-medium">Suivi des séances en temps réel</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('schedule')}
            className="self-start sm:self-auto text-xs text-[#0284c7] font-semibold hover:underline cursor-pointer"
          >
            Ouvrir le planning →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Total aujourd'hui */}
          <div className="bg-slate-50 rounded-xl p-3 text-center border border-slate-100">
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Total Planifiées</span>
            <span className="text-2xl font-black font-mono text-slate-800">{todayTotal}</span>
            <span className="text-[10px] font-semibold text-slate-500 block mt-0.5">séances</span>
          </div>

          {/* Effectuées */}
          <div className="bg-emerald-50 rounded-xl p-3 text-center border border-emerald-100">
            <span className="text-[9px] font-bold text-emerald-500 uppercase tracking-wider block mb-1">Effectuées</span>
            <span className="text-2xl font-black font-mono text-emerald-700">{todayCompleted}</span>
            <span className="text-[10px] font-semibold text-emerald-500 block mt-0.5">confirmées</span>
          </div>

          {/* À valider */}
          <div className="bg-amber-50 rounded-xl p-3 text-center border border-amber-100">
            <span className="text-[9px] font-bold text-amber-500 uppercase tracking-wider block mb-1">À Valider</span>
            <span className="text-2xl font-black font-mono text-amber-700">{todayBooked}</span>
            <span className="text-[10px] font-semibold text-amber-500 block mt-0.5">en attente</span>
          </div>

          {/* Taux d'avancement */}
          <div className="bg-[#0284c7]/5 rounded-xl p-3 text-center border border-[#0284c7]/15 relative overflow-hidden">
            <span className="text-[9px] font-bold text-[#0284c7] uppercase tracking-wider block mb-1">Avancement</span>
            <span className="text-2xl font-black font-mono text-[#0284c7]">{todayCompletionRate}%</span>
            <span className="text-[10px] font-semibold text-[#0284c7]/70 block mt-0.5">taux du jour</span>
            {/* Thin progress underline */}
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-[#0284c7]/10">
              <div
                className="h-full bg-[#0284c7] transition-all duration-700"
                style={{ width: `${todayCompletionRate}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Visual Analytique breakdown rows (Gender + Technologies) */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Left: Gender Breakdown Card */}
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Venus className="h-4 w-4 text-rose-500" />
            <Mars className="h-4 w-4 text-blue-500" />
            <h4 className="font-bold font-display text-slate-800 text-xs uppercase tracking-wider">Répartition Homme / Femme</h4>
          </div>

          <div className="space-y-4 pt-1">
            {/* Split Progress bar */}
            <div className="h-3.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
              <div
                style={{ width: `${womenPercent}%` }}
                className="bg-rose-500 transition-all duration-500"
                title={`Femmes: ${womenPercent}%`}
              ></div>
              <div
                style={{ width: `${menPercent}%` }}
                className="bg-blue-600 transition-all duration-500"
                title={`Hommes: ${menPercent}%`}
              ></div>
            </div>

            {/* Labels and values */}
            <div className="grid grid-cols-2 gap-4 text-xs font-medium">
              <div className="flex items-center gap-2 bg-rose-50/50 p-2.5 rounded-xl border border-rose-100/50">
                <Venus className="h-4 w-4 text-rose-500 animate-pulse" />
                <div>
                  <span className="text-slate-500 block text-[10px]">Femmes</span>
                  <span className="text-rose-700 font-bold font-display text-sm">{womenCount}</span>
                  <span className="text-slate-400 text-[10px] ml-1">({womenPercent}%)</span>
                </div>
              </div>

              <div className="flex items-center gap-2 bg-blue-50/50 p-2.5 rounded-xl border border-blue-100/50">
                <Mars className="h-4 w-4 text-blue-600 animate-pulse" />
                <div>
                  <span className="text-slate-500 block text-[10px]">Hommes</span>
                  <span className="text-blue-700 font-bold font-display text-sm">{menCount}</span>
                  <span className="text-slate-400 text-[10px] ml-1">({menPercent}%)</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Middle: AQ8 vs Wonder Breakdown Card */}
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#0284c7]" />
            <h4 className="font-bold font-display text-slate-800 text-xs uppercase tracking-wider">Séances par Technologie</h4>
          </div>

          <div className="space-y-3 pt-1 text-xs">
            <div className="space-y-2">
              {/* AQ8 Progress */}
              <div className="space-y-1">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-600">AQ8 Électrostimulation</span>
                  <span className="font-mono text-slate-800">{aq8SessionsCount} séances ({aq8SubPercent}%)</span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div style={{ width: `${aq8SubPercent}%` }} className="h-full bg-[#0284c7] rounded-full transition-all duration-500"></div>
                </div>
              </div>

              {/* Wonder Progress */}
              <div className="space-y-1">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-600">Wonder Muscle Sculpt</span>
                  <span className="font-mono text-slate-800">{wonderSessionsCount} séances ({wonderSubPercent}%)</span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div style={{ width: `${wonderSubPercent}%` }} className="h-full bg-[#353535] rounded-full transition-all duration-500"></div>
                </div>
              </div>

              {/* Mixed Cure Progress */}
              <div className="space-y-1">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-600">Autres / non classées</span>
                  <span className="font-mono text-slate-800">{mixSessionsCount} séances ({mixSubPercent}%)</span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div style={{ width: `${mixSubPercent}%` }} className="h-full bg-slate-400 rounded-full transition-all duration-500"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Occupancy Gauge Card */}
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-4 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-500" />
            <h4 className="font-bold font-display text-slate-800 text-xs uppercase tracking-wider">Occupation du mois à date</h4>
          </div>
          {(() => {
            const radius = 18;
            const circumference = 2 * Math.PI * radius;
            const metrics = [
              {
                key: 'aq8',
                label: 'AQ8 EMS',
                metric: monthToDateOccupancy.aq8,
                stroke: '#0284c7',
                panelClass: 'bg-rose-50/20 border-rose-100/30',
              },
              {
                key: 'wonder',
                label: 'Wonder',
                metric: monthToDateOccupancy.wonder,
                stroke: '#353535',
                panelClass: 'bg-slate-50 border-slate-200/70',
              },
            ] as const;

            return (
              <div className="grid grid-cols-2 gap-2 pt-1 flex-1 items-center">
                {metrics.map(({ key, label, metric, stroke, panelClass }) => (
                  <div key={key} className={`flex flex-col items-center border p-2.5 rounded-xl text-center space-y-2 ${panelClass}`}>
                    <span className="text-[9px] font-bold text-slate-500 uppercase">{label}</span>
                    <div className="relative w-16 h-16">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 44 44">
                        <circle cx="22" cy="22" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="2.5" />
                        <motion.circle
                          cx="22"
                          cy="22"
                          r={radius}
                          fill="none"
                          stroke={stroke}
                          strokeWidth="3"
                          strokeDasharray={circumference}
                          initial={{ strokeDashoffset: circumference }}
                          animate={{ strokeDashoffset: circumference - (metric.rate / 100) * circumference }}
                          transition={{ duration: 1.0, ease: "easeOut" }}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center font-mono">
                        <span className="text-[10px] font-bold text-slate-800">{metric.rate}%</span>
                      </div>
                    </div>
                    <span className="text-[9px] text-slate-500 font-semibold">{metric.booked}/{metric.capacity} places</span>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Visual Chart for Attendance / Affluence */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="space-y-1">
            <h3 className="font-bold font-display text-slate-800 text-sm">{canReadFinances ? "Analyses d'Activité & Finances" : "Analyses d'Activité"}</h3>
            <p className="text-[10px] text-slate-400">{canReadFinances ? "Suivi d'affluence et chiffre d'affaires" : "Suivi d'affluence"} ({genderFilter === 'All' ? 'Tous les genres' : genderFilter === 'F' ? 'Femmes' : 'Hommes'})</p>
          </div>
          <div className="flex bg-slate-100 rounded-xl p-1 border border-slate-200/50 flex-wrap gap-1">
            <button
              onClick={() => setAffluenceTab('weekday')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                affluenceTab === 'weekday' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Par Jour
            </button>
            <button
              onClick={() => setAffluenceTab('hourly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                affluenceTab === 'hourly' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Par Créneau
            </button>
            <button
              onClick={() => setAffluenceTab('monthly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                affluenceTab === 'monthly' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Par Mois
            </button>
            {canReadFinances && <button
              onClick={() => setAffluenceTab('revenue')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                affluenceTab === 'revenue' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Chiffre d'Affaires
            </button>}
          </div>
        </div>

        {/* Dynamic Affluence Graphs using clean SVG-styled components */}
        <div className="pt-4">
          {affluenceTab === 'weekday' && (
            <div className="space-y-4">
              <div className="flex items-end justify-between h-48 pt-6 border-b border-slate-100 px-4 gap-3 sm:gap-6">
                {weekDaysFr.map((day, i) => {
                  const count = weekdayCounts[i];
                  const heightPct = (count / maxWeekdayVal) * 85;
                  return (
                    <div key={day} className="flex-1 flex flex-col items-center gap-2 group relative">
                      <div className="w-full bg-slate-50 rounded-t-lg relative flex items-end h-32 border border-slate-100/50">
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${count > 0 ? heightPct : 4}%` }}
                          transition={{ duration: 0.8, ease: "easeOut" }}
                          className={`w-full rounded-t-md ${
                            count > 0 ? 'bg-gradient-to-t from-[#353535] to-[#0284c7] group-hover:to-rose-400' : 'bg-slate-200/50'
                          }`}
                        ></motion.div>
                        {/* Hover Tooltip */}
                        <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-[9px] font-bold px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition pointer-events-none whitespace-nowrap z-10 shadow-xs">
                          {count} séance{count > 1 ? 's' : ''}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-slate-500">{day}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-center items-center gap-4 text-[10px] text-slate-400 font-medium">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 bg-[#0284c7] rounded-sm"></div>
                  <span>Densité d'affluence active</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 bg-slate-200" rounded-sm></div>
                  <span>Journée calme / Aucun RDV</span>
                </div>
              </div>
            </div>
          )}

          {affluenceTab === 'hourly' && (
            <div className="space-y-3">
              {hourlyLabels.map((label, i) => {
                const count = hourlyCounts[i];
                const pct = (count / maxHourlyVal) * 100;
                return (
                  <div key={label} className="space-y-1.5 text-xs">
                    <div className="flex justify-between font-bold">
                      <span className="text-slate-700">{label}</span>
                      <span className="font-mono text-slate-500">{count} séance{count > 1 ? 's' : ''}</span>
                    </div>
                    <div className="h-3 w-full bg-slate-50 rounded-lg overflow-hidden border border-slate-100/50">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${count > 0 ? pct : 1}%` }}
                        transition={{ duration: 0.8, ease: "easeOut" }}
                        className="h-full bg-gradient-to-r from-slate-700 to-[#0284c7]"
                      ></motion.div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {affluenceTab === 'monthly' && (
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-2 text-xs">
              {monthsFr.map((month, i) => {
                const count = monthlyCounts[i];
                const pct = (count / maxMonthlyVal) * 100;
                return (
                  <div key={month} className="bg-slate-50/50 p-2.5 rounded-xl border border-slate-100 flex flex-col items-center justify-between gap-2">
                    <span className="font-bold text-slate-600 block">{month}</span>
                    <div className="h-16 w-3 bg-slate-100 rounded-full relative flex items-end">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${count > 0 ? pct : 4}%` }}
                        transition={{ duration: 0.8, ease: "easeOut" }}
                        className="w-full bg-[#0284c7] rounded-full"
                      ></motion.div>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 font-mono">{count}</span>
                  </div>
                );
              })}
            </div>
          )}

          {canReadFinances && affluenceTab === 'revenue' && (
            <div className="space-y-4">
              {(() => {
                if (!financeSummary) return <p className="text-sm text-slate-500">{financeError ? "Statistiques indisponibles. Réessayez plus tard." : "Chargement des statistiques…"}</p>;
                const trendData = getLocalRevenueTrendData();
                const maxVal = Math.max(...trendData.map(d => d.value), 20000);
                const width = 500;
                const height = 150;
                const paddingLeft = 60;
                const paddingRight = 40;
                const chartWidth = width - paddingLeft - paddingRight;
                const stepX = chartWidth / (trendData.length - 1);

                // Compute points
                const points = trendData.map((d, idx) => {
                  const x = paddingLeft + idx * stepX;
                  const y = height - 20 - (d.value / maxVal) * (height - 40);
                  return { x, y, ...d };
                });

                // Build path using smooth cubic Bézier curves
                let linePath = `M ${points[0].x} ${points[0].y} `;
                let areaPath = `M ${points[0].x} ${height - 20} L ${points[0].x} ${points[0].y} `;
                for (let i = 0; i < points.length - 1; i++) {
                  const p0 = points[i];
                  const p1 = points[i + 1];
                  const cp1x = p0.x + (p1.x - p0.x) / 3;
                  const cp1y = p0.y;
                  const cp2x = p1.x - (p1.x - p0.x) / 3;
                  const cp2y = p1.y;
                  linePath += `C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p1.x} ${p1.y} `;
                  areaPath += `C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p1.x} ${p1.y} `;
                }
                areaPath += `L ${points[points.length - 1].x} ${height - 20} Z`;

                return (
                  <div className="w-full h-full flex flex-col justify-between">
                    <div className="relative flex-1 h-36">
                      <svg className="w-full h-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet">
                        <defs>
                          <linearGradient id="localAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.3" />
                            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.0" />
                          </linearGradient>
                          {/* Glowing effect filter */}
                          <filter id="localGlow" x="-20%" y="-20%" width="140%" height="140%">
                            <feGaussianBlur stdDeviation="3.5" result="blur" />
                            <feMerge>
                              <feMergeNode in="blur" />
                              <feMergeNode in="SourceGraphic" />
                            </feMerge>
                          </filter>
                        </defs>

                        {/* Horizontal grid lines */}
                        {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                          const y = height - 20 - pct * (height - 40);
                          const labelVal = Math.round(pct * maxVal);
                          return (
                            <g key={i} className="opacity-40">
                              <line x1={paddingLeft} y1={y} x2={width - paddingRight} y2={y} stroke="#e2e8f0" strokeDasharray="3,3" strokeWidth="1" />
                              <text x={paddingLeft - 10} y={y + 4} textAnchor="end" className="text-[9px] font-semibold fill-slate-400 font-mono">
                                {labelVal >= 1000 ? `${(labelVal / 1000).toFixed(0)}k` : labelVal}
                              </text>
                            </g>
                          );
                        })}

                        {/* Gradient Area under curve */}
                        <motion.path
                          d={areaPath}
                          fill="url(#localAreaGrad)"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.8, delay: 0.5 }}
                        />

                        {/* Line path with Glow filter */}
                        <motion.path
                          d={linePath}
                          fill="none"
                          stroke="#0284c7"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          filter="url(#localGlow)"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 1.5, ease: "easeInOut" }}
                        />

                        {/* Interactive dots and hover hitboxes */}
                        {points.map((p, i) => (
                          <g key={i} className="group/dot cursor-pointer">
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={hoveredManagerRevenuePoint === i ? "6" : "4"}
                              fill={hoveredManagerRevenuePoint === i ? "#0284c7" : "white"}
                              stroke="#0284c7"
                              strokeWidth="2"
                              style={{ transition: "all 0.15s ease" }}
                            />
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r="16"
                              fill="transparent"
                              onMouseEnter={() => setHoveredManagerRevenuePoint(i)}
                              onMouseLeave={() => setHoveredManagerRevenuePoint(null)}
                            />
                          </g>
                        ))}
                      </svg>

                      {/* Interactive Tooltip popup */}
                      {hoveredManagerRevenuePoint !== null && (
                        <div
                          className="absolute chart-tooltip text-white p-2 rounded-xl shadow-lg border border-slate-700/50 pointer-events-none z-30 font-mono text-[10px]"
                          style={{
                            left: `${(points[hoveredManagerRevenuePoint].x / width) * 100}%`,
                            top: `${(points[hoveredManagerRevenuePoint].y / height) * 100 - 35}%`,
                            transform: "translateX(-50%)"
                          }}
                        >
                          <span className="text-[8px] text-slate-400 font-sans block uppercase font-bold">{trendData[hoveredManagerRevenuePoint].label}</span>
                          <span className="text-xs font-bold text-[#0284c7]">{trendData[hoveredManagerRevenuePoint].value.toLocaleString()} DZD</span>
                        </div>
                      )}
                    </div>

                    {/* X-axis Labels */}
                    <div className="flex justify-between pl-[60px] pr-[40px] text-[10px] font-bold text-slate-400 font-sans pt-1">
                      {trendData.map(d => (
                        <span key={d.label}>{d.label}</span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Grid content */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Bookings panel today */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <h3 className="font-bold font-display text-slate-800 text-xs uppercase tracking-wider">Séances d'Aujourd'hui</h3>
              {todayBooked > 0 && (
                <span className="bg-amber-100 text-amber-700 text-[9px] font-black px-2 py-0.5 rounded-full animate-pulse">
                  {todayBooked} à valider
                </span>
              )}
            </div>
            <button
              onClick={() => onOpenTab('schedule')}
              className="text-xs text-[#0284c7] font-semibold hover:underline cursor-pointer"
            >
              Planning →
            </button>
          </div>

          {todayBookings.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {todayBookings.map(apt => {
                const cl = centerClients.find(c => c.id === apt.clientId);
                const srv = services.find(s => s.id === apt.serviceId);
                // Check if client has valid credit
                const clientPkgs = centerClientPackages.filter(cp => cp.clientId === apt.clientId);
                const hasCredit = clientPkgs.some(cp =>
                  cp.status === 'active' && cp.sessionsRemaining > 0 && !isPackageExpired(cp)
                );
                return (
                  <div key={apt.id} className="py-3 flex justify-between items-center text-xs gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-800 truncate">
                          {cl ? `${cl.firstName} ${cl.lastName}` : 'Client Inconnu'}
                        </span>
                        {!hasCredit && apt.status === 'booked' && (
                          <span className="shrink-0 text-[9px] font-bold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-md">
                            ⚠ Sans crédit
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span className="font-mono">{apt.dateTime.split('T')[1]}</span>
                        <span>•</span>
                        <span>{srv?.name || 'Prestation'}</span>
                      </div>
                    </div>

                    <div className="flex gap-1.5 shrink-0">
                      {apt.status === 'booked' ? (
                        <>
                          <button
                            onClick={() => onCompleteAppointment(apt.id)}
                            className="px-2 py-1 bg-green-50 text-green-600 rounded-md font-bold text-[10px] hover:bg-green-100 transition cursor-pointer"
                          >
                            Effectuée
                          </button>
                          <button
                            onClick={() => onCancelAppointment(apt.id)}
                            className="px-2 py-1 bg-slate-50 text-slate-500 rounded-md font-bold text-[10px] hover:bg-slate-100 transition cursor-pointer"
                          >
                            Annuler
                          </button>
                        </>
                      ) : (
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm ${apt.status === 'completed' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-400'}`}>
                          {apt.status === 'completed' ? 'Effectuée' : 'Annulée'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-400 space-y-1">
              <p>Aucune séance planifiée pour aujourd'hui.</p>
              <button
                onClick={onBookAppointmentClick}
                className="text-[#0284c7] font-semibold hover:underline cursor-pointer"
              >
                Planifier un rendez-vous maintenant
              </button>
            </div>
          )}
        </div>

        {/* Quick Actions Panel */}
        <QuickActionsCard
          onRegisterClient={onRegisterClientClick}
          onBookAppointment={onBookAppointmentClick}
          onLogPayment={onLogPaymentClick}
          onLogMeasurements={onLogMeasurementsClick}
        />
      </div>
    </div>
  );
}
