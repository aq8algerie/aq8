"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { AlertCircle, Calendar, CheckCircle2, Clock, Loader2, Sun, CloudSun, Moon, ShieldCheck, Flame } from "lucide-react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { motion } from "motion/react";
import { auth, db } from "../../src/lib/firebase";
import { Center } from "../../src/types";
import {
  getBookingMinimumDate,
  validatePublicBookingRequest,
} from "../../src/lib/publicFormValidation";
import {
  BookingServiceType,
  getBookingHoursForDate,
  getCapacitySummary,
  getNextOpenBookingDate,
  getSlotCapacity,
  isBookingServiceType,
} from "../../src/lib/bookingCapacityRules";

type CenterBookingFormProps = {
  centerId?: string;
  centerName?: string;
  centerCity?: string;
  services?: string[];
  center?: Pick<Center, "id" | "bookingCapacity" | "bookingHours" | "services" | "name" | "city">;
  allCenters?: Center[];
};

type PublicBookingSlot = {
  id?: string;
  centerId?: string;
  dateTime?: string;
  date?: string;
  time?: string;
  capacities?: Partial<Record<BookingServiceType, number>>;
  counts?: Partial<Record<BookingServiceType, number>>;
  remaining?: Partial<Record<BookingServiceType, number>>;
};

type SlotAvailability = {
  capacity: number;
  booked: number;
  remaining: number;
  isFull: boolean;
};

type ReservationResponse = {
  ok?: boolean;
  error?: string;
  warning?: string;
  reservation?: {
    reservationId: string;
    status?: 'pending' | 'confirmed';
    centerName: string;
    service: string;
    bookingDate: string;
    bookingTime: string;
  };
};

function getServiceLabel(service: string) {
  if (!service) return "";
  if (service.toLowerCase() === "aq8") return "AQ8 EMS";
  if (service.toLowerCase() === "wonder") return "Wonder Axion";
  return service;
}

function getServiceDescription(service: string) {
  if (!service) return "";
  if (service.toLowerCase() === "aq8") return "Séance active d'électrostimulation globale pour tonifier et raffermir.";
  if (service.toLowerCase() === "wonder") return "Technologie d'ondes électromagnétiques pour cibler les zones rebelles.";
  return "";
}

function getEndHourLabel(hour: string) {
  if (!hour) return "";
  const startHour = Number(hour.slice(0, 2));
  if (!Number.isFinite(startHour)) return "";
  return `${String(startHour + 1).padStart(2, "0")}:00`;
}

function getServiceType(value: string): BookingServiceType {
  return isBookingServiceType(value) ? value : "aq8";
}

function resolveSlotAvailability(
  centerId: string,
  serviceType: BookingServiceType,
  center: Pick<Center, "bookingCapacity" | "bookingHours"> | undefined,
  slot?: PublicBookingSlot,
): SlotAvailability {
  const capacity = getSlotCapacity(centerId, serviceType, center);
  const booked = slot?.counts?.[serviceType] ?? 0;
  const safeRemaining = Math.max(capacity - booked, 0);

  return {
    capacity,
    booked,
    remaining: safeRemaining,
    isFull: capacity <= 0 || safeRemaining <= 0,
  };
}

export function CenterBookingForm({
  centerId: propCenterId,
  centerName: propCenterName,
  centerCity: propCenterCity,
  services: propServices = [],
  center: propCenter,
  allCenters,
}: CenterBookingFormProps) {
  const [reservationPending, setReservationPending] = useState(false);
  const [selectedCenterId, setSelectedCenterId] = useState<string>(propCenterId || "");

  const activeCenter = useMemo(() => {
    if (propCenterId) {
      return {
        id: propCenterId,
        name: propCenterName || "",
        city: propCenterCity || "",
        services: propServices || [],
        ...propCenter
      };
    }
    if (allCenters && selectedCenterId) {
      return allCenters.find(c => c.id === selectedCenterId);
    }
    return undefined;
  }, [propCenterId, propCenterName, propCenterCity, propServices, propCenter, allCenters, selectedCenterId]);

  const [liveCenter, setLiveCenter] = useState<any>(undefined);
  const bookingCenter = useMemo(() => {
    if (liveCenter && activeCenter && (liveCenter.id === activeCenter.id || (liveCenter as any).slug === (activeCenter as any).slug)) {
      return liveCenter;
    }
    return activeCenter;
  }, [liveCenter, activeCenter]);

  const resolvedCenterId = bookingCenter?.id || "";
  const resolvedCenterName = bookingCenter?.name || "";
  const resolvedCenterCity = bookingCenter?.city || "";
  const resolvedServices = bookingCenter?.services || [];
  const isShowcaseOnly = bookingCenter?.status === 'showcase' || bookingCenter?.status === 'suspended';

  const bookingMinimumDate = useMemo(() => getBookingMinimumDate(), []);
  const defaultDate = useMemo(() => {
    if (!resolvedCenterId) return "";
    return getNextOpenBookingDate(resolvedCenterId, bookingMinimumDate, 45, bookingCenter);
  }, [resolvedCenterId, bookingMinimumDate, bookingCenter]);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [service, setService] = useState("");
  const [bookingDate, setBookingDate] = useState("");
  const [bookingTime, setBookingTime] = useState("");
  const [slotByTime, setSlotByTime] = useState<Record<string, PublicBookingSlot>>({});
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isPreFilledFromAccount, setIsPreFilledFromAccount] = useState(false);
  const [authedClientName, setAuthedClientName] = useState("");

  // Auto-prefill client information if user is logged in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const token = await firebaseUser.getIdToken();
          const res = await fetch("/api/client-portal", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`
            }
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.client) {
            if (data.client.firstName) setFirstName(data.client.firstName);
            if (data.client.lastName) setLastName(data.client.lastName);
            if (data.client.phone) setPhone(data.client.phone);
            if (data.client.email) setEmail(data.client.email);
            if (data.client.centerId && !propCenterId) {
              setSelectedCenterId(data.client.centerId);
            }
            setAuthedClientName(`${data.client.firstName} ${data.client.lastName}`.trim());
            setIsPreFilledFromAccount(true);
          } else if (firebaseUser.email) {
            setEmail(prev => prev || firebaseUser.email || "");
          }
        } catch (err) {
          console.warn("Could not auto-prefill booking form:", err);
        }
      }
    });
    return () => unsubscribe();
  }, [propCenterId]);

  const selectedServiceType = useMemo(() => getServiceType(service), [service]);
  const hours = useMemo(() => {
    if (!resolvedCenterId || !bookingDate) return [];
    return getBookingHoursForDate(resolvedCenterId, bookingDate, bookingCenter);
  }, [resolvedCenterId, bookingDate, bookingCenter]);

  const capacitySummary = useMemo(() => {
    if (!resolvedCenterId) return "";
    return getCapacitySummary(resolvedCenterId, bookingCenter);
  }, [resolvedCenterId, bookingCenter]);

  const hourAvailability = useMemo(() => {
    const next: Record<string, SlotAvailability> = {};
    if (!resolvedCenterId) return next;
    for (const hour of hours) {
      next[hour] = resolveSlotAvailability(resolvedCenterId, selectedServiceType, bookingCenter, slotByTime[hour]);
    }
    return next;
  }, [bookingCenter, resolvedCenterId, hours, selectedServiceType, slotByTime]);

  const availableHours = useMemo(
    () => hours.filter((hour) => !hourAvailability[hour]?.isFull),
    [hourAvailability, hours],
  );

  const [activePeriod, setActivePeriod] = useState<"all" | "morning" | "afternoon" | "evening">("all");

  const hoursByPeriod = useMemo(() => {
    const morning: string[] = [];
    const afternoon: string[] = [];
    const evening: string[] = [];

    for (const hour of hours) {
      const h = Number(hour.slice(0, 2));
      if (h < 12) {
        morning.push(hour);
      } else if (h < 17) {
        afternoon.push(hour);
      } else {
        evening.push(hour);
      }
    }

    return { morning, afternoon, evening };
  }, [hours]);

  const filteredHours = useMemo(() => {
    if (activePeriod === "morning") return hoursByPeriod.morning;
    if (activePeriod === "afternoon") return hoursByPeriod.afternoon;
    if (activePeriod === "evening") return hoursByPeriod.evening;
    return hours;
  }, [activePeriod, hours, hoursByPeriod]);

  useEffect(() => {
    setActivePeriod("all");
  }, [bookingDate]);

  const selectedAvailability = bookingTime ? hourAvailability[bookingTime] : undefined;
  const selectedSlotIsFull = Boolean(selectedAvailability?.isFull);
  const canSubmit = !isLoading && !availabilityLoading && Boolean(bookingTime) && hours.length > 0 && !selectedSlotIsFull;

  useEffect(() => {
    if (resolvedServices && resolvedServices.length > 0) {
      if (!resolvedServices.includes(service)) {
        setService(resolvedServices[0]);
      }
    } else {
      setService("");
    }
  }, [resolvedServices, service]);

  useEffect(() => {
    if (defaultDate) {
      setBookingDate(defaultDate);
    }
  }, [resolvedCenterId, defaultDate]);

  useEffect(() => {
    if (availableHours.length > 0) {
      if (!bookingTime || !availableHours.includes(bookingTime)) {
        setBookingTime(availableHours[0]);
      }
    } else if (hours.length > 0) {
      if (!bookingTime || !hours.includes(bookingTime)) {
        setBookingTime(hours[0]);
      }
    } else {
      setBookingTime("");
    }
  }, [availableHours, hours, bookingDate]);

  useEffect(() => {
    if (!resolvedCenterId) {
      setLiveCenter(undefined);
      return;
    }
    const centerRef = doc(db, "centers", resolvedCenterId);
    return onSnapshot(
      centerRef,
      (snapshot) => {
        if (snapshot.exists()) {
          setLiveCenter({ id: snapshot.id, ...(snapshot.data() as Omit<Center, "id">) });
        }
      },
      (error) => {
        console.error("Public center booking settings error:", error);
      },
    );
  }, [resolvedCenterId]);

  useEffect(() => {
    setSlotByTime({});
    if (!resolvedCenterId || !bookingDate) {
      setAvailabilityLoading(false);
      return;
    }

    setAvailabilityLoading(true);
    const slotsRef = collection(db, "public_booking_slots", resolvedCenterId, "slots");
    const slotsQuery = query(slotsRef, where("date", "==", bookingDate));

    return onSnapshot(
      slotsQuery,
      (snapshot) => {
        const next: Record<string, PublicBookingSlot> = {};
        snapshot.forEach((doc) => {
          const slot = { id: doc.id, ...doc.data() } as PublicBookingSlot;
          if (slot.time) {
            next[slot.time] = slot;
          }
        });
        setSlotByTime(next);
        setAvailabilityLoading(false);
      },
      (error) => {
        console.error("Public booking slots query error:", error);
        setAvailabilityLoading(false);
      },
    );
  }, [resolvedCenterId, bookingDate]);

  useEffect(() => {
    if (hours.length === 0) {
      if (bookingTime !== "") setBookingTime("");
      return;
    }

    if (!hours.includes(bookingTime)) {
      setBookingTime(availableHours[0] || hours[0]);
      return;
    }

    if (!availabilityLoading && selectedAvailability?.isFull && availableHours.length > 0) {
      setBookingTime(availableHours[0]);
    }
  }, [availabilityLoading, availableHours, bookingTime, hours, selectedAvailability]);

  const needsCentreConfirmation = ['center-1', 'center-2'].includes(resolvedCenterId);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const validation = validatePublicBookingRequest(
      {
        centerId: resolvedCenterId,
        centerName: resolvedCenterName,
        firstName,
        lastName,
        phone,
        email,
        service,
        bookingDate,
        bookingTime,
      },
      resolvedServices,
      new Date(),
      bookingCenter,
    );

    if (validation.valid === false) {
      setErrorMsg(validation.error);
      return;
    }

    if (selectedAvailability?.isFull) {
      setErrorMsg("Ce créneau vient d'être complet. Veuillez choisir une autre heure.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/public-reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.data),
      });
      const payload = (await response.json().catch(() => null)) as ReservationResponse | null;

      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error || "Réservation impossible pour ce créneau.");
      }

      setReservationPending(payload.reservation?.status === 'pending');
      setSuccessMsg(
        payload.reservation?.status === 'pending' ? `Votre demande a été reçue pour ${resolvedCenterName}. Le centre vérifiera votre dossier et vous confirmera le rendez-vous. Aucun crédit n'est débité avant cette confirmation.` : payload?.warning || `Votre créneau est réservé et confirmé pour le centre ${resolvedCenterName} le ${new Date(bookingDate).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${bookingTime}.`,
      );

      setFirstName("");
      setLastName("");
      setPhone("");
      setEmail("");
      setService(resolvedServices[0] || "aq8");
      const nextDate = getNextOpenBookingDate(resolvedCenterId, getBookingMinimumDate(), 45, bookingCenter);
      setBookingDate(nextDate);
      setBookingTime(getBookingHoursForDate(resolvedCenterId, nextDate, bookingCenter)[0] || "");
    } catch (err) {
      console.error("Booking submission error:", err);
      setErrorMsg(err instanceof Error ? err.message : "Une erreur est survenue. Veuillez réessayer ou contacter directement le centre.");
    } finally {
      setIsLoading(false);
    }
  };

  if (successMsg) {
    return (
      <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-6">
        <div className="space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-md bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-emerald-900">
              {reservationPending ? 'Demande reçue — confirmation du centre à venir' : 'Rendez-vous confirmé !'}
            </h2>
            <p className="text-sm font-medium leading-relaxed text-emerald-800">
              {successMsg}
            </p>
            <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-100/60 p-4 text-xs font-bold text-emerald-900 space-y-1.5">
              <p className="font-medium leading-relaxed text-emerald-900">
                Votre place est verrouillée dans l'agenda du centre. Vous recevrez les détails de votre rendez-vous.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg("")}
            className="w-full rounded-md bg-[#353535] px-5 py-3 text-sm font-bold text-white transition-all hover:bg-[#0284c7] cursor-pointer"
          >
            Réserver un autre créneau
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200/80 bg-white p-6 shadow-[0_24px_60px_rgba(2,132,199,0.06)] relative overflow-hidden ring-1 ring-slate-100/50">
      <div className="absolute top-0 left-0 w-full h-[4px] bg-gradient-to-r from-[#0284c7] to-amber-400" />
      
      <div className="mb-5 space-y-2">
        <span className="text-xs font-bold uppercase text-[#0284c7]">
          {needsCentreConfirmation ? 'Demande de réservation en ligne' : 'Réservation en ligne'}
        </span>
        <h2 className="font-display text-xl font-bold text-[#353535]">
          {resolvedCenterName ? `Dans votre centre de ${resolvedCenterCity}` : "Séance dans l'un de nos centres"}
        </h2>
        <p className="text-sm font-medium leading-relaxed text-slate-500">
          Choisissez votre prestation, la date et l'heure souhaitées. À Ouled Fayet et Bir Khadem, le centre confirme la demande après vérification du dossier et des crédits.
        </p>
      </div>

      {!propCenterId && allCenters && allCenters.length > 0 && (
        <div className="mb-5 space-y-1.5 text-sm font-semibold text-slate-700">
          <label className="text-slate-600 block font-bold">Choisissez votre centre AQ8 *</label>
          <select
            value={selectedCenterId}
            onChange={(e) => {
              const newId = e.target.value;
              setSelectedCenterId(newId);
              setLiveCenter(undefined);
              setBookingTime("");
            }}
            className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none transition-all focus:border-[#0284c7] focus:bg-white cursor-pointer"
          >
            <option value="">-- Sélectionner un centre --</option>
            {allCenters.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.city})
              </option>
            ))}
          </select>
        </div>
      )}

      {!resolvedCenterId ? (
        <div className="rounded-md border border-amber-100 bg-amber-50/40 p-4 text-center text-sm font-medium text-amber-800 space-y-2">
          <p>Veuillez sélectionner un centre ci-dessus pour planifier votre séance.</p>
        </div>
      ) : isShowcaseOnly ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-5 space-y-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold text-amber-900">
              Réservations en ligne désactivées
            </h3>
            <p className="text-xs font-semibold leading-relaxed text-amber-800">
              Les réservations en ligne sont temporairement désactivées pour le centre de {resolvedCenterCity}. 
              Veuillez contacter le centre directement ou vous rendre sur place pour planifier vos séances.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-5 rounded-md border border-slate-100 bg-slate-50 p-4 text-sm space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#0284c7]" />
                Horaires d'ouverture ({resolvedCenterName})
              </span>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-[#0284c7] shadow-xs">
                {bookingCenter?.schedule || capacitySummary}
              </span>
            </div>
            <p className="text-xs font-medium leading-relaxed text-slate-500">
              Les créneaux ci-dessous s'arrêtent à l'heure exacte de fermeture du centre sélectionné (ex : 14h pour Birkhadem matin, 19h pour Ouled Fayet, 21h pour Sidi Yahia).
            </p>
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
              <span><strong>Consigne de sécurité :</strong> Il est strictement interdit de faire une séance AQ8 EMS et Wonder Axion le même jour. Veuillez réserver sur 2 jours séparés.</span>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-md border border-rose-100 bg-rose-50 p-3 text-sm font-semibold text-rose-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              {errorMsg}
            </div>
          )}

          {isPreFilledFromAccount && (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5 shadow-xs">
              <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold text-emerald-950 text-xs">
                  Bonjour {authedClientName || 'chère adhérente'} !
                </p>
                <p className="font-medium text-emerald-800 text-[11px] mt-0.5 leading-relaxed">
                  Vos coordonnées (Prénom, Nom, Téléphone, E-mail) ont été <strong>automatiquement pré-remplies</strong> depuis votre espace adhérent AQ8.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-sm font-semibold text-slate-700">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-slate-600">Prénom *</label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Amira"
                  disabled={isLoading}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none transition-all focus:border-[#0284c7] focus:bg-white disabled:opacity-60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-slate-600">Nom *</label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Cherif"
                  disabled={isLoading}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none transition-all focus:border-[#0284c7] focus:bg-white disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-slate-600">Téléphone *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0795 12 84 09 ou 0550 11 22 33"
                disabled={isLoading}
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none transition-all focus:border-[#0284c7] focus:bg-white disabled:opacity-60 font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-slate-600">E-mail facultatif</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="amira@email.com"
                disabled={isLoading}
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none transition-all focus:border-[#0284c7] focus:bg-white disabled:opacity-60"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-slate-600">Prestation souhaitée</label>
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                disabled={isLoading}
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none transition-all focus:border-[#0284c7] focus:bg-white disabled:opacity-60"
              >
                {resolvedServices.map((item) => (
                  <option key={item} value={item}>
                    {getServiceLabel(item)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-slate-600 block">Date souhaitée *</label>
                <input
                  type="date"
                  min={bookingMinimumDate}
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  disabled={isLoading}
                  className="w-full sm:w-1/2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none transition-all focus:border-[#0284c7] focus:bg-white disabled:opacity-60 font-semibold"
                />
              </div>

              <div className="space-y-2">
                <label className="text-slate-600 block">Heures disponibles *</label>
                {hours.length === 0 ? (
                  <div className="rounded-md border border-amber-100 bg-amber-50/30 p-4 text-center text-xs font-semibold text-amber-800">
                    Le centre est fermé à cette date. Veuillez choisir un autre jour.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Time of day filters */}
                    <div className="flex flex-wrap gap-1 bg-slate-100/70 p-1 rounded-xl">
                      {[
                        { id: "all", label: "Toute la journée", icon: Calendar },
                        { id: "morning", label: "Matin", icon: Sun, count: hoursByPeriod.morning.length },
                        { id: "afternoon", label: "Après-midi", icon: CloudSun, count: hoursByPeriod.afternoon.length },
                        { id: "evening", label: "Soirée", icon: Moon, count: hoursByPeriod.evening.length },
                      ].map((tab) => {
                        const Icon = tab.icon;
                        const isTabActive = activePeriod === tab.id;
                        // Hide tabs for periods that have no slots
                        if (tab.id !== "all" && tab.count === 0) return null;

                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActivePeriod(tab.id as any)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-premium cursor-pointer ${
                              isTabActive
                                ? "bg-white text-slate-800 shadow-sm"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            <Icon className={`h-3.5 w-3.5 ${isTabActive ? "text-[#0284c7]" : ""}`} />
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {filteredHours.length === 0 ? (
                      <div className="text-center py-6 text-xs text-slate-400 font-bold border border-dashed border-slate-200 rounded-xl">
                        Aucun créneau disponible pour cette période.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 gap-2.5 relative isolate" role="radiogroup" aria-label="Heure de réservation">
                        {filteredHours.map((hour) => {
                          const availability = hourAvailability[hour];
                          const isFull = availability?.isFull ?? false;
                          const isSelected = bookingTime === hour;
                          const remaining = availability?.remaining ?? 0;

                          return (
                            <motion.button
                              key={hour}
                              type="button"
                              disabled={isLoading || isFull}
                              onClick={() => setBookingTime(hour)}
                              whileHover={isFull ? {} : { scale: 1.02 }}
                              whileTap={isFull ? {} : { scale: 0.98 }}
                              layout
                              className={`relative flex flex-col items-center justify-center rounded-xl p-3 border text-center transition-all outline-none focus:ring-2 focus:ring-[#0284c7]/50 ${
                                isSelected
                                  ? "border-[#0284c7] text-white shadow-lg shadow-[#0284c7]/15 z-10"
                                  : isFull
                                  ? "bg-slate-50 border-slate-100 text-slate-400 cursor-not-allowed"
                                  : remaining === 1
                                  ? "bg-amber-50/50 border-amber-200 text-amber-900 hover:bg-amber-50 hover:border-amber-300"
                                  : "bg-white border-slate-200 text-[#353535] hover:bg-slate-50 hover:border-slate-300"
                              }`}
                              aria-checked={isSelected}
                              aria-label={`Créneau de ${hour} à ${getEndHourLabel(hour)}, ${isFull ? "complet" : remaining === 1 ? "dernière place" : `${remaining} places disponibles`}`}
                            >
                              {/* Sliding background bubble */}
                              {isSelected && (
                                <motion.div
                                  layoutId="selectedHourBubble"
                                  className="absolute inset-0 bg-[#0284c7] rounded-xl z-0"
                                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                                />
                              )}

                              <span className="relative z-10 text-xs font-extrabold tracking-tight">
                                {hour} - {getEndHourLabel(hour)}
                              </span>
                              
                              <span className={`relative z-10 mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                                isSelected
                                  ? "bg-white/20 text-white"
                                  : isFull
                                  ? "bg-slate-200/50 text-slate-400"
                                  : remaining === 1
                                  ? "bg-amber-100 text-amber-700 animate-pulse"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}>
                                {isFull ? (
                                  "Complet"
                                ) : remaining === 1 ? (
                                  <>
                                    <Flame className="h-2.5 w-2.5 animate-pulse" /> 1 place
                                  </>
                                ) : (
                                  `${remaining} places`
                                )}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {hours.length > 0 && (
              <div className="rounded-md border border-slate-100 bg-white p-3 text-xs font-semibold text-slate-600">
                {availabilityLoading ? (
                  <span className="inline-flex items-center gap-2 text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Vérification des disponibilités...
                  </span>
                ) : selectedAvailability?.isFull ? (
                  <span className="text-rose-700">Ce créneau est complet pour {getServiceLabel(service)}.</span>
                ) : selectedAvailability ? (
                  <span className="text-emerald-700">
                    {selectedAvailability.remaining} place{selectedAvailability.remaining > 1 ? "s" : ""} disponible{selectedAvailability.remaining > 1 ? "s" : ""} pour {getServiceLabel(service)} à {bookingTime}.
                  </span>
                ) : null}
              </div>
            )}
            {/* Dynamic selection summary card */}
            {bookingTime && bookingDate && service && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-slate-100 bg-[#fbfbfe] p-4 text-xs font-semibold space-y-2 mt-4 shadow-sm"
              >
                <div className="flex items-center gap-1.5 text-slate-500 uppercase tracking-widest text-[9px] font-extrabold">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0284c7]" /> Récapitulatif de votre demande
                </div>
                <div className="text-slate-800 space-y-1">
                  <p>
                    Prestation : <span className="font-bold text-[#0284c7]">{getServiceLabel(service)}</span>
                  </p>
                  <p>
                    Centre : <span className="font-bold">{resolvedCenterName} ({resolvedCenterCity})</span>
                  </p>
                  <p>
                    Date & Heure : <span className="font-bold text-[#0284c7]">{new Date(bookingDate).toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span> à <span className="font-bold text-[#0284c7]">{bookingTime}</span>
                  </p>
                </div>
              </motion.div>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#0284c7] px-5 py-3.5 text-sm font-bold text-white transition-premium hover:bg-[#0369a1] hover:shadow-lg hover:shadow-[#0284c7]/15 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Réservation en cours...
                </>
              ) : (
                <>
                  <Calendar className="h-4 w-4" />
                  {needsCentreConfirmation ? 'Envoyer ma demande au centre' : 'Réserver mon créneau'}
                </>
              )}
            </button>

            <p className="text-xs font-medium leading-relaxed text-slate-500 text-center">
              {needsCentreConfirmation ? 'Le créneau est retenu temporairement pendant le traitement de votre demande. Le rendez-vous sera confirmé par le centre.' : 'Votre centre vous communiquera la confirmation de votre réservation.'}
              En envoyant cette réservation, vous reconnaissez avoir pris connaissance des{" "}
              <a href="/conditions-generales-de-vente" className="font-bold text-slate-700 underline underline-offset-2 hover:text-[#0284c7]">CGV</a>
              {" "}et de la{" "}
              <a href="/politique-de-confidentialite" className="font-bold text-slate-700 underline underline-offset-2 hover:text-[#0284c7]">politique de confidentialité</a>.
              Aucun paiement n'est requis en ligne.
            </p>
          </form>
        </>
      )}
    </div>
  );
}
