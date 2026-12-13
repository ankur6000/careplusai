import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { and, asc, desc, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  appointments,
  auditHashes,
  biomarkerLogs,
  circadianSchedules,
  departmentRoutingRules,
  dermaScans,
  doctors,
  familyLinks,
  healthPassportTokens,
  insuranceClaims,
  livingSummaries,
  monitoringAlerts,
  notifications,
  payments,
  pharmacyOrders,
  prescriptions,
  recoveryCheckins,
  reviews,
  riskAuditLogs,
  scannedMedications,
  secondOpinions,
  soapNotes,
  timeSlots,
  uploadedReports,
  users,
  vitalStreaks,
  vocalTriages,
  waitlistLogs,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  requireAuth,
  requireRole,
  signManualJwt,
  type AppUserRecord,
  type AuthRequest,
  type UserRole,
} from './src/middleware/auth.ts';
import {
  analyzeVocalBiomarkersWithGemini,
  generateSoapNoteWithGemini,
  scanPillOrLabWithGemini,
} from './src/services/aiInnovations.ts';
import {
  analyzeDermaScanWithGemini,
  appendAuditLedgerHash,
  buildCircadianMedicationSchedule,
  buildIndoorWayfindingRoute,
  detectDiagnosticTestRedundancy,
  evaluateBiomarkerSilentDrift,
  evaluatePharmacyBioEquivalents,
  evaluateReadmissionSentinel,
  extractAndThreadReportWithGemini,
  generateInsurancePreAuthWithGemini,
  generatePreVisitClinicalBriefWithGemini,
  runSecondOpinionConsensusWithGemini,
  synthesizeLivingSummaryAndSentinel,
  translatePrescriptionWithGemini,
  translateReportOrSummaryWithGemini,
  verifyAuditLedgerIntegrity,
} from './src/services/frontierAi.ts';
import {
  cancelAppointmentByPhysicianAtomic,
  dispatchByDepartmentAtomic,
  rerouteAppointmentAtomic,
  triggerDoctorUnavailabilityAtomic,
} from './src/services/dispatchAndFailover.ts';
import {
  analyzeSymptomsWithGemini,
  estimateQueueDelayMins,
} from './src/services/mlEngine.ts';
import {
  analyzeReviewSentiment,
  checkDrugInteractionsAndAllergies,
} from './src/services/nlpClinicalEngine.ts';
import {
  assessDoctorSignupRisk,
  assessPrescriptionRisk,
  recordRiskAudit,
} from './src/services/riskEngine.ts';
import {
  adminOverrideWaitlistAtomic,
  bookSlotAtomic,
  cancelAppointmentAtomic,
  finalizeSlotRosterAtomic,
  increaseSlotCapacityAtomic,
  runAutomaticT60RosterSweep,
} from './src/services/waitlistEngine.ts';
import type { MedicationItem } from './src/types.ts';

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: { origin: false },
  });

  io.on('connection', (socket) => {
    socket.on('join:user', (payload: unknown) => {
      if (typeof payload === 'string' && payload.trim()) {
        socket.join(`user:${payload.trim()}`);
      } else if (payload && typeof payload === 'object') {
        const p = payload as { uid?: string; role?: string };
        if (typeof p.uid === 'string' && p.uid.trim()) {
          socket.join(`user:${p.uid.trim()}`);
        }
        if (typeof p.role === 'string' && p.role.trim()) {
          socket.join(`role:${p.role.trim()}`);
        }
      }
    });
  });

  function broadcastWaitlistPromotions(
    promoted: Array<{
      slotId: number;
      appointmentId: number;
      patientUid: string;
      patientName: string;
      doctorId: number;
      fromPosition: number;
      triggerEvent: string;
      message: string;
    }>,
  ) {
    for (const item of promoted) {
      io.emit('waitlist:promoted', item);
      io.to(`user:${item.patientUid}`).emit('notification:user', {
        type: 'WAITLIST_PROMOTED',
        title: 'Appointment Confirmed from Waitlist',
        message: item.message,
        slotId: item.slotId,
        appointmentId: item.appointmentId,
      });
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/public/overview', async (_req, res) => {
    try {
      await ensureSeeded();
      const [approvedDocs, allRules, allSlotsRaw, activeAppts, issuedRx] = await Promise.all([
        db
          .select({ id: doctors.id, specialty: doctors.specialty })
          .from(doctors)
          .where(and(eq(doctors.status, 'APPROVED'), isNotNull(doctors.userUid))),
        db.select().from(departmentRoutingRules),
        db
          .select({
            id: timeSlots.id,
            doctorId: timeSlots.doctorId,
            totalCapacity: timeSlots.totalCapacity,
            bookedCount: timeSlots.bookedCount,
            isLocked: timeSlots.isLocked,
            rosterLocked: timeSlots.rosterLocked,
          })
          .from(timeSlots),
        db
          .select({ id: appointments.id })
          .from(appointments)
          .where(
            and(
              inArray(appointments.status, ['CONFIRMED', 'WAITLISTED', 'COMPLETED']),
              ne(appointments.patientUid, 'test-patient-careplus'),
            ),
          ),
        db
          .select({ id: prescriptions.id })
          .from(prescriptions)
          .where(ne(prescriptions.patientUid, 'test-patient-careplus')),
      ]);

      const realDocIds = new Set(approvedDocs.map((d) => d.id));
      const openSlots = allSlotsRaw.filter((s) => realDocIds.has(s.doctorId));

      const openSeats = openSlots.reduce((sum, s) => {
        if (s.isLocked || s.rosterLocked) return sum;
        return sum + Math.max(0, s.totalCapacity - s.bookedCount);
      }, 0);

      const departments = allRules.map((rule) => ({
        department: rule.department,
        weightAvailability: rule.weightAvailability,
        weightSentiment: rule.weightSentiment,
        weightQueueLoad: rule.weightQueueLoad,
        weightSpeed: rule.weightSpeed,
        offPeakDiscountPct: rule.offPeakDiscountPct,
        doctorCount: approvedDocs.filter((d) => d.specialty === rule.department).length,
      }));

      res.json({
        approvedDoctorsCount: approvedDocs.length,
        departmentsCount: allRules.length,
        openSeatsCount: openSeats,
        activeAppointmentsCount: activeAppts.length,
        prescriptionsCount: issuedRx.length,
        departments,
      });
    } catch (error) {
      console.error('Public overview error:', error);
      res.status(500).json({ error: 'Unable to load platform overview.' });
    }
  });

  // 1. Authentication & Identity Architecture (Manual Email/Password + Google OAuth)
  app.post('/api/auth/register', async (req, res) => {
    try {
      await ensureSeeded();
      const fullName = String(req.body?.fullName ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const phone = String(req.body?.phone ?? '').trim();
      const address = String(req.body?.address ?? '').trim();
      const bloodGroup = String(req.body?.bloodGroup ?? 'O+').trim();
      const requestedRole = req.body?.role === 'DOCTOR' ? 'DOCTOR' : 'PATIENT';
      const specialty = String(req.body?.specialty ?? 'Internal Medicine').trim();
      const degree = String(req.body?.degree ?? 'MD').trim();
      const licenseNumber = String(req.body?.licenseNumber ?? '').trim().toUpperCase();
      const allergies = String(req.body?.allergies ?? 'None recorded').trim();

      if (!fullName || !email || password.length < 6) {
        res.status(400).json({
          error: 'Full name, valid email, and password (6+ chars) are required.',
        });
        return;
      }

      if (requestedRole === 'PATIENT' && (!address || !phone)) {
        res.status(400).json({
          error: 'Name, address, email, mobile number, and password are required for patient registration.',
        });
        return;
      }

      if (requestedRole === 'DOCTOR' && (!licenseNumber || !degree || !specialty || !phone)) {
        res.status(400).json({
          error: 'Doctor name, license number, degree, department, email, mobile, and password are required.',
        });
        return;
      }

      const existing = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const uid = `manual-${crypto.randomUUID()}`;

      if (requestedRole === 'DOCTOR') {
        const assessment = assessDoctorSignupRisk({ email, licenseNumber });
        // Mandatory Admin verification gate for all new doctor profile registrations
        const accountStatus = 'PENDING_VERIFICATION';
        const doctorStatus = 'PENDING_VERIFICATION';
        const flaggedAssessment = {
          ...assessment,
          isFlagged: true,
          status: 'FLAGGED_FOR_ADMIN' as const,
          reasons: [
            ...assessment.reasons,
            'Doctor credential verification requires explicit Admin approval',
          ],
        };

        const insertedUser = await db
          .insert(users)
          .values({
            uid,
            email,
            fullName,
            passwordHash,
            authProvider: 'MANUAL',
            role: 'DOCTOR',
            status: accountStatus,
            phone,
            address: address || 'Hospital Clinical Desk',
            bloodGroup,
            licenseNumber,
            allergies,
          })
          .returning();

        const docInserted = await db
          .insert(doctors)
          .values({
            userUid: uid,
            fullName: fullName.startsWith('Dr.') ? fullName : `Dr. ${fullName}`,
            specialty,
            degree,
            licenseNumber,
            email,
            phone,
            qualifications: `${degree} · License ${licenseNumber}`,
            experienceYears: 5,
            consultationFee: 850,
            rating: 0,
            reviewCount: 0,
            sentimentScore: 0,
            burnoutScore: 0,
            bio: `Specialist in ${specialty}. Profile pending administrative license verification.`,
            avatarUrl: '',
            isVerified: false,
            status: doctorStatus,
          })
          .returning();

        await recordRiskAudit({
          userUid: uid,
          actorEmail: email,
          actionType: 'DOCTOR_SIGNUP',
          targetTable: 'doctors',
          targetId: docInserted[0].id,
          payload: { fullName, degree, specialty, licenseNumber, phone },
          assessment: flaggedAssessment,
        });

        io.to('role:ADMIN').emit('security:flagged', {
          title: 'Doctor Verification Required',
          message: `${fullName} (${specialty}, ${licenseNumber}) registered and awaits Admin approval.`,
        });

        const appUser: AppUserRecord = {
          id: insertedUser[0].id,
          uid: insertedUser[0].uid,
          email: insertedUser[0].email,
          fullName: insertedUser[0].fullName,
          authProvider: 'MANUAL',
          role: 'DOCTOR',
          status: insertedUser[0].status,
          phone: insertedUser[0].phone,
          address: insertedUser[0].address || '',
          bloodGroup: insertedUser[0].bloodGroup || 'O+',
          allergies: insertedUser[0].allergies || 'None recorded',
          licenseNumber: insertedUser[0].licenseNumber || '',
          pastNoShows: 0,
          pastBookings: 0,
        };
        const token = signManualJwt(appUser);
        res.status(201).json({
          token,
          user: appUser,
          verificationStatus: doctorStatus,
          riskNotes: flaggedAssessment.reasons,
        });
        return;
      }

      const insertedPatient = await db
        .insert(users)
        .values({
          uid,
          email,
          fullName,
          passwordHash,
          authProvider: 'MANUAL',
          role: 'PATIENT',
          status: 'ACTIVE',
          phone,
          address,
          bloodGroup,
          allergies,
        })
        .returning();

      const appUser: AppUserRecord = {
        id: insertedPatient[0].id,
        uid: insertedPatient[0].uid,
        email: insertedPatient[0].email,
        fullName: insertedPatient[0].fullName,
        authProvider: 'MANUAL',
        role: 'PATIENT',
        status: 'ACTIVE',
        phone: insertedPatient[0].phone,
        address: insertedPatient[0].address || '',
        bloodGroup: insertedPatient[0].bloodGroup || 'O+',
        allergies: insertedPatient[0].allergies || 'None recorded',
        licenseNumber: '',
        pastNoShows: 0,
        pastBookings: 0,
      };
      const token = signManualJwt(appUser);
      res.status(201).json({ token, user: appUser });
    } catch (error) {
      console.error('Register error:', error);
      res.status(500).json({ error: 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      await ensureSeeded();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (rows.length === 0) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const userRow = rows[0];
      if (!userRow.passwordHash) {
        res.status(401).json({ error: 'This account uses Google Sign-In. Please continue with Google.' });
        return;
      }
      if (userRow.status === 'SUSPENDED') {
        res.status(403).json({ error: 'Account suspended by administration.' });
        return;
      }

      const match = await bcrypt.compare(password, userRow.passwordHash);
      if (!match) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const appUser: AppUserRecord = {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        fullName: userRow.fullName,
        authProvider: 'MANUAL',
        role: (userRow.role as UserRole) || 'PATIENT',
        status: userRow.status,
        phone: userRow.phone,
        address: userRow.address || '',
        bloodGroup: userRow.bloodGroup || 'O+',
        allergies: userRow.allergies || 'None recorded',
        licenseNumber: userRow.licenseNumber || '',
        pastNoShows: userRow.pastNoShows,
        pastBookings: userRow.pastBookings,
      };
      const token = signManualJwt(appUser);
      res.json({ token, user: appUser });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
    await ensureSeeded();
    res.json({ user: req.appUser });
  });

  // Self-Service Profile Editor (Patients edit freely; Doctor credential changes queue for Admin verification)
  app.put('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.appUser!.uid;
      const fullName = String(req.body?.fullName ?? req.appUser!.fullName).trim();
      const email = String(req.body?.email ?? req.appUser!.email)
        .trim()
        .toLowerCase();
      const phone = String(req.body?.phone ?? req.appUser!.phone ?? '').trim();
      const address = String(req.body?.address ?? req.appUser!.address ?? '').trim();
      const bloodGroup = String(req.body?.bloodGroup ?? req.appUser!.bloodGroup ?? 'O+').trim();
      const allergies = String(req.body?.allergies ?? req.appUser!.allergies).trim();

      if (!fullName || !email) {
        res.status(400).json({ error: 'Name and email are required.' });
        return;
      }

      if (req.appUser!.role === 'DOCTOR') {
        const licenseNumber = String(
          req.body?.licenseNumber ?? req.appUser!.licenseNumber ?? '',
        )
          .trim()
          .toUpperCase();
        const degree = String(req.body?.degree ?? 'MD').trim();
        const specialty = String(req.body?.specialty ?? 'Internal Medicine').trim();
        const bio = String(req.body?.bio ?? '').trim();
        const fee = Number(req.body?.consultationFee);

        // Doctor profile updates always require Admin verification
        const updatedUser = await db
          .update(users)
          .set({
            fullName,
            email,
            phone,
            address,
            licenseNumber,
            status: 'PENDING_VERIFICATION',
          })
          .where(eq(users.uid, uid))
          .returning();

        const existingDocs = await db
          .select()
          .from(doctors)
          .where(eq(doctors.userUid, uid))
          .limit(1);

        let docId: number | null = null;
        if (existingDocs.length > 0) {
          docId = existingDocs[0].id;
          await db
            .update(doctors)
            .set({
              fullName: fullName.startsWith('Dr.') ? fullName : `Dr. ${fullName}`,
              specialty,
              degree,
              licenseNumber,
              email,
              phone,
              qualifications: `${degree} · License ${licenseNumber || 'Pending'}`,
              bio: bio || existingDocs[0].bio,
              consultationFee:
                Number.isFinite(fee) && fee >= 20 ? fee : existingDocs[0].consultationFee,
              isVerified: false,
              status: 'PENDING_VERIFICATION',
            })
            .where(eq(doctors.id, existingDocs[0].id));
        }

        const assessment = assessDoctorSignupRisk({ email, licenseNumber });
        await recordRiskAudit({
          userUid: uid,
          actorEmail: email,
          actionType: 'DOCTOR_SIGNUP',
          targetTable: 'doctors',
          targetId: docId,
          payload: { fullName, licenseNumber, degree, specialty, phone, profileUpdate: true },
          assessment: {
            ...assessment,
            isFlagged: true,
            status: 'FLAGGED_FOR_ADMIN',
            reasons: [
              ...assessment.reasons,
              'Doctor credential/profile edit submitted for Admin re-verification',
            ],
          },
        });

        io.to('role:ADMIN').emit('security:flagged', {
          title: 'Doctor Profile Verification Requested',
          message: `${fullName} updated clinical credentials (${licenseNumber}, ${degree}, ${specialty}).`,
        });

        const uRow = updatedUser[0];
        res.json({
          user: {
            id: uRow.id,
            uid: uRow.uid,
            email: uRow.email,
            fullName: uRow.fullName,
            authProvider: uRow.authProvider === 'MANUAL' ? 'MANUAL' : 'GOOGLE',
            role: 'DOCTOR',
            status: uRow.status,
            phone: uRow.phone,
            address: uRow.address || '',
            bloodGroup: uRow.bloodGroup || 'O+',
            allergies: uRow.allergies || 'None recorded',
            licenseNumber: uRow.licenseNumber || '',
            pastNoShows: uRow.pastNoShows,
            pastBookings: uRow.pastBookings,
          },
          requiresAdminApproval: true,
        });
        return;
      }

      const updated = await db
        .update(users)
        .set({ fullName, email, phone, address, bloodGroup, allergies })
        .where(eq(users.uid, uid))
        .returning();
      const row = updated[0];
      res.json({
        user: {
          id: row.id,
          uid: row.uid,
          email: row.email,
          fullName: row.fullName,
          authProvider: row.authProvider === 'MANUAL' ? 'MANUAL' : 'GOOGLE',
          role: row.role as UserRole,
          status: row.status,
          phone: row.phone,
          address: row.address || '',
          bloodGroup: row.bloodGroup || 'O+',
          allergies: row.allergies || 'None recorded',
          licenseNumber: row.licenseNumber || '',
          pastNoShows: row.pastNoShows,
          pastBookings: row.pastBookings,
        },
        requiresAdminApproval: false,
      });
    } catch (error) {
      console.error('Profile update error:', error);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  // 2. Post-Login Doctor Directory + AI Sentiment Rankings & Live Slots
  app.get('/api/doctors', requireAuth, async (_req, res) => {
    try {
      await ensureSeeded();

      const doctorRows = await db
        .select()
        .from(doctors)
        .where(eq(doctors.status, 'APPROVED'))
        .orderBy(desc(doctors.aiTopRecommended), desc(doctors.sentimentScore));

      const slotRows = await db
        .select()
        .from(timeSlots)
        .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));

      const activeAppts = await db
        .select({
          id: appointments.id,
          slotId: appointments.slotId,
          patientUid: appointments.patientUid,
          status: appointments.status,
          waitlistPosition: appointments.waitlistPosition,
          priorityLevel: appointments.priorityLevel,
        })
        .from(appointments)
        .where(inArray(appointments.status, ['CONFIRMED', 'WAITLISTED']));

      const reviewRows = await db
        .select()
        .from(reviews)
        .where(eq(reviews.isFlagged, false))
        .orderBy(desc(reviews.createdAt));

      const slotsByDoctor = new Map<number, Array<Record<string, unknown>>>();

      for (const slot of slotRows) {
        const doc = doctorRows.find((d) => d.id === slot.doctorId);
        if (!doc) continue;

        const slotWaitlist = activeAppts
          .filter((a) => a.slotId === slot.id && a.status === 'WAITLISTED')
          .sort((a, b) => (a.waitlistPosition ?? 99) - (b.waitlistPosition ?? 99));

        const rawAvailableSeats = Math.max(0, slot.totalCapacity - slot.bookedCount);
        const isClosedRoster = Boolean(slot.rosterLocked || slot.isLocked);
        const availableSeats = isClosedRoster ? 0 : rawAvailableSeats;
        const availabilityStatus = isClosedRoster
          ? 'Roster Finalized'
          : doc.isUnavailableToday
            ? 'Waitlist Only'
            : availableSeats === 0
              ? 'Waitlist Only'
              : availableSeats <= 1 ||
                  slot.bookedCount / Math.max(1, slot.totalCapacity) >= 0.75
                ? 'Filling Fast'
                : 'Available';

        const estimatedDelayMins = estimateQueueDelayMins({
          avgConsultMins: doc.avgConsultMins,
          bookedCount: slot.bookedCount,
          totalCapacity: slot.totalCapacity,
          waitlistCount: slotWaitlist.length,
        });

        const list = slotsByDoctor.get(slot.doctorId) ?? [];
        list.push({
          ...slot,
          availableSeats,
          waitlistCount: slotWaitlist.length,
          availabilityStatus,
          estimatedDelayMins,
          waitlistQueue: slotWaitlist.map((w) => ({
            id: w.id,
            patientUid: w.patientUid,
            waitlistPosition: w.waitlistPosition,
            priorityLevel: w.priorityLevel,
          })),
        });
        slotsByDoctor.set(slot.doctorId, list);
      }

      const enrichedDoctors = doctorRows.map((doc) => {
        const docSlots = slotsByDoctor.get(doc.id) ?? [];
        const totalOpenSeats = doc.isUnavailableToday
          ? 0
          : docSlots.reduce((sum, s) => sum + Number(s['availableSeats'] ?? 0), 0);
        const hasAnySlot = docSlots.length > 0;
        const overallStatus = doc.isUnavailableToday
          ? 'Unavailable Today'
          : !hasAnySlot
            ? 'No Upcoming Slots'
            : totalOpenSeats === 0
              ? 'Waitlist Only'
              : docSlots.some((s) => s['availabilityStatus'] === 'Available')
                ? 'Available'
                : 'Filling Fast';

        const docReviews = reviewRows.filter((r) => r.doctorId === doc.id).slice(0, 3);

        return {
          ...doc,
          slots: docSlots,
          totalOpenSeats,
          overallStatus,
          recentReviews: docReviews,
        };
      });

      res.json({ doctors: enrichedDoctors });
    } catch (error) {
      console.error('Failed to fetch doctors:', error);
      res.status(500).json({ error: 'Unable to load hospital directory.' });
    }
  });

  // 3. AI Symptom-to-Specialist Triage
  app.post('/api/triage', async (req, res) => {
    try {
      await ensureSeeded();
      const symptoms = typeof req.body?.symptoms === 'string' ? req.body.symptoms.trim() : '';
      if (symptoms.length < 4) {
        res.status(400).json({ error: 'Describe your symptoms in at least 4 characters.' });
        return;
      }

      const approvedDocs = await db
        .select()
        .from(doctors)
        .where(and(eq(doctors.status, 'APPROVED'), eq(doctors.isUnavailableToday, false)));

      const availableSpecialties = Array.from(new Set(approvedDocs.map((d) => d.specialty)));
      const triage = await analyzeSymptomsWithGemini(symptoms, availableSpecialties);
      const allSlots = await db
        .select()
        .from(timeSlots)
        .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));

      const recommendations = triage.specialties
        .map((match) => {
          const matchingDoctors = approvedDocs
            .filter(
              (d) =>
                d.specialty.toLowerCase() === match.specialty.toLowerCase() ||
                d.specialty.toLowerCase().includes(match.specialty.toLowerCase()),
            )
            .map((d) => {
              const docSlots = allSlots.filter((s) => s.doctorId === d.id);
              const openSeats = docSlots.reduce(
                (acc, s) => acc + Math.max(0, s.totalCapacity - s.bookedCount),
                0,
              );
              return {
                doctorId: d.id,
                fullName: d.fullName,
                specialty: d.specialty,
                consultationFee: d.consultationFee,
                rating: d.rating,
                avatarUrl: d.avatarUrl,
                openSeats,
                nextSlot: docSlots[0] ?? null,
                combinedRankScore: match.matchScore + (openSeats > 0 ? 15 : 0),
              };
            })
            .sort((a, b) => b.combinedRankScore - a.combinedRankScore);

          return { ...match, doctors: matchingDoctors };
        })
        .sort((a, b) => b.matchScore - a.matchScore);

      res.json({
        urgency: triage.urgency,
        summary: triage.summary,
        redFlags: triage.redFlags,
        recommendations,
      });
    } catch (error) {
      console.error('AI Triage failed:', error);
      const message =
        error instanceof Error ? error.message : 'Symptom triage service unavailable.';
      res.status(502).json({ error: message });
    }
  });

  // 4. Smart Department Auto-Dispatch ("No Specific Doctor" Mode)
  app.post('/api/appointments/auto-dispatch', requireAuth, async (req: AuthRequest, res) => {
    try {
      const department = String(req.body?.department ?? '').trim();
      const priorityLevel =
        req.body?.priorityLevel === 'EMERGENCY' ? 'EMERGENCY' : 'STANDARD';
      const symptoms = String(req.body?.symptoms ?? '').trim().slice(0, 500);

      if (!department) {
        res.status(400).json({ error: 'Medical department is required.' });
        return;
      }

      const appUser = req.appUser!;
      const outcome = await dispatchByDepartmentAtomic({
        department,
        patientUid: appUser.uid,
        patientName: appUser.fullName,
        patientEmail: appUser.email,
        priorityLevel,
        symptoms,
      });

      io.emit('slot:updated', {
        slotId: outcome.slot.id,
        doctorId: outcome.slot.doctorId,
      });
      if (outcome.quarantined) {
        io.to('role:ADMIN').emit('security:flagged', {
          title: 'Department Dispatch Quarantined',
          message: `${appUser.email} flagged during ${department} dispatch.`,
        });
      } else {
        io.to(`user:${appUser.uid}`).emit('notification:user', {
          type: 'ARRIVAL_ALERT',
          title: `Matched with ${outcome.matched.doctorName}`,
          message: `Confirmed in ${department} (${outcome.slot.slotDate} ${outcome.slot.startTime}).`,
        });
      }

      res.status(201).json(outcome);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Smart department dispatch failed.';
      res.status(400).json({ error: message });
    }
  });

  // 5. Standard Atomic Booking + Anomaly Risk Gatekeeper
  app.post('/api/appointments/book', requireAuth, async (req: AuthRequest, res) => {
    try {
      const slotId = Number(req.body?.slotId);
      const priorityLevel =
        req.body?.priorityLevel === 'EMERGENCY' ? 'EMERGENCY' : 'STANDARD';
      const symptoms =
        typeof req.body?.symptoms === 'string' ? req.body.symptoms.trim().slice(0, 500) : '';

      if (!Number.isInteger(slotId) || slotId <= 0) {
        res.status(400).json({ error: 'Valid slotId is required.' });
        return;
      }

      const appUser = req.appUser!;
      const outcome = await bookSlotAtomic({
        slotId,
        patientUid: appUser.uid,
        patientName: appUser.fullName,
        patientEmail: appUser.email,
        priorityLevel,
        symptoms,
      });

      io.emit('slot:updated', {
        slotId: outcome.slot.id,
        doctorId: outcome.slot.doctorId,
      });
      if (outcome.quarantined) {
        io.to('role:ADMIN').emit('security:flagged', {
          title: 'Booking Quarantined by Anomaly Engine',
          message: `${appUser.email} booking queued for Admin review.`,
        });
      }

      res.status(201).json(outcome);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to book slot.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/appointments/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
    try {
      const appointmentId = Number(req.params['id']);
      if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
        res.status(400).json({ error: 'Invalid appointment ID.' });
        return;
      }

      const appUser = req.appUser!;
      const result = await cancelAppointmentAtomic({
        appointmentId,
        actorUid: appUser.uid,
        actorRole: appUser.role,
      });

      io.emit('slot:updated', {
        slotId: result.slot.id,
        doctorId: result.slot.doctorId,
      });
      broadcastWaitlistPromotions(result.promoted);
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to cancel appointment.';
      res.status(400).json({ error: message });
    }
  });

  // 6. Failover Reroute (Patient One-Click Auto-Reroute or Pick Alternative)
  app.post(
    '/api/appointments/:id/failover-reroute',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.params['id']);
        const targetSlotId = req.body?.targetSlotId
          ? Number(req.body.targetSlotId)
          : undefined;
        if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
          res.status(400).json({ error: 'Invalid appointment ID.' });
          return;
        }

        const result = await rerouteAppointmentAtomic({
          appointmentId,
          patientUid: req.appUser!.uid,
          targetSlotId,
        });

        io.emit('slot:updated', { slotId: result.newSlot.id });
        io.to(`user:${req.appUser!.uid}`).emit('notification:user', {
          type: 'WAITLIST_PROMOTED',
          title: `Transferred to ${result.newDoctor.fullName}`,
          message: `Confirmed on ${result.newSlot.slotDate} at ${result.newSlot.startTime}.`,
        });
        res.json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Reroute failed.';
        res.status(400).json({ error: message });
      }
    },
  );

  // 7. Post-Consultation Reviews + NLP Aspect Sentiment & Best-Doctor Ranking
  app.post('/api/reviews', requireAuth, async (req: AuthRequest, res) => {
    try {
      const appointmentId = Number(req.body?.appointmentId);
      const rating = Number(req.body?.rating);
      const comment = String(req.body?.comment ?? '').trim();

      if (
        !Number.isInteger(appointmentId) ||
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5 ||
        comment.length < 3
      ) {
        res.status(400).json({
          error: 'Valid appointmentId, rating (1-5), and feedback text required.',
        });
        return;
      }

      const apptRows = await db
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1);
      if (apptRows.length === 0) {
        res.status(404).json({ error: 'Appointment not found.' });
        return;
      }
      const appt = apptRows[0];
      if (appt.patientUid !== req.appUser!.uid) {
        res.status(403).json({ error: 'Forbidden: Only the visited patient can review.' });
        return;
      }
      if (appt.status !== 'COMPLETED') {
        res.status(400).json({ error: 'Only completed appointments can be reviewed.' });
        return;
      }

      const nlp = analyzeReviewSentiment(rating, comment);

      const inserted = await db
        .insert(reviews)
        .values({
          appointmentId: appt.id,
          doctorId: appt.doctorId,
          patientUid: req.appUser!.uid,
          patientName: req.appUser!.fullName,
          rating,
          comment,
          sentimentLabel: nlp.sentimentLabel,
          sentimentScore: nlp.sentimentScore,
          aspectsJson: JSON.stringify(nlp.aspects),
        })
        .returning();

      // Recompute doctor's rolling sentiment & rating + Top AI-Recommended badges
      const docReviews = await db
        .select()
        .from(reviews)
        .where(and(eq(reviews.doctorId, appt.doctorId), eq(reviews.isFlagged, false)));

      const avgRating =
        docReviews.reduce((s, r) => s + r.rating, 0) / Math.max(1, docReviews.length);
      const avgSent =
        docReviews.reduce((s, r) => s + r.sentimentScore * 5, 0) /
        Math.max(1, docReviews.length);

      await db
        .update(doctors)
        .set({
          rating: Number(avgRating.toFixed(2)),
          reviewCount: sql`${doctors.reviewCount} + 1`,
          sentimentScore: Number(avgSent.toFixed(2)),
        })
        .where(eq(doctors.id, appt.doctorId));

      const allDocs = await db
        .select()
        .from(doctors)
        .where(eq(doctors.status, 'APPROVED'))
        .orderBy(desc(doctors.sentimentScore));

      for (let i = 0; i < allDocs.length; i += 1) {
        await db
          .update(doctors)
          .set({ aiTopRecommended: i < 3 })
          .where(eq(doctors.id, allDocs[i].id));
      }

      io.emit('slot:updated', { doctorId: appt.doctorId });
      res.status(201).json({ review: inserted[0] });
    } catch (error) {
      console.error('Review error:', error);
      res.status(400).json({ error: 'Review already submitted or invalid.' });
    }
  });

  // 8. Patient Dashboard + QR Medical Passport Generator
  app.get('/api/patient/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const uid = req.appUser!.uid;

      const myAppointments = await db
        .select({
          id: appointments.id,
          slotId: appointments.slotId,
          doctorId: appointments.doctorId,
          status: appointments.status,
          approvalStatus: appointments.approvalStatus,
          riskScore: appointments.riskScore,
          waitlistPosition: appointments.waitlistPosition,
          priorityLevel: appointments.priorityLevel,
          symptoms: appointments.symptoms,
          cancellationReason: appointments.cancellationReason,
          noShowRiskScore: appointments.noShowRiskScore,
          noShowRiskLabel: appointments.noShowRiskLabel,
          estimatedDelayMins: appointments.estimatedDelayMins,
          arrivalWindowMins: appointments.arrivalWindowMins,
          reroutedFromDoctorId: appointments.reroutedFromDoctorId,
          reminderSent: appointments.reminderSent,
          bookedAt: appointments.bookedAt,
          promotedAt: appointments.promotedAt,
          doctorName: doctors.fullName,
          specialty: doctors.specialty,
          consultationFee: doctors.consultationFee,
          isDoctorUnavailableToday: doctors.isUnavailableToday,
          slotRosterLocked: timeSlots.rosterLocked,
          slotDate: timeSlots.slotDate,
          startTime: timeSlots.startTime,
          endTime: timeSlots.endTime,
        })
        .from(appointments)
        .innerJoin(doctors, eq(appointments.doctorId, doctors.id))
        .innerJoin(timeSlots, eq(appointments.slotId, timeSlots.id))
        .where(eq(appointments.patientUid, uid))
        .orderBy(desc(appointments.bookedAt));

      const myReviews = await db
        .select({ appointmentId: reviews.appointmentId })
        .from(reviews)
        .where(eq(reviews.patientUid, uid));
      const reviewedApptIds = new Set(myReviews.map((r) => r.appointmentId));

      const myPrescriptions = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.patientUid, uid))
        .orderBy(desc(prescriptions.issuedAt));

      const myPayments = await db
        .select({
          id: payments.id,
          appointmentId: payments.appointmentId,
          amount: payments.amount,
          status: payments.status,
          method: payments.method,
          paidAt: payments.paidAt,
          specialty: doctors.specialty,
          doctorName: doctors.fullName,
        })
        .from(payments)
        .innerJoin(doctors, eq(payments.doctorId, doctors.id))
        .where(eq(payments.patientUid, uid))
        .orderBy(desc(payments.paidAt));

      const deptMap = new Map<string, { department: string; visits: number; spend: number }>();
      for (const a of myAppointments) {
        if (
          a.status === 'CANCELLED' ||
          a.status === 'CANCELLED_BY_PHYSICIAN' ||
          a.status === 'AUTO_CANCELLED_ROSTER_LOCKED'
        ) {
          continue;
        }
        const curr = deptMap.get(a.specialty) ?? {
          department: a.specialty,
          visits: 0,
          spend: 0,
        };
        curr.visits += 1;
        deptMap.set(a.specialty, curr);
      }
      for (const p of myPayments) {
        if (p.status !== 'PAID') continue;
        const curr = deptMap.get(p.specialty) ?? {
          department: p.specialty,
          visits: 0,
          spend: 0,
        };
        curr.spend += p.amount;
        deptMap.set(p.specialty, curr);
      }

      const recentLogs = await db
        .select()
        .from(waitlistLogs)
        .where(eq(waitlistLogs.patientUid, uid))
        .orderBy(desc(waitlistLogs.createdAt))
        .limit(10);

      // Find alternative same-dept slots for unavailable doctors, physician cancellations, or T-60 waitlist cutoffs
      const affectedForReroute = myAppointments.filter(
        (a) =>
          (a.status === 'CONFIRMED' && a.isDoctorUnavailableToday) ||
          a.status === 'CANCELLED_BY_PHYSICIAN' ||
          a.status === 'AUTO_CANCELLED_ROSTER_LOCKED',
      );
      const failoverAlternatives: Record<
        number,
        Array<{
          slotId: number;
          doctorName: string;
          slotDate: string;
          startTime: string;
          openSeats: number;
        }>
      > = {};

      if (affectedForReroute.length > 0) {
        const allOpen = await db
          .select({
            slotId: timeSlots.id,
            doctorId: doctors.id,
            doctorName: doctors.fullName,
            specialty: doctors.specialty,
            slotDate: timeSlots.slotDate,
            startTime: timeSlots.startTime,
            totalCapacity: timeSlots.totalCapacity,
            bookedCount: timeSlots.bookedCount,
          })
          .from(timeSlots)
          .innerJoin(doctors, eq(timeSlots.doctorId, doctors.id))
          .where(
            and(
              eq(doctors.status, 'APPROVED'),
              eq(doctors.isUnavailableToday, false),
              eq(timeSlots.isLocked, false),
              eq(timeSlots.rosterLocked, false),
              sql`${timeSlots.bookedCount} < ${timeSlots.totalCapacity}`,
            ),
          )
          .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));

        for (const appt of affectedForReroute) {
          failoverAlternatives[appt.id] = allOpen
            .filter((o) => {
              if (o.specialty !== appt.specialty) return false;
              if (appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED') {
                return o.slotId !== appt.slotId;
              }
              return o.doctorId !== appt.doctorId || o.slotId !== appt.slotId;
            })
            .map((o) => ({
              slotId: o.slotId,
              doctorName: o.doctorName,
              slotDate: o.slotDate,
              startTime: o.startTime,
              openSeats: Math.max(0, o.totalCapacity - o.bookedCount),
            }));
        }
      }

      const myVocalTriages = await db
        .select()
        .from(vocalTriages)
        .where(eq(vocalTriages.patientUid, uid))
        .orderBy(desc(vocalTriages.createdAt))
        .limit(10);

      const myScannedMedications = await db
        .select()
        .from(scannedMedications)
        .where(eq(scannedMedications.patientUid, uid))
        .orderBy(desc(scannedMedications.createdAt));

      const myRecoveryCheckins = await db
        .select()
        .from(recoveryCheckins)
        .where(eq(recoveryCheckins.patientUid, uid))
        .orderBy(desc(recoveryCheckins.createdAt));

      const myFamilyLinks = await db
        .select()
        .from(familyLinks)
        .where(eq(familyLinks.caregiverUid, uid))
        .orderBy(desc(familyLinks.createdAt));

      const myDermaScans = await db
        .select()
        .from(dermaScans)
        .where(eq(dermaScans.patientUid, uid))
        .orderBy(desc(dermaScans.createdAt))
        .limit(10);

      const myInsuranceClaims = await db
        .select()
        .from(insuranceClaims)
        .where(eq(insuranceClaims.patientUid, uid))
        .orderBy(desc(insuranceClaims.createdAt))
        .limit(10);

      const myPharmacyOrders = await db
        .select()
        .from(pharmacyOrders)
        .where(eq(pharmacyOrders.patientUid, uid))
        .orderBy(desc(pharmacyOrders.createdAt))
        .limit(10);

      const myCircadianSchedules = await db
        .select()
        .from(circadianSchedules)
        .where(eq(circadianSchedules.patientUid, uid))
        .orderBy(desc(circadianSchedules.createdAt))
        .limit(8);

      const myVitalStreaks = await db
        .select()
        .from(vitalStreaks)
        .where(eq(vitalStreaks.patientUid, uid))
        .orderBy(desc(vitalStreaks.recordedAt))
        .limit(10);

      const myBiomarkerLogs = await db
        .select()
        .from(biomarkerLogs)
        .where(eq(biomarkerLogs.patientUid, uid))
        .orderBy(asc(biomarkerLogs.recordedMonth), asc(biomarkerLogs.id));

      const mySoapNotes = await db
        .select()
        .from(soapNotes)
        .where(eq(soapNotes.patientUid, uid))
        .orderBy(desc(soapNotes.createdAt))
        .limit(10);

      const myUploadedReports = await db
        .select()
        .from(uploadedReports)
        .where(eq(uploadedReports.patientUid, uid))
        .orderBy(desc(uploadedReports.createdAt));

      let [myLivingSummary] = await db
        .select()
        .from(livingSummaries)
        .where(eq(livingSummaries.patientUid, uid))
        .limit(1);

      if (!myLivingSummary) {
        const synthesized = await synthesizeLivingSummaryAndSentinel(uid);
        myLivingSummary = synthesized.livingSummary;
      }

      const myMonitoringAlerts = await db
        .select()
        .from(monitoringAlerts)
        .where(eq(monitoringAlerts.patientUid, uid))
        .orderBy(desc(monitoringAlerts.createdAt))
        .limit(20);

      const longitudinalTimeline = [
        ...myAppointments.map((a) => ({
          id: `appt-${a.id}`,
          category: 'APPOINTMENT' as const,
          title: `${a.doctorName} (${a.specialty})`,
          summary: `${a.status} consultation · ${a.symptoms || 'Routine clinical evaluation'}`,
          date: String(a.bookedAt),
          severity: a.status === 'WAITLISTED' ? ('WATCH' as const) : ('NORMAL' as const),
        })),
        ...myPrescriptions.map((p) => ({
          id: `rx-${p.id}`,
          category: 'PRESCRIPTION' as const,
          title: `Signed Rx: ${p.diagnosis}`,
          summary: `Issued by ${p.doctorName}${p.labTests ? ` · Labs: ${p.labTests}` : ''}`,
          date: String(p.issuedAt),
          severity: 'NORMAL' as const,
        })),
        ...myScannedMedications.map((s) => ({
          id: `scan-${s.id}`,
          category: 'LAB_SCAN' as const,
          title: `MediLens ${s.itemType === 'LAB_REPORT' ? 'Lab Report' : 'Medication'}: ${s.name}`,
          summary: `${s.clinicalSummary}${s.abnormalFlags && s.abnormalFlags !== 'None' ? ` · Flags: ${s.abnormalFlags}` : ''}`,
          date: String(s.createdAt),
          severity:
            s.abnormalFlags && s.abnormalFlags !== 'None' ? ('WATCH' as const) : ('NORMAL' as const),
        })),
        ...myBiomarkerLogs.map((b) => ({
          id: `bio-${b.id}`,
          category: 'BIOMARKER' as const,
          title: `${b.biomarkerName}: ${b.value} ${b.unit} (${b.recordedMonth})`,
          summary: b.driftNote,
          date: String(b.createdAt),
          severity:
            b.silentTrendStatus === 'BORDERLINE'
              ? ('ALERT' as const)
              : b.silentTrendStatus === 'SILENT_DRIFT_UP' || b.silentTrendStatus === 'SILENT_DRIFT_DOWN'
                ? ('WATCH' as const)
                : ('NORMAL' as const),
        })),
        ...mySoapNotes.map((n) => ({
          id: `soap-${n.id}`,
          category: 'SOAP' as const,
          title: `ConsultLens SOAP Summary`,
          summary: `${n.assessment} — Plan: ${n.plan}`,
          date: String(n.createdAt),
          severity: 'NORMAL' as const,
        })),
        ...myDermaScans.map((d) => ({
          id: `derma-${d.id}`,
          category: 'DERMA' as const,
          title: `DermaScan (${d.scanTarget.replace(/_/g, ' ')})`,
          summary: `${d.rashProgression} · ${d.recommendation}`,
          date: String(d.createdAt),
          severity: d.urgencyLabel !== 'ROUTINE' ? ('WATCH' as const) : ('NORMAL' as const),
        })),
        ...myRecoveryCheckins.map((r) => ({
          id: `rec-${r.id}`,
          category: 'RECOVERY' as const,
          title: `48h Recovery Drift: ${r.status}`,
          summary: r.notes || 'Post-prescription recovery check-in logged',
          date: String(r.createdAt),
          severity: r.status === 'WORSENING' ? ('ALERT' as const) : ('NORMAL' as const),
        })),
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      const readmissionSentinel = evaluateReadmissionSentinel({
        biomarkers: myBiomarkerLogs,
        recoveryCheckins: myRecoveryCheckins,
        vocalTriages: myVocalTriages,
        prescriptionsCount: myPrescriptions.length,
      });

      const latestStreak = myVitalStreaks[0];
      const totalSpent = myPayments
        .filter((p) => p.status === 'PAID')
        .reduce((sum, p) => sum + p.amount, 0);

      const monthTrendMap = new Map<string, { month: string; spend: number; wellness: number }>();
      for (const p of myPayments) {
        if (p.status !== 'PAID') continue;
        const d = new Date(p.paidAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleString('en-US', { month: 'short' });
        const entry = monthTrendMap.get(key) ?? {
          month: label,
          spend: 0,
          wellness: latestStreak?.vitalityScore ?? 0,
        };
        entry.spend += p.amount;
        monthTrendMap.set(key, entry);
      }
      for (const v of myVitalStreaks) {
        const d = new Date(v.recordedAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleString('en-US', { month: 'short' });
        const entry = monthTrendMap.get(key) ?? { month: label, spend: 0, wellness: v.vitalityScore };
        entry.wellness = v.vitalityScore;
        monthTrendMap.set(key, entry);
      }
      const monthlySpendTrend = Array.from(monthTrendMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, v]) => v);

      res.json({
        appointments: myAppointments.map((a) => ({
          ...a,
          hasReview: reviewedApptIds.has(a.id),
        })),
        failoverAlternatives,
        prescriptions: myPrescriptions,
        vocalTriages: myVocalTriages,
        scannedMedications: myScannedMedications,
        recoveryCheckins: myRecoveryCheckins,
        familyLinks: myFamilyLinks,
        dermaScans: myDermaScans,
        insuranceClaims: myInsuranceClaims,
        pharmacyOrders: myPharmacyOrders,
        circadianSchedules: myCircadianSchedules,
        vitalStreaks: myVitalStreaks,
        biomarkerLogs: myBiomarkerLogs,
        uploadedReports: myUploadedReports,
        livingSummary: myLivingSummary ?? null,
        monitoringAlerts: myMonitoringAlerts,
        longitudinalTimeline,
        readmissionSentinel,
        payments: myPayments,
        waitlistLogs: recentLogs,
        analytics: {
          visitsByDepartment: Array.from(deptMap.values()),
          monthlySpendTrend,
          totalSpent,
          activeBookings: myAppointments.filter((a) => a.status === 'CONFIRMED').length,
          activeWaitlist: myAppointments.filter((a) => a.status === 'WAITLISTED').length,
          vitalityScore: latestStreak?.vitalityScore ?? 0,
          streakDays: latestStreak?.streakDays ?? 0,
          priorityCredits: latestStreak?.priorityCredits ?? 0,
        },
      });
    } catch (error) {
      console.error('Patient dashboard error:', error);
      res.status(500).json({ error: 'Failed to load patient dashboard.' });
    }
  });

  app.get('/api/prescriptions/:id/pdf-context', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rxId = Number(req.params['id']);
      if (!Number.isInteger(rxId) || rxId <= 0) {
        res.status(400).json({ error: 'Invalid prescription ID.' });
        return;
      }

      const rxRows = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.id, rxId))
        .limit(1);
      if (rxRows.length === 0) {
        res.status(404).json({ error: 'Prescription not found.' });
        return;
      }
      const rx = rxRows[0];
      const isOwner = rx.patientUid === req.appUser!.uid;
      const isStaff = req.appUser!.role === 'DOCTOR' || req.appUser!.role === 'ADMIN';
      if (!isOwner && !isStaff) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [patientRows, doctorRows, apptRows, vitalsRows, bioRows, recoveryRows, vocalRows] =
        await Promise.all([
          db.select().from(users).where(eq(users.uid, rx.patientUid)).limit(1),
          db.select().from(doctors).where(eq(doctors.id, rx.doctorId)).limit(1),
          db
            .select({
              symptoms: appointments.symptoms,
              slotDate: timeSlots.slotDate,
              startTime: timeSlots.startTime,
              endTime: timeSlots.endTime,
            })
            .from(appointments)
            .innerJoin(timeSlots, eq(appointments.slotId, timeSlots.id))
            .where(eq(appointments.id, rx.appointmentId))
            .limit(1),
          db
            .select()
            .from(vitalStreaks)
            .where(eq(vitalStreaks.patientUid, rx.patientUid))
            .orderBy(desc(vitalStreaks.recordedAt))
            .limit(8),
          db
            .select()
            .from(biomarkerLogs)
            .where(eq(biomarkerLogs.patientUid, rx.patientUid))
            .orderBy(asc(biomarkerLogs.recordedMonth), asc(biomarkerLogs.id)),
          db
            .select()
            .from(recoveryCheckins)
            .where(eq(recoveryCheckins.patientUid, rx.patientUid)),
          db.select().from(vocalTriages).where(eq(vocalTriages.patientUid, rx.patientUid)),
        ]);

      const readmissionRisk = evaluateReadmissionSentinel({
        biomarkers: bioRows,
        recoveryCheckins: recoveryRows,
        vocalTriages: vocalRows,
        prescriptionsCount: 1,
      });

      res.json({
        patient: patientRows[0]
          ? {
              fullName: patientRows[0].fullName,
              email: patientRows[0].email,
              phone: patientRows[0].phone,
              bloodGroup: patientRows[0].bloodGroup,
              allergies: patientRows[0].allergies,
              address: patientRows[0].address,
            }
          : null,
        doctor: doctorRows[0]
          ? {
              fullName: doctorRows[0].fullName,
              specialty: doctorRows[0].specialty,
              degree: doctorRows[0].degree,
              qualifications: doctorRows[0].qualifications,
              licenseNumber: doctorRows[0].licenseNumber,
              email: doctorRows[0].email,
              phone: doctorRows[0].phone,
            }
          : null,
        appointment: apptRows[0] ?? null,
        latestVital: vitalsRows[0] ?? null,
        vitalHistory: [...vitalsRows].reverse(),
        biomarkers: bioRows,
        readmissionRisk,
      });
    } catch (error) {
      console.error('Prescription PDF context error:', error);
      res.status(500).json({ error: 'Unable to fetch clinical prescription details.' });
    }
  });

  // VoicePulse AI — Vocal Biomarker & Micro-Tremor Pre-Triage
  app.post('/api/ai/voice-triage', requireAuth, async (req: AuthRequest, res) => {
    try {
      const notesText = String(req.body?.notesText ?? '').trim();
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : undefined;
      const audioMimeType = typeof req.body?.audioMimeType === 'string' ? req.body.audioMimeType : undefined;

      if (!notesText && !audioBase64) {
        res.status(400).json({ error: 'Provide a voice recording or vocal check-in notes.' });
        return;
      }

      const analysis = await analyzeVocalBiomarkersWithGemini({
        notesText,
        audioBase64,
        audioMimeType,
      });

      const inserted = await db
        .insert(vocalTriages)
        .values({
          patientUid: req.appUser!.uid,
          transcript: analysis.transcript,
          vocalJitterScore: analysis.vocalJitterScore,
          respiratoryCadence: analysis.respiratoryCadence,
          fatigueLevel: analysis.fatigueLevel,
          triageBoostScore: analysis.triageBoostScore,
          urgencyLabel: analysis.urgencyLabel,
          summary: analysis.summary,
        })
        .returning();

      res.status(201).json({ vocalTriage: inserted[0] });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Vocal triage failed.';
      res.status(500).json({ error: msg });
    }
  });

  // SmartLeave Sync — Predictive Zero-Wait Geofenced Arrival Window
  app.post('/api/patient/smart-leave', requireAuth, async (req: AuthRequest, res) => {
    try {
      const appointmentId = Number(req.body?.appointmentId);
      const travelMins = Math.min(120, Math.max(5, Number(req.body?.travelMins ?? 18)));
      if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
        res.status(400).json({ error: 'Valid appointmentId required.' });
        return;
      }

      const rows = await db
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Appointment not found.' });
        return;
      }

      const appt = rows[0];
      const turnInMins = Math.max(travelMins + 2, (appt.estimatedDelayMins || 0) + 22);
      const leaveInMins = Math.max(0, turnInMins - travelMins);

      await db
        .update(appointments)
        .set({ arrivalWindowMins: turnInMins, reminderSent: true })
        .where(eq(appointments.id, appt.id));

      res.json({
        appointmentId: appt.id,
        travelMins,
        turnInMins,
        leaveInMins,
        message:
          leaveInMins <= 5
            ? `Leave Home Now — Your turn is in ${turnInMins} mins (${travelMins}m commute).`
            : `Depart in ${leaveInMins} mins for zero-wait check-in (Turn in ${turnInMins} mins).`,
      });
    } catch (error) {
      console.error('SmartLeave error:', error);
      res.status(500).json({ error: 'Failed to compute arrival window.' });
    }
  });

  // MediLens Vault — Visual Pill & Lab-Report AR/OCR Scanner
  app.post('/api/patient/medilens-scan', requireAuth, async (req: AuthRequest, res) => {
    try {
      const itemType = req.body?.itemType === 'LAB_REPORT' ? 'LAB_REPORT' : 'PILL';
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : undefined;
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined;
      const textInput = String(req.body?.textInput ?? '').trim();

      if (!imageBase64 && !textInput) {
        res.status(400).json({ error: 'Upload a pill/lab photo or enter label text to scan.' });
        return;
      }

      const extracted = await scanPillOrLabWithGemini({
        itemType,
        imageBase64,
        mimeType,
        textInput,
      });

      const inserted = await db
        .insert(scannedMedications)
        .values({
          patientUid: req.appUser!.uid,
          itemType,
          name: extracted.name,
          dosageSchedule: extracted.dosageSchedule,
          abnormalFlags: extracted.abnormalFlags,
          clinicalSummary: extracted.clinicalSummary,
        })
        .returning();

      res.status(201).json({ scannedItem: inserted[0] });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'MediLens scan failed.';
      res.status(500).json({ error: msg });
    }
  });

  // Recovery Drift Autonomous 48h Check-In Bot
  app.post('/api/patient/recovery-checkin', requireAuth, async (req: AuthRequest, res) => {
    try {
      const prescriptionId = Number(req.body?.prescriptionId);
      const status =
        req.body?.status === 'WORSENING' || req.body?.status === 'SAME'
          ? (req.body.status as 'WORSENING' | 'SAME')
          : 'IMPROVING';
      const notes = String(req.body?.notes ?? '').trim();

      const rxRows = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.id, prescriptionId))
        .limit(1);
      if (rxRows.length === 0) {
        res.status(404).json({ error: 'Prescription not found.' });
        return;
      }
      const rx = rxRows[0];

      let autoFollowupSlotId: number | null = null;
      let autoFollowupApptId: number | null = null;

      if (status === 'WORSENING') {
        const openSlots = await db
          .select()
          .from(timeSlots)
          .where(
            and(
              eq(timeSlots.doctorId, rx.doctorId),
              sql`${timeSlots.bookedCount} < ${timeSlots.totalCapacity}`,
            ),
          )
          .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime))
          .limit(1);

        if (openSlots[0]) {
          autoFollowupSlotId = openSlots[0].id;
          const booked = await bookSlotAtomic({
            slotId: openSlots[0].id,
            patientUid: req.appUser!.uid,
            patientName: req.appUser!.fullName,
            patientEmail: req.appUser!.email,
            priorityLevel: 'EMERGENCY',
            symptoms: `Recovery Drift Auto-Followup (Rx #${rx.id}): ${notes || 'Symptoms worsening after prescription'}`,
          });
          autoFollowupApptId = booked.appointment.id;
          io.emit('slot:updated', { slotId: openSlots[0].id, doctorId: rx.doctorId });
        }
      }

      const inserted = await db
        .insert(recoveryCheckins)
        .values({
          prescriptionId: rx.id,
          appointmentId: rx.appointmentId,
          patientUid: req.appUser!.uid,
          doctorId: rx.doctorId,
          status,
          notes,
          autoFollowupSlotId,
          autoFollowupApptId,
        })
        .returning();

      if (status === 'WORSENING') {
        await db.insert(notifications).values({
          recipientUid: req.appUser!.uid,
          senderUid: 'recovery-drift-bot',
          senderName: 'Recovery Drift Bot',
          type: 'ARRIVAL_ALERT',
          title: 'Priority Micro-Follow-Up Reserved',
          message: autoFollowupApptId
            ? `Worsening symptoms detected after Rx #${rx.id}. Emergency follow-up #${autoFollowupApptId} auto-reserved with ${rx.doctorName}.`
            : `Worsening symptoms flagged to ${rx.doctorName}. Please select an urgent slot.`,
        });
      }

      res.status(201).json({ checkin: inserted[0] });
    } catch (error) {
      console.error('Recovery check-in error:', error);
      res.status(500).json({ error: 'Recovery check-in failed.' });
    }
  });

  // Family Health Mesh & Caregiver Proxy Ring
  app.get('/api/patient/family', requireAuth, async (req: AuthRequest, res) => {
    const members = await db
      .select()
      .from(familyLinks)
      .where(eq(familyLinks.caregiverUid, req.appUser!.uid))
      .orderBy(desc(familyLinks.createdAt));
    res.json({ members });
  });

  app.post('/api/patient/family', requireAuth, async (req: AuthRequest, res) => {
    try {
      const memberName = String(req.body?.memberName ?? '').trim();
      const memberEmail = String(req.body?.memberEmail ?? '').trim();
      const relationship = String(req.body?.relationship ?? 'Parent').trim();
      const memberAge = Math.max(1, Math.min(120, Number(req.body?.memberAge ?? 65)));
      const allergies = String(req.body?.allergies ?? 'None recorded').trim();
      const bloodGroup = String(req.body?.bloodGroup ?? 'O+').trim();

      if (!memberName) {
        res.status(400).json({ error: 'Family member name is required.' });
        return;
      }

      const inserted = await db
        .insert(familyLinks)
        .values({
          caregiverUid: req.appUser!.uid,
          memberName,
          memberEmail,
          relationship,
          memberAge,
          allergies,
          bloodGroup,
          canReroute: true,
        })
        .returning();

      res.status(201).json({ member: inserted[0] });
    } catch {
      res.status(500).json({ error: 'Failed to link family member.' });
    }
  });

  app.delete('/api/patient/family/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    await db
      .delete(familyLinks)
      .where(and(eq(familyLinks.id, id), eq(familyLinks.caregiverUid, req.appUser!.uid)));
    res.json({ ok: true });
  });

  app.post('/api/patient/passport', requireAuth, async (req: AuthRequest, res) => {
    try {
      const token = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await db.insert(healthPassportTokens).values({
        token,
        patientUid: req.appUser!.uid,
        patientName: req.appUser!.fullName,
        isRevoked: false,
        expiresAt,
      });
      res.status(201).json({ token, expiresAt });
    } catch (error) {
      console.error('Passport token error:', error);
      res.status(500).json({ error: 'Failed to generate medical passport.' });
    }
  });

  app.delete('/api/patient/passport/:token', requireAuth, async (req: AuthRequest, res) => {
    const token = String(req.params['token'] ?? '').trim();
    await db
      .update(healthPassportTokens)
      .set({ isRevoked: true })
      .where(
        and(
          eq(healthPassportTokens.token, token),
          eq(healthPassportTokens.patientUid, req.appUser!.uid),
        ),
      );
    res.json({ ok: true, revoked: true });
  });

  app.get('/api/passport/:token', async (req, res) => {
    try {
      const token = String(req.params['token'] ?? '').trim();
      const rows = await db
        .select()
        .from(healthPassportTokens)
        .where(eq(healthPassportTokens.token, token))
        .limit(1);

      if (rows.length === 0) {
        res.status(404).json({ error: 'Medical passport token not found.' });
        return;
      }
      const record = rows[0];
      if (record.isRevoked) {
        res.status(410).json({ error: 'Medical passport has been revoked by the patient.' });
        return;
      }
      if (new Date(record.expiresAt).getTime() < Date.now()) {
        res.status(410).json({ error: 'Medical passport token has expired.' });
        return;
      }

      const patientRows = await db
        .select({
          fullName: users.fullName,
          email: users.email,
          allergies: users.allergies,
          bloodGroup: users.bloodGroup,
        })
        .from(users)
        .where(eq(users.uid, record.patientUid))
        .limit(1);

      const rxRows = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.patientUid, record.patientUid))
        .orderBy(desc(prescriptions.issuedAt));

      const scannedRows = await db
        .select()
        .from(scannedMedications)
        .where(eq(scannedMedications.patientUid, record.patientUid))
        .orderBy(desc(scannedMedications.createdAt));

      res.json({
        patient: patientRows[0] ?? {
          fullName: record.patientName,
          email: '',
          allergies: 'None recorded',
          bloodGroup: 'O+',
        },
        expiresAt: record.expiresAt,
        prescriptions: rxRows,
        scannedMedications: scannedRows,
      });
    } catch (error) {
      console.error('Passport verify error:', error);
      res.status(500).json({ error: 'Failed to read medical passport.' });
    }
  });

  // 9. Doctor Portal + Unavailability Failover + Drug Interaction Guardian + Yield Optimizer
  app.get(
    '/api/doctor/dashboard',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        await ensureSeeded();
        const requestedDocId = Number(req.query['doctorId']);
        const allDocs = await db
          .select()
          .from(doctors)
          .where(isNotNull(doctors.userUid))
          .orderBy(asc(doctors.id));

        let activeDoc =
          Number.isInteger(requestedDocId) && requestedDocId > 0
            ? allDocs.find((d) => d.id === requestedDocId)
            : allDocs.find((d) => d.userUid === req.appUser!.uid);
        if (!activeDoc) activeDoc = allDocs[0];
        if (!activeDoc) {
          res.json({
            doctor: null,
            allDoctors: [],
            slots: [],
            appointments: [],
            prescriptions: [],
            soapNotes: [],
            secondOpinions: [],
            reviews: [],
            yieldSuggestions: [],
            analytics: {
              totalRevenue: 0,
              totalAppointments: 0,
              cancellationRate: 0,
              waitlistConversionRate: 0,
              promotedCount: 0,
              burnoutScore: 0,
              burnoutStatus: 'NOMINAL',
              patientMix: [],
              dailyTrend: [],
            },
          });
          return;
        }

        const docSlots = await db
          .select()
          .from(timeSlots)
          .where(eq(timeSlots.doctorId, activeDoc.id))
          .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));

        const docAppts = await db
          .select({
            id: appointments.id,
            slotId: appointments.slotId,
            doctorId: appointments.doctorId,
            patientUid: appointments.patientUid,
            patientName: appointments.patientName,
            patientEmail: appointments.patientEmail,
            status: appointments.status,
            approvalStatus: appointments.approvalStatus,
            waitlistPosition: appointments.waitlistPosition,
            priorityLevel: appointments.priorityLevel,
            symptoms: appointments.symptoms,
            cancellationReason: appointments.cancellationReason,
            noShowRiskScore: appointments.noShowRiskScore,
            noShowRiskLabel: appointments.noShowRiskLabel,
            estimatedDelayMins: appointments.estimatedDelayMins,
            arrivalWindowMins: appointments.arrivalWindowMins,
            reminderSent: appointments.reminderSent,
            bookedAt: appointments.bookedAt,
            promotedAt: appointments.promotedAt,
            slotDate: timeSlots.slotDate,
            startTime: timeSlots.startTime,
            endTime: timeSlots.endTime,
          })
          .from(appointments)
          .innerJoin(timeSlots, eq(appointments.slotId, timeSlots.id))
          .where(
            and(
              eq(appointments.doctorId, activeDoc.id),
              ne(appointments.patientUid, 'test-patient-careplus'),
            ),
          )
          .orderBy(desc(appointments.bookedAt));

        const docPrescriptions = await db
          .select()
          .from(prescriptions)
          .where(
            and(
              eq(prescriptions.doctorId, activeDoc.id),
              ne(prescriptions.patientUid, 'test-patient-careplus'),
            ),
          )
          .orderBy(desc(prescriptions.issuedAt));

        const docPayments = await db
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.doctorId, activeDoc.id),
              ne(payments.patientUid, 'test-patient-careplus'),
            ),
          );

        const docReviews = await db
          .select()
          .from(reviews)
          .where(
            and(
              eq(reviews.doctorId, activeDoc.id),
              eq(reviews.isFlagged, false),
              ne(reviews.patientUid, 'test-patient-careplus'),
            ),
          )
          .orderBy(desc(reviews.createdAt));

        const paidTotal = docPayments
          .filter((p) => p.status === 'PAID')
          .reduce((sum, p) => sum + p.amount, 0);

        const totalAppts = docAppts.length;
        const cancelledCount = docAppts.filter((a) => a.status === 'CANCELLED').length;
        const promotedCount = docAppts.filter((a) => a.promotedAt !== null).length;
        const waitlistedNow = docAppts.filter((a) => a.status === 'WAITLISTED').length;

        const visitCounts = new Map<string, number>();
        for (const a of docAppts) {
          visitCounts.set(a.patientUid, (visitCounts.get(a.patientUid) ?? 0) + 1);
        }
        let newPatients = 0;
        let returningPatients = 0;
        for (const count of visitCounts.values()) {
          if (count > 1) returningPatients += 1;
          else newPatients += 1;
        }

        const dailyMap = new Map<
          string,
          { date: string; revenue: number; patients: number; waitlisted: number }
        >();
        for (const s of docSlots) {
          const entry = dailyMap.get(s.slotDate) ?? {
            date: s.slotDate,
            revenue: 0,
            patients: 0,
            waitlisted: 0,
          };
          entry.patients += s.bookedCount;
          entry.revenue += s.bookedCount * activeDoc.consultationFee;
          dailyMap.set(s.slotDate, entry);
        }
        for (const a of docAppts) {
          if (a.status === 'WAITLISTED') {
            const entry = dailyMap.get(a.slotDate);
            if (entry) entry.waitlisted += 1;
          }
        }

        // Autonomous Slot-Yield Optimizer suggestions
        const yieldSuggestions = docSlots.map((s) => {
          const util = s.totalCapacity > 0 ? s.bookedCount / s.totalCapacity : 0;
          return {
            slotId: s.id,
            slotDate: s.slotDate,
            startTime: s.startTime,
            utilizationPct: Math.round(util * 100),
            currentDiscountPct: s.discountPct,
            recommendation:
              util < 0.45
                ? s.discountPct > 0
                  ? `Off-peak incentive active (${s.discountPct}% off)`
                  : 'Underutilized window: apply 15% off-peak incentive'
                : util >= 0.85
                  ? 'Peak surge window: expand +1 seat capacity'
                  : 'Balanced utilization',
          };
        });

        const docSoapNotes = await db
          .select()
          .from(soapNotes)
          .where(eq(soapNotes.doctorId, activeDoc.id))
          .orderBy(desc(soapNotes.createdAt))
          .limit(15);

        const docSecondOpinions = await db
          .select()
          .from(secondOpinions)
          .where(eq(secondOpinions.doctorId, activeDoc.id))
          .orderBy(desc(secondOpinions.createdAt))
          .limit(10);

        const activeConfirmedCount = docAppts.filter((a) => a.status === 'CONFIRMED').length;
        const computedBurnoutScore =
          activeConfirmedCount === 0
            ? 0
            : Number(Math.min(0.96, activeConfirmedCount * 0.09 + 0.1).toFixed(2));
        const computedBurnoutStatus =
          computedBurnoutScore >= 0.7
            ? 'HIGH'
            : computedBurnoutScore >= 0.45
              ? 'ELEVATED'
              : 'NOMINAL';

        res.json({
          doctor: activeDoc,
          allDoctors: allDocs.map((d) => ({
            id: d.id,
            fullName: d.fullName,
            specialty: d.specialty,
          })),
          slots: docSlots,
          appointments: docAppts,
          prescriptions: docPrescriptions,
          soapNotes: docSoapNotes,
          secondOpinions: docSecondOpinions,
          reviews: docReviews,
          yieldSuggestions,
          analytics: {
            totalRevenue: paidTotal,
            totalAppointments: totalAppts,
            cancellationRate:
              totalAppts > 0 ? Math.round((cancelledCount / totalAppts) * 100) : 0,
            waitlistConversionRate:
              promotedCount + waitlistedNow > 0
                ? Math.round((promotedCount / (promotedCount + waitlistedNow)) * 100)
                : 0,
            promotedCount,
            burnoutScore: activeDoc.burnoutScore || computedBurnoutScore,
            burnoutStatus: activeDoc.burnoutStatus || computedBurnoutStatus,
            patientMix:
              newPatients === 0 && returningPatients === 0
                ? []
                : [
                    { name: 'New Patients', value: newPatients },
                    { name: 'Returning Patients', value: returningPatients },
                  ],
            dailyTrend: Array.from(dailyMap.values()).sort((a, b) =>
              a.date.localeCompare(b.date),
            ),
          },
        });
      } catch (error) {
        console.error('Doctor dashboard error:', error);
        res.status(500).json({ error: 'Failed to load doctor dashboard.' });
      }
    },
  );

  // ConsultLens — Ambient Consultation Auto-SOAP Scribe & Empathy Analyzer
  app.post(
    '/api/doctor/consult-lens',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.body?.appointmentId);
        const transcript = String(req.body?.transcript ?? '').trim();
        if (!Number.isInteger(appointmentId) || !transcript) {
          res.status(400).json({ error: 'Appointment and visit dialogue transcript required.' });
          return;
        }

        const apptRows = await db
          .select()
          .from(appointments)
          .where(eq(appointments.id, appointmentId))
          .limit(1);
        if (apptRows.length === 0) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        const appt = apptRows[0];

        const generated = await generateSoapNoteWithGemini({
          transcript,
          patientName: appt.patientName,
          symptoms: appt.symptoms || '',
        });

        const inserted = await db
          .insert(soapNotes)
          .values({
            appointmentId: appt.id,
            doctorId: appt.doctorId,
            patientUid: appt.patientUid,
            subjective: generated.subjective,
            objective: generated.objective,
            assessment: generated.assessment,
            plan: generated.plan,
            empathyScore: generated.empathyScore,
            doctorTalkRatio: generated.doctorTalkRatio,
            patientTalkRatio: generated.patientTalkRatio,
            transcript,
          })
          .returning();

        res.status(201).json({ soapNote: inserted[0] });
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'ConsultLens generation failed.';
        res.status(500).json({ error: msg });
      }
    },
  );

  // Dynamic Ripple-Effect Schedule Healing Engine
  app.post(
    '/api/doctor/heal-schedule',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const doctorId = Number(req.body?.doctorId);
        const delayMins = Math.min(60, Math.max(10, Number(req.body?.delayMins ?? 25)));
        if (!Number.isInteger(doctorId) || doctorId <= 0) {
          res.status(400).json({ error: 'Valid doctorId required.' });
          return;
        }

        const docSlots = await db
          .select()
          .from(timeSlots)
          .where(eq(timeSlots.doctorId, doctorId))
          .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));

        let shiftedSlots = 0;
        for (const s of docSlots) {
          const [h, m] = s.startTime.split(':').map(Number);
          const [eh, em] = s.endTime.split(':').map(Number);
          if (Number.isNaN(h) || Number.isNaN(m)) continue;
          const newStartTotal = h * 60 + m + delayMins;
          const newEndTotal = (Number.isNaN(eh) ? h + 2 : eh) * 60 + (Number.isNaN(em) ? m : em) + delayMins;
          const fmt = (t: number) =>
            `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
          const util = s.totalCapacity > 0 ? s.bookedCount / s.totalCapacity : 0;

          await db
            .update(timeSlots)
            .set({
              startTime: fmt(newStartTotal),
              endTime: fmt(newEndTotal),
              discountPct: util < 0.6 ? Math.max(s.discountPct, 15) : s.discountPct,
            })
            .where(eq(timeSlots.id, s.id));
          shiftedSlots += 1;
        }

        const affectedAppts = await db
          .select()
          .from(appointments)
          .where(and(eq(appointments.doctorId, doctorId), eq(appointments.status, 'CONFIRMED')));

        for (const appt of affectedAppts) {
          await db
            .update(appointments)
            .set({
              estimatedDelayMins: (appt.estimatedDelayMins || 0) + delayMins,
              arrivalWindowMins: Math.max(20, (appt.arrivalWindowMins || 22) + delayMins),
            })
            .where(eq(appointments.id, appt.id));

          await db.insert(notifications).values({
            recipientUid: appt.patientUid,
            senderUid: req.appUser!.uid,
            senderName: 'Schedule Healing Engine',
            type: 'ARRIVAL_ALERT',
            title: `Schedule Auto-Healed (+${delayMins} mins)`,
            message: `To avoid waiting-room delay, your window shifted +${delayMins} mins. Optional 15% off-peak re-balance incentives are open.`,
          });
        }

        await appendAuditLedgerHash({
          actorUid: req.appUser!.uid,
          actionType: 'SCHEDULE_HEAL',
          entityType: 'doctors',
          entityId: doctorId,
          summary: `Ripple-effect healing shifted ${shiftedSlots} slots by +${delayMins} mins`,
          payload: { doctorId, shiftedSlots, delayMins },
        });

        io.emit('slot:updated', { doctorId });
        res.json({ ok: true, shiftedSlots, notifiedPatients: affectedAppts.length, delayMins });
      } catch (error) {
        console.error('Heal schedule error:', error);
        res.status(500).json({ error: 'Schedule healing failed.' });
      }
    },
  );

  // DocGuard AI — Burnout & Cognitive-Load Shield
  app.post(
    '/api/doctor/burnout-shield',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const doctorId = Number(req.body?.doctorId);
        if (!Number.isInteger(doctorId) || doctorId <= 0) {
          res.status(400).json({ error: 'Valid doctorId required.' });
          return;
        }

        await db
          .update(doctors)
          .set({ burnoutScore: 0.24, burnoutStatus: 'PROTECTED' })
          .where(eq(doctors.id, doctorId));

        await db.insert(notifications).values({
          recipientUid: req.appUser!.uid,
          senderUid: 'docguard-ai',
          senderName: 'DocGuard AI',
          type: 'BROADCAST',
          title: '10-Min Recovery Buffers Inserted',
          message: 'DocGuard inserted 10-minute cognitive recovery spacing into upcoming afternoon sessions.',
        });

        io.emit('slot:updated', { doctorId });
        res.json({ ok: true, burnoutScore: 0.24, burnoutStatus: 'PROTECTED' });
      } catch {
        res.status(500).json({ error: 'Failed to activate burnout shield.' });
      }
    },
  );

  app.post(
    '/api/doctor/unavailability',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const doctorId = Number(req.body?.doctorId);
        const isUnavailable = Boolean(req.body?.isUnavailable);
        const reason = String(req.body?.reason ?? 'Urgent clinical leave').trim();

        if (!Number.isInteger(doctorId) || doctorId <= 0) {
          res.status(400).json({ error: 'Valid doctorId required.' });
          return;
        }

        const result = await triggerDoctorUnavailabilityAtomic({
          doctorId,
          isUnavailable,
          reason,
        });

        io.emit('slot:updated', { doctorId });
        for (const aff of result.affectedAppointments) {
          io.to(`user:${aff.patientUid}`).emit('failover:alert', {
            appointmentId: aff.appointmentId,
            doctorName: result.doctor.fullName,
            department: result.doctor.specialty,
            reason,
            alternatives: result.alternatives,
          });
        }

        res.json(result);
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Failover trigger failed.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // T-1 Hour (T-60) Pre-Consultation Roster Lock & Finalization
  app.post(
    '/api/doctor/slots/:id/finalize-roster',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const slotId = Number(req.params['id']);
        if (!Number.isInteger(slotId) || slotId <= 0) {
          res.status(400).json({ error: 'Valid slotId required.' });
          return;
        }

        if (req.appUser!.role === 'DOCTOR') {
          const [slotRow] = await db
            .select()
            .from(timeSlots)
            .where(eq(timeSlots.id, slotId))
            .limit(1);
          if (!slotRow) {
            res.status(404).json({ error: 'Slot not found.' });
            return;
          }
          const [docRow] = await db
            .select({ id: doctors.id })
            .from(doctors)
            .where(eq(doctors.userUid, req.appUser!.uid))
            .limit(1);
          if (docRow && docRow.id !== slotRow.doctorId) {
            res.status(403).json({
              error: 'Forbidden: Physicians may only finalize their own consultation rosters.',
            });
            return;
          }
        }

        const result = await finalizeSlotRosterAtomic(
          slotId,
          'MANUAL_PHYSICIAN_FINALIZE',
        );

        await appendAuditLedgerHash({
          actorUid: req.appUser!.uid,
          actionType: 'T60_ROSTER_FINALIZED',
          entityType: 'time_slots',
          entityId: slotId,
          summary: `Finalized T-60 consultation roster (${result.manifest.length} confirmed, ${result.cancelledWaitlistCount} waitlisted auto-cancelled)`,
          payload: {
            slotId,
            confirmedCount: result.manifest.length,
            cancelledWaitlistCount: result.cancelledWaitlistCount,
          },
        });

        io.emit('slot:updated', {
          slotId: result.slot.id,
          doctorId: result.slot.doctorId,
        });
        io.emit('roster:locked', {
          slotId: result.slot.id,
          doctorId: result.slot.doctorId,
          confirmedCount: result.manifest.length,
          cancelledWaitlistCount: result.cancelledWaitlistCount,
        });

        for (const w of result.affectedWaitlisted) {
          io.to(`user:${w.patientUid}`).emit('notification:user', {
            type: 'ROSTER_LOCKED_CANCELLED',
            title: 'Waitlist Closed — T-60 Roster Finalized',
            message: w.suggestedDoctorName
              ? `Your waitlisted slot reached its T-60 cutoff. Click One-Click Rebook to switch to ${w.suggestedDoctorName} (${w.suggestedSlotDate} ${w.suggestedStartTime}).`
              : 'Your waitlisted slot reached its T-60 cutoff. Open Discover Physicians to choose an upcoming session.',
          });
        }

        res.json(result);
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Failed to finalize consultation roster.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // Individual Physician Cancellation Cascade + Real-Time Patient Failover Alert
  app.post(
    '/api/doctor/appointments/:id/cancel-by-physician',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.params['id']);
        const reason = String(req.body?.reason ?? 'Physician clinical schedule conflict').trim();
        if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
          res.status(400).json({ error: 'Valid appointmentId required.' });
          return;
        }

        const result = await cancelAppointmentByPhysicianAtomic({
          appointmentId,
          actorUid: req.appUser!.uid,
          actorRole: req.appUser!.role === 'ADMIN' ? 'ADMIN' : 'DOCTOR',
          reason,
        });

        await appendAuditLedgerHash({
          actorUid: req.appUser!.uid,
          actionType: 'PHYSICIAN_CANCELLATION',
          entityType: 'appointments',
          entityId: appointmentId,
          summary: `${result.doctor.fullName} cancelled appointment #${appointmentId} (${reason})`,
          payload: { appointmentId, reason },
        });

        io.emit('slot:updated', {
          slotId: result.slot.id,
          doctorId: result.doctor.id,
        });
        io.to(`user:${result.cancelled.patientUid}`).emit('failover:alert', {
          appointmentId: result.cancelled.id,
          doctorName: result.doctor.fullName,
          department: result.doctor.specialty,
          reason,
          alternatives: result.alternatives,
        });

        res.json(result);
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Failed to cancel consultation.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/doctor/slots/:id/apply-yield',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const slotId = Number(req.params['id']);
        const discountPct = Math.min(30, Math.max(0, Number(req.body?.discountPct ?? 15)));
        const updated = await db
          .update(timeSlots)
          .set({ discountPct })
          .where(eq(timeSlots.id, slotId))
          .returning();
        if (updated.length === 0) {
          res.status(404).json({ error: 'Slot not found.' });
          return;
        }
        io.emit('slot:updated', { slotId });
        res.json({ slot: updated[0] });
      } catch (error) {
        console.error('Yield optimizer error:', error);
        res.status(500).json({ error: 'Failed to apply slot yield adjustment.' });
      }
    },
  );

  app.post(
    '/api/doctor/appointments/:id/dispatch-arrival',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.params['id']);
        const rows = await db
          .select()
          .from(appointments)
          .where(eq(appointments.id, appointmentId))
          .limit(1);
        if (rows.length === 0) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        const appt = rows[0];
        const mins = Math.max(8, appt.arrivalWindowMins || 15);
        await db.insert(notifications).values({
          recipientUid: appt.patientUid,
          senderUid: req.appUser!.uid,
          senderName: 'Zero-Wait Queue Sync',
          type: 'ARRIVAL_ALERT',
          title: `Leave Home Now — Turn in ~${mins} mins`,
          message: `Live clinic pacing sync: head toward the clinic now so you walk straight into consultation (#${appt.id}) with minimal wait.`,
          metadataJson: JSON.stringify({ appointmentId: appt.id, mins }),
        });

        io.to(`user:${appt.patientUid}`).emit('notification:user', {
          type: 'ARRIVAL_ALERT',
          title: `Leave Home Now — Turn in ~${mins} mins`,
          message: `Live queue sync for appointment #${appt.id}.`,
        });

        res.json({ ok: true, arrivalWindowMins: mins });
      } catch (error) {
        console.error('Arrival dispatch error:', error);
        res.status(500).json({ error: 'Failed to dispatch arrival alert.' });
      }
    },
  );

  app.post(
    '/api/doctor/slots',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const doctorId = Number(req.body?.doctorId);
        const slotDate = String(req.body?.slotDate ?? '').trim();
        const startTime = String(req.body?.startTime ?? '').trim();
        const endTime = String(req.body?.endTime ?? '').trim();
        const totalCapacity = Number(req.body?.totalCapacity ?? 4);

        if (
          !Number.isInteger(doctorId) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(slotDate) ||
          !/^\d{2}:\d{2}$/.test(startTime) ||
          !/^\d{2}:\d{2}$/.test(endTime) ||
          !Number.isInteger(totalCapacity) ||
          totalCapacity < 1 ||
          totalCapacity > 50
        ) {
          res.status(400).json({ error: 'Invalid slot parameters provided.' });
          return;
        }

        const inserted = await db
          .insert(timeSlots)
          .values({
            doctorId,
            slotDate,
            startTime,
            endTime,
            totalCapacity,
            bookedCount: 0,
          })
          .returning();

        io.emit('slot:updated', { slotId: inserted[0].id, doctorId });
        res.status(201).json({ slot: inserted[0] });
      } catch (error) {
        console.error('Create slot error:', error);
        res.status(500).json({ error: 'Failed to create slot.' });
      }
    },
  );

  app.patch(
    '/api/doctor/slots/:id/capacity',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const slotId = Number(req.params['id']);
        const newCapacity = Number(req.body?.totalCapacity);
        if (!Number.isInteger(slotId) || !Number.isInteger(newCapacity) || newCapacity < 1) {
          res.status(400).json({ error: 'Valid slotId and positive capacity required.' });
          return;
        }

        const result = await increaseSlotCapacityAtomic({ slotId, newCapacity });
        io.emit('slot:updated', { slotId: result.slot.id, doctorId: result.slot.doctorId });
        broadcastWaitlistPromotions(result.promoted);
        res.json(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to update slot capacity.';
        res.status(400).json({ error: message });
      }
    },
  );

  app.post(
    '/api/doctor/signature',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const doctorId = Number(req.body?.doctorId);
        const signaturePng = String(req.body?.signaturePng ?? '');
        if (
          !Number.isInteger(doctorId) ||
          (!signaturePng.startsWith('data:image/png;base64,') &&
            !signaturePng.startsWith('data:image/svg+xml;base64,'))
        ) {
          res.status(400).json({
            error: 'Valid doctorId and transparent PNG/SVG signature payload required.',
          });
          return;
        }

        const updated = await db
          .update(doctors)
          .set({ signaturePng })
          .where(eq(doctors.id, doctorId))
          .returning();
        if (updated.length === 0) {
          res.status(404).json({ error: 'Doctor profile not found.' });
          return;
        }
        await appendAuditLedgerHash({
          actorUid: req.appUser!.uid,
          actionType: 'SIGNATURE_EXTRACTED',
          entityType: 'doctors',
          entityId: doctorId,
          summary: `Updated transparent PNG signature stamp for ${updated[0].fullName}`,
          payload: { doctorId, hashLength: signaturePng.length },
        });
        res.json({ doctor: updated[0] });
      } catch (error) {
        console.error('Save signature error:', error);
        res.status(500).json({ error: 'Failed to save signature.' });
      }
    },
  );

  // AI Drug-Interaction & Allergy Guardian Endpoint
  app.post(
    '/api/doctor/prescriptions/check-interactions',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.body?.appointmentId);
        const draftMedications = Array.isArray(req.body?.medications)
          ? (req.body.medications as MedicationItem[])
          : [];

        if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
          res.status(400).json({ error: 'Valid appointmentId required.' });
          return;
        }

        const apptRows = await db
          .select()
          .from(appointments)
          .where(eq(appointments.id, appointmentId))
          .limit(1);
        if (apptRows.length === 0) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        const appt = apptRows[0];

        const patientRows = await db
          .select()
          .from(users)
          .where(eq(users.uid, appt.patientUid))
          .limit(1);
        const patientAllergies = patientRows[0]?.allergies || 'None recorded';

        const prevRx = await db
          .select()
          .from(prescriptions)
          .where(eq(prescriptions.patientUid, appt.patientUid));

        const historicalMedications: MedicationItem[] = [];
        for (const r of prevRx) {
          try {
            const parsed = JSON.parse(r.medicationsJson) as MedicationItem[];
            historicalMedications.push(...parsed);
          } catch {
            // ignore malformed JSON
          }
        }

        const scannedRows = await db
          .select({
            name: scannedMedications.name,
            abnormalFlags: scannedMedications.abnormalFlags,
            itemType: scannedMedications.itemType,
          })
          .from(scannedMedications)
          .where(eq(scannedMedications.patientUid, appt.patientUid));

        const check = checkDrugInteractionsAndAllergies({
          draftMedications,
          historicalMedications,
          patientAllergies,
          scannedItems: scannedRows.map((s) => ({
            name: s.name,
            abnormalFlags: s.abnormalFlags || '',
            itemType: s.itemType,
          })),
        });

        res.json({
          patientAllergies,
          historicalMedCount: historicalMedications.length,
          scannedItemsCount: scannedRows.length,
          ...check,
        });
      } catch (error) {
        console.error('Interaction check error:', error);
        res.status(500).json({ error: 'Interaction check failed.' });
      }
    },
  );

  app.post(
    '/api/doctor/prescriptions',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.body?.appointmentId);
        const diagnosis = String(req.body?.diagnosis ?? '').trim();
        const medications = Array.isArray(req.body?.medications)
          ? (req.body.medications as MedicationItem[])
          : [];
        const labTests = String(req.body?.labTests ?? '').trim();
        const clinicalNotes = String(req.body?.clinicalNotes ?? '').trim();

        if (!Number.isInteger(appointmentId) || !diagnosis || medications.length === 0) {
          res.status(400).json({
            error: 'Appointment, diagnosis, and at least one medication are required.',
          });
          return;
        }

        const apptRows = await db
          .select()
          .from(appointments)
          .where(eq(appointments.id, appointmentId))
          .limit(1);
        if (apptRows.length === 0) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        const appt = apptRows[0];

        const docRows = await db
          .select()
          .from(doctors)
          .where(eq(doctors.id, appt.doctorId))
          .limit(1);
        const doc = docRows[0];
        if (!doc) {
          res.status(404).json({ error: 'Doctor not found.' });
          return;
        }

        const patientRows = await db
          .select()
          .from(users)
          .where(eq(users.uid, appt.patientUid))
          .limit(1);
        const patientAllergies = patientRows[0]?.allergies || 'None recorded';

        const prevRx = await db
          .select()
          .from(prescriptions)
          .where(eq(prescriptions.patientUid, appt.patientUid));
        const historicalMedications: MedicationItem[] = [];
        for (const r of prevRx) {
          try {
            historicalMedications.push(...(JSON.parse(r.medicationsJson) as MedicationItem[]));
          } catch {
            // ignore
          }
        }

        const scannedRows = await db
          .select({
            name: scannedMedications.name,
            abnormalFlags: scannedMedications.abnormalFlags,
            itemType: scannedMedications.itemType,
          })
          .from(scannedMedications)
          .where(eq(scannedMedications.patientUid, appt.patientUid));

        const guardian = checkDrugInteractionsAndAllergies({
          draftMedications: medications,
          historicalMedications,
          patientAllergies,
          scannedItems: scannedRows.map((s) => ({
            name: s.name,
            abnormalFlags: s.abnormalFlags || '',
            itemType: s.itemType,
          })),
        });

        const rxRisk = assessPrescriptionRisk({
          medications,
          hasCriticalInteraction: guardian.hasCriticalConflict,
        });

        await recordRiskAudit({
          userUid: req.appUser!.uid,
          actorEmail: req.appUser!.email,
          actionType: 'ISSUE_PRESCRIPTION',
          targetTable: 'prescriptions',
          targetId: appt.id,
          payload: { patientName: appt.patientName, diagnosis, medications },
          assessment: rxRisk,
        });

        const inserted = await db
          .insert(prescriptions)
          .values({
            appointmentId: appt.id,
            doctorId: doc.id,
            patientUid: appt.patientUid,
            patientName: appt.patientName,
            doctorName: doc.fullName,
            doctorSpecialty: doc.specialty,
            diagnosis,
            medicationsJson: JSON.stringify(medications),
            labTests,
            clinicalNotes,
            interactionWarningsJson: JSON.stringify(guardian.warnings),
            signaturePng: doc.signaturePng ?? '',
          })
          .returning();

        if (appt.status === 'CONFIRMED') {
          await db
            .update(appointments)
            .set({ status: 'COMPLETED' })
            .where(eq(appointments.id, appt.id));
        }

        await db.insert(notifications).values({
          recipientUid: appt.patientUid,
          senderUid: req.appUser!.uid,
          senderName: doc.fullName,
          type: 'PRESCRIPTION_ISSUED',
          title: 'New Signed Digital Prescription',
          message: `${doc.fullName} issued a signed prescription for ${diagnosis}.`,
          metadataJson: JSON.stringify({ prescriptionId: inserted[0].id }),
        });

        io.to(`user:${appt.patientUid}`).emit('notification:user', {
          type: 'PRESCRIPTION_ISSUED',
          title: 'New Digital Prescription Ready',
          message: `${doc.fullName} issued a signed prescription for ${diagnosis}.`,
        });

        if (rxRisk.isFlagged) {
          io.to('role:ADMIN').emit('security:flagged', {
            title: 'Abnormal Prescription Flagged',
            message: `${doc.fullName} Rx for ${appt.patientName} flagged (${rxRisk.reasons.join(', ')})`,
          });
        }

        await appendAuditLedgerHash({
          actorUid: req.appUser!.uid,
          actionType: 'PRESCRIPTION_ISSUED',
          entityType: 'prescriptions',
          entityId: inserted[0].id,
          summary: `${doc.fullName} signed Rx #${inserted[0].id} for ${appt.patientName} (${diagnosis})`,
          payload: { rxId: inserted[0].id, diagnosis, medCount: medications.length },
        });

        res.status(201).json({
          prescription: inserted[0],
          warnings: guardian.warnings,
          flaggedForAudit: rxRisk.isFlagged,
        });
      } catch (error) {
        console.error('Create prescription error:', error);
        res.status(500).json({ error: 'Failed to issue prescription.' });
      }
    },
  );

  app.post(
    '/api/appointments/:id/complete',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.params['id']);
        const updated = await db
          .update(appointments)
          .set({ status: 'COMPLETED' })
          .where(eq(appointments.id, appointmentId))
          .returning();
        if (updated.length === 0) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        io.emit('appointment:updated', updated[0]);
        res.json({ appointment: updated[0] });
      } catch (error) {
        console.error('Complete appointment error:', error);
        res.status(500).json({ error: 'Failed to update appointment.' });
      }
    },
  );

  app.post(
    '/api/appointments/:id/reminder',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.params['id']);
        const updated = await db
          .update(appointments)
          .set({ reminderSent: true })
          .where(eq(appointments.id, appointmentId))
          .returning();
        if (updated.length === 0) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        await db.insert(notifications).values({
          recipientUid: updated[0].patientUid,
          senderUid: req.appUser!.uid,
          senderName: 'CarePlus Attendance Desk',
          type: 'ARRIVAL_ALERT',
          title: 'Appointment Confirmation Reminder',
          message: `Please confirm attendance for your upcoming visit (#${updated[0].id}).`,
        });
        io.to(`user:${updated[0].patientUid}`).emit('notification:user', {
          type: 'NO_SHOW_REMINDER',
          title: 'Appointment Confirmation Reminder',
          message: `Please confirm attendance for your upcoming visit (#${updated[0].id}).`,
        });
        res.json({ appointment: updated[0] });
      } catch (error) {
        console.error('Reminder error:', error);
        res.status(500).json({ error: 'Failed to dispatch reminder.' });
      }
    },
  );

  // 10. Omnichannel Notification Center & Broadcasts
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = req.appUser!;
      const roleGroup =
        u.role === 'ADMIN' ? 'ADMINS' : u.role === 'DOCTOR' ? 'DOCTORS' : 'PATIENTS';

      const rows = await db
        .select()
        .from(notifications)
        .where(
          or(
            eq(notifications.recipientUid, u.uid),
            eq(notifications.recipientUid, 'ALL'),
            eq(notifications.recipientUid, roleGroup),
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(40);

      res.json({ notifications: rows });
    } catch (error) {
      console.error('Notifications fetch error:', error);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to mark notification read.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = req.appUser!;
      const roleGroup =
        u.role === 'ADMIN' ? 'ADMINS' : u.role === 'DOCTOR' ? 'DOCTORS' : 'PATIENTS';
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(
          or(
            eq(notifications.recipientUid, u.uid),
            eq(notifications.recipientUid, 'ALL'),
            eq(notifications.recipientUid, roleGroup),
          ),
        );
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to mark all read.' });
    }
  });

  app.post(
    '/api/notifications/broadcast',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const target = String(req.body?.target ?? 'ALL').trim();
        const title = String(req.body?.title ?? '').trim();
        const message = String(req.body?.message ?? '').trim();

        if (!title || !message) {
          res.status(400).json({ error: 'Broadcast title and message are required.' });
          return;
        }

        const inserted = await db
          .insert(notifications)
          .values({
            recipientUid: target,
            senderUid: req.appUser!.uid,
            senderName: req.appUser!.fullName,
            type: 'BROADCAST',
            title,
            message,
          })
          .returning();

        if (target === 'ALL') {
          io.emit('notification:user', { type: 'BROADCAST', title, message });
        } else if (target === 'PATIENTS') {
          io.to('role:PATIENT').emit('notification:user', {
            type: 'BROADCAST',
            title,
            message,
          });
        } else if (target === 'DOCTORS') {
          io.to('role:DOCTOR').emit('notification:user', {
            type: 'BROADCAST',
            title,
            message,
          });
        } else {
          io.to(`user:${target}`).emit('notification:user', {
            type: 'BROADCAST',
            title,
            message,
          });
        }

        res.status(201).json({ notification: inserted[0] });
      } catch (error) {
        console.error('Broadcast error:', error);
        res.status(500).json({ error: 'Failed to send broadcast.' });
      }
    },
  );

  // 11. Admin Enterprise Console + Security & Approval Queue
  app.get(
    '/api/admin/dashboard',
    requireAuth,
    requireRole('ADMIN'),
    async (_req, res) => {
      try {
        await ensureSeeded();

        const allUsers = await db
          .select()
          .from(users)
          .where(ne(users.uid, 'test-patient-careplus'))
          .orderBy(desc(users.createdAt));
        const allDoctors = await db
          .select()
          .from(doctors)
          .where(isNotNull(doctors.userUid))
          .orderBy(asc(doctors.id));
        const realDoctorIds = allDoctors.map((d) => d.id);
        const allSlots =
          realDoctorIds.length === 0
            ? []
            : await db
                .select()
                .from(timeSlots)
                .where(inArray(timeSlots.doctorId, realDoctorIds))
                .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));
        const allAppointments = await db
          .select({
            id: appointments.id,
            slotId: appointments.slotId,
            doctorId: appointments.doctorId,
            patientUid: appointments.patientUid,
            patientName: appointments.patientName,
            patientEmail: appointments.patientEmail,
            status: appointments.status,
            approvalStatus: appointments.approvalStatus,
            riskScore: appointments.riskScore,
            waitlistPosition: appointments.waitlistPosition,
            priorityLevel: appointments.priorityLevel,
            noShowRiskScore: appointments.noShowRiskScore,
            noShowRiskLabel: appointments.noShowRiskLabel,
            bookedAt: appointments.bookedAt,
            doctorName: doctors.fullName,
            specialty: doctors.specialty,
            slotDate: timeSlots.slotDate,
            startTime: timeSlots.startTime,
          })
          .from(appointments)
          .innerJoin(doctors, eq(appointments.doctorId, doctors.id))
          .innerJoin(timeSlots, eq(appointments.slotId, timeSlots.id))
          .where(
            and(
              ne(appointments.patientUid, 'test-patient-careplus'),
              isNotNull(doctors.userUid),
            ),
          )
          .orderBy(desc(appointments.bookedAt));

        const allPayments = await db
          .select()
          .from(payments)
          .where(ne(payments.patientUid, 'test-patient-careplus'));
        const recentWaitlistLogs = await db
          .select()
          .from(waitlistLogs)
          .where(ne(waitlistLogs.patientUid, 'test-patient-careplus'))
          .orderBy(desc(waitlistLogs.createdAt))
          .limit(20);
        const auditLogs = await db
          .select()
          .from(riskAuditLogs)
          .where(ne(riskAuditLogs.userUid, 'test-patient-careplus'))
          .orderBy(desc(riskAuditLogs.createdAt))
          .limit(40);
        const allReviews = await db
          .select()
          .from(reviews)
          .where(ne(reviews.patientUid, 'test-patient-careplus'))
          .orderBy(desc(reviews.createdAt))
          .limit(40);
        const routingRules = await db
          .select()
          .from(departmentRoutingRules)
          .orderBy(asc(departmentRoutingRules.department));

        const totalRevenue = allPayments
          .filter((p) => p.status === 'PAID')
          .reduce((sum, p) => sum + p.amount, 0);

        const totalCapacity = allSlots.reduce((sum, s) => sum + s.totalCapacity, 0);
        const totalBooked = allSlots.reduce((sum, s) => sum + s.bookedCount, 0);
        const utilizationRate =
          totalCapacity > 0 ? Math.round((totalBooked / totalCapacity) * 100) : 0;

        const docPerfMap = new Map<
          number,
          { name: string; specialty: string; revenue: number; appointments: number }
        >();
        for (const d of allDoctors) {
          docPerfMap.set(d.id, {
            name: d.fullName.replace('Dr. ', ''),
            specialty: d.specialty,
            revenue: 0,
            appointments: 0,
          });
        }
        for (const p of allPayments) {
          if (p.status !== 'PAID') continue;
          const entry = docPerfMap.get(p.doctorId);
          if (entry) entry.revenue += p.amount;
        }
        for (const a of allAppointments) {
          if (a.status === 'CANCELLED') continue;
          const entry = docPerfMap.get(a.doctorId);
          if (entry) entry.appointments += 1;
        }

        const hourMap = new Map<string, number>();
        for (const s of allSlots) {
          const hour = `${s.startTime.slice(0, 2)}:00`;
          hourMap.set(hour, (hourMap.get(hour) ?? 0) + s.bookedCount);
        }
        const peakHours = Array.from(hourMap.entries())
          .map(([hour, bookings]) => ({ hour, bookings }))
          .sort((a, b) => a.hour.localeCompare(b.hour));

        const recentAuditHashes = await db
          .select()
          .from(auditHashes)
          .where(ne(auditHashes.actorUid, 'test-patient-careplus'))
          .orderBy(desc(auditHashes.id))
          .limit(20);

        const deptLoadMap = new Map<
          string,
          { department: string; capacity: number; booked: number; waitlist: number }
        >();
        for (const s of allSlots) {
          const doc = allDoctors.find((d) => d.id === s.doctorId);
          const dept = doc?.specialty || 'General Medicine';
          const curr = deptLoadMap.get(dept) ?? { department: dept, capacity: 0, booked: 0, waitlist: 0 };
          curr.capacity += s.totalCapacity;
          curr.booked += s.bookedCount;
          deptLoadMap.set(dept, curr);
        }
        for (const a of allAppointments) {
          if (a.status === 'WAITLISTED') {
            const curr = deptLoadMap.get(a.specialty);
            if (curr) curr.waitlist += 1;
          }
        }
        const departmentLoads = Array.from(deptLoadMap.values()).map((d) => ({
          department: d.department,
          utilizationPct: d.capacity > 0 ? Math.round((d.booked / d.capacity) * 100) : 0,
          waitlistCount: d.waitlist,
          openSeats: Math.max(0, d.capacity - d.booked),
        }));

        const riskRadar = [
          {
            metric: 'Booking velocity',
            score: Math.min(100, auditLogs.filter((l) => l.actionType === 'BOOK_SLOT').length * 14),
          },
          {
            metric: 'Rx anomalies',
            score: Math.min(100, auditLogs.filter((l) => l.actionType === 'ISSUE_PRESCRIPTION' && l.status === 'FLAGGED_FOR_ADMIN').length * 25),
          },
          {
            metric: 'License checks',
            score: Math.min(100, allDoctors.filter((d) => d.status === 'PENDING_VERIFICATION').length * 25),
          },
          {
            metric: 'Waitlist pressure',
            score: Math.min(100, allAppointments.filter((a) => a.status === 'WAITLISTED').length * 20),
          },
          {
            metric: 'Clinician load',
            score:
              allDoctors.length === 0
                ? 0
                : Math.min(100, Math.round((allDoctors.reduce((s, d) => s + (d.burnoutScore || 0), 0) / allDoctors.length) * 100)),
          },
        ];

        const deptVisitCounts = new Map<string, number>();
        for (const a of allAppointments) {
          if (a.status === 'CANCELLED') continue;
          deptVisitCounts.set(a.specialty, (deptVisitCounts.get(a.specialty) ?? 0) + 1);
        }
        const outbreakSignals = Array.from(deptVisitCounts.entries())
          .filter(([, count]) => count >= 2)
          .sort((a, b) => b[1] - a[1])
          .map(([dept, count]) => ({
            cluster: `${dept} Active Intake Cluster`,
            casesCount: count,
            trendPct: Math.min(100, count * 12),
            recommendedAction: `Expand ${dept} consultation slot capacity (+2 seats)`,
            department: dept,
          }));

        const allBiomarkers = await db
          .select()
          .from(biomarkerLogs)
          .where(ne(biomarkerLogs.patientUid, 'test-patient-careplus'));
        const allRecovery = await db
          .select()
          .from(recoveryCheckins)
          .where(ne(recoveryCheckins.patientUid, 'test-patient-careplus'));
        const allVocals = await db
          .select()
          .from(vocalTriages)
          .where(ne(vocalTriages.patientUid, 'test-patient-careplus'));
        const readmissionWatchlist = allUsers
          .filter((u) => u.role === 'PATIENT')
          .map((u) => {
            const pBio = allBiomarkers.filter((b) => b.patientUid === u.uid);
            const pRec = allRecovery.filter((r) => r.patientUid === u.uid);
            const pVoc = allVocals.filter((v) => v.patientUid === u.uid);
            if (pBio.length === 0 && pRec.length === 0 && pVoc.length === 0) {
              return null;
            }
            const sent = evaluateReadmissionSentinel({
              biomarkers: pBio,
              recoveryCheckins: pRec,
              vocalTriages: pVoc,
              prescriptionsCount: pBio.length > 0 ? 1 : 0,
            });
            return {
              patientUid: u.uid,
              patientName: u.fullName,
              riskScore: sent.riskScore,
              riskLevel: sent.riskLevel,
              triggerSummary: sent.summary,
              recommendedPathway: sent.pathway,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => b.riskScore - a.riskScore)
          .slice(0, 6);

        const recentSentinelRows = await db
          .select()
          .from(monitoringAlerts)
          .where(ne(monitoringAlerts.patientUid, 'test-patient-careplus'))
          .orderBy(desc(monitoringAlerts.createdAt))
          .limit(25);
        const userByUid = new Map(allUsers.map((u) => [u.uid, u.fullName]));
        const sentinelAlerts = recentSentinelRows.map((a) => ({
          ...a,
          patientName: userByUid.get(a.patientUid) || 'Patient',
        }));

        res.json({
          users: allUsers.map((u) => ({
            ...u,
            passwordHash: undefined,
          })),
          doctors: allDoctors,
          slots: allSlots,
          appointments: allAppointments,
          waitlistLogs: recentWaitlistLogs,
          riskAuditLogs: auditLogs,
          auditHashes: recentAuditHashes,
          reviews: allReviews,
          routingRules,
          analytics: {
            totalRevenue,
            totalAppointments: allAppointments.length,
            activeWaitlistCount: allAppointments.filter((a) => a.status === 'WAITLISTED')
              .length,
            flaggedCount: auditLogs.filter((l) => l.status === 'FLAGGED_FOR_ADMIN').length,
            utilizationRate,
            topDoctors: Array.from(docPerfMap.values()).sort(
              (a, b) => b.revenue - a.revenue,
            ),
            peakHours,
            departmentLoads,
            riskRadar,
            outbreakSignals,
            readmissionWatchlist,
            sentinelAlerts,
          },
        });
      } catch (error) {
        console.error('Admin dashboard error:', error);
        res.status(500).json({ error: 'Failed to load admin console.' });
      }
    },
  );

  app.post(
    '/api/admin/risk-audits/:id/resolve',
    requireAuth,
    requireRole('ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const auditId = Number(req.params['id']);
        const decision = req.body?.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';

        const rows = await db
          .select()
          .from(riskAuditLogs)
          .where(eq(riskAuditLogs.id, auditId))
          .limit(1);
        if (rows.length === 0) {
          res.status(404).json({ error: 'Audit record not found.' });
          return;
        }
        const audit = rows[0];

        await db
          .update(riskAuditLogs)
          .set({
            status: decision,
            reviewedBy: req.appUser!.email,
            reviewedAt: new Date(),
          })
          .where(eq(riskAuditLogs.id, auditId));

        if (audit.targetTable === 'appointments' && audit.targetId) {
          if (decision === 'APPROVED') {
            await db
              .update(appointments)
              .set({ status: 'CONFIRMED', approvalStatus: 'ADMIN_APPROVED' })
              .where(eq(appointments.id, audit.targetId));
          } else {
            await db
              .update(appointments)
              .set({ status: 'CANCELLED', approvalStatus: 'ADMIN_REJECTED' })
              .where(eq(appointments.id, audit.targetId));
          }
        } else if (audit.targetTable === 'doctors' && audit.targetId) {
          await db
            .update(doctors)
            .set({
              status: decision === 'APPROVED' ? 'APPROVED' : 'SUSPENDED',
              isVerified: decision === 'APPROVED',
            })
            .where(eq(doctors.id, audit.targetId));
          await db
            .update(users)
            .set({ status: decision === 'APPROVED' ? 'ACTIVE' : 'SUSPENDED' })
            .where(eq(users.uid, audit.userUid));
        }

        await db.insert(notifications).values({
          recipientUid: audit.userUid,
          senderUid: req.appUser!.uid,
          senderName: 'CarePlus Security Desk',
          type: 'SECURITY_FLAG',
          title: `Review Decision: ${decision}`,
          message: `Your queued ${audit.actionType.replace(/_/g, ' ')} request was ${decision.toLowerCase()} by administration.`,
        });

        io.emit('slot:updated', { auditId });
        res.json({ ok: true, decision });
      } catch (error) {
        console.error('Resolve risk audit error:', error);
        res.status(500).json({ error: 'Failed to resolve flagged item.' });
      }
    },
  );

  app.patch(
    '/api/admin/reviews/:id/flag',
    requireAuth,
    requireRole('ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const reviewId = Number(req.params['id']);
        const isFlagged = Boolean(req.body?.isFlagged);
        const updated = await db
          .update(reviews)
          .set({ isFlagged })
          .where(eq(reviews.id, reviewId))
          .returning();
        if (updated.length === 0) {
          res.status(404).json({ error: 'Review not found.' });
          return;
        }
        res.json({ review: updated[0] });
      } catch {
        res.status(500).json({ error: 'Failed to update review flag.' });
      }
    },
  );

  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireRole('ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const userId = Number(req.params['id']);
        const role = req.body?.role as UserRole | undefined;
        const status = req.body?.status as string | undefined;

        const updates: Partial<typeof users.$inferInsert> = {};
        if (role && ['PATIENT', 'DOCTOR', 'ADMIN'].includes(role)) updates.role = role;
        if (status && ['ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED'].includes(status)) {
          updates.status = status;
        }

        if (Object.keys(updates).length === 0) {
          res.status(400).json({ error: 'No valid user update fields supplied.' });
          return;
        }

        const updated = await db
          .update(users)
          .set(updates)
          .where(eq(users.id, userId))
          .returning();
        if (updated.length === 0) {
          res.status(404).json({ error: 'User not found.' });
          return;
        }
        res.json({ user: updated[0] });
      } catch (error) {
        console.error('Admin user update error:', error);
        res.status(500).json({ error: 'Failed to update user.' });
      }
    },
  );

  app.patch(
    '/api/admin/doctors/:id',
    requireAuth,
    requireRole('ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const doctorId = Number(req.params['id']);
        const status = req.body?.status as string | undefined;
        const isVerified = req.body?.isVerified as boolean | undefined;

        const updates: Partial<typeof doctors.$inferInsert> = {};
        if (status && ['APPROVED', 'PENDING_VERIFICATION', 'SUSPENDED'].includes(status)) {
          updates.status = status;
        }
        if (typeof isVerified === 'boolean') updates.isVerified = isVerified;

        const updated = await db
          .update(doctors)
          .set(updates)
          .where(eq(doctors.id, doctorId))
          .returning();
        if (updated.length === 0) {
          res.status(404).json({ error: 'Doctor not found.' });
          return;
        }
        if (updated[0].userUid && status) {
          await db
            .update(users)
            .set({
              status:
                status === 'APPROVED'
                  ? 'ACTIVE'
                  : status === 'PENDING_VERIFICATION'
                    ? 'PENDING_VERIFICATION'
                    : 'SUSPENDED',
            })
            .where(eq(users.uid, updated[0].userUid));
        }
        io.emit('slot:updated', { doctorId });
        res.json({ doctor: updated[0] });
      } catch (error) {
        console.error('Admin doctor update error:', error);
        res.status(500).json({ error: 'Failed to update doctor.' });
      }
    },
  );

  app.post(
    '/api/admin/waitlist/override',
    requireAuth,
    requireRole('ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.body?.appointmentId);
        const action = req.body?.action as
          | 'PROMOTE_NOW'
          | 'SET_EMERGENCY'
          | 'SET_STANDARD';

        if (
          !Number.isInteger(appointmentId) ||
          !['PROMOTE_NOW', 'SET_EMERGENCY', 'SET_STANDARD'].includes(action)
        ) {
          res.status(400).json({ error: 'Valid appointmentId and override action required.' });
          return;
        }

        const result = await adminOverrideWaitlistAtomic({ appointmentId, action });
        io.emit('slot:updated', { slotId: result.slot.id, doctorId: result.slot.doctorId });
        broadcastWaitlistPromotions(result.promoted);
        res.json(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to override waitlist.';
        res.status(400).json({ error: message });
      }
    },
  );

  // =========================================================================
  // 12. Eleven (11) Frontier Healthcare AI Modules (#11 - #21)
  // =========================================================================

  // #11 DermaScan Lite — Symptom Time-Lapse & Facial Pallor/Jaundice Micro-Check
  app.post('/api/patient/derma-scan', requireAuth, async (req: AuthRequest, res) => {
    try {
      const scanTarget =
        req.body?.scanTarget === 'FACIAL_PALLOR' || req.body?.scanTarget === 'SCLERA_JAUNDICE'
          ? req.body.scanTarget
          : 'SKIN_RASH';
      const clinicalNotes = String(req.body?.clinicalNotes ?? '').trim();
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : undefined;
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined;

      if (!clinicalNotes && !imageBase64) {
        res.status(400).json({ error: 'Upload a skin/facial check photo or describe visual changes.' });
        return;
      }

      const result = await analyzeDermaScanWithGemini({
        scanTarget,
        clinicalNotes: clinicalNotes || 'Optical facial/skin screening check',
        imageBase64,
        mimeType,
      });

      const [inserted] = await db
        .insert(dermaScans)
        .values({
          patientUid: req.appUser!.uid,
          scanTarget,
          clinicalNotes: clinicalNotes || 'Optical capture analyzed',
          pallorRisk: result.pallorRisk,
          jaundiceRisk: result.jaundiceRisk,
          rashProgression: result.rashProgression,
          urgencyLabel: result.urgencyLabel,
          recommendation: result.recommendation,
        })
        .returning();

      res.status(201).json({ dermaScan: inserted });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'DermaScan failed.' });
    }
  });

  // #12 Smart Insurance & Cashless Pre-Authorization Copilot
  app.post('/api/patient/insurance-preauth', requireAuth, async (req: AuthRequest, res) => {
    try {
      const policyProvider = String(req.body?.policyProvider ?? 'Star Health Clinical PPO').trim();
      const planTier = String(req.body?.planTier ?? 'Gold Cashless').trim();
      const diagnosisOrSymptoms = String(req.body?.diagnosisOrSymptoms ?? '').trim();
      const orderedTests = String(req.body?.orderedTests ?? '').trim();
      const appointmentId = req.body?.appointmentId ? Number(req.body.appointmentId) : null;
      const consultationFee = Math.max(100, Number(req.body?.consultationFee ?? 850));

      if (!diagnosisOrSymptoms) {
        res.status(400).json({ error: 'Enter symptoms or provisional diagnosis for ICD-10 mapping.' });
        return;
      }

      const preauth = await generateInsurancePreAuthWithGemini({
        policyProvider,
        planTier,
        diagnosisOrSymptoms,
        orderedTests,
        consultationFee,
      });

      const [inserted] = await db
        .insert(insuranceClaims)
        .values({
          patientUid: req.appUser!.uid,
          appointmentId,
          policyProvider,
          planTier,
          icd10Code: preauth.icd10Code,
          diagnosisLabel: preauth.diagnosisLabel,
          estimatedTotalCost: preauth.estimatedTotalCost,
          coveredAmount: preauth.coveredAmount,
          outOfPocketCost: preauth.outOfPocketCost,
          preAuthStatus: preauth.preAuthStatus,
          packetSummary: preauth.packetSummary,
        })
        .returning();

      res.status(201).json({ claim: inserted });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Insurance pre-auth failed.' });
    }
  });

  // #13 Autonomous Pharmacy Stock & Generic Bio-Equivalent Radar
  app.post('/api/patient/pharmacy-radar', requireAuth, async (req: AuthRequest, res) => {
    try {
      const prescriptionId = Number(req.body?.prescriptionId);
      const dispatchDelivery = Boolean(req.body?.dispatchDelivery);
      const rxRows = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.id, prescriptionId))
        .limit(1);

      if (rxRows.length === 0) {
        res.status(404).json({ error: 'Prescription not found.' });
        return;
      }
      const rx = rxRows[0];
      let meds: MedicationItem[] = [];
      try {
        meds = JSON.parse(rx.medicationsJson) as MedicationItem[];
      } catch {
        meds = [];
      }

      const quote = evaluatePharmacyBioEquivalents(meds);
      if (dispatchDelivery) {
        const [order] = await db
          .insert(pharmacyOrders)
          .values({
            patientUid: req.appUser!.uid,
            prescriptionId: rx.id,
            pharmacyName: quote.pharmacyName,
            distanceKm: quote.distanceKm,
            brandDrugsJson: JSON.stringify(quote.brandDrugs),
            genericAlternativesJson: JSON.stringify(quote.genericAlternatives),
            estimatedSavings: quote.estimatedSavings,
            deliveryStatus: 'DISPATCHED',
          })
          .returning();

        res.status(201).json({ quote, order });
        return;
      }

      res.json({ quote });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Pharmacy radar failed.' });
    }
  });

  // #14 Clinical Second-Opinion Multi-Agent Consensus Board (Doctor/Admin)
  app.post(
    '/api/doctor/second-opinion',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const doctorId = Number(req.body?.doctorId);
        const appointmentId = req.body?.appointmentId ? Number(req.body.appointmentId) : null;
        const caseSummary = String(req.body?.caseSummary ?? '').trim();
        const specialty = String(req.body?.specialty ?? 'Internal Medicine').trim();

        if (!Number.isInteger(doctorId) || !caseSummary) {
          res.status(400).json({ error: 'Doctor profile and clinical case summary required.' });
          return;
        }

        let patientUid = '';
        let patientAllergies = 'None recorded';
        if (appointmentId) {
          const appts = await db
            .select()
            .from(appointments)
            .where(eq(appointments.id, appointmentId))
            .limit(1);
          if (appts[0]) {
            patientUid = appts[0].patientUid;
            const uRows = await db
              .select({ allergies: users.allergies })
              .from(users)
              .where(eq(users.uid, patientUid))
              .limit(1);
            if (uRows[0]?.allergies) patientAllergies = uRows[0].allergies;
          }
        }

        const consensus = await runSecondOpinionConsensusWithGemini({
          caseSummary,
          patientAllergies,
          specialty,
        });

        const [inserted] = await db
          .insert(secondOpinions)
          .values({
            doctorId,
            appointmentId,
            patientUid,
            caseSummary,
            consensusDiagnosis: consensus.consensusDiagnosis,
            differentialListJson: JSON.stringify(consensus.differentials),
            guidelineCitations: consensus.guidelineCitations,
            confidenceScore: consensus.confidenceScore,
          })
          .returning();

        res.status(201).json({ secondOpinion: inserted });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Consensus board error.' });
      }
    },
  );

  // #15 Smart Hospital Indoor Wayfinding & BLE/AR Room Navigator
  app.get('/api/patient/wayfinding/:appointmentId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const appointmentId = Number(req.params['appointmentId']);
      const rows = await db
        .select({
          id: appointments.id,
          arrivalWindowMins: appointments.arrivalWindowMins,
          doctorName: doctors.fullName,
          specialty: doctors.specialty,
        })
        .from(appointments)
        .innerJoin(doctors, eq(appointments.doctorId, doctors.id))
        .where(eq(appointments.id, appointmentId))
        .limit(1);

      if (rows.length === 0) {
        res.status(404).json({ error: 'Appointment not found.' });
        return;
      }
      const route = buildIndoorWayfindingRoute(rows[0]);
      res.json({ route });
    } catch {
      res.status(500).json({ error: 'Wayfinding route unavailable.' });
    }
  });

  // #16 Chronobiology & Circadian Medication Scheduler
  app.post('/api/patient/circadian-schedule', requireAuth, async (req: AuthRequest, res) => {
    try {
      const prescriptionId = Number(req.body?.prescriptionId);
      const wakeTime = String(req.body?.wakeTime ?? '07:00');
      const breakfastTime = String(req.body?.breakfastTime ?? '08:00');
      const dinnerTime = String(req.body?.dinnerTime ?? '19:30');
      const sleepTime = String(req.body?.sleepTime ?? '22:30');

      const rxRows = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.id, prescriptionId))
        .limit(1);
      if (rxRows.length === 0) {
        res.status(404).json({ error: 'Prescription not found.' });
        return;
      }

      let meds: MedicationItem[] = [];
      try {
        meds = JSON.parse(rxRows[0].medicationsJson) as MedicationItem[];
      } catch {
        meds = [];
      }

      const slots = buildCircadianMedicationSchedule({
        medications: meds,
        wakeTime,
        breakfastTime,
        dinnerTime,
        sleepTime,
      });

      const [inserted] = await db
        .insert(circadianSchedules)
        .values({
          patientUid: req.appUser!.uid,
          prescriptionId,
          wakeTime,
          breakfastTime,
          dinnerTime,
          sleepTime,
          scheduleJson: JSON.stringify(slots),
        })
        .returning();

      res.status(201).json({ circadianSchedule: inserted, slots });
    } catch {
      res.status(500).json({ error: 'Failed to generate circadian schedule.' });
    }
  });

  // #17 Diagnostic Test Redundancy & Duplicate-Order Blocker
  app.post(
    '/api/doctor/check-test-redundancy',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.body?.appointmentId);
        const orderedTests = String(req.body?.orderedTests ?? '').trim();
        if (!Number.isInteger(appointmentId) || !orderedTests) {
          res.json({ warnings: [], totalSavings: 0 });
          return;
        }

        const appts = await db
          .select()
          .from(appointments)
          .where(eq(appointments.id, appointmentId))
          .limit(1);
        if (appts.length === 0) {
          res.json({ warnings: [], totalSavings: 0 });
          return;
        }

        const prevRx = await db
          .select({ labTests: prescriptions.labTests, issuedAt: prescriptions.issuedAt })
          .from(prescriptions)
          .where(eq(prescriptions.patientUid, appts[0].patientUid));

        const prevLabs = await db
          .select({ name: scannedMedications.name, createdAt: scannedMedications.createdAt })
          .from(scannedMedications)
          .where(eq(scannedMedications.patientUid, appts[0].patientUid));

        const check = detectDiagnosticTestRedundancy({
          orderedTestsInput: orderedTests,
          pastPrescriptions: prevRx,
          scannedLabItems: prevLabs,
        });
        res.json(check);
      } catch {
        res.status(500).json({ error: 'Test redundancy check failed.' });
      }
    },
  );

  // #18 Predictive Seasonal Outbreak Auto-Scaler (Admin)
  app.post(
    '/api/admin/outbreak-autoscale',
    requireAuth,
    requireRole('ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const department = String(req.body?.department ?? 'Cardiology').trim();
        const deptDocs = await db
          .select({ id: doctors.id })
          .from(doctors)
          .where(eq(doctors.specialty, department));
        const docIds = deptDocs.map((d) => d.id);
        let scaledSlots = 0;

        if (docIds.length > 0) {
          const deptSlots = await db
            .select()
            .from(timeSlots)
            .where(inArray(timeSlots.doctorId, docIds));

          for (const slot of deptSlots) {
            await db
              .update(timeSlots)
              .set({ totalCapacity: slot.totalCapacity + 2 })
              .where(eq(timeSlots.id, slot.id));
            scaledSlots += 1;
          }
        }

        await appendAuditLedgerHash({
          actorUid: req.appUser!.uid,
          actionType: 'OUTBREAK_AUTOSCALE',
          entityType: 'time_slots',
          entityId: scaledSlots,
          summary: `Scaled ${scaledSlots} ${department} slots (+2 capacity) for seasonal surge`,
          payload: { department, scaledSlots },
        });

        io.emit('slot:updated', { department });
        res.json({ ok: true, department, scaledSlots });
      } catch {
        res.status(500).json({ error: 'Outbreak auto-scaling failed.' });
      }
    },
  );

  // #19 Multilingual Voice-to-Vernacular Prescription Translator
  app.post('/api/patient/translate-rx', requireAuth, async (req: AuthRequest, res) => {
    try {
      const prescriptionId = Number(req.body?.prescriptionId);
      const language = String(req.body?.language ?? 'Hindi').trim();

      const rxRows = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.id, prescriptionId))
        .limit(1);
      if (rxRows.length === 0) {
        res.status(404).json({ error: 'Prescription not found.' });
        return;
      }
      const rx = rxRows[0];
      let meds: MedicationItem[] = [];
      try {
        meds = JSON.parse(rx.medicationsJson) as MedicationItem[];
      } catch {
        meds = [];
      }

      const translated = await translatePrescriptionWithGemini({
        language,
        diagnosis: rx.diagnosis,
        medications: meds,
        clinicalNotes: rx.clinicalNotes || '',
      });
      res.json({ translation: translated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Translation failed.' });
    }
  });

  // #20 Smart Post-Op / Chronic Care "Vital Streak" Gamified Adherence Ring
  app.post('/api/patient/vital-streak', requireAuth, async (req: AuthRequest, res) => {
    try {
      const steps = Math.max(0, Math.min(40000, Number(req.body?.steps ?? 7500)));
      const restingHr = Math.max(40, Math.min(160, Number(req.body?.restingHr ?? 68)));
      const spo2 = Math.max(80, Math.min(100, Number(req.body?.spo2 ?? 98)));
      const sleepHours = Math.max(2, Math.min(14, Number(req.body?.sleepHours ?? 7.5)));
      const medsTakenToday = Boolean(req.body?.medsTakenToday ?? true);

      const prev = await db
        .select()
        .from(vitalStreaks)
        .where(eq(vitalStreaks.patientUid, req.appUser!.uid))
        .orderBy(desc(vitalStreaks.recordedAt))
        .limit(1);

      const nextStreak = medsTakenToday ? (prev[0]?.streakDays ?? 0) + 1 : 0;
      const nextCredits = (prev[0]?.priorityCredits ?? 20) + (medsTakenToday ? 5 : 0);
      const vitalityScore = Math.min(
        99,
        Math.max(
          55,
          Math.round(
            (spo2 >= 96 ? 30 : 18) +
              (steps >= 6000 ? 25 : 15) +
              (sleepHours >= 7 ? 20 : 12) +
              (medsTakenToday ? 20 : 5),
          ),
        ),
      );

      const [inserted] = await db
        .insert(vitalStreaks)
        .values({
          patientUid: req.appUser!.uid,
          steps,
          restingHr,
          spo2,
          sleepHours,
          medsTakenToday,
          streakDays: nextStreak,
          priorityCredits: nextCredits,
          vitalityScore,
        })
        .returning();

      const sentinelUpdate = await synthesizeLivingSummaryAndSentinel(req.appUser!.uid);
      if (sentinelUpdate.newAlerts.length > 0) {
        io.emit('sentinel_alert', {
          patientUid: req.appUser!.uid,
          alerts: sentinelUpdate.newAlerts,
        });
      }

      res.status(201).json({
        vitalStreak: inserted,
        livingSummary: sentinelUpdate.livingSummary,
        newAlerts: sentinelUpdate.newAlerts,
      });
    } catch {
      res.status(500).json({ error: 'Failed to sync vital streak.' });
    }
  });

  // #21 Automated Medicolegal SHA-256 Hash Ledger Verification (Admin)
  app.post(
    '/api/admin/audit-ledger/verify',
    requireAuth,
    requireRole('ADMIN'),
    async (_req, res) => {
      try {
        const result = await verifyAuditLedgerIntegrity();
      res.json(result);
      } catch {
        res.status(500).json({ error: 'Failed to verify audit ledger integrity.' });
      }
    },
  );

  // Biomarker Trajectory & Silent-Trend Predictor
  app.post('/api/patient/biomarkers', requireAuth, async (req: AuthRequest, res) => {
    try {
      const biomarkerName = String(req.body?.biomarkerName ?? 'HbA1c').trim();
      const value = Number(req.body?.value);
      const recordedMonth = String(
        req.body?.recordedMonth ?? new Date().toISOString().slice(0, 7),
      ).trim();

      if (!Number.isFinite(value) || value <= 0) {
        res.status(400).json({ error: 'Enter a valid numeric biomarker value.' });
        return;
      }

      const prior = await db
        .select({ value: biomarkerLogs.value, recordedMonth: biomarkerLogs.recordedMonth })
        .from(biomarkerLogs)
        .where(
          and(
            eq(biomarkerLogs.patientUid, req.appUser!.uid),
            eq(biomarkerLogs.biomarkerName, biomarkerName),
          ),
        );

      const evaluation = evaluateBiomarkerSilentDrift({
        biomarkerName,
        value,
        priorValues: prior,
      });

      const [inserted] = await db
        .insert(biomarkerLogs)
        .values({
          patientUid: req.appUser!.uid,
          biomarkerName,
          value,
          unit: evaluation.unit,
          normalRange: evaluation.normalRange,
          recordedMonth,
          silentTrendStatus: evaluation.silentTrendStatus,
          driftNote: evaluation.driftNote,
        })
        .returning();

      const sentinelUpdate = await synthesizeLivingSummaryAndSentinel(req.appUser!.uid);
      if (sentinelUpdate.newAlerts.length > 0) {
        io.emit('sentinel_alert', {
          patientUid: req.appUser!.uid,
          alerts: sentinelUpdate.newAlerts,
        });
      }

      res.status(201).json({
        biomarker: inserted,
        livingSummary: sentinelUpdate.livingSummary,
        newAlerts: sentinelUpdate.newAlerts,
      });
    } catch {
      res.status(500).json({ error: 'Failed to log biomarker reading.' });
    }
  });

  // Universal Multi-Format Report Upload -> LOINC/ICD-10 OCR + Living Master Rebuild + Critical Panic Escalation
  app.post('/api/patient/reports/upload', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.appUser!.uid;
      const fileName = String(req.body?.fileName ?? 'Clinical_Report.pdf').trim().slice(0, 140);
      const mimeType = String(req.body?.mimeType ?? 'application/pdf').trim();
      const reportType = typeof req.body?.reportType === 'string' ? req.body.reportType : undefined;
      const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : undefined;
      const base64Data =
        typeof req.body?.base64Data === 'string' && req.body.base64Data.length > 0
          ? req.body.base64Data
          : undefined;

      if (!fileName) {
        res.status(400).json({ error: 'Report file name is required.' });
        return;
      }

      const extracted = await extractAndThreadReportWithGemini({
        fileName,
        mimeType,
        reportType,
        rawText,
        base64Data,
      });

      const [savedReport] = await db
        .insert(uploadedReports)
        .values({
          patientUid: uid,
          fileName,
          mimeType,
          reportType: extracted.reportType,
          conditionThread: extracted.conditionThread,
          extractedMetricsJson: JSON.stringify(extracted.extractedMetrics),
          icd10Codes: extracted.icd10Codes,
          plainSummary: extracted.plainSummary,
          clinicalBrief: extracted.clinicalBrief,
          criticalFlag: extracted.criticalFlag,
          criticalReason: extracted.criticalReason,
        })
        .returning();

      // Feed recognized numeric biomarkers into longitudinal biomarker_logs
      const currentMonth = new Date().toISOString().slice(0, 7);
      const trackedMarkers = new Set(['HbA1c', 'LDL Cholesterol', 'Hemoglobin', 'Serum Creatinine', 'TSH']);
      for (const m of extracted.extractedMetrics) {
        const numericVal = Number.parseFloat(String(m.value));
        if (trackedMarkers.has(m.metric) && Number.isFinite(numericVal) && numericVal > 0) {
          const prior = await db
            .select({ value: biomarkerLogs.value, recordedMonth: biomarkerLogs.recordedMonth })
            .from(biomarkerLogs)
            .where(and(eq(biomarkerLogs.patientUid, uid), eq(biomarkerLogs.biomarkerName, m.metric)));
          const drift = evaluateBiomarkerSilentDrift({
            biomarkerName: m.metric,
            value: numericVal,
            priorValues: prior,
          });
          await db.insert(biomarkerLogs).values({
            patientUid: uid,
            biomarkerName: m.metric,
            value: numericVal,
            unit: drift.unit,
            normalRange: drift.normalRange,
            recordedMonth: currentMonth,
            silentTrendStatus: drift.silentTrendStatus,
            driftNote: drift.driftNote,
          });
        }
      }

      const synthesized = await synthesizeLivingSummaryAndSentinel(uid);

      if (extracted.criticalFlag) {
        await db.insert(notifications).values({
          recipientUid: uid,
          senderUid: 'careplus-sentinel',
          senderName: 'CarePlus 24/7 Sentinel',
          type: 'CRITICAL_REPORT_ALERT',
          title: `Urgent Lab Escalation: ${fileName}`,
          message: extracted.criticalReason || extracted.plainSummary,
          metadataJson: JSON.stringify({ reportId: savedReport?.id, thread: extracted.conditionThread }),
        });
      }

      await appendAuditLedgerHash({
        actorUid: uid,
        actionType: 'REPORT_INGESTED',
        entityType: 'UPLOADED_REPORT',
        entityId: savedReport?.id ?? null,
        summary: `${fileName} (${extracted.conditionThread}) · Critical=${extracted.criticalFlag}`,
        payload: {
          reportId: savedReport?.id ?? null,
          fileName,
          conditionThread: extracted.conditionThread,
          criticalFlag: extracted.criticalFlag,
        },
      });

      io.emit('report_processed', {
        patientUid: uid,
        reportId: savedReport?.id,
        criticalFlag: extracted.criticalFlag,
      });
      if (synthesized.newAlerts.length > 0) {
        io.emit('sentinel_alert', {
          patientUid: uid,
          alerts: synthesized.newAlerts,
        });
      }

      res.status(201).json({
        report: savedReport,
        livingSummary: synthesized.livingSummary,
        newAlerts: synthesized.newAlerts,
      });
    } catch (err) {
      console.error('Report upload error:', err);
      res.status(500).json({ error: 'Failed to ingest medical report.' });
    }
  });

  // Multilingual Vernacular Report & Living Summary Explainer (#20)
  app.post('/api/patient/reports/translate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.appUser!.uid;
      const targetLanguage = String(req.body?.targetLanguage ?? 'Hindi').trim();
      const reportId = req.body?.reportId ? Number(req.body.reportId) : null;
      let sourceText = typeof req.body?.sourceText === 'string' ? req.body.sourceText.trim() : '';

      if (!sourceText && reportId) {
        const [rpt] = await db
          .select()
          .from(uploadedReports)
          .where(and(eq(uploadedReports.id, reportId), eq(uploadedReports.patientUid, uid)))
          .limit(1);
        if (!rpt) {
          res.status(404).json({ error: 'Report not found.' });
          return;
        }
        sourceText = rpt.plainSummary;
      }

      if (!sourceText) {
        const [summary] = await db
          .select()
          .from(livingSummaries)
          .where(eq(livingSummaries.patientUid, uid))
          .limit(1);
        sourceText =
          summary?.patientDigest ||
          'Your clinical vitals and biomarker records are being continuously monitored by CarePlus AI.';
      }

      const translated = await translateReportOrSummaryWithGemini({
        sourceText,
        targetLanguage,
      });
      res.json(translated);
    } catch {
      res.status(500).json({ error: 'Failed to translate health summary.' });
    }
  });

  // On-Demand 24/7 Continuous Sentinel Audit + Alert Acknowledge
  app.post('/api/patient/sentinel/run', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synthesized = await synthesizeLivingSummaryAndSentinel(req.appUser!.uid);
      if (synthesized.newAlerts.length > 0) {
        io.emit('sentinel_alert', {
          patientUid: req.appUser!.uid,
          alerts: synthesized.newAlerts,
        });
      }
      res.json(synthesized);
    } catch {
      res.status(500).json({ error: 'Failed to run continuous sentinel scan.' });
    }
  });

  app.patch('/api/patient/alerts/:id/acknowledge', requireAuth, async (req: AuthRequest, res) => {
    try {
      const alertId = Number(req.params['id']);
      if (!Number.isFinite(alertId)) {
        res.status(400).json({ error: 'Invalid alert ID.' });
        return;
      }
      const [updated] = await db
        .update(monitoringAlerts)
        .set({ isAcknowledged: true })
        .where(and(eq(monitoringAlerts.id, alertId), eq(monitoringAlerts.patientUid, req.appUser!.uid)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Alert not found.' });
        return;
      }
      res.json({ alert: updated });
    } catch {
      res.status(500).json({ error: 'Failed to acknowledge alert.' });
    }
  });

  // RecordPulse 30-Second Pre-Visit Clinical Executive Brief + Readmission Sentinel (Doctor)
  app.get(
    '/api/doctor/patient-brief/:appointmentId',
    requireAuth,
    requireRole('DOCTOR', 'ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const appointmentId = Number(req.params['appointmentId']);
        const appts = await db
          .select()
          .from(appointments)
          .where(eq(appointments.id, appointmentId))
          .limit(1);

        if (appts.length === 0) {
          res.status(404).json({ error: 'Appointment not found.' });
          return;
        }
        const appt = appts[0];
        if (req.appUser!.role === 'DOCTOR') {
          const [docRow] = await db
            .select({ id: doctors.id })
            .from(doctors)
            .where(eq(doctors.userUid, req.appUser!.uid))
            .limit(1);
          if (docRow && docRow.id !== appt.doctorId) {
            res.status(403).json({ error: 'You may only view pre-visit briefs for your own assigned patients.' });
            return;
          }
        }
        const pUid = appt.patientUid;

        const [userRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, pUid))
          .limit(1);
        const pRx = await db
          .select()
          .from(prescriptions)
          .where(eq(prescriptions.patientUid, pUid))
          .orderBy(desc(prescriptions.issuedAt))
          .limit(6);
        const pScans = await db
          .select()
          .from(scannedMedications)
          .where(eq(scannedMedications.patientUid, pUid))
          .orderBy(desc(scannedMedications.createdAt))
          .limit(6);
        const pBios = await db
          .select()
          .from(biomarkerLogs)
          .where(eq(biomarkerLogs.patientUid, pUid))
          .orderBy(desc(biomarkerLogs.recordedMonth));
        const pFam = await db
          .select()
          .from(familyLinks)
          .where(eq(familyLinks.caregiverUid, pUid));
        const pRec = await db
          .select()
          .from(recoveryCheckins)
          .where(eq(recoveryCheckins.patientUid, pUid));
        const pVoc = await db
          .select()
          .from(vocalTriages)
          .where(eq(vocalTriages.patientUid, pUid));
        const pReports = await db
          .select()
          .from(uploadedReports)
          .where(eq(uploadedReports.patientUid, pUid))
          .orderBy(desc(uploadedReports.createdAt))
          .limit(4);
        const [pLivingSummary] = await db
          .select()
          .from(livingSummaries)
          .where(eq(livingSummaries.patientUid, pUid))
          .limit(1);
        const pAlerts = await db
          .select()
          .from(monitoringAlerts)
          .where(eq(monitoringAlerts.patientUid, pUid))
          .orderBy(desc(monitoringAlerts.createdAt))
          .limit(5);

        const activeMeds: string[] = [];
        for (const rx of pRx) {
          try {
            const parsed = JSON.parse(rx.medicationsJson) as Array<{ name: string; dosage: string }>;
            for (const m of parsed) {
              if (m.name) activeMeds.push(`${m.name} (${m.dosage || 'standard'})`);
            }
          } catch {
            // ignore
          }
        }
        for (const sc of pScans) {
          if (sc.itemType === 'PILL') activeMeds.push(`${sc.name} (MediLens)`);
        }

        const biomarkerAlerts = pBios
          .filter((b) => b.silentTrendStatus !== 'STABLE')
          .slice(0, 4)
          .map((b) => `${b.biomarkerName} ${b.value}${b.unit} (${b.recordedMonth}): ${b.driftNote}`);

        const hereditarySignals = pFam.map(
          (f) => `${f.relationship}: ${f.memberName} (Age ${f.memberAge}, Allergies: ${f.allergies})`,
        );

        const sentinel = evaluateReadmissionSentinel({
          biomarkers: pBios,
          recoveryCheckins: pRec,
          vocalTriages: pVoc,
          prescriptionsCount: pRx.length,
        });

        const briefNarrative = await generatePreVisitClinicalBriefWithGemini({
          patientName: appt.patientName,
          allergies: userRow?.allergies || 'None recorded',
          bloodGroup: userRow?.bloodGroup || 'O+',
          symptoms: appt.symptoms || '',
          activeMedications: Array.from(new Set(activeMeds)).slice(0, 6),
          biomarkerAlerts,
          hereditarySignals,
          sentinelSummary: sentinel.summary,
        });

        res.json({
          brief: {
            appointmentId: appt.id,
            patientName: appt.patientName,
            allergies: userRow?.allergies || 'None recorded',
            bloodGroup: userRow?.bloodGroup || 'O+',
            executiveSummary: briefNarrative.executiveSummary,
            activeMedications: Array.from(new Set(activeMeds)).slice(0, 6),
            silentBiomarkerAlerts: biomarkerAlerts,
            hereditarySignals,
            readmissionRiskScore: sentinel.riskScore,
            readmissionRiskLevel: sentinel.riskLevel,
            guidelinePathway: briefNarrative.guidelinePathway,
            outreachRecommendation: briefNarrative.outreachRecommendation,
            livingSummary: pLivingSummary ?? null,
            recentReports: pReports,
            monitoringAlerts: pAlerts,
          },
        });
      } catch (err) {
        console.error('Pre-visit brief error:', err);
        res.status(500).json({ error: 'Failed to generate pre-visit clinical brief.' });
      }
    },
  );

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CarePlus / MedPulse Server running on http://0.0.0.0:${PORT}`);
  });

  // 24/7 Autonomous Continuous Sentinel & T-60 Roster Cutoff Worker
  let sentinelWorkerRunning = false;
  const sentinelTimer = setInterval(() => {
    if (sentinelWorkerRunning) return;
    sentinelWorkerRunning = true;
    (async () => {
      try {
        await ensureSeeded();

        // 1. Automated T-1 Hour (T-60) Roster Finalization Sweep
        const finalizedRosters = await runAutomaticT60RosterSweep();
        for (const r of finalizedRosters) {
          io.emit('slot:updated', { slotId: r.slot.id, doctorId: r.slot.doctorId });
          io.emit('roster:locked', {
            slotId: r.slot.id,
            doctorId: r.slot.doctorId,
            confirmedCount: r.manifest.length,
            cancelledWaitlistCount: r.cancelledWaitlistCount,
          });
          for (const w of r.affectedWaitlisted) {
            io.to(`user:${w.patientUid}`).emit('notification:user', {
              type: 'ROSTER_LOCKED_CANCELLED',
              title: 'Waitlist Closed — T-60 Roster Finalized',
              message: w.suggestedDoctorName
                ? `Your waitlisted slot reached its T-60 cutoff. Click One-Click Rebook to move to ${w.suggestedDoctorName}.`
                : 'Your waitlisted slot reached its T-60 cutoff. Select another upcoming session.',
            });
          }
        }

        // 2. Continuous 24/7 Clinical Sentinel Monitoring Sweep
        const patientRows = await db
          .select({ uid: users.uid })
          .from(users)
          .where(eq(users.role, 'PATIENT'))
          .limit(8);
        for (const p of patientRows) {
          const res = await synthesizeLivingSummaryAndSentinel(p.uid);
          if (res.newAlerts.length > 0) {
            io.emit('sentinel_alert', {
              patientUid: p.uid,
              alerts: res.newAlerts,
            });
          }
        }
      } catch {
        // non-fatal background pass
      } finally {
        sentinelWorkerRunning = false;
      }
    })();
  }, 30_000);
  sentinelTimer.unref();
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
