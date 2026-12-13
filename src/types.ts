export type UserRole = 'PATIENT' | 'DOCTOR' | 'ADMIN';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  authProvider: 'MANUAL' | 'GOOGLE';
  role: UserRole;
  status: string;
  phone?: string | null;
  address?: string | null;
  bloodGroup?: string | null;
  allergies: string;
  licenseNumber?: string;
  pastNoShows: number;
  pastBookings: number;
}

export interface WaitlistQueueItem {
  id: number;
  patientUid: string;
  waitlistPosition: number | null;
  priorityLevel: 'STANDARD' | 'EMERGENCY';
}

export interface RosterManifestEntry {
  appointmentId: number;
  patientUid: string;
  patientName: string;
  bloodGroup: string;
  allergies: string;
  priorityLevel: 'STANDARD' | 'EMERGENCY';
  symptoms: string;
  clinicalDigest: string;
}

export interface TimeSlot {
  id: number;
  doctorId: number;
  slotDate: string;
  startTime: string;
  endTime: string;
  totalCapacity: number;
  bookedCount: number;
  isLocked: boolean;
  rosterLocked?: boolean;
  rosterLockedAt?: string | null;
  rosterManifestJson?: string;
  discountPct: number;
  availableSeats?: number;
  waitlistCount?: number;
  availabilityStatus?: 'Available' | 'Filling Fast' | 'Waitlist Only' | 'Roster Finalized';
  estimatedDelayMins?: number;
  waitlistQueue?: WaitlistQueueItem[];
}

export interface ReviewRecord {
  id: number;
  appointmentId: number;
  doctorId: number;
  patientUid: string;
  patientName: string;
  rating: number;
  comment: string;
  sentimentLabel: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
  sentimentScore: number;
  aspectsJson: string;
  isFlagged: boolean;
  createdAt: string;
}

export interface Doctor {
  id: number;
  userUid?: string | null;
  fullName: string;
  specialty: string;
  degree?: string | null;
  licenseNumber?: string | null;
  email?: string | null;
  phone?: string | null;
  qualifications: string;
  experienceYears: number;
  consultationFee: number;
  rating: number;
  reviewCount: number;
  sentimentScore: number;
  aiTopRecommended: boolean;
  avgConsultMins: number;
  burnoutScore?: number;
  burnoutStatus?: string;
  isUnavailableToday: boolean;
  unavailableReason?: string | null;
  bio: string;
  avatarUrl: string;
  signaturePng?: string | null;
  isVerified: boolean;
  status: string;
  slots: TimeSlot[];
  totalOpenSeats: number;
  overallStatus: string;
  recentReviews?: ReviewRecord[];
}

export interface MedicationItem {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
}

export interface DrugInteractionWarning {
  severity: 'CRITICAL' | 'MODERATE';
  drugA: string;
  conflictWith: string;
  clinicalEffect: string;
  recommendation: string;
}

export interface PrescriptionRecord {
  id: number;
  appointmentId: number;
  doctorId: number;
  patientUid: string;
  patientName: string;
  doctorName: string;
  doctorSpecialty: string;
  diagnosis: string;
  medicationsJson: string;
  labTests: string;
  clinicalNotes: string;
  interactionWarningsJson?: string;
  signaturePng: string;
  issuedAt: string;
}

export interface VocalTriageRecord {
  id: number;
  patientUid: string;
  appointmentId?: number | null;
  transcript: string;
  vocalJitterScore: number;
  respiratoryCadence: string;
  fatigueLevel: string;
  triageBoostScore: number;
  urgencyLabel: string;
  summary: string;
  createdAt: string;
}

export interface SoapNoteRecord {
  id: number;
  appointmentId: number;
  doctorId: number;
  patientUid: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  empathyScore: number;
  doctorTalkRatio: number;
  patientTalkRatio: number;
  transcript: string;
  createdAt: string;
}

export interface ScannedMedicationRecord {
  id: number;
  patientUid: string;
  itemType: 'PILL' | 'LAB_REPORT';
  name: string;
  dosageSchedule: string;
  abnormalFlags: string;
  clinicalSummary: string;
  createdAt: string;
}

export interface RecoveryCheckinRecord {
  id: number;
  prescriptionId: number;
  appointmentId: number;
  patientUid: string;
  doctorId: number;
  status: 'IMPROVING' | 'SAME' | 'WORSENING';
  notes: string;
  autoFollowupSlotId?: number | null;
  autoFollowupApptId?: number | null;
  createdAt: string;
}

export interface FamilyLinkRecord {
  id: number;
  caregiverUid: string;
  memberName: string;
  memberEmail: string;
  relationship: string;
  memberAge: number;
  allergies: string;
  bloodGroup: string;
  canReroute: boolean;
  createdAt: string;
}

export interface DermaScanRecord {
  id: number;
  patientUid: string;
  scanTarget: 'SKIN_RASH' | 'FACIAL_PALLOR' | 'SCLERA_JAUNDICE';
  clinicalNotes: string;
  pallorRisk: string;
  jaundiceRisk: string;
  rashProgression: string;
  urgencyLabel: string;
  recommendation: string;
  createdAt: string;
}

export interface InsuranceClaimRecord {
  id: number;
  patientUid: string;
  appointmentId?: number | null;
  policyProvider: string;
  planTier: string;
  icd10Code: string;
  diagnosisLabel: string;
  estimatedTotalCost: number;
  coveredAmount: number;
  outOfPocketCost: number;
  preAuthStatus: string;
  packetSummary: string;
  createdAt: string;
}

export interface PharmacyOrderRecord {
  id: number;
  patientUid: string;
  prescriptionId: number;
  pharmacyName: string;
  distanceKm: number;
  brandDrugsJson: string;
  genericAlternativesJson: string;
  estimatedSavings: number;
  deliveryStatus: string;
  createdAt: string;
}

export interface SecondOpinionRecord {
  id: number;
  doctorId: number;
  appointmentId?: number | null;
  patientUid?: string | null;
  caseSummary: string;
  consensusDiagnosis: string;
  differentialListJson: string;
  guidelineCitations: string;
  confidenceScore: number;
  createdAt: string;
}

export interface CircadianScheduleRecord {
  id: number;
  patientUid: string;
  prescriptionId: number;
  wakeTime: string;
  breakfastTime: string;
  dinnerTime: string;
  sleepTime: string;
  scheduleJson: string;
  createdAt: string;
}

export interface VitalStreakRecord {
  id: number;
  patientUid: string;
  steps: number;
  restingHr: number;
  spo2: number;
  sleepHours: number;
  medsTakenToday: boolean;
  streakDays: number;
  priorityCredits: number;
  vitalityScore: number;
  recordedAt: string;
}

export interface AuditHashRecord {
  id: number;
  actorUid: string;
  actionType: string;
  entityType: string;
  entityId?: number | null;
  summary: string;
  payloadHash: string;
  prevHash: string;
  entryHash: string;
  createdAt: string;
}

export interface BiomarkerLogRecord {
  id: number;
  patientUid: string;
  biomarkerName: string;
  value: number;
  unit: string;
  normalRange: string;
  recordedMonth: string;
  silentTrendStatus: 'STABLE' | 'SILENT_DRIFT_UP' | 'SILENT_DRIFT_DOWN' | 'BORDERLINE';
  driftNote: string;
  createdAt: string;
}

export interface LongitudinalTimelineItem {
  id: string;
  category: 'APPOINTMENT' | 'PRESCRIPTION' | 'LAB_SCAN' | 'BIOMARKER' | 'SOAP' | 'DERMA' | 'RECOVERY';
  title: string;
  summary: string;
  date: string;
  severity: 'NORMAL' | 'WATCH' | 'ALERT';
}

export interface PreVisitClinicalBrief {
  appointmentId: number;
  patientName: string;
  allergies: string;
  bloodGroup: string;
  executiveSummary: string;
  activeMedications: string[];
  silentBiomarkerAlerts: string[];
  hereditarySignals: string[];
  readmissionRiskScore: number;
  readmissionRiskLevel: 'LOW' | 'ELEVATED' | 'HIGH';
  guidelinePathway: string;
  outreachRecommendation: string;
  livingSummary?: LivingSummaryRecord | null;
  recentReports?: UploadedReportRecord[];
  monitoringAlerts?: MonitoringAlertRecord[];
}

export interface ExtractedReportMetric {
  metric: string;
  loincCode: string;
  value: string | number;
  unit: string;
  status: 'NORMAL' | 'WATCH' | 'BORDERLINE' | 'HIGH' | 'CRITICAL';
}

export interface UploadedReportRecord {
  id: number;
  patientUid: string;
  fileName: string;
  mimeType: string;
  reportType: 'LAB_PANEL' | 'IMAGING' | 'DISCHARGE_SUMMARY' | 'PRESCRIPTION_SCAN';
  conditionThread: string;
  extractedMetricsJson: string;
  icd10Codes: string;
  plainSummary: string;
  clinicalBrief: string;
  criticalFlag: boolean;
  criticalReason: string;
  createdAt: string;
}

export interface LivingSummaryRecord {
  id: number;
  patientUid: string;
  patientDigest: string;
  improvedHighlights: string;
  worsenedHighlights: string;
  doctorBrief: string;
  conditionThreadsJson: string;
  careGapsJson: string;
  medEfficacyJson: string;
  overallHealthScore: number;
  updatedAt: string;
}

export interface MonitoringAlertRecord {
  id: number;
  patientUid: string;
  patientName?: string;
  sourceType: 'REPORT' | 'BIOMARKER' | 'WEARABLE' | 'CARE_GAP';
  severity: 'INFO' | 'WATCH' | 'CRITICAL';
  title: string;
  message: string;
  metricHighlight: string;
  autoPriorityBooked: boolean;
  isAcknowledged: boolean;
  createdAt: string;
}

export interface ReadmissionWatchItem {
  patientUid: string;
  patientName: string;
  riskScore: number;
  riskLevel: 'LOW' | 'ELEVATED' | 'HIGH';
  triggerSummary: string;
  recommendedPathway: string;
}

export type AppointmentStatus =
  | 'CONFIRMED'
  | 'WAITLISTED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'AUTO_CANCELLED_ROSTER_LOCKED'
  | 'CANCELLED_BY_PHYSICIAN'
  | 'FLAGGED_FOR_ADMIN';

export interface PatientAppointment {
  id: number;
  slotId: number;
  doctorId: number;
  status: AppointmentStatus;
  approvalStatus: string;
  riskScore: number;
  waitlistPosition: number | null;
  priorityLevel: 'STANDARD' | 'EMERGENCY';
  symptoms: string;
  cancellationReason?: string | null;
  noShowRiskScore: number;
  noShowRiskLabel: 'LOW' | 'MEDIUM' | 'HIGH';
  estimatedDelayMins: number;
  arrivalWindowMins: number;
  reroutedFromDoctorId?: number | null;
  reminderSent: boolean;
  bookedAt: string;
  promotedAt: string | null;
  doctorName: string;
  specialty: string;
  consultationFee: number;
  isDoctorUnavailableToday?: boolean;
  slotRosterLocked?: boolean;
  hasReview?: boolean;
  slotDate: string;
  startTime: string;
  endTime: string;
}

export interface FailoverAlternative {
  slotId: number;
  doctorName: string;
  slotDate: string;
  startTime: string;
  openSeats: number;
}

export interface PatientDashboardData {
  appointments: PatientAppointment[];
  failoverAlternatives: Record<number, FailoverAlternative[]>;
  prescriptions: PrescriptionRecord[];
  vocalTriages: VocalTriageRecord[];
  scannedMedications: ScannedMedicationRecord[];
  recoveryCheckins: RecoveryCheckinRecord[];
  familyLinks: FamilyLinkRecord[];
  dermaScans: DermaScanRecord[];
  insuranceClaims: InsuranceClaimRecord[];
  pharmacyOrders: PharmacyOrderRecord[];
  circadianSchedules: CircadianScheduleRecord[];
  vitalStreaks: VitalStreakRecord[];
  biomarkerLogs: BiomarkerLogRecord[];
  uploadedReports: UploadedReportRecord[];
  livingSummary: LivingSummaryRecord | null;
  monitoringAlerts: MonitoringAlertRecord[];
  longitudinalTimeline: LongitudinalTimelineItem[];
  readmissionSentinel: {
    riskScore: number;
    riskLevel: 'LOW' | 'ELEVATED' | 'HIGH';
    pathway: string;
    summary: string;
  };
  payments: Array<{
    id: number;
    appointmentId: number;
    amount: number;
    status: string;
    method: string;
    paidAt: string;
    specialty: string;
    doctorName: string;
  }>;
  waitlistLogs: Array<{
    id: number;
    message: string;
    triggerEvent: string;
    createdAt: string;
  }>;
  analytics: {
    visitsByDepartment: Array<{ department: string; visits: number; spend: number }>;
    monthlySpendTrend: Array<{ month: string; spend: number; wellness: number }>;
    totalSpent: number;
    activeBookings: number;
    activeWaitlist: number;
    vitalityScore: number;
    streakDays: number;
    priorityCredits: number;
  };
}

export interface TriageDoctorMatch {
  doctorId: number;
  fullName: string;
  specialty: string;
  consultationFee: number;
  rating: number;
  avatarUrl: string;
  openSeats: number;
  nextSlot: TimeSlot | null;
  combinedRankScore: number;
}

export interface TriageResult {
  urgency: 'ROUTINE' | 'URGENT' | 'EMERGENCY';
  summary: string;
  redFlags: string[];
  recommendations: Array<{
    specialty: string;
    matchScore: number;
    clinicalRationale: string;
    doctors: TriageDoctorMatch[];
  }>;
}

export interface YieldSuggestion {
  slotId: number;
  slotDate: string;
  startTime: string;
  utilizationPct: number;
  currentDiscountPct: number;
  recommendation: string;
}

export interface DoctorDashboardData {
  doctor: Doctor | null;
  allDoctors: Array<{ id: number; fullName: string; specialty: string }>;
  slots: TimeSlot[];
  appointments: Array<{
    id: number;
    slotId: number;
    doctorId: number;
    patientUid: string;
    patientName: string;
    patientEmail: string;
    status: AppointmentStatus;
    approvalStatus: string;
    waitlistPosition: number | null;
    priorityLevel: 'STANDARD' | 'EMERGENCY';
    symptoms: string;
    cancellationReason?: string | null;
    noShowRiskScore: number;
    noShowRiskLabel: 'LOW' | 'MEDIUM' | 'HIGH';
    estimatedDelayMins: number;
    arrivalWindowMins: number;
    reminderSent: boolean;
    bookedAt: string;
    promotedAt: string | null;
    slotDate: string;
    startTime: string;
    endTime: string;
  }>;
  prescriptions: PrescriptionRecord[];
  soapNotes: SoapNoteRecord[];
  secondOpinions: SecondOpinionRecord[];
  reviews: ReviewRecord[];
  yieldSuggestions: YieldSuggestion[];
  analytics: {
    totalRevenue: number;
    totalAppointments: number;
    cancellationRate: number;
    waitlistConversionRate: number;
    promotedCount: number;
    burnoutScore: number;
    burnoutStatus: string;
    patientMix: Array<{ name: string; value: number }>;
    dailyTrend: Array<{
      date: string;
      revenue: number;
      patients: number;
      waitlisted: number;
    }>;
  };
}

export interface RiskAuditLogRecord {
  id: number;
  userUid: string;
  actorEmail: string;
  actionType: string;
  targetTable: string;
  targetId: number | null;
  payloadJson: string;
  riskScore: number;
  riskReasonsJson: string;
  status: 'AUTO_APPROVED' | 'FLAGGED_FOR_ADMIN' | 'APPROVED' | 'REJECTED';
  reviewedBy: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface NotificationRecord {
  id: number;
  recipientUid: string;
  senderUid: string;
  senderName: string;
  type: string;
  title: string;
  message: string;
  metadataJson: string;
  isRead: boolean;
  createdAt: string;
}

export interface DepartmentRoutingRuleRecord {
  id: number;
  department: string;
  weightAvailability: number;
  weightSentiment: number;
  weightQueueLoad: number;
  weightSpeed: number;
  offPeakDiscountPct: number;
}

export interface AdminDashboardData {
  users: AppUser[];
  doctors: Doctor[];
  slots: TimeSlot[];
  appointments: Array<{
    id: number;
    slotId: number;
    doctorId: number;
    patientUid: string;
    patientName: string;
    patientEmail: string;
    status: AppointmentStatus;
    approvalStatus: string;
    riskScore: number;
    waitlistPosition: number | null;
    priorityLevel: 'STANDARD' | 'EMERGENCY';
    noShowRiskScore: number;
    noShowRiskLabel: 'LOW' | 'MEDIUM' | 'HIGH';
    bookedAt: string;
    doctorName: string;
    specialty: string;
    slotDate: string;
    startTime: string;
  }>;
  waitlistLogs: Array<{
    id: number;
    slotId: number;
    appointmentId: number;
    patientName: string;
    triggerEvent: string;
    fromPosition: number;
    message: string;
    createdAt: string;
  }>;
  riskAuditLogs: RiskAuditLogRecord[];
  auditHashes: AuditHashRecord[];
  reviews: ReviewRecord[];
  routingRules: DepartmentRoutingRuleRecord[];
  analytics: {
    totalRevenue: number;
    totalAppointments: number;
    activeWaitlistCount: number;
    flaggedCount: number;
    utilizationRate: number;
    topDoctors: Array<{
      name: string;
      specialty: string;
      revenue: number;
      appointments: number;
    }>;
    peakHours: Array<{ hour: string; bookings: number }>;
    departmentLoads: Array<{
      department: string;
      utilizationPct: number;
      waitlistCount: number;
      openSeats: number;
    }>;
    riskRadar: Array<{ metric: string; score: number }>;
    outbreakSignals: Array<{
      cluster: string;
      casesCount: number;
      trendPct: number;
      recommendedAction: string;
      department: string;
    }>;
    readmissionWatchlist: ReadmissionWatchItem[];
    sentinelAlerts: MonitoringAlertRecord[];
  };
}
