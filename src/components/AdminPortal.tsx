import React, { useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  Flag,
  HeartPulse,
  Lock,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AdminDashboardData, UserRole } from '../types.ts';
import {
  GlowingBarChart,
  GlowingRadialGauge,
  GlowingRiskRadar,
  GlowingSplineChart,
} from './GlowingCharts.tsx';
import { ClinicalPreloader } from './ClinicalLoader.tsx';

interface AdminPortalProps {
  dashboard: AdminDashboardData | null;
  loading: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

function formatAuditActionLabel(actionType: string): string {
  switch (actionType) {
    case 'DOCTOR_SIGNUP':
      return 'Doctor credential review';
    case 'BOOK_SLOT':
      return 'Slot booking anomaly check';
    case 'ISSUE_PRESCRIPTION':
      return 'Prescription safety review';
    case 'OUTBREAK_AUTOSCALE':
      return 'Seasonal outbreak slot auto-scale';
    case 'PRESCRIPTION_SIGNED':
      return 'Signed digital prescription';
    case 'T60_ROSTER_FINALIZED':
      return 'T-60 Consultation Roster Finalized';
    case 'PHYSICIAN_CANCELLATION':
      return 'Physician Consultation Cancellation';
    default:
      return actionType.replace(/_/g, ' ').toLowerCase();
  }
}

function formatAuditStatusLabel(status: string): string {
  switch (status) {
    case 'FLAGGED_FOR_ADMIN':
      return 'Pending admin review';
    case 'AUTO_APPROVED':
      return 'Auto-approved';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    default:
      return status;
  }
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  dashboard,
  loading,
  onRefresh,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<
    'security' | 'users' | 'analytics' | 'outbreaks' | 'waitlist' | 'reviews'
  >('security');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [scalingDept, setScalingDept] = useState<string | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [chainResult, setChainResult] = useState<{
    valid: boolean;
    checkedBlocks: number;
    totalBlocks: number;
  } | null>(null);

  if (loading || !dashboard) {
    return (
      <ClinicalPreloader
        fullscreen={false}
        label="Loading Administration Console"
        sublabel="Retrieving credential queues, audit ledger records, and hospital utilization data"
      />
    );
  }

  const {
    users,
    doctors,
    appointments,
    waitlistLogs,
    riskAuditLogs,
    auditHashes = [],
    reviews,
    routingRules,
    analytics,
  } = dashboard;

  async function handleResolveAudit(auditId: number, decision: 'APPROVE' | 'REJECT') {
    setUpdatingId(`audit-${auditId}`);
    try {
      const res = await authFetch(`/api/admin/risk-audits/${auditId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (!res.ok) throw new Error('Resolution failed.');
      onNotify(
        `Security queue item #${auditId} ${decision === 'APPROVE' ? 'approved' : 'rejected'}.`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action error.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleFlagReview(reviewId: number, isFlagged: boolean) {
    setUpdatingId(`rev-${reviewId}`);
    try {
      const res = await authFetch(`/api/admin/reviews/${reviewId}/flag`, {
        method: 'PATCH',
        body: JSON.stringify({ isFlagged }),
      });
      if (!res.ok) throw new Error('Update failed.');
      onNotify(isFlagged ? 'Review flagged and hidden.' : 'Review restored.', 'info');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Review update error.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleUserUpdate(
    userId: number,
    updates: { role?: UserRole; status?: string },
  ) {
    setUpdatingId(`user-${userId}`);
    try {
      const res = await authFetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'User update failed.');
      onNotify('User permissions updated.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update error.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleDoctorUpdate(
    doctorId: number,
    updates: { status?: string; isVerified?: boolean },
  ) {
    setUpdatingId(`doc-${doctorId}`);
    try {
      const res = await authFetch(`/api/admin/doctors/${doctorId}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Doctor update failed.');
      onNotify('Physician credential status updated.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update error.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleApplyBurnoutShield(doctorId: number, doctorName: string) {
    setUpdatingId(`shield-${doctorId}`);
    try {
      const res = await authFetch('/api/doctor/burnout-shield', {
        method: 'POST',
        body: JSON.stringify({ doctorId }),
      });
      if (!res.ok) throw new Error('Could not insert recovery break.');
      onNotify(`10-minute recovery buffers added for ${doctorName}.`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action error.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleWaitlistOverride(
    appointmentId: number,
    action: 'PROMOTE_NOW' | 'SET_EMERGENCY' | 'SET_STANDARD',
  ) {
    setUpdatingId(`wl-${appointmentId}`);
    try {
      const res = await authFetch('/api/admin/waitlist/override', {
        method: 'POST',
        body: JSON.stringify({ appointmentId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Override failed.');
      onNotify(
        action === 'PROMOTE_NOW'
          ? 'Patient manually promoted to Confirmed and notified.'
          : 'Waitlist priority queue recalculated.',
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Override error.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleOutbreakAutoScale(department: string) {
    setScalingDept(department);
    try {
      const res = await authFetch('/api/admin/outbreak-autoscale', {
        method: 'POST',
        body: JSON.stringify({ department }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Capacity scaling failed.');
      onNotify(
        `Added capacity to ${data.scaledSlots} ${data.department} clinic session(s) (+2 seats each) and logged to the SHA-256 ledger.`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-scaling error.', 'error');
    } finally {
      setScalingDept(null);
    }
  }

  async function handleVerifyLedgerChain() {
    setVerifyingChain(true);
    try {
      const res = await authFetch('/api/admin/audit-ledger/verify', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chain verification failed.');
      setChainResult(data);
      onNotify(
        data.valid
          ? `Cryptographic SHA-256 ledger verified: ${data.checkedBlocks}/${data.totalBlocks} blocks intact.`
          : 'Audit hash chain mismatch detected.',
        data.valid ? 'success' : 'error',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Verification error.', 'error');
    } finally {
      setVerifyingChain(false);
    }
  }

  const waitlistedQueue = appointments.filter((a) => a.status === 'WAITLISTED');
  const flaggedAudits = riskAuditLogs.filter((l) => l.status === 'FLAGGED_FOR_ADMIN');
  const pendingDoctors = doctors.filter((d) => d.status === 'PENDING_VERIFICATION');

  return (
    <div className="space-y-8">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
            Hospital Administration Workspace
          </p>
          <h1 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-cyan-50">
            Hospital Administration &amp; Clinical Governance
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Manage physician credential approvals, flagged security reviews, hospital capacity, workload balance, and audit verification.
          </p>
        </div>

        <div className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-cyan-200/60 bg-cyan-50/75 p-1 lg:w-auto dark:border-cyan-500/20 dark:bg-slate-900/60">
          {(
            [
              {
                id: 'security',
                label: `Approvals & Security (${flaggedAudits.length + pendingDoctors.length})`,
              },
              { id: 'analytics', label: 'Analytics & Workload' },
              { id: 'outbreaks', label: 'Capacity & Audit Ledger' },
              { id: 'users', label: 'Physicians & Accounts' },
              { id: 'waitlist', label: 'Waitlist Control' },
              { id: 'reviews', label: 'Patient Reviews' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-white text-cyan-800 font-semibold shadow-sm dark:bg-cyan-500/20 dark:text-cyan-200'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-cyan-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Enterprise KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Platform Revenue
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
            Rs. {analytics.totalRevenue}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Slot Utilization Rate
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
            {analytics.utilizationRate}%
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending Approvals
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
            {flaggedAudits.length + pendingDoctors.length}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Waitlist
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
            {analytics.activeWaitlistCount}
          </p>
        </div>
      </div>

      {/* Tab 1: Doctor Verification + Admin Security & Approval Queue */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Mandatory Doctor Onboarding & Profile Update Verification */}
          <div className="glass-panel-warm rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Physician Credential &amp; Verification Queue
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Every newly registered specialist or credential revision remains pending until formally cleared by Hospital Administration.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                {pendingDoctors.length} pending verification
              </span>
            </div>

            {pendingDoctors.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-600 dark:text-slate-400">
                All registered physicians are currently verified.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {pendingDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                        {doc.fullName} · {doc.specialty}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        Degree: <strong>{doc.degree || doc.qualifications}</strong> · License:{' '}
                        <strong className="font-mono">{doc.licenseNumber || 'Pending'}</strong> ·{' '}
                        {doc.email || 'No email'} · {doc.phone || 'No mobile'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={updatingId === `doc-${doc.id}`}
                        onClick={() =>
                          handleDoctorUpdate(doc.id, { status: 'APPROVED', isVerified: true })
                        }
                        className="luminous-cta-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Approve Physician
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === `doc-${doc.id}`}
                        onClick={() =>
                          handleDoctorUpdate(doc.id, { status: 'SUSPENDED', isVerified: false })
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
                      >
                        <X className="h-3.5 w-3.5" />
                        Suspend
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-6 lg:col-span-7">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Security Anomaly Queue
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Flagged bookings, license verification checks, and prescription reviews awaiting administrative decision.
              </p>
              <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {flaggedAudits.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No flagged actions awaiting review. Standard verified workflows proceed automatically.
                  </p>
                ) : (
                  flaggedAudits.map((log) => {
                    let reasons: string[] = [];
                    try {
                      reasons = JSON.parse(log.riskReasonsJson);
                    } catch {
                      reasons = [];
                    }
                    return (
                      <div key={log.id} className="space-y-2 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                            {formatAuditActionLabel(log.actionType)} · {log.actorEmail}
                          </span>
                          <span className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                            Risk {Math.round(log.riskScore * 100)}%
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {reasons.join(' · ')}
                        </p>
                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            disabled={updatingId === `audit-${log.id}`}
                            onClick={() => handleResolveAudit(log.id, 'APPROVE')}
                            className="luminous-cta-btn inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve &amp; Execute
                          </button>
                          <button
                            type="button"
                            disabled={updatingId === `audit-${log.id}`}
                            onClick={() => handleResolveAudit(log.id, 'REJECT')}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-6 lg:col-span-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Security Audit Log
              </h2>
              <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {riskAuditLogs.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No risk audit events recorded yet.
                  </p>
                ) : (
                  riskAuditLogs.slice(0, 12).map((log) => (
                    <div key={log.id} className="py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-cyan-50">
                          {formatAuditActionLabel(log.actionType)}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            log.status === 'FLAGGED_FOR_ADMIN' || log.status === 'REJECTED'
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {formatAuditStatusLabel(log.status)} ({Math.round(log.riskScore * 100)}%)
                        </span>
                      </div>
                      <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                        {log.actorEmail} · {new Date(log.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Hospital Analytics & Physician Workload */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-6 lg:col-span-7">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Revenue &amp; Consultation Volume by Physician
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Earned consultation fees and visit volume across verified specialists
              </p>
              <div className="mt-4">
                {analytics.topDoctors.length === 0 ? (
                  <p className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                    No physician consultation revenue recorded yet.
                  </p>
                ) : (
                  <GlowingBarChart
                    data={analytics.topDoctors}
                    xKey="name"
                    barKey="revenue"
                    barName="Revenue (Rs.)"
                    secondaryKey="appointments"
                    secondaryName="Appointments"
                    height={260}
                  />
                )}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-6 lg:col-span-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Peak Booking Hours
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Hourly appointment demand across clinic sessions
              </p>
              <div className="mt-4">
                {analytics.peakHours.length === 0 ? (
                  <p className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                    No hourly booking traffic recorded yet.
                  </p>
                ) : (
                  <GlowingSplineChart
                    data={analytics.peakHours}
                    xKey="hour"
                    yKey="bookings"
                    seriesName="Bookings"
                    height={260}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Department Capacity &amp; Waitlist Matrix
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Live specialty capacity utilization (%) vs. active waitlist
              </p>
              <div className="mt-4">
                {(analytics.departmentLoads ?? []).length === 0 ? (
                  <p className="py-14 text-center text-xs text-slate-500 dark:text-slate-400">
                    No department utilization metrics available yet.
                  </p>
                ) : (
                  <GlowingBarChart
                    data={analytics.departmentLoads ?? []}
                    xKey="department"
                    barKey="utilizationPct"
                    barName="Utilization (%)"
                    secondaryKey="waitlistCount"
                    secondaryName="Waitlist"
                    height={240}
                  />
                )}
              </div>
            </div>

            <div className="glass-panel-warm rounded-2xl p-6 lg:col-span-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Operational Compliance &amp; Risk Profile
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Multi-category operational audit and compliance metrics
              </p>
              <div className="mt-3">
                {(analytics.riskRadar ?? []).length === 0 ? (
                  <p className="py-14 text-center text-xs text-slate-500 dark:text-slate-400">
                    No compliance or risk vector events logged yet.
                  </p>
                ) : (
                  <GlowingRiskRadar data={analytics.riskRadar ?? []} height={240} />
                )}
              </div>
            </div>

            <div className="glass-panel flex flex-col items-center justify-center rounded-2xl p-6 lg:col-span-2">
              <GlowingRadialGauge
                value={analytics.utilizationRate}
                label="Hospital Load"
                sublabel={`${analytics.totalAppointments} visits`}
                size={132}
                accent="cyan"
              />
            </div>
          </div>

          {/* Physician Workload & Recovery Monitor */}
          <div className="glass-panel-warm rounded-2xl p-4 sm:p-6">
            <div className="flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Physician Workload &amp; Recovery Monitor
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Monitor consultation workload levels and insert 10-minute afternoon recovery breaks.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-y border-cyan-200/70 bg-cyan-50/70 font-semibold text-slate-700 dark:border-cyan-500/25 dark:bg-slate-900/60 dark:text-cyan-100">
                  <tr>
                    <th className="px-4 py-2.5">Physician</th>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-4 py-2.5">Workload score</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Recovery Break</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-200/50 tabular-nums dark:divide-cyan-500/15">
                  {doctors.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        No physicians registered on the platform yet.
                      </td>
                    </tr>
                  ) : (
                    doctors.map((doc) => {
                      const loadPct = Math.round((doc.burnoutScore ?? 0) * 100);
                      return (
                        <tr key={doc.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-cyan-50">
                            {doc.fullName}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {doc.specialty}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                            {loadPct}%
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-200">
                            {doc.burnoutStatus || 'Nominal'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              disabled={updatingId === `shield-${doc.id}`}
                              onClick={() => handleApplyBurnoutShield(doc.id, doc.fullName)}
                              className="whitespace-nowrap rounded-xl border border-cyan-300 bg-white px-3 py-1 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/35 dark:bg-slate-900/70 dark:text-cyan-200 dark:hover:bg-slate-800"
                            >
                              Add 10-min break
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Department Routing Priority Weights */}
          <div className="glass-panel rounded-2xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Department Routing Priority Weights
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-y border-cyan-200/70 bg-cyan-50/70 font-semibold text-slate-700 dark:border-cyan-500/25 dark:bg-slate-900/60 dark:text-cyan-100">
                  <tr>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-4 py-2.5">Availability weight</th>
                    <th className="px-4 py-2.5">Feedback weight</th>
                    <th className="px-4 py-2.5">Queue balance weight</th>
                    <th className="px-4 py-2.5">Response speed weight</th>
                    <th className="px-4 py-2.5">Off-peak adjustment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-200/50 font-mono tabular-nums dark:divide-cyan-500/15">
                  {routingRules.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center font-sans text-xs text-slate-500 dark:text-slate-400">
                        No department routing rules configured yet.
                      </td>
                    </tr>
                  ) : (
                    routingRules.map((rule) => (
                      <tr key={rule.id}>
                        <td className="px-4 py-2.5 font-sans font-medium text-slate-900 dark:text-cyan-50">
                          {rule.department}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {rule.weightAvailability}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {rule.weightSentiment}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {rule.weightQueueLoad}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {rule.weightSpeed}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-cyan-700 dark:text-cyan-300">
                          {rule.offPeakDiscountPct}% off
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Seasonal Demand Capacity Scaling & SHA-256 Audit Ledger */}
      {activeTab === 'outbreaks' && (
        <div className="space-y-6">
          {/* Seasonal Demand & Capacity Scaling */}
          <div className="glass-panel-warm rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
                  <TrendingUp className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                  Seasonal Demand &amp; Capacity Scaling
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Identify regional symptom clusters in triage and appointment logs and expand department slot capacities.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                {(analytics.outbreakSignals ?? []).length} active clusters monitored
              </span>
            </div>

            {(analytics.outbreakSignals ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No seasonal symptom clusters or capacity surges detected across live patient bookings.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {(analytics.outbreakSignals ?? []).map((sig, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col justify-between rounded-2xl border border-cyan-200/80 bg-white/85 p-4 dark:border-cyan-500/25 dark:bg-slate-900/65"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-cyan-50">
                          {sig.cluster}
                        </span>
                        <span className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                          +{sig.trendPct}%
                        </span>
                      </div>
                      <p className="mt-1.5 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {sig.casesCount} recent cases · {sig.department}
                      </p>
                      <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
                        {sig.recommendedAction}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={scalingDept === sig.department}
                      onClick={() => handleOutbreakAutoScale(sig.department)}
                      className="luminous-cta-btn mt-4 w-full rounded-xl px-3 py-2 text-xs font-semibold"
                    >
                      {scalingDept === sig.department
                        ? 'Adding capacity...'
                        : `Add ${sig.department} capacity (+2 seats)`}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Patient Readmission Risk Watchlist */}
          <div className="glass-panel rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
                  <ShieldAlert className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                  Patient Readmission Risk Watchlist
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Patients flagged for abnormal lab trends, worsening recovery check-ins, or overdue follow-up guidelines.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                {(analytics.readmissionWatchlist ?? []).length} patients monitored
              </span>
            </div>

            <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
              {(analytics.readmissionWatchlist ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No elevated readmission signals detected across monitored patient cohorts.
                </p>
              ) : (
                (analytics.readmissionWatchlist ?? []).map((item) => (
                  <div
                    key={item.patientUid}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900 dark:text-cyan-50">
                        {item.patientName} ·{' '}
                        <span className="text-cyan-700 dark:text-cyan-300">
                          {item.recommendedPathway}
                        </span>
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        {item.triggerSummary}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        item.riskLevel === 'HIGH'
                          ? 'text-rose-700 dark:text-rose-300'
                          : item.riskLevel === 'ELEVATED'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {item.riskScore}% ({item.riskLevel})
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Critical Lab & Health Alert Log */}
          <div className="glass-panel-warm rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
                  <ShieldAlert className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                  Critical Lab &amp; Health Alert Log
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Automated alerts triggered by critical lab uploads, SpO2 drops, and longitudinal biomarker trends.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                {(analytics.sentinelAlerts ?? []).length} alerts logged
              </span>
            </div>

            <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
              {(analytics.sentinelAlerts ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No critical or watch monitoring alerts active across hospital cohorts.
                </p>
              ) : (
                (analytics.sentinelAlerts ?? []).slice(0, 12).map((alert) => (
                  <div
                    key={alert.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900 dark:text-cyan-50">
                        <span
                          className={
                            alert.severity === 'CRITICAL'
                              ? 'text-rose-700 dark:text-rose-300'
                              : alert.severity === 'WATCH'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-cyan-700 dark:text-cyan-300'
                          }
                        >
                          [{alert.severity}]
                        </span>{' '}
                        {alert.patientName || alert.patientUid} — {alert.title}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">{alert.message}</p>
                    </div>
                    <div className="text-right font-mono text-[11px]">
                      <p className="font-semibold text-slate-700 dark:text-cyan-200">
                        {alert.metricHighlight || alert.sourceType}
                      </p>
                      <p
                        className={
                          alert.isAcknowledged
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }
                      >
                        {alert.isAcknowledged ? 'Acknowledged' : 'Active Watch'}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Cryptographic Clinical Audit Ledger (SHA-256) */}
          <div className="glass-panel rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
                  <Lock className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                  Cryptographic Clinical Audit Ledger (SHA-256)
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Tamper-evident hash-chained audit trail across prescriptions, consent approvals, and capacity overrides.
                </p>
              </div>
              <button
                type="button"
                disabled={verifyingChain}
                onClick={handleVerifyLedgerChain}
                className="luminous-cta-btn inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Activity className="h-3.5 w-3.5" />
                {verifyingChain ? 'Verifying ledger...' : 'Verify Ledger Integrity'}
              </button>
            </div>

            {chainResult && (
              <div
                className={`mt-4 flex items-center justify-between rounded-xl border p-3.5 text-xs font-medium ${
                  chainResult.valid
                    ? 'border-emerald-300 bg-emerald-50/90 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-950/45 dark:text-emerald-100'
                    : 'border-rose-300 bg-rose-50/90 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/45 dark:text-rose-100'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  {chainResult.valid
                    ? 'Cryptographic chain intact — zero tampering detected across all ledger blocks.'
                    : 'Chain integrity break detected.'}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {chainResult.checkedBlocks} / {chainResult.totalBlocks} blocks verified
                </span>
              </div>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-y border-cyan-200/70 bg-cyan-50/70 font-semibold text-slate-700 dark:border-cyan-500/25 dark:bg-slate-900/60 dark:text-cyan-100">
                  <tr>
                    <th className="px-3 py-2.5">Block</th>
                    <th className="px-3 py-2.5">Action</th>
                    <th className="px-3 py-2.5">Summary</th>
                    <th className="px-3 py-2.5">Prev Hash → Entry Hash (SHA-256)</th>
                    <th className="px-3 py-2.5 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-200/50 tabular-nums dark:divide-cyan-500/15">
                  {auditHashes.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        No cryptographic SHA-256 ledger blocks recorded yet. Blocks append automatically on clinical actions.
                      </td>
                    </tr>
                  ) : (
                    auditHashes.map((block) => (
                      <tr key={block.id}>
                        <td className="px-3 py-2.5 font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                          #{block.id}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-cyan-50">
                          {formatAuditActionLabel(block.actionType)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                          {block.summary}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {block.prevHash.slice(0, 10)}… →{' '}
                          <span className="text-slate-900 dark:text-cyan-200">
                            {block.entryHash.slice(0, 16)}…
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {new Date(block.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="glass-panel rounded-2xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Physician Credential &amp; Approval Directory
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Review degree, medical license number, department, contact details, and approve or suspend clinical access.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-y border-cyan-200/70 bg-cyan-50/70 text-xs font-semibold text-slate-700 dark:border-cyan-500/25 dark:bg-slate-900/60 dark:text-cyan-100">
                  <tr>
                    <th className="px-4 py-2.5">Physician</th>
                    <th className="px-4 py-2.5">Degree &amp; license</th>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-4 py-2.5">Feedback score</th>
                    <th className="px-4 py-2.5">Verification</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                  {doctors.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        No physician accounts registered yet.
                      </td>
                    </tr>
                  ) : (
                    doctors.map((doc) => (
                      <tr key={doc.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-cyan-50">
                            {doc.fullName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {doc.email || '—'} · {doc.phone || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                          <div>{doc.degree || doc.qualifications}</div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {doc.licenseNumber || 'No license'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {doc.specialty}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-900 dark:text-cyan-100 tabular-nums">
                          {doc.sentimentScore.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {doc.status === 'APPROVED' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              {doc.status === 'PENDING_VERIFICATION'
                                ? 'Pending verification'
                                : 'Suspended'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={updatingId === `doc-${doc.id}`}
                            onClick={() =>
                              handleDoctorUpdate(doc.id, {
                                status: doc.status === 'APPROVED' ? 'SUSPENDED' : 'APPROVED',
                                isVerified: doc.status !== 'APPROVED',
                              })
                            }
                            className={`text-xs font-semibold hover:underline ${
                              doc.status === 'APPROVED'
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {doc.status === 'APPROVED' ? 'Suspend' : 'Approve Physician'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Platform Accounts &amp; Role Permissions
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-y border-cyan-200/70 bg-cyan-50/70 text-xs font-semibold text-slate-700 dark:border-cyan-500/25 dark:bg-slate-900/60 dark:text-cyan-100">
                  <tr>
                    <th className="px-4 py-2.5">User</th>
                    <th className="px-4 py-2.5">Provider</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Account action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        No user accounts registered on the platform yet.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-cyan-50">
                            {u.fullName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {u.email}
                            {u.phone ? ` · ${u.phone}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {u.authProvider === 'GOOGLE' ? 'Google OAuth' : 'Manual'}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Change role for ${u.fullName}`}
                            value={u.role}
                            disabled={updatingId === `user-${u.id}`}
                            onChange={(e) =>
                              handleUserUpdate(u.id, { role: e.target.value as UserRole })
                            }
                            className="rounded-xl border border-cyan-200/80 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50"
                          >
                            <option value="PATIENT">Patient</option>
                            <option value="DOCTOR">Doctor</option>
                            <option value="ADMIN">Admin</option>
                          </select>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span
                            className={
                              u.status === 'ACTIVE'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : u.status === 'PENDING_VERIFICATION'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-rose-700 dark:text-rose-300'
                            }
                          >
                            {u.status === 'ACTIVE'
                              ? 'Active'
                              : u.status === 'PENDING_VERIFICATION'
                                ? 'Pending verification'
                                : 'Suspended'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={updatingId === `user-${u.id}`}
                            onClick={() =>
                              handleUserUpdate(u.id, {
                                status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                              })
                            }
                            className={`text-xs font-semibold hover:underline ${
                              u.status === 'ACTIVE'
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'waitlist' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="glass-panel rounded-2xl p-6 lg:col-span-7">
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Active Waitlist Queue &amp; Manual Overrides
            </h2>
            {waitlistedQueue.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No patients currently waiting across any clinic windows.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {waitlistedQueue.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-cyan-50">
                        <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                          WL #{item.waitlistPosition}
                        </span>{' '}
                        · {item.patientName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {item.doctorName} ({item.specialty}) · {item.slotDate} {item.startTime} · Priority:{' '}
                        {item.priorityLevel === 'EMERGENCY' ? 'Urgent' : 'Standard'}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={updatingId === `wl-${item.id}`}
                        onClick={() =>
                          handleWaitlistOverride(
                            item.id,
                            item.priorityLevel === 'EMERGENCY'
                              ? 'SET_STANDARD'
                              : 'SET_EMERGENCY',
                          )
                        }
                        className="text-xs font-medium text-slate-600 hover:underline dark:text-slate-300"
                      >
                        {item.priorityLevel === 'EMERGENCY'
                          ? 'Set standard'
                          : 'Flag urgent'}
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === `wl-${item.id}`}
                        onClick={() => handleWaitlistOverride(item.id, 'PROMOTE_NOW')}
                        className="luminous-cta-btn inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
                      >
                        Promote now
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-2xl p-6 lg:col-span-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Waitlist Promotion History
            </h2>
            <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
              {waitlistLogs.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No automated waitlist promotion events logged yet.
                </p>
              ) : (
                waitlistLogs.map((log) => (
                  <div key={log.id} className="py-3">
                    <p className="text-xs font-medium text-slate-900 dark:text-cyan-50">
                      {log.message}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Slot #{log.slotId} · {new Date(log.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'reviews' && (
        <div className="glass-panel rounded-2xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
            Patient Reviews &amp; Moderation
          </h2>
          <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
            {reviews.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No patient reviews submitted yet.
              </p>
            ) : (
              reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-cyan-50">
                      {rev.patientName} · {rev.rating} ★ · Sentiment{' '}
                      {rev.sentimentLabel === 'POSITIVE'
                        ? 'Positive'
                        : rev.sentimentLabel === 'NEGATIVE'
                          ? 'Negative'
                          : 'Neutral'}{' '}
                      ({Math.round(rev.sentimentScore * 100)}%)
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {rev.comment}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={updatingId === `rev-${rev.id}`}
                    onClick={() => handleFlagReview(rev.id, !rev.isFlagged)}
                    className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                      rev.isFlagged
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    {rev.isFlagged ? 'Unflag review' : 'Flag review'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
