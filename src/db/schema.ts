import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash'),
  authProvider: text('auth_provider').notNull().default('GOOGLE'), // 'MANUAL' | 'GOOGLE'
  role: text('role').notNull().default('PATIENT'), // 'PATIENT' | 'DOCTOR' | 'ADMIN'
  status: text('status').notNull().default('ACTIVE'), // 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED'
  phone: text('phone').default(''),
  address: text('address').default(''),
  bloodGroup: text('blood_group').default('O+'),
  allergies: text('allergies').default('None recorded'),
  licenseNumber: text('license_number').default(''),
  pastNoShows: integer('past_no_shows').notNull().default(0),
  pastBookings: integer('past_bookings').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doctors = pgTable('doctors', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid'),
  fullName: text('full_name').notNull(),
  specialty: text('specialty').notNull(),
  degree: text('degree').default('MD'),
  licenseNumber: text('license_number').default(''),
  email: text('email').default(''),
  phone: text('phone').default(''),
  qualifications: text('qualifications').notNull(),
  experienceYears: integer('experience_years').notNull().default(8),
  consultationFee: integer('consultation_fee').notNull().default(150),
  rating: doublePrecision('rating').notNull().default(4.8),
  reviewCount: integer('review_count').notNull().default(42),
  sentimentScore: doublePrecision('sentiment_score').notNull().default(4.7),
  aiTopRecommended: boolean('ai_top_recommended').notNull().default(false),
  avgConsultMins: integer('avg_consult_mins').notNull().default(18),
  burnoutScore: doublePrecision('burnout_score').notNull().default(0.22),
  burnoutStatus: text('burnout_status').notNull().default('NOMINAL'),
  isUnavailableToday: boolean('is_unavailable_today').notNull().default(false),
  unavailableReason: text('unavailable_reason').default(''),
  bio: text('bio').notNull(),
  avatarUrl: text('avatar_url').notNull(),
  signaturePng: text('signature_png').default(''),
  isVerified: boolean('is_verified').notNull().default(true),
  status: text('status').notNull().default('APPROVED'), // 'APPROVED' | 'PENDING_VERIFICATION' | 'SUSPENDED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const timeSlots = pgTable('time_slots', {
  id: serial('id').primaryKey(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  slotDate: text('slot_date').notNull(), // YYYY-MM-DD
  startTime: text('start_time').notNull(), // HH:mm
  endTime: text('end_time').notNull(), // HH:mm
  totalCapacity: integer('total_capacity').notNull().default(4),
  bookedCount: integer('booked_count').notNull().default(0),
  isLocked: boolean('is_locked').notNull().default(false),
  rosterLocked: boolean('roster_locked').notNull().default(false),
  rosterLockedAt: timestamp('roster_locked_at'),
  rosterManifestJson: text('roster_manifest_json').default('[]'),
  discountPct: integer('discount_pct').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  slotId: integer('slot_id')
    .references(() => timeSlots.id, { onDelete: 'cascade' })
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  patientUid: text('patient_uid').notNull(),
  patientName: text('patient_name').notNull(),
  patientEmail: text('patient_email').notNull(),
  status: text('status').notNull().default('CONFIRMED'), // 'CONFIRMED' | 'WAITLISTED' | 'COMPLETED' | 'CANCELLED' | 'AUTO_CANCELLED_ROSTER_LOCKED' | 'CANCELLED_BY_PHYSICIAN' | 'FLAGGED_FOR_ADMIN'
  approvalStatus: text('approval_status').notNull().default('AUTO_APPROVED'), // 'AUTO_APPROVED' | 'FLAGGED_FOR_ADMIN' | 'ADMIN_APPROVED' | 'ADMIN_REJECTED'
  riskScore: doublePrecision('risk_score').notNull().default(0.1),
  waitlistPosition: integer('waitlist_position'),
  priorityLevel: text('priority_level').notNull().default('STANDARD'), // 'STANDARD' | 'EMERGENCY'
  symptoms: text('symptoms').default(''),
  cancellationReason: text('cancellation_reason').default(''),
  noShowRiskScore: doublePrecision('no_show_risk_score').notNull().default(0.12),
  noShowRiskLabel: text('no_show_risk_label').notNull().default('LOW'), // 'LOW' | 'MEDIUM' | 'HIGH'
  estimatedDelayMins: integer('estimated_delay_mins').notNull().default(0),
  arrivalWindowMins: integer('arrival_window_mins').notNull().default(0),
  reroutedFromDoctorId: integer('rerouted_from_doctor_id'),
  reminderSent: boolean('reminder_sent').notNull().default(false),
  bookedAt: timestamp('booked_at').defaultNow().notNull(),
  promotedAt: timestamp('promoted_at'),
  cancelledAt: timestamp('cancelled_at'),
});

export const prescriptions = pgTable('prescriptions', {
  id: serial('id').primaryKey(),
  appointmentId: integer('appointment_id')
    .references(() => appointments.id, { onDelete: 'cascade' })
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  patientUid: text('patient_uid').notNull(),
  patientName: text('patient_name').notNull(),
  doctorName: text('doctor_name').notNull(),
  doctorSpecialty: text('doctor_specialty').notNull(),
  diagnosis: text('diagnosis').notNull(),
  medicationsJson: text('medications_json').notNull(),
  labTests: text('lab_tests').default(''),
  clinicalNotes: text('clinical_notes').default(''),
  interactionWarningsJson: text('interaction_warnings_json').default('[]'),
  signaturePng: text('signature_png').default(''),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  appointmentId: integer('appointment_id')
    .references(() => appointments.id, { onDelete: 'cascade' })
    .notNull(),
  patientUid: text('patient_uid').notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('INR'),
  status: text('status').notNull().default('PAID'), // 'PAID' | 'REFUNDED' | 'PENDING'
  method: text('method').notNull().default('CARD'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

export const waitlistLogs = pgTable('waitlist_logs', {
  id: serial('id').primaryKey(),
  slotId: integer('slot_id')
    .references(() => timeSlots.id, { onDelete: 'cascade' })
    .notNull(),
  appointmentId: integer('appointment_id').notNull(),
  patientUid: text('patient_uid').notNull(),
  patientName: text('patient_name').notNull(),
  triggerEvent: text('trigger_event').notNull(),
  fromPosition: integer('from_position').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const riskAuditLogs = pgTable('risk_audit_logs', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  actionType: text('action_type').notNull(), // 'BOOK_SLOT' | 'DOCTOR_SIGNUP' | 'ISSUE_PRESCRIPTION' | 'DEPT_DISPATCH'
  targetTable: text('target_table').notNull(),
  targetId: integer('target_id'),
  payloadJson: text('payload_json').notNull(),
  riskScore: doublePrecision('risk_score').notNull(),
  riskReasonsJson: text('risk_reasons_json').notNull(),
  status: text('status').notNull().default('AUTO_APPROVED'), // 'AUTO_APPROVED' | 'FLAGGED_FOR_ADMIN' | 'APPROVED' | 'REJECTED'
  reviewedBy: text('reviewed_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  appointmentId: integer('appointment_id')
    .references(() => appointments.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  patientUid: text('patient_uid').notNull(),
  patientName: text('patient_name').notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  sentimentLabel: text('sentiment_label').notNull().default('POSITIVE'), // 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE'
  sentimentScore: doublePrecision('sentiment_score').notNull().default(0.85),
  aspectsJson: text('aspects_json').notNull().default('{}'),
  isFlagged: boolean('is_flagged').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientUid: text('recipient_uid').notNull(), // user uid | 'ALL' | 'PATIENTS' | 'DOCTORS' | 'ADMINS'
  senderUid: text('sender_uid').default('system'),
  senderName: text('sender_name').default('CarePlus Automation'),
  type: text('type').notNull(), // 'WAITLIST_PROMOTED' | 'FAILOVER_ALERT' | 'PRESCRIPTION_ISSUED' | 'BROADCAST' | 'ARRIVAL_ALERT' | 'SECURITY_FLAG'
  title: text('title').notNull(),
  message: text('message').notNull(),
  metadataJson: text('metadata_json').default('{}'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const departmentRoutingRules = pgTable('department_routing_rules', {
  id: serial('id').primaryKey(),
  department: text('department').notNull().unique(),
  weightAvailability: doublePrecision('weight_availability').notNull().default(0.4),
  weightSentiment: doublePrecision('weight_sentiment').notNull().default(0.3),
  weightQueueLoad: doublePrecision('weight_queue_load').notNull().default(0.2),
  weightSpeed: doublePrecision('weight_speed').notNull().default(0.1),
  offPeakDiscountPct: integer('off_peak_discount_pct').notNull().default(15),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const healthPassportTokens = pgTable('health_passport_tokens', {
  id: serial('id').primaryKey(),
  token: text('token').notNull().unique(),
  patientUid: text('patient_uid').notNull(),
  patientName: text('patient_name').notNull(),
  isRevoked: boolean('is_revoked').notNull().default(false),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vocalTriages = pgTable('vocal_triages', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  appointmentId: integer('appointment_id'),
  transcript: text('transcript').notNull(),
  vocalJitterScore: doublePrecision('vocal_jitter_score').notNull().default(0.18),
  respiratoryCadence: text('respiratory_cadence').notNull().default('Steady'),
  fatigueLevel: text('fatigue_level').notNull().default('Low'),
  triageBoostScore: integer('triage_boost_score').notNull().default(0),
  urgencyLabel: text('urgency_label').notNull().default('ROUTINE'),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const soapNotes = pgTable('soap_notes', {
  id: serial('id').primaryKey(),
  appointmentId: integer('appointment_id')
    .references(() => appointments.id, { onDelete: 'cascade' })
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  patientUid: text('patient_uid').notNull(),
  subjective: text('subjective').notNull(),
  objective: text('objective').notNull(),
  assessment: text('assessment').notNull(),
  plan: text('plan').notNull(),
  empathyScore: integer('empathy_score').notNull().default(90),
  doctorTalkRatio: integer('doctor_talk_ratio').notNull().default(46),
  patientTalkRatio: integer('patient_talk_ratio').notNull().default(54),
  transcript: text('transcript').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const scannedMedications = pgTable('scanned_medications', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  itemType: text('item_type').notNull().default('PILL'), // 'PILL' | 'LAB_REPORT'
  name: text('name').notNull(),
  dosageSchedule: text('dosage_schedule').notNull(),
  abnormalFlags: text('abnormal_flags').default('None'),
  clinicalSummary: text('clinical_summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const recoveryCheckins = pgTable('recovery_checkins', {
  id: serial('id').primaryKey(),
  prescriptionId: integer('prescription_id')
    .references(() => prescriptions.id, { onDelete: 'cascade' })
    .notNull(),
  appointmentId: integer('appointment_id').notNull(),
  patientUid: text('patient_uid').notNull(),
  doctorId: integer('doctor_id').notNull(),
  status: text('status').notNull().default('IMPROVING'), // 'IMPROVING' | 'SAME' | 'WORSENING'
  notes: text('notes').default(''),
  autoFollowupSlotId: integer('auto_followup_slot_id'),
  autoFollowupApptId: integer('auto_followup_appt_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const familyLinks = pgTable('family_links', {
  id: serial('id').primaryKey(),
  caregiverUid: text('caregiver_uid').notNull(),
  memberName: text('member_name').notNull(),
  memberEmail: text('member_email').default(''),
  relationship: text('relationship').notNull(),
  memberAge: integer('member_age').notNull().default(65),
  allergies: text('allergies').default('None recorded'),
  bloodGroup: text('blood_group').default('O+'),
  canReroute: boolean('can_reroute').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dermaScans = pgTable('derma_scans', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  scanTarget: text('scan_target').notNull().default('SKIN_RASH'), // 'SKIN_RASH' | 'FACIAL_PALLOR' | 'SCLERA_JAUNDICE'
  clinicalNotes: text('clinical_notes').notNull(),
  pallorRisk: text('pallor_risk').notNull().default('Low'),
  jaundiceRisk: text('jaundice_risk').notNull().default('Low'),
  rashProgression: text('rash_progression').notNull().default('Baseline recorded'),
  urgencyLabel: text('urgency_label').notNull().default('ROUTINE'),
  recommendation: text('recommendation').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const insuranceClaims = pgTable('insurance_claims', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  appointmentId: integer('appointment_id'),
  policyProvider: text('policy_provider').notNull(),
  planTier: text('plan_tier').notNull().default('Gold PPO'),
  icd10Code: text('icd10_code').notNull(),
  diagnosisLabel: text('diagnosis_label').notNull(),
  estimatedTotalCost: integer('estimated_total_cost').notNull().default(320),
  coveredAmount: integer('covered_amount').notNull().default(270),
  outOfPocketCost: integer('out_of_pocket_cost').notNull().default(50),
  preAuthStatus: text('pre_auth_status').notNull().default('PRE_AUTHORIZED'),
  packetSummary: text('packet_summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pharmacyOrders = pgTable('pharmacy_orders', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  prescriptionId: integer('prescription_id')
    .references(() => prescriptions.id, { onDelete: 'cascade' })
    .notNull(),
  pharmacyName: text('pharmacy_name').notNull(),
  distanceKm: doublePrecision('distance_km').notNull().default(1.4),
  brandDrugsJson: text('brand_drugs_json').notNull(),
  genericAlternativesJson: text('generic_alternatives_json').notNull(),
  estimatedSavings: integer('estimated_savings').notNull().default(0),
  deliveryStatus: text('delivery_status').notNull().default('DISPATCHED'), // 'QUOTE' | 'DISPATCHED' | 'DELIVERED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const secondOpinions = pgTable('second_opinions', {
  id: serial('id').primaryKey(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  appointmentId: integer('appointment_id'),
  patientUid: text('patient_uid').default(''),
  caseSummary: text('case_summary').notNull(),
  consensusDiagnosis: text('consensus_diagnosis').notNull(),
  differentialListJson: text('differential_list_json').notNull(),
  guidelineCitations: text('guideline_citations').notNull(),
  confidenceScore: integer('confidence_score').notNull().default(91),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const circadianSchedules = pgTable('circadian_schedules', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  prescriptionId: integer('prescription_id')
    .references(() => prescriptions.id, { onDelete: 'cascade' })
    .notNull(),
  wakeTime: text('wake_time').notNull().default('07:00'),
  breakfastTime: text('breakfast_time').notNull().default('08:00'),
  dinnerTime: text('dinner_time').notNull().default('19:30'),
  sleepTime: text('sleep_time').notNull().default('22:30'),
  scheduleJson: text('schedule_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vitalStreaks = pgTable('vital_streaks', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  steps: integer('steps').notNull().default(6400),
  restingHr: integer('resting_hr').notNull().default(68),
  spo2: integer('spo2').notNull().default(98),
  sleepHours: doublePrecision('sleep_hours').notNull().default(7.4),
  medsTakenToday: boolean('meds_taken_today').notNull().default(true),
  streakDays: integer('streak_days').notNull().default(1),
  priorityCredits: integer('priority_credits').notNull().default(10),
  vitalityScore: integer('vitality_score').notNull().default(84),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const auditHashes = pgTable('audit_hashes', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actionType: text('action_type').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: integer('entity_id'),
  summary: text('summary').notNull(),
  payloadHash: text('payload_hash').notNull(),
  prevHash: text('prev_hash').notNull(),
  entryHash: text('entry_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const biomarkerLogs = pgTable('biomarker_logs', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  biomarkerName: text('biomarker_name').notNull(), // 'HbA1c' | 'LDL Cholesterol' | 'Hemoglobin' | 'Serum Creatinine' | 'TSH'
  value: doublePrecision('value').notNull(),
  unit: text('unit').notNull(),
  normalRange: text('normal_range').notNull(),
  recordedMonth: text('recorded_month').notNull(), // YYYY-MM
  silentTrendStatus: text('silent_trend_status').notNull().default('STABLE'), // 'STABLE' | 'SILENT_DRIFT_UP' | 'SILENT_DRIFT_DOWN' | 'BORDERLINE'
  driftNote: text('drift_note').notNull().default('Within expected reference range'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uploadedReports = pgTable('uploaded_reports', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  reportType: text('report_type').notNull().default('LAB_PANEL'), // 'LAB_PANEL' | 'IMAGING' | 'DISCHARGE_SUMMARY' | 'PRESCRIPTION_SCAN'
  conditionThread: text('condition_thread').notNull().default('General Preventive Profile'),
  extractedMetricsJson: text('extracted_metrics_json').notNull().default('[]'),
  icd10Codes: text('icd10_codes').notNull().default('Z00.00'),
  plainSummary: text('plain_summary').notNull(),
  clinicalBrief: text('clinical_brief').notNull(),
  criticalFlag: boolean('critical_flag').notNull().default(false),
  criticalReason: text('critical_reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const livingSummaries = pgTable('living_summaries', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull().unique(),
  patientDigest: text('patient_digest').notNull(),
  improvedHighlights: text('improved_highlights').notNull().default('[]'),
  worsenedHighlights: text('worsened_highlights').notNull().default('[]'),
  doctorBrief: text('doctor_brief').notNull(),
  conditionThreadsJson: text('condition_threads_json').notNull().default('[]'),
  careGapsJson: text('care_gaps_json').notNull().default('[]'),
  medEfficacyJson: text('med_efficacy_json').notNull().default('[]'),
  overallHealthScore: integer('overall_health_score').notNull().default(82),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const monitoringAlerts = pgTable('monitoring_alerts', {
  id: serial('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  sourceType: text('source_type').notNull().default('REPORT'), // 'REPORT' | 'BIOMARKER' | 'WEARABLE' | 'CARE_GAP'
  severity: text('severity').notNull().default('WATCH'), // 'INFO' | 'WATCH' | 'CRITICAL'
  title: text('title').notNull(),
  message: text('message').notNull(),
  metricHighlight: text('metric_highlight').notNull().default(''),
  autoPriorityBooked: boolean('auto_priority_booked').notNull().default(false),
  isAcknowledged: boolean('is_acknowledged').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doctorsRelations = relations(doctors, ({ many }) => ({
  timeSlots: many(timeSlots),
  appointments: many(appointments),
  prescriptions: many(prescriptions),
  reviews: many(reviews),
}));

export const timeSlotsRelations = relations(timeSlots, ({ one, many }) => ({
  doctor: one(doctors, {
    fields: [timeSlots.doctorId],
    references: [doctors.id],
  }),
  appointments: many(appointments),
}));

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  slot: one(timeSlots, {
    fields: [appointments.slotId],
    references: [timeSlots.id],
  }),
  doctor: one(doctors, {
    fields: [appointments.doctorId],
    references: [doctors.id],
  }),
  prescriptions: many(prescriptions),
  payments: many(payments),
}));
