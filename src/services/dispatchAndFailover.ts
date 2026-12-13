import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointments,
  departmentRoutingRules,
  doctors,
  notifications,
  payments,
  timeSlots,
  users,
} from '../db/schema.ts';
import { estimateQueueDelayMins, predictNoShowRisk } from './mlEngine.ts';
import { assessBookingRisk, recordRiskAudit } from './riskEngine.ts';

export interface DispatchCandidate {
  doctorId: number;
  doctorName: string;
  specialty: string;
  slotId: number;
  slotDate: string;
  startTime: string;
  endTime: string;
  consultationFee: number;
  discountPct: number;
  dispatchScore: number;
  breakdown: {
    availabilityScore: number;
    sentimentScore: number;
    lowQueueScore: number;
    speedScore: number;
  };
}

export async function dispatchByDepartmentAtomic(params: {
  department: string;
  patientUid: string;
  patientName: string;
  patientEmail: string;
  priorityLevel: 'STANDARD' | 'EMERGENCY';
  symptoms: string;
}) {
  const ruleRows = await db
    .select()
    .from(departmentRoutingRules)
    .where(eq(departmentRoutingRules.department, params.department))
    .limit(1);

  const weights = ruleRows[0] ?? {
    weightAvailability: 0.4,
    weightSentiment: 0.3,
    weightQueueLoad: 0.2,
    weightSpeed: 0.1,
  };

  const deptDoctors = await db
    .select()
    .from(doctors)
    .where(
      and(
        eq(doctors.specialty, params.department),
        eq(doctors.status, 'APPROVED'),
        eq(doctors.isUnavailableToday, false),
      ),
    );

  if (deptDoctors.length === 0) {
    throw new Error(
      `No active available physicians in ${params.department} right now.`,
    );
  }

  const docIds = deptDoctors.map((d) => d.id);
  const openSlots = await db
    .select()
    .from(timeSlots)
    .where(
      and(
        inArray(timeSlots.doctorId, docIds),
        eq(timeSlots.isLocked, false),
        eq(timeSlots.rosterLocked, false),
        sql`${timeSlots.bookedCount} < ${timeSlots.totalCapacity}`,
      ),
    )
    .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));

  if (openSlots.length === 0) {
    throw new Error(
      `All slots in ${params.department} are currently full. Choose a specific doctor to join their waitlist.`,
    );
  }

  const activeWaitlists = await db
    .select({
      slotId: appointments.slotId,
      count: sql<number>`count(*)::int`,
    })
    .from(appointments)
    .where(eq(appointments.status, 'WAITLISTED'))
    .groupBy(appointments.slotId);

  const waitlistMap = new Map(activeWaitlists.map((w) => [w.slotId, w.count]));

  const candidates: DispatchCandidate[] = openSlots.map((slot) => {
    const doc = deptDoctors.find((d) => d.id === slot.doctorId)!;
    const openSeats = Math.max(0, slot.totalCapacity - slot.bookedCount);
    const wlCount = waitlistMap.get(slot.id) ?? 0;

    const availabilityScore = openSeats / Math.max(1, slot.totalCapacity);
    const sentimentScore = Math.min(1, Math.max(0, doc.sentimentScore / 5));
    const lowQueueScore = 1 - Math.min(1, wlCount / 5);
    const speedScore = Math.max(0, Math.min(1, (35 - doc.avgConsultMins) / 25));

    const dispatchScore = Number(
      (
        weights.weightAvailability * availabilityScore +
        weights.weightSentiment * sentimentScore +
        weights.weightQueueLoad * lowQueueScore +
        weights.weightSpeed * speedScore
      ).toFixed(3),
    );

    return {
      doctorId: doc.id,
      doctorName: doc.fullName,
      specialty: doc.specialty,
      slotId: slot.id,
      slotDate: slot.slotDate,
      startTime: slot.startTime,
      endTime: slot.endTime,
      consultationFee: doc.consultationFee,
      discountPct: slot.discountPct,
      dispatchScore,
      breakdown: {
        availabilityScore: Number(availabilityScore.toFixed(2)),
        sentimentScore: Number(sentimentScore.toFixed(2)),
        lowQueueScore: Number(lowQueueScore.toFixed(2)),
        speedScore: Number(speedScore.toFixed(2)),
      },
    };
  });

  candidates.sort((a, b) => b.dispatchScore - a.dispatchScore);
  const winner = candidates[0];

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

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT * FROM time_slots WHERE id = ${winner.slotId} FOR UPDATE`);
    const slotRows = await tx
      .select()
      .from(timeSlots)
      .where(eq(timeSlots.id, winner.slotId));
    const slot = slotRows[0];
    if (!slot || slot.bookedCount >= slot.totalCapacity) {
      throw new Error('Matched slot just filled; please retry department dispatch.');
    }

    const doc = deptDoctors.find((d) => d.id === winner.doctorId)!;
    const noShow = predictNoShowRisk({
      slotDate: slot.slotDate,
      startTime: slot.startTime,
      pastNoShows: patientUser?.pastNoShows ?? 0,
      pastBookings: patientUser?.pastBookings ?? 0,
      priorityLevel: params.priorityLevel,
    });

    const delayMins = estimateQueueDelayMins({
      avgConsultMins: doc.avgConsultMins,
      bookedCount: slot.bookedCount + 1,
      totalCapacity: slot.totalCapacity,
      waitlistCount: 0,
    });

    const effectiveFee = Math.round(
      doc.consultationFee * (1 - (slot.discountPct ?? 0) / 100),
    );

    const status = risk.isFlagged ? 'FLAGGED_FOR_ADMIN' : 'CONFIRMED';

    const insertedAppt = await tx
      .insert(appointments)
      .values({
        slotId: slot.id,
        doctorId: doc.id,
        patientUid: params.patientUid,
        patientName: params.patientName,
        patientEmail: params.patientEmail,
        status,
        approvalStatus: risk.status,
        riskScore: risk.riskScore,
        priorityLevel: params.priorityLevel,
        symptoms: params.symptoms,
        noShowRiskScore: noShow.score,
        noShowRiskLabel: noShow.label,
        estimatedDelayMins: delayMins,
        arrivalWindowMins: Math.max(5, delayMins + slot.bookedCount * 8),
      })
      .returning();

    let updatedSlot = slot;
    if (!risk.isFlagged) {
      const updated = await tx
        .update(timeSlots)
        .set({ bookedCount: slot.bookedCount + 1 })
        .where(eq(timeSlots.id, slot.id))
        .returning();
      updatedSlot = updated[0];

      await tx.insert(payments).values({
        appointmentId: insertedAppt[0].id,
        patientUid: params.patientUid,
        doctorId: doc.id,
        amount: effectiveFee,
        currency: 'INR',
        status: 'PAID',
        method: 'SMART_DISPATCH',
      });
    }

    await recordRiskAudit({
      userUid: params.patientUid,
      actorEmail: params.patientEmail,
      actionType: 'DEPT_DISPATCH',
      targetTable: 'appointments',
      targetId: insertedAppt[0].id,
      payload: { department: params.department, matchedDoctor: doc.fullName },
      assessment: risk,
    });

    if (!risk.isFlagged) {
      await tx.insert(notifications).values({
        recipientUid: params.patientUid,
        senderUid: 'smart-dispatch',
        senderName: 'CarePlus Auto-Dispatch',
        type: 'ARRIVAL_ALERT',
        title: `Auto-Matched to ${doc.fullName}`,
        message: `Assigned ${params.department} slot on ${slot.slotDate} at ${slot.startTime} (Dispatch Score ${winner.dispatchScore}). Recommended arrival buffer: ${insertedAppt[0].arrivalWindowMins} mins prior.`,
        metadataJson: JSON.stringify({
          appointmentId: insertedAppt[0].id,
          doctorId: doc.id,
        }),
      });
    }

    return {
      appointment: insertedAppt[0],
      slot: updatedSlot,
      matched: winner,
      quarantined: risk.isFlagged,
      riskReasons: risk.reasons,
    };
  });
}

export async function triggerDoctorUnavailabilityAtomic(params: {
  doctorId: number;
  isUnavailable: boolean;
  reason: string;
}) {
  const updatedDocs = await db
    .update(doctors)
    .set({
      isUnavailableToday: params.isUnavailable,
      unavailableReason: params.isUnavailable ? params.reason : '',
    })
    .where(eq(doctors.id, params.doctorId))
    .returning();

  if (updatedDocs.length === 0) {
    throw new Error('Doctor record not found.');
  }
  const doctor = updatedDocs[0];

  if (!params.isUnavailable) {
    return { doctor, affectedAppointments: [], alternatives: [] };
  }

  const today = new Date().toISOString().slice(0, 10);
  const cancelReason =
    params.reason || 'Physician unavailable today — continuity transfer required';

  const affected = await db
    .select({
      appointmentId: appointments.id,
      patientUid: appointments.patientUid,
      patientName: appointments.patientName,
      status: appointments.status,
      slotId: timeSlots.id,
      slotDate: timeSlots.slotDate,
      startTime: timeSlots.startTime,
    })
    .from(appointments)
    .innerJoin(timeSlots, eq(appointments.slotId, timeSlots.id))
    .where(
      and(
        eq(appointments.doctorId, doctor.id),
        inArray(appointments.status, ['CONFIRMED', 'WAITLISTED']),
        eq(timeSlots.slotDate, today),
      ),
    );

  // Mark affected appointments CANCELLED_BY_PHYSICIAN and free slot counts
  if (affected.length > 0) {
    const affectedIds = affected.map((a) => a.appointmentId);
    await db
      .update(appointments)
      .set({
        status: 'CANCELLED_BY_PHYSICIAN',
        waitlistPosition: null,
        cancelledAt: new Date(),
        cancellationReason: cancelReason,
      })
      .where(inArray(appointments.id, affectedIds));

    const confirmedBySlot = new Map<number, number>();
    for (const a of affected) {
      if (a.status === 'CONFIRMED') {
        confirmedBySlot.set(a.slotId, (confirmedBySlot.get(a.slotId) ?? 0) + 1);
      }
    }
    for (const [sId, count] of confirmedBySlot.entries()) {
      await db
        .update(timeSlots)
        .set({ bookedCount: sql`GREATEST(0, ${timeSlots.bookedCount} - ${count})` })
        .where(eq(timeSlots.id, sId));
    }
  }

  // Find same-department alternative doctors with open unlocked seats
  const altDocs = await db
    .select()
    .from(doctors)
    .where(
      and(
        eq(doctors.specialty, doctor.specialty),
        eq(doctors.status, 'APPROVED'),
        eq(doctors.isUnavailableToday, false),
      ),
    );

  const altDocIds = altDocs.filter((d) => d.id !== doctor.id).map((d) => d.id);
  const altSlots =
    altDocIds.length > 0
      ? await db
          .select()
          .from(timeSlots)
          .where(
            and(
              inArray(timeSlots.doctorId, altDocIds),
              eq(timeSlots.isLocked, false),
              eq(timeSlots.rosterLocked, false),
              sql`${timeSlots.bookedCount} < ${timeSlots.totalCapacity}`,
            ),
          )
          .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime))
      : [];

  const alternatives = altSlots.map((s) => {
    const d = altDocs.find((docItem) => docItem.id === s.doctorId)!;
    return {
      slotId: s.id,
      doctorId: d.id,
      doctorName: d.fullName,
      specialty: d.specialty,
      slotDate: s.slotDate,
      startTime: s.startTime,
      endTime: s.endTime,
      openSeats: Math.max(0, s.totalCapacity - s.bookedCount),
      rating: d.rating,
    };
  });

  const bestAlt = alternatives[0] ?? null;

  for (const appt of affected) {
    await db.insert(notifications).values({
      recipientUid: appt.patientUid,
      senderUid: 'failover-engine',
      senderName: 'CarePlus Continuity Desk',
      type: 'FAILOVER_ALERT',
      title: `Session Cancelled by Physician: ${doctor.fullName}`,
      message: bestAlt
        ? `${doctor.fullName} cancelled today's consultation (${cancelReason}). Use One-Click Auto-Reroute to transfer immediately to ${bestAlt.doctorName} (${bestAlt.slotDate} ${bestAlt.startTime}) with payment preserved.`
        : `${doctor.fullName} cancelled today's consultation (${cancelReason}). Open your Patient Workspace to reschedule with zero penalty.`,
      metadataJson: JSON.stringify({
        appointmentId: appt.appointmentId,
        department: doctor.specialty,
        originalDoctorName: doctor.fullName,
        suggestedSlotId: bestAlt?.slotId ?? null,
        suggestedDoctorName: bestAlt?.doctorName ?? null,
        alternatives,
      }),
    });
  }

  return { doctor, affectedAppointments: affected, alternatives };
}

export async function cancelAppointmentByPhysicianAtomic(params: {
  appointmentId: number;
  actorUid: string;
  actorRole: 'DOCTOR' | 'ADMIN';
  reason: string;
}) {
  const apptRows = await db
    .select()
    .from(appointments)
    .where(eq(appointments.id, params.appointmentId))
    .limit(1);
  if (apptRows.length === 0) throw new Error('Appointment not found.');
  const target = apptRows[0];

  if (!['CONFIRMED', 'WAITLISTED'].includes(target.status)) {
    throw new Error(`Cannot cancel appointment in ${target.status} state.`);
  }

  const docRows = await db
    .select()
    .from(doctors)
    .where(eq(doctors.id, target.doctorId))
    .limit(1);
  const doctor = docRows[0];
  if (!doctor) throw new Error('Doctor record not found.');

  if (params.actorRole === 'DOCTOR' && doctor.userUid && doctor.userUid !== params.actorUid) {
    throw new Error('Forbidden: Physicians can only cancel consultations on their own roster.');
  }

  const cancelReason =
    params.reason.trim() || 'Cancelled by attending physician — reschedule required';

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT * FROM time_slots WHERE id = ${target.slotId} FOR UPDATE`);

    const wasConfirmed = target.status === 'CONFIRMED';

    const [cancelled] = await tx
      .update(appointments)
      .set({
        status: 'CANCELLED_BY_PHYSICIAN',
        waitlistPosition: null,
        cancelledAt: new Date(),
        cancellationReason: cancelReason,
      })
      .where(eq(appointments.id, target.id))
      .returning();

    let updatedSlotRows = await tx
      .select()
      .from(timeSlots)
      .where(eq(timeSlots.id, target.slotId));

    if (wasConfirmed) {
      updatedSlotRows = await tx
        .update(timeSlots)
        .set({ bookedCount: sql`GREATEST(0, ${timeSlots.bookedCount} - 1)` })
        .where(eq(timeSlots.id, target.slotId))
        .returning();
    }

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
    const altSlots =
      altDocIds.length > 0
        ? await tx
            .select()
            .from(timeSlots)
            .where(
              and(
                inArray(timeSlots.doctorId, altDocIds),
                eq(timeSlots.isLocked, false),
                eq(timeSlots.rosterLocked, false),
                sql`${timeSlots.bookedCount} < ${timeSlots.totalCapacity}`,
              ),
            )
            .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime))
        : [];

    const alternatives = altSlots
      .filter((s) => s.id !== target.slotId)
      .map((s) => {
        const d = altDocs.find((docItem) => docItem.id === s.doctorId)!;
        return {
          slotId: s.id,
          doctorId: d.id,
          doctorName: d.fullName,
          specialty: d.specialty,
          slotDate: s.slotDate,
          startTime: s.startTime,
          endTime: s.endTime,
          openSeats: Math.max(0, s.totalCapacity - s.bookedCount),
          rating: d.rating,
        };
      });

    const bestAlt = alternatives[0] ?? null;

    await tx.insert(notifications).values({
      recipientUid: target.patientUid,
      senderUid: params.actorUid,
      senderName: doctor.fullName,
      type: 'FAILOVER_ALERT',
      title: `Appointment Cancelled by ${doctor.fullName}`,
      message: bestAlt
        ? `${doctor.fullName} cancelled consultation #${target.id} (${cancelReason}). Click One-Click Auto-Reroute to confirm with ${bestAlt.doctorName} (${bestAlt.slotDate} ${bestAlt.startTime}).`
        : `${doctor.fullName} cancelled consultation #${target.id} (${cancelReason}). Open your Patient Workspace to pick a new session.`,
      metadataJson: JSON.stringify({
        appointmentId: target.id,
        department: doctor.specialty,
        originalDoctorName: doctor.fullName,
        suggestedSlotId: bestAlt?.slotId ?? null,
        suggestedDoctorName: bestAlt?.doctorName ?? null,
        alternatives,
      }),
    });

    return {
      cancelled,
      slot: updatedSlotRows[0],
      doctor,
      alternatives,
    };
  });

  return result;
}

export async function rerouteAppointmentAtomic(params: {
  appointmentId: number;
  patientUid: string;
  targetSlotId?: number;
}) {
  return db.transaction(async (tx) => {
    const apptRows = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, params.appointmentId))
      .limit(1);

    if (apptRows.length === 0) {
      throw new Error('Appointment not found.');
    }
    const appt = apptRows[0];
    if (appt.patientUid !== params.patientUid) {
      throw new Error('Forbidden: You can only reroute your own appointment.');
    }
    if (
      !['CONFIRMED', 'CANCELLED_BY_PHYSICIAN', 'AUTO_CANCELLED_ROSTER_LOCKED'].includes(
        appt.status,
      )
    ) {
      throw new Error(
        'Only active or physician/roster-cancelled appointments can be auto-rerouted.',
      );
    }

    const oldDocRows = await tx
      .select()
      .from(doctors)
      .where(eq(doctors.id, appt.doctorId))
      .limit(1);
    const oldDoc = oldDocRows[0];

    let chosenSlot: typeof timeSlots.$inferSelect | undefined;
    if (params.targetSlotId) {
      await tx.execute(
        sql`SELECT * FROM time_slots WHERE id = ${params.targetSlotId} FOR UPDATE`,
      );
      const rows = await tx
        .select()
        .from(timeSlots)
        .where(eq(timeSlots.id, params.targetSlotId));
      chosenSlot = rows[0];
      if (
        !chosenSlot ||
        chosenSlot.isLocked ||
        chosenSlot.rosterLocked ||
        chosenSlot.bookedCount >= chosenSlot.totalCapacity
      ) {
        throw new Error('Selected replacement slot is full or finalized.');
      }
    } else {
      // Auto-pick best open same-department slot from available doctor
      const sameDeptDocs = await tx
        .select()
        .from(doctors)
        .where(
          and(
            eq(doctors.specialty, oldDoc.specialty),
            eq(doctors.status, 'APPROVED'),
            eq(doctors.isUnavailableToday, false),
          ),
        );
      const otherIds = sameDeptDocs.filter((d) => d.id !== oldDoc.id).map((d) => d.id);
      const searchDocIds =
        otherIds.length > 0
          ? otherIds
          : sameDeptDocs.map((d) => d.id);
      if (searchDocIds.length === 0) {
        throw new Error(`No alternative ${oldDoc.specialty} physicians are currently available.`);
      }
      const candidates = await tx
        .select()
        .from(timeSlots)
        .where(
          and(
            inArray(timeSlots.doctorId, searchDocIds),
            eq(timeSlots.isLocked, false),
            eq(timeSlots.rosterLocked, false),
            sql`${timeSlots.bookedCount} < ${timeSlots.totalCapacity}`,
          ),
        )
        .orderBy(asc(timeSlots.slotDate), asc(timeSlots.startTime));

      if (candidates.length === 0) {
        throw new Error(`No open replacement slots available in ${oldDoc.specialty}.`);
      }
      chosenSlot = candidates[0];
      await tx.execute(
        sql`SELECT * FROM time_slots WHERE id = ${chosenSlot.id} FOR UPDATE`,
      );
    }

    // Release seat from original slot only if appointment still held a CONFIRMED seat
    if (appt.status === 'CONFIRMED') {
      await tx
        .update(timeSlots)
        .set({ bookedCount: sql`GREATEST(0, ${timeSlots.bookedCount} - 1)` })
        .where(eq(timeSlots.id, appt.slotId));
    }

    const updatedNewSlots = await tx
      .update(timeSlots)
      .set({ bookedCount: chosenSlot.bookedCount + 1 })
      .where(eq(timeSlots.id, chosenSlot.id))
      .returning();

    const newDocRows = await tx
      .select()
      .from(doctors)
      .where(eq(doctors.id, chosenSlot.doctorId))
      .limit(1);
    const newDoc = newDocRows[0];

    const updatedApptRows = await tx
      .update(appointments)
      .set({
        slotId: chosenSlot.id,
        doctorId: newDoc.id,
        status: 'CONFIRMED',
        waitlistPosition: null,
        cancellationReason: '',
        cancelledAt: null,
        reroutedFromDoctorId: oldDoc.id,
        estimatedDelayMins: 5,
      })
      .where(eq(appointments.id, appt.id))
      .returning();

    // Ensure payment record exists if transitioning from unpaid waitlisted/auto-cancelled state
    const existingPayment = await tx
      .select()
      .from(payments)
      .where(eq(payments.appointmentId, appt.id))
      .limit(1);
    if (existingPayment.length === 0) {
      const fee = Math.round(
        newDoc.consultationFee * (1 - (chosenSlot.discountPct ?? 0) / 100),
      );
      await tx.insert(payments).values({
        appointmentId: appt.id,
        patientUid: appt.patientUid,
        doctorId: newDoc.id,
        amount: fee,
        currency: 'INR',
        status: 'PAID',
        method: 'ROSTER_REBOOK',
      });
    }

    await tx.insert(notifications).values({
      recipientUid: appt.patientUid,
      senderUid: 'failover-engine',
      senderName: 'CarePlus Continuity Desk',
      type: 'WAITLIST_PROMOTED',
      title: `Confirmed with ${newDoc.fullName}`,
      message: `Your consultation has been seamlessly confirmed with ${newDoc.fullName} (${chosenSlot.slotDate} ${chosenSlot.startTime}).`,
      metadataJson: JSON.stringify({
        appointmentId: appt.id,
        newDoctorId: newDoc.id,
        newSlotId: chosenSlot.id,
      }),
    });

    return {
      appointment: updatedApptRows[0],
      newDoctor: newDoc,
      newSlot: updatedNewSlots[0],
    };
  });
}
