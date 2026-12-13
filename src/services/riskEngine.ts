import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { appointments, notifications, riskAuditLogs } from '../db/schema.ts';

export const RISK_FLAG_THRESHOLD = 0.55;

export interface RiskAssessment {
  riskScore: number;
  isFlagged: boolean;
  reasons: string[];
  status: 'AUTO_APPROVED' | 'FLAGGED_FOR_ADMIN';
}

export async function assessBookingRisk(params: {
  userUid: string;
  actorEmail: string;
  pastNoShows: number;
  pastBookings: number;
  priorityLevel: 'STANDARD' | 'EMERGENCY';
  symptoms: string;
}): Promise<RiskAssessment> {
  let score = 0.08;
  const reasons: string[] = [];

  // Burst booking velocity check (last 5 minutes)
  const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
  const recentBurst = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(appointments)
    .where(
      and(
        eq(appointments.patientUid, params.userUid),
        gte(appointments.bookedAt, fiveMinsAgo),
      ),
    );
  const burstCount = recentBurst[0]?.count ?? 0;
  if (burstCount >= 3) {
    score += 0.48;
    reasons.push(`Rapid burst velocity (${burstCount} bookings in <5 mins)`);
  } else if (burstCount === 2) {
    score += 0.18;
    reasons.push('Multiple concurrent bookings within 5 minutes');
  }

  // Last-minute cancellation / no-show history check
  if (params.pastNoShows >= 3) {
    score += 0.36;
    reasons.push(`High repeat no-show/cancellation history (${params.pastNoShows} incidents)`);
  } else if (params.pastNoShows === 2) {
    score += 0.2;
    reasons.push('Moderate cancellation history');
  }

  // Emergency priority abuse heuristic
  if (params.priorityLevel === 'EMERGENCY' && burstCount >= 1) {
    score += 0.3;
    reasons.push('Repeated emergency priority flags in single session');
  }

  if (reasons.length === 0) {
    reasons.push('Normal booking velocity and clean account history');
  }

  const clamped = Math.min(0.98, Number(score.toFixed(2)));
  const isFlagged = clamped >= RISK_FLAG_THRESHOLD;
  return {
    riskScore: clamped,
    isFlagged,
    reasons,
    status: isFlagged ? 'FLAGGED_FOR_ADMIN' : 'AUTO_APPROVED',
  };
}

export function assessDoctorSignupRisk(params: {
  email: string;
  licenseNumber: string;
}): RiskAssessment {
  let score = 0.12;
  const reasons: string[] = [];
  const lic = params.licenseNumber.trim().toUpperCase();

  if (!/^MD-[A-Z0-9]{4,10}$/.test(lic) && !/^DOC-[0-9]{4,8}$/.test(lic)) {
    score += 0.52;
    reasons.push('Medical license ID does not match standard registry format (MD-XXXX)');
  } else {
    reasons.push(`Valid medical license format (${lic})`);
  }

  const domain = params.email.split('@')[1]?.toLowerCase() ?? '';
  if (domain.includes('tempmail') || domain.includes('mailinator')) {
    score += 0.35;
    reasons.push('Disposable email domain detected');
  }

  const clamped = Math.min(0.98, Number(score.toFixed(2)));
  const isFlagged = clamped >= RISK_FLAG_THRESHOLD;
  return {
    riskScore: clamped,
    isFlagged,
    reasons,
    status: isFlagged ? 'FLAGGED_FOR_ADMIN' : 'AUTO_APPROVED',
  };
}

export function assessPrescriptionRisk(params: {
  medications: Array<{ name: string; dosage: string; frequency: string; duration: string }>;
  hasCriticalInteraction: boolean;
}): RiskAssessment {
  let score = 0.1;
  const reasons: string[] = [];

  if (params.medications.length > 5) {
    score += 0.35;
    reasons.push(`High polypharmacy count (${params.medications.length} drugs in single Rx)`);
  }

  for (const med of params.medications) {
    const numMatch = med.dosage.match(/\d+/);
    const doseNum = numMatch ? parseInt(numMatch[0], 10) : 0;
    if (doseNum > 2000) {
      score += 0.5;
      reasons.push(`Abnormal dosage quantity detected for ${med.name} (${med.dosage})`);
    }
    const durMatch = med.duration.match(/\d+/);
    const durNum = durMatch ? parseInt(durMatch[0], 10) : 0;
    if (durNum > 180) {
      score += 0.35;
      reasons.push(`Extended duration >180 days on ${med.name}`);
    }
  }

  if (params.hasCriticalInteraction) {
    score += 0.25;
    reasons.push('Critical drug/allergy guardian warning flagged');
  }

  if (reasons.length === 0) {
    reasons.push('Standard clinical dosage & polypharmacy bounds verified');
  }

  const clamped = Math.min(0.98, Number(score.toFixed(2)));
  const isFlagged = clamped >= RISK_FLAG_THRESHOLD;
  return {
    riskScore: clamped,
    isFlagged,
    reasons,
    status: isFlagged ? 'FLAGGED_FOR_ADMIN' : 'AUTO_APPROVED',
  };
}

export async function recordRiskAudit(params: {
  userUid: string;
  actorEmail: string;
  actionType: string;
  targetTable: string;
  targetId?: number | null;
  payload: unknown;
  assessment: RiskAssessment;
}) {
  const inserted = await db
    .insert(riskAuditLogs)
    .values({
      userUid: params.userUid,
      actorEmail: params.actorEmail,
      actionType: params.actionType,
      targetTable: params.targetTable,
      targetId: params.targetId ?? null,
      payloadJson: JSON.stringify(params.payload),
      riskScore: params.assessment.riskScore,
      riskReasonsJson: JSON.stringify(params.assessment.reasons),
      status: params.assessment.status,
    })
    .returning();

  if (params.assessment.isFlagged) {
    await db.insert(notifications).values({
      recipientUid: 'ADMINS',
      senderUid: 'risk-gatekeeper',
      senderName: 'Anomaly Gatekeeper',
      type: 'SECURITY_FLAG',
      title: `Action Quarantined: ${params.actionType}`,
      message: `${params.actorEmail} flagged (Risk ${(params.assessment.riskScore * 100).toFixed(0)}%): ${params.assessment.reasons.join('; ')}`,
      metadataJson: JSON.stringify({ auditId: inserted[0].id }),
    });
  }

  return inserted[0];
}

export async function getRecentAuditLogs() {
  return db.select().from(riskAuditLogs).orderBy(desc(riskAuditLogs.createdAt)).limit(40);
}
