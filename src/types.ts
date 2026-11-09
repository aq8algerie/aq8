/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Center {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  imageUrl: string;
  services: ('aq8' | 'wonder')[];
  schedule: string;
  description: string;
  slug?: string;
  status?: string;
  importantNotes?: string[];
  menHours?: string[];
  womenHours?: string[];
  equipment?: string[];
  cancellationRule?: string;
  customServicePrices?: Record<string, number>;
  customPackagePrices?: Record<string, number>;
  customActiveServices?: string[];
  customActivePackages?: string[];
  customServices?: Service[];
  customPackages?: Package[];
  bookingCapacity?: Partial<Record<'aq8' | 'wonder', number>>;
  bookingHours?: Partial<Record<'0' | '1' | '2' | '3' | '4' | '5' | '6', Array<{ start: string; end: string }>>>;
  sessionValidationMode?: 'auto' | 'manual';
}

export interface CenterManager {
  financeRead?: boolean;
  id: string;
  name: string;
  email: string;
  centerId: string;
  active: boolean;
  authUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Service {
  id: string;
  name: string;
  type: 'aq8' | 'wonder';
  duration: number; // in minutes
  price: number; // in DZD
  description: string;
}

export type ClientStatus = 'active' | 'suspended' | 'archived';

export type FollowUpOutcome = 'reached' | 'no_answer' | 'interested' | 'declined';
export interface ClientFollowUp {
  id: string;
  outcome: FollowUpOutcome;
  notes: string;
  nextContactDate: string | null;
  createdAt: string;
  createdByUserId: string;
  createdByUserName: string;
}

export interface Client {
  legacyMemberships?: Record<string, {
    id: string;
    clientId: string;
    centerId: string;
    centerName: string;
    status: 'inactive';
    sourceStatus: string;
    validFrom: string;
    validTo: string;
    createdAt: string;
    modifiedAt: string;
    amount: null;
    source: { file: string; sha256: string; page: number };
  }>;
  followUps?: ClientFollowUp[];
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  centerId: string;
  createdAt: string;
  status?: ClientStatus;
  updatedAt?: string;
  suspendedAt?: string;
  reactivatedAt?: string;
  archivedAt?: string;
  archivedByUserId?: string;
  archivedByUserName?: string;
  notes?: string;
  gender?: 'H' | 'F';
  dob?: string;
  bloodType?: string;
  profession?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  medicalConditions?: string;
  sportGoals?: string[];
  avatarUrl?: string;
  pin?: string;
  gamificationStats?: ClientGamificationStats;
}

export interface Badge {
  id: string;
  title: string;
  description: string;
  iconName: string;
  category: 'milestone' | 'streak' | 'engagement';
  requiredCount: number;
  currentCount: number;
  isUnlocked: boolean;
  unlockedAt?: string;
}

export interface ClientGamificationStats {
  level: 'starter' | 'challenger' | 'warrior' | 'legend';
  levelTitle: string;
  levelBadgeIcon: string;
  totalCompletedSessions: number;
  currentStreakWeeks: number;
  bestStreakWeeks: number;
  earnedBonusSessions: number;
  progressToNextLevel: number; // 0 to 100
  nextLevelSessionTarget: number;
  badges: Badge[];
}

export type AppointmentStatus = 'booked' | 'confirmed' | 'completed' | 'cancelled';

export interface Appointment {
  createdSource?: string;
  bookingDate?: string;
  bookingTime?: string;
  historicalOnly?: boolean;
  id: string;
  clientId: string;
  serviceId: string;
  centerId: string;
  dateTime: string; // ISO string or YYYY-MM-DD HH:mm
  duration: number; // in minutes
  status: AppointmentStatus;
  notes?: string;
  clientFirstName?: string;
  clientLastName?: string;
  clientPhone?: string;
  clientEmail?: string;
  serviceName?: string;
  serviceType?: 'aq8' | 'wonder';
  createdAt?: string;
  completedAt?: string;
  completedByUserId?: string;
  completedByUserName?: string;
  completedWithClientPackageId?: string;
  deductedCredits?: number;
  validationModeAtBooking?: 'auto' | 'manual';
  updatedAt?: string;
  cancelledAt?: string;
  cancelledByUserId?: string;
  cancelledByUserName?: string;
  cancellationReason?: string;
}

export interface Package {
  id: string;
  name: string;
  type: 'aq8' | 'wonder' | 'mix';
  sessionsCount: number;
  price: number; // in DZD
  description: string;
  tag?: string;
  details?: string[];
  aq8Sessions?: number;
  wonderSessions?: number;
  isFlexible?: boolean;
}

export interface ClientPackage {
  id: string;
  clientId: string;
  packageId: string;
  centerId: string;
  sessionsRemaining: number;
  technologyCredits?: { aq8: number; wonder: number };
  totalSessions: number;
  purchaseDate: string;
  status: 'active' | 'completed' | 'expired' | 'cancelled';
  updatedAt?: string;
  lastSessionAt?: string;
  lastCompletedAppointmentId?: string;
  activatedAt?: string;
  activatedByUserId?: string;
  activatedByUserName?: string;
  sourcePaymentId?: string;
  reversedAt?: string;
  reversedByPaymentId?: string;
  cancelledAt?: string;
  cancelledByUserId?: string;
  cancelledByUserName?: string;
  cancellationReason?: string;
  cancellationNotes?: string;
}

export interface Payment {
  historicalOnly?: boolean;
  reportingExcluded?: boolean;
  dataQuality?: { classification: 'confirmed_demo_fixture'; sourceCommit: string; sourceFile: string; sourceSha256: string };
  id: string;
  clientId: string;
  packageId: string;
  centerId: string;
  amount: number; // in DZD
  date: string;
  method: 'cash' | 'card' | 'ccp' | 'cheque';
  receiptNumber?: string;
  clientPackageId?: string;
  kind?: 'payment' | 'reversal';
  status?: 'posted' | 'reversed';
  reversalOfPaymentId?: string;
  reversedByPaymentId?: string;
  reversedAt?: string;
  reversalReason?: string;
  reason?: string;
  createdAt?: string;
  recordedByUserId?: string;
  recordedByUserName?: string;
}

export interface Measurement {
  id: string;
  clientId: string;
  centerId: string;
  date: string; // YYYY-MM-DD
  weight: number; // kg
  bodyFat?: number; // %
  muscleMass?: number; // %
  chest?: number; // cm
  waist?: number; // cm
  hips?: number; // cm
  thighs?: number; // cm
  heightCm?: number;
  leftArm?: number;
  lowerAbdomen?: number;
  navel?: number;
  thighHigh?: number;
  thighMid?: number;
  targetWeight?: number;
  historicalMeasurements?: {
    height: string;
    waist: string;
    leftArm: string;
    lowerAbdomen: string;
    navel: string;
    thighHigh: string;
    thighMid: string;
    targetWeight: string;
    measuredAt: string;
    sourceSha256: string;
    sourcePage: number;
  };
  createdAt?: string;
  loggedBy: string; // manager name or ID
}

export interface GeneralSettings {
  appName: string;
  contactEmail: string;
  contactPhone: string;
  addressAlgérie: string;
  currency: string;
  enableVoucherPromo: boolean;
}

export type BookingRequestStatus = 'pending' | 'accepted' | 'rejected';

export interface BookingRequest {
  identityReviewRequired?: boolean;
  id: string;
  centerId: string;
  centerName: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  service: string;
  bookingDate: string;
  bookingTime: string;
  status: BookingRequestStatus;
  createdAt: string;
  clientId?: string;
  appointmentId?: string;
  processedAt?: string;
  processedByUserId?: string;
  processedByUserName?: string;
  acceptedAt?: string;
  rejectedAt?: string;
}
