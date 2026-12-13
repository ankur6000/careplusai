import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointments,
  doctors,
  livingSummaries,
  notifications,
  payments,
  timeSlots,
  users,
  waitlistLogs,
} from '../db/schema.ts';
import type { RosterManifestEntry } from '../types.ts';
import { estimateQueueDelayMins, predictNoShowRisk } from './mlEngine.ts';
import { assessBookingRisk, recordRiskAudit } from './riskEngine.ts';

const slotMutexes = new Map<number, Promise<void>>();

async function withSlotLock<T>(slotId: number, fn: () => Promise<T>): Promise<T> {
  const prev = slotMutexes.get(slotId) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  slotMutexes.set(slotId, next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (slotMutexes.get(slotId) === next) {
      slotMutexes.delete(slotId);
    }
  }
}

export interface PromotedEvent {
  slotId: number;
  appointmentId: number;
  patientUid: string;
  patientName: string;
  doctorId: number;
  fromPosition: number;
  triggerEvent: string;
  message: string;
}

export interface BookingOutcome {
  appointment: typeof appointments.$inferSelect;
  slot: typeof timeSlots.$inferSelect;
  promoted: PromotedEvent[];
  quarantined?: boolean;
  riskReasons?: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function promoteWaitlistInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  slotId: number,
  triggerEvent: 'CANCEL_APPOINTMENT' | 'INCREASE_CAPACITY' | 'ADMIN_OVERRIDE',
): Promise<{ slot: typeof timeSlots.$inferSelect; promoted: PromotedEvent[] }> {
  const slotRows = await tx.select().from(timeSlots).where(eq(timeSlots.id, slotId));
  if (slotRows.length === 0) throw new Error('Time slot not found.');

  let slot = slotRows[0] as typeof timeSlots.$inferSelect;
  const docRows = await tx.select().from(doctors).where(eq(doctors.id, slot.doctorId));
  const doctor = docRows[0];

  const waiting = (await tx
    .select()
    .from(appointments)
    .where(and(eq(appointments.slotId, slotId), eq(appointments.status, 'WAITLISTED')))
    .orderBy(
      sql`CASE WHEN ${appointments.priorityLevel} = 'EMERGENCY' THEN 0 ELSE 1 END ASC`,
      asc(appointments.waitlistPosition),
      asc(appointments.bookedAt),
    )) as Array<typeof appointments.$inferSelect>;

  const promoted: PromotedEvent[] = [];
  let availableSeats = slot.totalCapacity - slot.bookedCount;
  let currentBooked = slot.bookedCount;
  const remainingQueue: Array<typeof appointments.$inferSelect> = [];

  for (const candidate of waiting) {
    if (availableSeats > 0) {
      const prevPos = candidate.waitlistPosition ?? 1;
      await tx
        .update(appointments)
        .set({
          status: 'CONFIRMED',
          waitlistPosition: null,
          promotedAt: new Date(),
        })
        .where(eq(appointments.id, candidate.id));

      if (doctor) {
        const fee = Math.round(
          doctor.consultationFee * (1 - (slot.discountPct ?? 0) / 100),
        );
        await tx.insert(payments).values({
          appointmentId: candidate.id,
          patientUid: candidate.patientUid,
          doctorId: slot.doctorId,
          amount: fee,
          currency: 'INR',
          status: 'PAID',
          method: 'AUTO_WAITLIST_HOLD',
        });
      }

      const msg = `${candidate.patientName} auto-promoted from WL #${prevPos} to Confirmed (${triggerEvent.replace(/_/g, ' ')})`;
      await tx.insert(waitlistLogs).values({
        slotId,
        appointmentId: candidate.id,
        patientUid: candidate.patientUid,
        patientName: candidate.patientName,
        triggerEvent,
        fromPosition: prevPos,
        message: msg,
      });

      await tx.insert(notifications).values({
        recipientUid: candidate.patientUid,
        senderUid: 'waitlist-engine',
        senderName: 'CarePlus Waitlist Engine',
        type: 'WAITLIST_PROMOTED',
        title: 'Waitlist Auto-Promotion Confirmed',
        message: msg,
        metadataJson: JSON.stringify({ slotId, appointmentId: candidate.id }),
      });

      promoted.push({
        slotId,
        appointmentId: candidate.id,
        patientUid: candidate.patientUid,
        patientName: candidate.patientName,
        doctorId: slot.doctorId,
        fromPosition: prevPos,
        triggerEvent,
        message: msg,
      });

      availableSeats -= 1;
      currentBooked += 1;
    } else {
      remainingQueue.push(candidate);
    }
  }

  if (currentBooked !== slot.bookedCount) {
    const updatedSlots = await tx
      .update(timeSlots)
      .set({ bookedCount: currentBooked })
      .where(eq(timeSlots.id, slotId))
      .returning();
    slot = updatedSlots[0];
  }

  for (let i = 0; i < remainingQueue.length; i += 1) {
    const pos = i + 1;
    if (remainingQueue[i].waitlistPosition !== pos) {
      await tx
        .update(appointments)
        .set({ waitlistPosition: pos })
        .where(eq(appointments.id, remainingQueue[i].id));
    }
  }

  return { slot, promoted };
}

export async function bookSlotAtomic(params: {
  slotId: number;
  patientUid: string;
  patientName: string;
  patientEmail: string;
  priorityLevel: 'STANDARD' | 'EMERGENCY';
  symptoms: string;
}): Promise<BookingOutcome> {
  const userRows = await db
    .select()
    .from(users)
    .where(eq(users.uid, params.patientUid))
    .limit(1);
  const patientUser = userRows[0];

  const risk = await assessBookingRisk({
    userUid: params.patientUid,
    actorEmail: params.patientEmail,
    pastNoShows: patientUser?.pastNoShows ?? 0,
    pastBookings: patientUser?.pastBookings ?? 0,
    priorityLevel: params.priorityLevel,
    symptoms: params.symptoms,
  });

  return withSlotLock(params.slotId, async () => {
    return db.transaction(async (tx) => {
      const lockedResult = await tx.execute(
        sql`SELECT * FROM time_slots WHERE id = ${params.slotId} FOR UPDATE`,
      );
      if (lockedResult.rows.length === 0) {
        throw new Error('Selected time slot does not exist.');
      }

      const slotRows = await tx
        .select()
        .from(timeSlots)
        .where(eq(timeSlots.id, params.slotId));
      const slot = slotRows[0];

      if (slot.isLocked || slot.rosterLocked) {
        throw new Error(
          'This consultation session is finalized (T-60 pre-consultation roster cutoff). Please choose an upcoming open slot.',
        );
      }

      const existingActive = await tx
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.slotId, params.slotId),
            eq(appointments.patientUid, params.patientUid),
            inArray(appointments.status, [
              'CONFIRMED',
              'WAITLISTED',
              'FLAGGED_FOR_ADMIN',
            ]),
          ),
        );

      if (existingActive.length > 0) {
        throw new Error(
          'You already have an active or pending booking for this slot.',
        );
      }

      const docRows = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.id, slot.doctorId));
      const doctor = docRows[0];
      if (!doctor) throw new Error('Doctor record not found.');
      if (doctor.isUnavailableToday) {
        throw new Error(
          `${doctor.fullName} is currently marked unavailable today. Use Department Auto-Dispatch for instant matching.`,
        );
      }

      const waitlistedRows = await tx
        .select()
        .from(appointments)
        .where(and(eq(appointments.slotId, params.slotId), eq(appointments.status, 'WAITLISTED')))
        .orderBy(
          sql`CASE WHEN ${appointments.priorityLevel} = 'EMERGENCY' THEN 0 ELSE 1 END ASC`,
          asc(appointments.waitlistPosition),
          asc(appointments.bookedAt),
        );

      const noShow = predictNoShowRisk({
        slotDate: slot.slotDate,
        startTime: slot.startTime,
        pastNoShows: patientUser?.pastNoShows ?? 0,
        pastBookings: patientUser?.pastBookings ?? 0,
        priorityLevel: params.priorityLevel,
      });

      const delayMins = estimateQueueDelayMins({
        avgConsultMins: doctor.avgConsultMins,
        bookedCount: slot.bookedCount + 1,
        totalCapacity: slot.totalCapacity,
        waitlistCount: waitlistedRows.length,
      });

      // If flagged by Anomaly Gatekeeper, quarantine into FLAGGED_FOR_ADMIN
      if (risk.isFlagged) {
        const quarantinedAppt = await tx
          .insert(appointments)
          .values({
            slotId: slot.id,
            doctorId: doctor.id,
            patientUid: params.patientUid,
            patientName: params.patientName,
            patientEmail: params.patientEmail,
            status: 'FLAGGED_FOR_ADMIN',
            approvalStatus: 'FLAGGED_FOR_ADMIN',
            riskScore: risk.riskScore,
            priorityLevel: params.priorityLevel,
            symptoms: params.symptoms,
            noShowRiskScore: noShow.score,
            noShowRiskLabel: noShow.label,
            estimatedDelayMins: delayMins,
            arrivalWindowMins: Math.max(5, delayMins + 10),
          })
          .returning();

        await recordRiskAudit({
          userUid: params.patientUid,
          actorEmail: params.patientEmail,
          actionType: 'BOOK_SLOT',
          targetTable: 'appointments',
          targetId: quarantinedAppt[0].id,
          payload: { slotId: slot.id, doctorName: doctor.fullName },
          assessment: risk,
        });

        return {
          appointment: quarantinedAppt[0],
          slot,
          promoted: [],
          quarantined: true,
          riskReasons: risk.reasons,
        };
      }

      const arrivalWindow = Math.max(5, delayMins + slot.bookedCount * 8);

      if (slot.bookedCount < slot.totalCapacity) {
        const insertedAppt = await tx
          .insert(appointments)
          .values({
            slotId: slot.id,
            doctorId: doctor.id,
            patientUid: params.patientUid,
            patientName: params.patientName,
            patientEmail: params.patientEmail,
            status: 'CONFIRMED',
            approvalStatus: 'AUTO_APPROVED',
            riskScore: risk.riskScore,
            waitlistPosition: null,
            priorityLevel: params.priorityLevel,
            symptoms: params.symptoms,
            noShowRiskScore: noShow.score,
            noShowRiskLabel: noShow.label,
            estimatedDelayMins: delayMins,
            arrivalWindowMins: arrivalWindow,
          })
          .returning();

        const updatedSlots = await tx
          .update(timeSlots)
          .set({ bookedCount: slot.bookedCount + 1 })
          .where(eq(timeSlots.id, slot.id))
          .returning();

        const fee = Math.round(
          doctor.consultationFee * (1 - (slot.discountPct ?? 0) / 100),
        );

        await tx.insert(payments).values({
          appointmentId: insertedAppt[0].id,
          patientUid: params.patientUid,
          doctorId: doctor.id,
          amount: fee,
          currency: 'INR',
          status: 'PAID',
          method: 'CARD',
        });

        if (patientUser) {
          await tx
            .update(users)
            .set({ pastBookings: patientUser.pastBookings + 1 })
            .where(eq(users.id, patientUser.id));
        }

        await recordRiskAudit({
          userUid: params.patientUid,
          actorEmail: params.patientEmail,
          actionType: 'BOOK_SLOT',
          targetTable: 'appointments',
          targetId: insertedAppt[0].id,
          payload: { slotId: slot.id, doctorName: doctor.fullName },
          assessment: risk,
        });

        return {
          appointment: insertedAppt[0],
          slot: updatedSlots[0],
          promoted: [],
        };
      }

      const newPosition = waitlistedRows.length + 1;
      const insertedWaitlist = await tx
        .insert(appointments)
        .values({
          slotId: slot.id,
          doctorId: doctor.id,
          patientUid: params.patientUid,
          patientName: params.patientName,
          patientEmail: params.patientEmail,
          status: 'WAITLISTED',
          approvalStatus: 'AUTO_APPROVED',
          riskScore: risk.riskScore,
          waitlistPosition: newPosition,
          priorityLevel: params.priorityLevel,
          symptoms: params.symptoms,
          noShowRiskScore: noShow.score,
          noShowRiskLabel: noShow.label,
          estimatedDelayMins: delayMins,
          arrivalWindowMins: arrivalWindow,
        })
        .returning();

      const updatedQueue = await tx
        .select()
        .from(appointments)
        .where(and(eq(appointments.slotId, slot.id), eq(appointments.status, 'WAITLISTED')))
        .orderBy(
          sql`CASE WHEN ${appointments.priorityLevel} = 'EMERGENCY' THEN 0 ELSE 1 END ASC`,
          asc(appointments.waitlistPosition),
          asc(appointments.bookedAt),
        );

      let finalRecord = insertedWaitlist[0];
      for (let i = 0; i < updatedQueue.length; i += 1) {
        const pos = i + 1;
        await tx
          .update(appointments)
          .set({ waitlistPosition: pos })
          .where(eq(appointments.id, updatedQueue[i].id));
        if (updatedQueue[i].id === finalRecord.id) {
          finalRecord = { ...finalRecord, waitlistPosition: pos };
        }
      }

      return {
        appointment: finalRecord,
        slot,
        promoted: [],
      };
    });
  });
}

export async function cancelAppointmentAtomic(params: {
  appointmentId: number;
  actorUid: string;
  actorRole: 'PATIENT' | 'DOCTOR' | 'ADMIN';
}): Promise<{
  cancelled: typeof appointments.$inferSelect;
  slot: typeof timeSlots.$inferSelect;
  promoted: PromotedEvent[];
}> {
  const apptRows = await db
    .select()
    .from(appointments)
    .where(eq(appointments.id, params.appointmentId))
    .limit(1);

  if (apptRows.length === 0) throw new Error('Appointment not found.');
  const target = apptRows[0];

  if (params.actorRole === 'PATIENT' && target.patientUid !== params.actorUid) {
    throw new Error('Forbidden: You can only cancel your own appointments.');
  }
  if (target.status === 'CANCELLED' || target.status === 'COMPLETED') {
    throw new Error(
      `Cannot cancel an appointment that is already ${target.status.toLowerCase()}.`,
    );
  }

  return withSlotLock(target.slotId, async () => {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT * FROM time_slots WHERE id = ${target.slotId} FOR UPDATE`,
      );

      const wasConfirmed = target.status === 'CONFIRMED';

      const updatedCancelled = await tx
        .update(appointments)
        .set({
          status: 'CANCELLED',
          waitlistPosition: null,
          cancelledAt: new Date(),
        })
        .where(eq(appointments.id, target.id))
        .returning();

      if (wasConfirmed) {
        await tx
          .update(timeSlots)
          .set({
            bookedCount: sql`GREATEST(0, ${timeSlots.bookedCount} - 1)`,
          })
          .where(eq(timeSlots.id, target.slotId));

        await tx
          .update(payments)
          .set({ status: 'REFUNDED' })
          .where(eq(payments.appointmentId, target.id));

        const actorUsers = await tx
          .select()
          .from(users)
          .where(eq(users.uid, target.patientUid))
          .limit(1);
        if (actorUsers[0]) {
          await tx
            .update(users)
            .set({ pastNoShows: actorUsers[0].pastNoShows + 1 })
            .where(eq(users.id, actorUsers[0].id));
        }
      }

      const promoResult = await promoteWaitlistInTx(
        tx,
        target.slotId,
        'CANCEL_APPOINTMENT',
      );

      return {
        cancelled: updatedCancelled[0],
        slot: promoResult.slot,
        promoted: promoResult.promoted,
      };
    });
  });
}

export async function increaseSlotCapacityAtomic(params: {
  slotId: number;
  newCapacity: number;
}): Promise<{
  slot: typeof timeSlots.$inferSelect;
  promoted: PromotedEvent[];
}> {
  return withSlotLock(params.slotId, async () => {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT * FROM time_slots WHERE id = ${params.slotId} FOR UPDATE`,
      );

      const currentRows = await tx
        .select()
        .from(timeSlots)
        .where(eq(timeSlots.id, params.slotId));
      if (currentRows.length === 0) throw new Error('Time slot not found.');
      const current = currentRows[0];

      if (params.newCapacity < current.bookedCount) {
        throw new Error(
          `Capacity cannot be reduced below currently confirmed bookings (${current.bookedCount}).`,
        );
      }

      await tx
        .update(timeSlots)
        .set({ totalCapacity: params.newCapacity })
        .where(eq(timeSlots.id, params.slotId));

      return promoteWaitlistInTx(tx, params.slotId, 'INCREASE_CAPACITY');
    });
  });
}

export async function adminOverrideWaitlistAtomic(params: {
  appointmentId: number;
  action: 'PROMOTE_NOW' | 'SET_EMERGENCY' | 'SET_STANDARD';
}): Promise<{
  slot: typeof timeSlots.$inferSelect;
  promoted: PromotedEvent[];
}> {
  const apptRows = await db
    .select()
    .from(appointments)
    .where(eq(appointments.id, params.appointmentId))
    .limit(1);

  if (apptRows.length === 0) throw new Error('Waitlisted appointment not found.');
  const appt = apptRows[0];

  return withSlotLock(appt.slotId, async () => {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT * FROM time_slots WHERE id = ${appt.slotId} FOR UPDATE`,
      );

      if (params.action === 'SET_EMERGENCY' || params.action === 'SET_STANDARD') {
        const nextPriority =
          params.action === 'SET_EMERGENCY' ? 'EMERGENCY' : 'STANDARD';
        await tx
          .update(appointments)
          .set({ priorityLevel: nextPriority })
          .where(eq(appointments.id, appt.id));
        return promoteWaitlistInTx(tx, appt.slotId, 'ADMIN_OVERRIDE');
      }

      const slotRows = await tx
        .select()
        .from(timeSlots)
        .where(eq(timeSlots.id, appt.slotId));
      const slot = slotRows[0];
      if (slot.bookedCount >= slot.totalCapacity) {
        await tx
          .update(timeSlots)
          .set({ totalCapacity: slot.bookedCount + 1 })
          .where(eq(timeSlots.id, slot.id));
      }

      await tx
        .update(appointments)
        .set({ priorityLevel: 'EMERGENCY', waitlistPosition: 0 })
        .where(eq(appointments.id, appt.id));

      return promoteWaitlistInTx(tx, appt.slotId, 'ADMIN_OVERRIDE');
    });
  });
}

export interface RosterFinalizationResult {
  slot: typeof timeSlots.$inferSelect;
  doctor: typeof doctors.$inferSelect | null;
  manifest: RosterManifestEntry[];
  cancelledWaitlistCount: number;
  affectedWaitlisted: Array<{
    appointmentId: number;
    patientUid: string;
    patientName: string;
    suggestedSlotId: number | null;
    suggestedDoctorName: string | null;
    suggestedSlotDate: string | null;
    suggestedStartTime: string | null;
  }>;
}

export async function finalizeSlotRosterAtomic(
  slotId: number,
  triggerReason: 'AUTO_T60_CUTOFF' | 'MANUAL_PHYSICIAN_FINALIZE' = 'MANUAL_PHYSICIAN_FINALIZE',
): Promise<RosterFinalizationResult> {
  return withSlotLock(slotId, async () => {
    return db.transaction(async (tx) => {
      await tx.execute(sql`SELECT * FROM time_slots WHERE id = ${slotId} FOR UPDATE`);

      const slotRows = await tx
        .select()
        .from(timeSlots)
        .where(eq(timeSlots.id, slotId))
        .limit(1);
      if (slotRows.length === 0) {
        throw new Error('Consultation slot not found.');
      }
      const slot = slotRows[0];

      const docRows = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.id, slot.doctorId))
        .limit(1);
      const doctor = docRows[0] ?? null;

      // 1. Snapshot finalized confirmed patient roster + clinical digest
      const confirmedRows = await tx
        .select()
        .from(appointments)
        .where(and(eq(appointments.slotId, slotId), eq(appointments.status, 'CONFIRMED')))
        .orderBy(
          sql`CASE WHEN ${appointments.priorityLevel} = 'EMERGENCY' THEN 0 ELSE 1 END ASC`,
          asc(appointments.bookedAt),
        );

      const confirmedUids = Array.from(new Set(confirmedRows.map((c) => c.patientUid)));
      const userProfiles =
        confirmedUids.length > 0
          ? await tx.select().from(users).where(inArray(users.uid, confirmedUids))
          : [];
      const summaryRows =
        confirmedUids.length > 0
          ? await tx
              .select()
              .from(livingSummaries)
              .where(inArray(livingSummaries.patientUid, confirmedUids))
          : [];

      const userMap = new Map(userProfiles.map((u) => [u.uid, u]));
      const summaryMap = new Map(summaryRows.map((s) => [s.patientUid, s]));

      const manifest: RosterManifestEntry[] = confirmedRows.map((c) => {
        const u = userMap.get(c.patientUid);
        const s = summaryMap.get(c.patientUid);
        return {
          appointmentId: c.id,
          patientUid: c.patientUid,
          patientName: c.patientName,
          bloodGroup: u?.bloodGroup || 'O+',
          allergies: u?.allergies || 'None recorded',
          priorityLevel: c.priorityLevel === 'EMERGENCY' ? 'EMERGENCY' : 'STANDARD',
          symptoms: c.symptoms || 'Routine clinical consultation',
          clinicalDigest:
            s?.doctorBrief ||
            s?.patientDigest ||
            'No prior longitudinal alerts; verify vitals upon check-in.',
        };
      });

      // 2. Auto-cancel remaining waitlisted patients & locate next available department slot
      const waitingRows = await tx
        .select()
        .from(appointments)
        .where(and(eq(appointments.slotId, slotId), eq(appointments.status, 'WAITLISTED')))
        .orderBy(asc(appointments.waitlistPosition), asc(appointments.bookedAt));

      let nextSuggested: {
        slotId: number;
        doctorName: string;
        slotDate: string;
        startTime: string;
      } | null = null;

      if (waitingRows.length > 0 && doctor) {
        const altDocs = await tx
          .select()
          .from(doctors)
          .where(
            and(
              eq(doctors.specialty, doctor.specialty),
              eq(doctors.status, 'APPROVED'),
              eq(doctors.isUnavailableToday, false),
            ),
          );
        const altDocIds = altDocs.map((d) => d.id);
        if (altDocIds.length > 0) {
          const openSlots = await tx
            .select()
            .from(timeSlots)
            .where(
              and(
                inArray(timeSlots.doctorId, altDocIds),
                ne(timeSlots.id, slotId),
                eq(timeSlots.isLocked, false),
                eq(timeSlots.rosterLocked, false),
                sql`${timeSlots.bookedCount} < ${timeSlots.totalCapacity}`,
              ),
            )
            .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime))
            .limit(1);

          if (openSlots[0]) {
            const matchDoc = altDocs.find((d) => d.id === openSlots[0].doctorId);
            nextSuggested = {
              slotId: openSlots[0].id,
              doctorName: matchDoc?.fullName ?? doctor.fullName,
              slotDate: openSlots[0].slotDate,
              startTime: openSlots[0].startTime,
            };
          }
        }
      }

      const affectedWaitlisted: RosterFinalizationResult['affectedWaitlisted'] = [];

      for (const w of waitingRows) {
        const prevPos = w.waitlistPosition ?? 1;
        const cancelReason =
          triggerReason === 'AUTO_T60_CUTOFF'
            ? 'T-60 automated pre-consultation roster cutoff reached without open capacity.'
            : 'Physician finalized T-60 pre-consultation roster; remaining waitlist closed.';

        await tx
          .update(appointments)
          .set({
            status: 'AUTO_CANCELLED_ROSTER_LOCKED',
            waitlistPosition: null,
            cancelledAt: new Date(),
            cancellationReason: cancelReason,
          })
          .where(eq(appointments.id, w.id));

        await tx.insert(waitlistLogs).values({
          slotId,
          appointmentId: w.id,
          patientUid: w.patientUid,
          patientName: w.patientName,
          triggerEvent: 'T60_ROSTER_LOCKED',
          fromPosition: prevPos,
          message: `${w.patientName} (WL #${prevPos}) auto-cancelled at T-60 roster finalization.`,
        });

        const msg = nextSuggested
          ? `Waitlist #${prevPos} for ${doctor?.fullName ?? 'your physician'} (${slot.slotDate} ${slot.startTime}) closed at the T-60 roster cutoff. Use One-Click Rebook to move to ${nextSuggested.doctorName} (${nextSuggested.slotDate} ${nextSuggested.startTime}).`
          : `Waitlist #${prevPos} for ${doctor?.fullName ?? 'your physician'} (${slot.slotDate} ${slot.startTime}) closed at the T-60 roster cutoff. Open Discover Physicians to book the next available session.`;

        await tx.insert(notifications).values({
          recipientUid: w.patientUid,
          senderUid: 'roster-engine',
          senderName: 'CarePlus T-60 Roster Engine',
          type: 'ROSTER_LOCKED_CANCELLED',
          title: 'Waitlist Closed — T-60 Roster Finalized',
          message: msg,
          metadataJson: JSON.stringify({
            appointmentId: w.id,
            slotId,
            department: doctor?.specialty ?? '',
            suggestedSlotId: nextSuggested?.slotId ?? null,
            suggestedDoctorName: nextSuggested?.doctorName ?? null,
            suggestedSlotDate: nextSuggested?.slotDate ?? null,
            suggestedStartTime: nextSuggested?.startTime ?? null,
          }),
        });

        affectedWaitlisted.push({
          appointmentId: w.id,
          patientUid: w.patientUid,
          patientName: w.patientName,
          suggestedSlotId: nextSuggested?.slotId ?? null,
          suggestedDoctorName: nextSuggested?.doctorName ?? null,
          suggestedSlotDate: nextSuggested?.slotDate ?? null,
          suggestedStartTime: nextSuggested?.startTime ?? null,
        });
      }

      const [updatedSlot] = await tx
        .update(timeSlots)
        .set({
          isLocked: true,
          rosterLocked: true,
          rosterLockedAt: new Date(),
          rosterManifestJson: JSON.stringify(manifest),
        })
        .where(eq(timeSlots.id, slotId))
        .returning();

      return {
        slot: updatedSlot,
        doctor,
        manifest,
        cancelledWaitlistCount: waitingRows.length,
        affectedWaitlisted,
      };
    });
  });
}

export async function runAutomaticT60RosterSweep(): Promise<RosterFinalizationResult[]> {
  const unlockedSlots = await db
    .select()
    .from(timeSlots)
    .where(and(eq(timeSlots.rosterLocked, false), eq(timeSlots.isLocked, false)));

  const nowMs = Date.now();
  const finalized: RosterFinalizationResult[] = [];

  for (const slot of unlockedSlots) {
    const startMs = new Date(`${slot.slotDate}T${slot.startTime}:00`).getTime();
    if (!Number.isFinite(startMs)) continue;
    const diffMs = startMs - nowMs;
    // Lock any session starting within 60 minutes (up to 30 minutes past start for active windows)
    if (diffMs <= 60 * 60 * 1000 && diffMs >= -30 * 60 * 1000) {
      try {
        const res = await finalizeSlotRosterAtomic(slot.id, 'AUTO_T60_CUTOFF');
        finalized.push(res);
      } catch {
        // non-fatal per slot
      }
    }
  }

  return finalized;
}
