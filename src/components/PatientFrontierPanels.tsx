import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  Camera,
  CheckCircle2,
  CreditCard,
  Eye,
  FileClock,
  FileText,
  Flame,
  Languages,
  MapPin,
  Pill,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  SunMoon,
  TrendingUp,
  Truck,
  UploadCloud,
  Volume2,
  Watch,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  Doctor,
  ExtractedReportMetric,
  MedicationItem,
  PatientDashboardData,
  PrescriptionRecord,
} from '../types.ts';
import {
  GlowingBarChart,
  GlowingRadialGauge,
  GlowingSplineChart,
} from './GlowingCharts.tsx';

interface PatientGlowingOverviewProps {
  dashboard: PatientDashboardData;
  doctors: Doctor[];
  onSelectDoctorSpecialty: (specialty: string) => void;
  onJumpToWayfinding: (appointmentId: number) => void;
}

export const PatientGlowingOverview: React.FC<PatientGlowingOverviewProps> = ({
  dashboard,
  doctors,
  onSelectDoctorSpecialty,
  onJumpToWayfinding,
}) => {
  const topDoctors = doctors
    .filter((d) => d.aiTopRecommended && !d.isUnavailableToday)
    .slice(0, 3);
  const waitlistItems = dashboard.appointments.filter((a) => a.status === 'WAITLISTED');
  const nextConfirmed = dashboard.appointments.find((a) => a.status === 'CONFIRMED');

  return (
    <section className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Glowing Health Vitality Score & Streak Ring */}
        <div className="glass-panel-warm flex flex-col items-center justify-between rounded-2xl p-6 lg:col-span-4">
          <div className="flex w-full items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                Vitality &amp; Medication Adherence
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Daily vitals and prescribed dose completion
              </p>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
              <Flame className="h-4 w-4 text-sky-500 dark:text-cyan-300" />
              {dashboard.analytics.streakDays}d streak
            </span>
          </div>

          <div className="my-4">
            <GlowingRadialGauge
              value={dashboard.analytics.vitalityScore}
              label="Health Vitality Score"
              sublabel={`${dashboard.analytics.priorityCredits} priority credits`}
              size={156}
              accent="cyan"
            />
          </div>

          <div className="grid w-full grid-cols-3 gap-2 border-t border-cyan-200/60 pt-3 text-center text-xs dark:border-cyan-500/20">
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Steps
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
                {dashboard.vitalStreaks[0]
                  ? dashboard.vitalStreaks[0].steps.toLocaleString()
                  : '—'}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Resting HR
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
                {dashboard.vitalStreaks[0]
                  ? `${dashboard.vitalStreaks[0].restingHr} bpm`
                  : '—'}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                SpO2
              </span>
              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {dashboard.vitalStreaks[0]
                  ? `${dashboard.vitalStreaks[0].spo2}%`
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Glowing Monthly Medical Spend & Wellness Spline */}
        <div className="glass-panel rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Monthly Consultation Spend &amp; Wellness Index
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Monthly expenditure (Rs.) compared with overall wellness trend
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
              Rs. {dashboard.analytics.totalSpent} YTD
            </span>
          </div>
          <div className="mt-4">
            <GlowingSplineChart
              data={dashboard.analytics.monthlySpendTrend}
              xKey="month"
              yKey="spend"
              seriesName="Spend (Rs.)"
              secondaryKey="wellness"
              secondaryName="Wellness Score"
              height={220}
            />
          </div>
        </div>

        {/* Glowing Department Visit Breakdown */}
        <div className="glass-panel rounded-2xl p-6 lg:col-span-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
            Department Visits
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Spend &amp; consultation volume
          </p>
          <div className="mt-4">
            {dashboard.analytics.visitsByDepartment.length === 0 ? (
              <div className="flex h-[220px] items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
                Book a consultation to populate department charts.
              </div>
            ) : (
              <GlowingBarChart
                data={dashboard.analytics.visitsByDepartment}
                xKey="department"
                barKey="spend"
                barName="Spend (Rs.)"
                height={220}
              />
            )}
          </div>
        </div>
      </div>

      {/* Live Waitlist Queue Tracker + AI Top-Recommended Specialists */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="glass-panel rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-cyan-200/60 pb-3 dark:border-cyan-500/20">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
              Live Waitlist &amp; Next Visit Tracker
            </h3>
            {nextConfirmed && (
              <button
                type="button"
                onClick={() => onJumpToWayfinding(nextConfirmed.id)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
              >
                <MapPin className="h-3.5 w-3.5" />
                Navigate to suite
              </button>
            )}
          </div>

          {waitlistItems.length === 0 ? (
            <div className="py-5 text-xs text-slate-600 dark:text-slate-300">
              {nextConfirmed ? (
                <div className="space-y-1">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                    Confirmed next: {nextConfirmed.doctorName} ({nextConfirmed.specialty})
                  </p>
                  <p className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {nextConfirmed.slotDate} · {nextConfirmed.startTime}–{nextConfirmed.endTime} · Turn window ~{nextConfirmed.arrivalWindowMins || 20}m
                  </p>
                </div>
              ) : (
                'No active waitlist queues. Slots confirm immediately when seats are open.'
              )}
            </div>
          ) : (
            <div className="mt-3 divide-y divide-cyan-200/50 dark:divide-cyan-500/20">
              {waitlistItems.map((wl) => (
                <div key={wl.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-cyan-50">
                      {wl.doctorName} ({wl.specialty})
                    </p>
                    <p className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {wl.slotDate} {wl.startTime}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                    WL #{wl.waitlistPosition}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-cyan-200/60 pb-3 dark:border-cyan-500/20">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
              Top-Rated Specialists
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Ranked by verified patient feedback
            </span>
          </div>
          {topDoctors.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No verified specialists are currently available. Once a physician registers and is cleared, their availability will appear here.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {topDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between rounded-xl border border-cyan-200/70 bg-white/75 p-3.5 dark:border-cyan-500/25 dark:bg-slate-900/65"
                >
                  <div>
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-cyan-50">
                      {doc.fullName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{doc.specialty}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                      {doc.sentimentScore.toFixed(2)} ★
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectDoctorSpecialty(doc.specialty)}
                      className="font-semibold text-sky-700 hover:underline dark:text-cyan-300"
                    >
                      Book
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * #11 DermaScan Lite Panel
 * ========================================================================== */
export const DermaScanPanel: React.FC<{
  dashboard: PatientDashboardData;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ dashboard, onRefresh, onNotify }) => {
  const [scanTarget, setScanTarget] = useState<
    'SKIN_RASH' | 'FACIAL_PALLOR' | 'SCLERA_JAUNDICE'
  >('SKIN_RASH');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [scanning, setScanning] = useState(false);

  async function runDermaText(e: React.FormEvent) {
    e.preventDefault();
    if (!clinicalNotes.trim()) return;
    setScanning(true);
    try {
      const res = await authFetch('/api/patient/derma-scan', {
        method: 'POST',
        body: JSON.stringify({ scanTarget, clinicalNotes: clinicalNotes.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'DermaScan failed.');
      onNotify(`Screening complete: ${data.dermaScan.urgencyLabel} priority.`, 'success');
      setClinicalNotes('');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save visual check.', 'error');
    } finally {
      setScanning(false);
    }
  }

  function handleDermaPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1];
        const res = await authFetch('/api/patient/derma-scan', {
          method: 'POST',
          body: JSON.stringify({
            scanTarget,
            clinicalNotes: clinicalNotes.trim() || `Uploaded ${scanTarget.toLowerCase()} check`,
            imageBase64: base64,
            mimeType: file.type || 'image/jpeg',
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'DermaScan image check failed.');
        onNotify(`Optical check logged (${data.dermaScan.urgencyLabel}).`, 'success');
        setClinicalNotes('');
        onRefresh();
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'DermaScan error.', 'error');
      } finally {
        setScanning(false);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="glass-panel rounded-2xl p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
            Skin, Pallor &amp; Jaundice Visual Screening
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Document skin rash changes, facial pallor, or eye discoloration between scheduled clinic appointments.
          </p>
        </div>
        <Eye className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
      </div>

      <form onSubmit={runDermaText} className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scanTarget}
            onChange={(e) =>
              setScanTarget(
                e.target.value as 'SKIN_RASH' | 'FACIAL_PALLOR' | 'SCLERA_JAUNDICE',
              )
            }
            className="rounded-xl border border-cyan-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
          >
            <option value="SKIN_RASH">Skin rash border progression</option>
            <option value="FACIAL_PALLOR">Facial anemia pallor check</option>
            <option value="SCLERA_JAUNDICE">Sclera jaundice micro-check</option>
          </select>

          <label className="luminous-cta-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold">
            <Camera className="h-3.5 w-3.5" />
            {scanning ? 'Analyzing...' : 'Upload optical photo'}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleDermaPhoto}
              className="hidden"
            />
          </label>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
            placeholder="Describe visual shift (e.g., erythema expanding 2cm on forearm, mild warmth)..."
            className="flex-1 rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
          />
          <button
            type="submit"
            disabled={scanning || !clinicalNotes.trim()}
            className="rounded-xl border border-cyan-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
          >
            Log check
          </button>
        </div>
      </form>

      <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
        {dashboard.dermaScans.length === 0 ? (
          <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
            No visual screening entries recorded yet.
          </p>
        ) : (
          dashboard.dermaScans.map((scan) => (
            <div key={scan.id} className="space-y-1 py-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-cyan-50">
                  {scan.scanTarget.replace(/_/g, ' ')} · {scan.urgencyLabel}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {new Date(scan.createdAt).toLocaleDateString()}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                Pallor: {scan.pallorRisk} · Jaundice: {scan.jaundiceRisk} · {scan.rashProgression}
              </p>
              <p className="text-cyan-700 dark:text-cyan-300">{scan.recommendation}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * #16 Circadian Scheduler + #20 Vital Streak Wearable Sync
 * ========================================================================== */
export const CircadianAndVitalPanels: React.FC<{
  dashboard: PatientDashboardData;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ dashboard, onRefresh, onNotify }) => {
  // Circadian state
  const [selectedRxId, setSelectedRxId] = useState<number>(
    dashboard.prescriptions[0]?.id ?? 0,
  );
  const [wakeTime, setWakeTime] = useState('06:45');
  const [breakfastTime, setBreakfastTime] = useState('08:00');
  const [dinnerTime, setDinnerTime] = useState('19:30');
  const [sleepTime, setSleepTime] = useState('22:30');
  const [savingCircadian, setSavingCircadian] = useState(false);

  // Vital Streak sync state
  const latestVital = dashboard.vitalStreaks[0];
  const [steps, setSteps] = useState(latestVital ? String(latestVital.steps) : '');
  const [restingHr, setRestingHr] = useState(latestVital ? String(latestVital.restingHr) : '');
  const [spo2, setSpo2] = useState(latestVital ? String(latestVital.spo2) : '');
  const [sleepHours, setSleepHours] = useState(latestVital ? String(latestVital.sleepHours) : '');
  const [medsTakenToday, setMedsTakenToday] = useState(true);
  const [syncingVitals, setSyncingVitals] = useState(false);

  async function handleGenerateCircadian(e: React.FormEvent) {
    e.preventDefault();
    const rxId = selectedRxId || dashboard.prescriptions[0]?.id;
    if (!rxId) {
      onNotify('Issue or receive a digital prescription first.', 'info');
      return;
    }
    setSavingCircadian(true);
    try {
      const res = await authFetch('/api/patient/circadian-schedule', {
        method: 'POST',
        body: JSON.stringify({
          prescriptionId: rxId,
          wakeTime,
          breakfastTime,
          dinnerTime,
          sleepTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Circadian sync failed.');
      onNotify('Absorption-optimal circadian medication schedule generated.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Circadian error.', 'error');
    } finally {
      setSavingCircadian(false);
    }
  }

  async function handleSyncVitalStreak(e: React.FormEvent) {
    e.preventDefault();
    setSyncingVitals(true);
    try {
      const res = await authFetch('/api/patient/vital-streak', {
        method: 'POST',
        body: JSON.stringify({
          steps: Number(steps),
          restingHr: Number(restingHr),
          spo2: Number(spo2),
          sleepHours: Number(sleepHours),
          medsTakenToday,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Vital streak sync failed.');
      onNotify(
        `Vital Streak synced! Vitality Score ${data.vitalStreak.vitalityScore}% (${data.vitalStreak.streakDays}d streak, ${data.vitalStreak.priorityCredits} priority credits).`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Vital sync error.', 'error');
    } finally {
      setSyncingVitals(false);
    }
  }

  const latestSchedule = dashboard.circadianSchedules[0];
  let parsedSlots: Array<{
    time: string;
    phase: string;
    medication: string;
    dosage: string;
    absorptionRule: string;
  }> = [];
  if (latestSchedule) {
    try {
      parsedSlots = JSON.parse(latestSchedule.scheduleJson);
    } catch {
      parsedSlots = [];
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* #16 Chronobiology & Circadian Medication Scheduler */}
      <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Daily Medication Timing Schedule
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Aligns your active prescriptions with your daily wake, meal, and sleep times for consistent absorption.
            </p>
          </div>
          <SunMoon className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
        </div>

        <form onSubmit={handleGenerateCircadian} className="mt-4 space-y-3">
          {dashboard.prescriptions.length > 0 && (
            <select
              value={selectedRxId || dashboard.prescriptions[0].id}
              onChange={(e) => setSelectedRxId(Number(e.target.value))}
              className="w-full rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
            >
              {dashboard.prescriptions.map((rx) => (
                <option key={rx.id} value={rx.id}>
                  Rx #{rx.id} — {rx.diagnosis} ({rx.doctorName})
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="text-[11px] text-slate-600 dark:text-slate-300">
              Wake
              <input
                type="time"
                value={wakeTime}
                onChange={(e) => setWakeTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-cyan-200 bg-white px-2 py-1 font-mono text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
            <label className="text-[11px] text-slate-600 dark:text-slate-300">
              Breakfast
              <input
                type="time"
                value={breakfastTime}
                onChange={(e) => setBreakfastTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-cyan-200 bg-white px-2 py-1 font-mono text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
            <label className="text-[11px] text-slate-600 dark:text-slate-300">
              Dinner
              <input
                type="time"
                value={dinnerTime}
                onChange={(e) => setDinnerTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-cyan-200 bg-white px-2 py-1 font-mono text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
            <label className="text-[11px] text-slate-600 dark:text-slate-300">
              Sleep
              <input
                type="time"
                value={sleepTime}
                onChange={(e) => setSleepTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-cyan-200 bg-white px-2 py-1 font-mono text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={savingCircadian || dashboard.prescriptions.length === 0}
            className="luminous-cta-btn rounded-xl px-4 py-2 text-xs font-semibold"
          >
            {savingCircadian ? 'Calculating circadian timing...' : 'Generate circadian timeline'}
          </button>
        </form>

        <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
          {parsedSlots.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
              Select a prescription above to map absorption-optimal timing.
            </p>
          ) : (
            parsedSlots.map((slot, idx) => (
              <div key={idx} className="flex items-start gap-3 py-2.5 text-xs">
                <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                  {slot.time}
                </span>
                <div>
                  <p className="font-semibold text-slate-900 dark:text-cyan-50">
                    {slot.medication} ({slot.dosage}) · {slot.phase}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">{slot.absorptionRule}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* #20 Vital Streak Wearable & Adherence Ring */}
      <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Daily Vitals &amp; Medication Adherence
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Record daily steps, resting heart rate, oxygen saturation, sleep duration, and dose adherence to keep your care record current.
            </p>
          </div>
          <Watch className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
        </div>

        <form onSubmit={handleSyncVitalStreak} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="text-xs text-slate-600 dark:text-slate-300">
              Steps
              <input
                type="number"
                required
                min={0}
                placeholder="e.g. 7500"
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
                className="mt-1 w-full rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-300">
              Resting HR
              <input
                type="number"
                required
                min={30}
                max={220}
                placeholder="e.g. 70"
                value={restingHr}
                onChange={(e) => setRestingHr(e.target.value)}
                className="mt-1 w-full rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-300">
              SpO2 (%)
              <input
                type="number"
                required
                min={60}
                max={100}
                placeholder="e.g. 98"
                value={spo2}
                onChange={(e) => setSpo2(e.target.value)}
                className="mt-1 w-full rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-300">
              Sleep (hrs)
              <input
                type="number"
                required
                min={0}
                max={24}
                step="0.5"
                placeholder="e.g. 7.5"
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                className="mt-1 w-full rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={medsTakenToday}
              onChange={(e) => setMedsTakenToday(e.target.checked)}
              className="rounded border-cyan-300 accent-cyan-600"
            />
            Completed prescribed doses today (+5 priority booking credits)
          </label>

          <button
            type="submit"
            disabled={syncingVitals}
            className="luminous-cta-btn rounded-xl px-4 py-2 text-xs font-semibold"
          >
            {syncingVitals ? 'Saving daily vitals...' : 'Save Daily Vitals & Adherence'}
          </button>
        </form>

        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-cyan-200/60 pt-4 text-center dark:border-cyan-500/20">
          <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/25 dark:bg-slate-900/65">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Vitality Score</p>
            <p className="mt-1 font-mono text-lg font-bold text-cyan-700 dark:text-cyan-300 tabular-nums">
              {dashboard.analytics.vitalityScore}%
            </p>
          </div>
          <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/25 dark:bg-slate-900/65">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Streak</p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-cyan-50 tabular-nums">
              {dashboard.analytics.streakDays} days
            </p>
          </div>
          <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/25 dark:bg-slate-900/65">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Credits</p>
            <p className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {dashboard.analytics.priorityCredits}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * #15 Indoor Wayfinding + #13 Pharmacy Bio-Equivalent Radar + #12 Insurance Copilot
 * ========================================================================== */
export const LogisticsAndCoveragePanels: React.FC<{
  dashboard: PatientDashboardData;
  initialApptId?: number | null;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ dashboard, initialApptId, onRefresh, onNotify }) => {
  // #15 Wayfinding
  const activeAppts = dashboard.appointments.filter((a) => a.status !== 'CANCELLED');
  const [wayfindingApptId, setWayfindingApptId] = useState<number>(
    initialApptId || activeAppts[0]?.id || 0,
  );
  const [wayfindingRoute, setWayfindingRoute] = useState<{
    wing: string;
    floor: string;
    room: string;
    walkMins: number;
    doctorName: string;
    queueTurnMins: number;
    steps: string[];
  } | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);

  // #13 Pharmacy Radar
  const [pharmRxId, setPharmRxId] = useState<number>(dashboard.prescriptions[0]?.id ?? 0);
  const [pharmQuote, setPharmQuote] = useState<{
    pharmacyName: string;
    distanceKm: number;
    estimatedSavings: number;
    genericAlternatives: Array<{
      prescribed: string;
      genericName: string;
      brandPrice: number;
      genericPrice: number;
      savings: number;
      stockStatus: string;
    }>;
  } | null>(null);
  const [loadingPharm, setLoadingPharm] = useState(false);

  // #12 Insurance Copilot
  const [insurer, setInsurer] = useState('');
  const [planTier, setPlanTier] = useState('Gold Cashless');
  const [diagInput, setDiagInput] = useState(
    dashboard.prescriptions[0]?.diagnosis || '',
  );
  const [testsInput, setTestsInput] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  async function handleFetchWayfinding(apptId: number) {
    if (!apptId) return;
    setLoadingRoute(true);
    try {
      const res = await authFetch(`/api/patient/wayfinding/${apptId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Wayfinding unavailable.');
      setWayfindingRoute(data.route);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Wayfinding error.', 'error');
    } finally {
      setLoadingRoute(false);
    }
  }

  async function handlePharmacyRadar(dispatchDelivery: boolean) {
    const rxId = pharmRxId || dashboard.prescriptions[0]?.id;
    if (!rxId) {
      onNotify('Select an issued prescription first.', 'info');
      return;
    }
    setLoadingPharm(true);
    try {
      const res = await authFetch('/api/patient/pharmacy-radar', {
        method: 'POST',
        body: JSON.stringify({ prescriptionId: rxId, dispatchDelivery }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Pharmacy radar failed.');
      setPharmQuote(data.quote);
      if (dispatchDelivery) {
        onNotify(
          `Dispatched bio-equivalent pack from ${data.quote.pharmacyName} (Saved Rs. ${data.quote.estimatedSavings}).`,
          'success',
        );
        onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Pharmacy radar error.', 'error');
    } finally {
      setLoadingPharm(false);
    }
  }

  async function handleInsurancePreAuth(e: React.FormEvent) {
    e.preventDefault();
    if (!diagInput.trim()) return;
    setSubmittingClaim(true);
    try {
      const res = await authFetch('/api/patient/insurance-preauth', {
        method: 'POST',
        body: JSON.stringify({
          policyProvider: insurer,
          planTier,
          diagnosisOrSymptoms: diagInput.trim(),
          orderedTests: testsInput.trim(),
          consultationFee: 850,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Insurance pre-auth failed.');
      onNotify(
        `ICD-10 ${data.claim.icd10Code} pre-auth ready: Rs. ${data.claim.outOfPocketCost} estimated out-of-pocket.`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Pre-auth error.', 'error');
    } finally {
      setSubmittingClaim(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* #15 Indoor Hospital Wayfinding SVG Map */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Hospital Wing &amp; Consultation Room Guide
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Check wing, floor level, elevator bank, and estimated waiting room turn time inside the medical center.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeAppts.length > 0 && (
              <select
                value={wayfindingApptId || activeAppts[0].id}
                onChange={(e) => setWayfindingApptId(Number(e.target.value))}
                className="rounded-xl border border-cyan-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
              >
                {activeAppts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.doctorName} ({a.specialty} · {a.slotDate})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={loadingRoute || activeAppts.length === 0}
              onClick={() => handleFetchWayfinding(wayfindingApptId || activeAppts[0]?.id)}
              className="luminous-cta-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold"
            >
              <MapPin className="h-3.5 w-3.5" />
              {loadingRoute ? 'Routing...' : 'Show indoor route'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-cyan-200/70 bg-slate-950/90 p-4 lg:col-span-7">
            <svg viewBox="0 0 640 240" className="h-52 w-full">
              <defs>
                <linearGradient id="routeGlow" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#00F5D4" />
                  <stop offset="50%" stopColor="#3A86FF" />
                  <stop offset="100%" stopColor="#7B2CBF" />
                </linearGradient>
              </defs>
              {/* Wing Blocks */}
              <rect x="20" y="150" width="140" height="68" rx="10" fill="#0b2834" stroke="#00f5d4" strokeOpacity="0.45" />
              <text x="90" y="182" textAnchor="middle" fill="#e0f2fe" fontSize="11" fontWeight="600">
                Main Glass Atrium
              </text>
              <text x="90" y="198" textAnchor="middle" fill="#67e8f9" fontSize="9">
                Check-In Kiosk A
              </text>

              <rect x="220" y="150" width="140" height="68" rx="10" fill="#0b2834" stroke="#3a86ff" strokeOpacity="0.5" />
              <text x="290" y="182" textAnchor="middle" fill="#e0f2fe" fontSize="11" fontWeight="600">
                Elevator Bank B
              </text>
              <text x="290" y="198" textAnchor="middle" fill="#93c5fd" fontSize="9">
                Express Clinical Lift
              </text>

              <rect x="220" y="24" width="160" height="66" rx="10" fill="#0b2834" stroke="#7b2cbf" strokeOpacity="0.5" />
              <text x="300" y="54" textAnchor="middle" fill="#e0f2fe" fontSize="11" fontWeight="600">
                Lab &amp; 24x7 Pharmacy
              </text>
              <text x="300" y="70" textAnchor="middle" fill="#c4b5fd" fontSize="9">
                40m opposite lift
              </text>

              <rect x="440" y="24" width="176" height="96" rx="12" fill="#0d3544" stroke="#00f5d4" strokeWidth="1.5" />
              <text x="528" y="60" textAnchor="middle" fill="#00f5d4" fontSize="12" fontWeight="700">
                {wayfindingRoute?.room || 'Suite 204'}
              </text>
              <text x="528" y="78" textAnchor="middle" fill="#f0fdfa" fontSize="10">
                {wayfindingRoute?.wing || 'Heart & Vascular Pavilion'}
              </text>
              <text x="528" y="96" textAnchor="middle" fill="#99f6e4" fontSize="9">
                {wayfindingRoute?.floor || 'Level 2 · East'}
              </text>

              {/* Glowing Indoor Path */}
              <path
                d="M 160 184 L 220 184 L 290 150 L 290 120 L 528 120"
                fill="none"
                stroke="url(#routeGlow)"
                strokeWidth="4"
                strokeDasharray="8 5"
              />
              <circle cx="90" cy="150" r="5" fill="#00F5D4" />
              <circle cx="528" cy="120" r="6" fill="#00F5D4" />
            </svg>
          </div>

          <div className="space-y-3 lg:col-span-5">
            {wayfindingRoute ? (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-cyan-50">
                    {wayfindingRoute.doctorName}
                  </span>
                  <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                    {wayfindingRoute.walkMins}m walk · Turn in {wayfindingRoute.queueTurnMins}m
                  </span>
                </div>
                <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  {wayfindingRoute.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                        {idx + 1}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <div className="flex h-full flex-col justify-center space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-900 dark:text-cyan-50">
                  Ready for live turn-by-turn floor guidance
                </p>
                <p>
                  Select an appointment and click &ldquo;Show indoor route&rdquo; to compute elevator bank, wing beacons, and live consultation queue turn timing.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* #13 Autonomous Pharmacy Stock & Generic Bio-Equivalent Radar */}
        <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Pharmacy Availability &amp; Generic Equivalents
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Compare prescribed brand costs against verified generic equivalents and arrange 24-hour pharmacy pickup or delivery.
              </p>
            </div>
            <Pill className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {dashboard.prescriptions.length > 0 && (
              <select
                value={pharmRxId || dashboard.prescriptions[0].id}
                onChange={(e) => setPharmRxId(Number(e.target.value))}
                className="flex-1 rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
              >
                {dashboard.prescriptions.map((rx) => (
                  <option key={rx.id} value={rx.id}>
                    Rx #{rx.id} — {rx.diagnosis}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={loadingPharm || dashboard.prescriptions.length === 0}
              onClick={() => handlePharmacyRadar(false)}
              className="rounded-xl border border-cyan-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
            >
              Check bio-equivalents
            </button>
            <button
              type="button"
              disabled={loadingPharm || dashboard.prescriptions.length === 0}
              onClick={() => handlePharmacyRadar(true)}
              className="luminous-cta-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              <Truck className="h-3.5 w-3.5" />
              Dispatch delivery
            </button>
          </div>

          {pharmQuote && (
            <div className="mt-4 space-y-2 rounded-xl border border-cyan-200/70 bg-cyan-50/50 p-3.5 text-xs dark:border-cyan-500/25 dark:bg-slate-900/70">
              <div className="flex items-center justify-between font-semibold">
                <span className="text-slate-900 dark:text-cyan-50">{pharmQuote.pharmacyName}</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                  Save Rs. {pharmQuote.estimatedSavings}
                </span>
              </div>
              {pharmQuote.genericAlternatives.map((g, i) => (
                <div key={i} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>
                    {g.prescribed} → <strong className="text-slate-900 dark:text-cyan-100">{g.genericName}</strong> ({g.stockStatus})
                  </span>
                  <span className="font-mono tabular-nums">
                    Rs. {g.brandPrice} → <strong className="text-emerald-700 dark:text-emerald-300">Rs. {g.genericPrice}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          {dashboard.pharmacyOrders.length > 0 && (
            <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
              {dashboard.pharmacyOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-cyan-50">
                      {o.pharmacyName} (Rx #{o.prescriptionId})
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Status: {o.deliveryStatus} · {o.distanceKm} km away
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    -Rs. {o.estimatedSavings} saved
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* #12 Smart Insurance & Cashless Pre-Authorization Copilot */}
        <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Insurance Coverage &amp; Pre-Authorization Estimator
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Maps diagnoses to standard ICD-10 billing codes and calculates estimated cashless coverage and out-of-pocket costs.
              </p>
            </div>
            <CreditCard className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
          </div>

          <form onSubmit={handleInsurancePreAuth} className="mt-4 space-y-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                value={insurer}
                onChange={(e) => setInsurer(e.target.value)}
                placeholder="Insurance provider"
                className="rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
              <select
                value={planTier}
                onChange={(e) => setPlanTier(e.target.value)}
                className="rounded-xl border border-cyan-200 bg-white px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              >
                <option value="Gold Cashless">Gold Cashless (85% cover)</option>
                <option value="Platinum Zero-Deductible">Platinum Zero-Deductible (90% cover)</option>
                <option value="Silver Standard">Silver Standard (75% cover)</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={diagInput}
              onChange={(e) => setDiagInput(e.target.value)}
              placeholder="Diagnosis or clinical indication"
              className="w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={testsInput}
                onChange={(e) => setTestsInput(e.target.value)}
                placeholder="Ordered lab / imaging tests"
                className="flex-1 rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
              <button
                type="submit"
                disabled={submittingClaim}
                className="luminous-cta-btn whitespace-nowrap rounded-xl px-4 py-1.5 text-xs font-semibold"
              >
                {submittingClaim ? 'Estimating...' : 'Run pre-auth check'}
              </button>
            </div>
          </form>

          <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
            {dashboard.insuranceClaims.length === 0 ? (
              <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                No cashless pre-authorization estimates yet.
              </p>
            ) : (
              dashboard.insuranceClaims.map((claim) => (
                <div key={claim.id} className="space-y-1 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-cyan-50">
                      <span className="font-mono text-cyan-700 dark:text-cyan-300">
                        {claim.icd10Code}
                      </span>{' '}
                      · {claim.diagnosisLabel}
                    </span>
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      Out-of-pocket Rs. {claim.outOfPocketCost} / Rs. {claim.estimatedTotalCost}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    {claim.policyProvider} ({claim.planTier}) · Covered Rs. {claim.coveredAmount} · {claim.preAuthStatus.replace(/_/g, ' ')}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">{claim.packetSummary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * #19 Multilingual Voice-to-Vernacular Prescription Translator
 * ========================================================================== */
export const MultilingualRxTranslator: React.FC<{
  prescription: PrescriptionRecord;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ prescription, onNotify }) => {
  const [language, setLanguage] = useState('Hindi');
  const [translating, setTranslating] = useState(false);
  const [translation, setTranslation] = useState<{
    language: string;
    translatedDiagnosis: string;
    translatedInstructions: string;
    spokenSummary: string;
  } | null>(null);

  async function handleTranslate() {
    setTranslating(true);
    try {
      const res = await authFetch('/api/patient/translate-rx', {
        method: 'POST',
        body: JSON.stringify({ prescriptionId: prescription.id, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Translation failed.');
      setTranslation(data.translation);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Translation error.', 'error');
    } finally {
      setTranslating(false);
    }
  }

  function handleSpeakAloud() {
    if (!translation || !('speechSynthesis' in window)) {
      onNotify('Audio playback unavailable in this browser.', 'info');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(translation.spokenSummary);
    const langCodeMap: Record<string, string> = {
      Hindi: 'hi-IN',
      Spanish: 'es-ES',
      Tamil: 'ta-IN',
      Bengali: 'bn-IN',
      Arabic: 'ar-SA',
      French: 'fr-FR',
    };
    utter.lang = langCodeMap[translation.language] || 'en-US';
    window.speechSynthesis.speak(utter);
  }

  let medsCount = 0;
  try {
    medsCount = (JSON.parse(prescription.medicationsJson) as MedicationItem[]).length;
  } catch {
    medsCount = 0;
  }

  return (
    <div className="space-y-2 rounded-xl border border-cyan-200/70 bg-cyan-50/50 p-3 text-xs dark:border-cyan-500/25 dark:bg-slate-900/65">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-cyan-100">
          <Languages className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
          Prescription Language Translation ({medsCount} med{medsCount === 1 ? '' : 's'})
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-lg border border-cyan-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
          >
            {['Hindi', 'Spanish', 'Tamil', 'Bengali', 'Arabic', 'French'].map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={translating}
            onClick={handleTranslate}
            className="rounded-lg border border-cyan-300 bg-white px-2.5 py-1 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/35 dark:bg-slate-800 dark:text-cyan-200"
          >
            {translating ? 'Translating...' : 'Translate'}
          </button>
          {translation && (
            <button
              type="button"
              onClick={handleSpeakAloud}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-cyan-700"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Listen aloud
            </button>
          )}
        </div>
      </div>

      {translation && (
        <div className="space-y-1 border-t border-cyan-200/60 pt-2 dark:border-cyan-500/20">
          <p className="font-semibold text-slate-900 dark:text-cyan-50">
            [{translation.language}] {translation.translatedDiagnosis}
          </p>
          <p className="text-slate-700 dark:text-slate-200">
            {translation.translatedInstructions}
          </p>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * Longitudinal RecordPulse Timeline + Biomarker Trajectory & Silent-Trend Predictor
 * + Clinical Guideline & Readmission Risk Sentinel
 * ========================================================================== */
const TRACKED_BIOMARKERS = [
  'HbA1c',
  'LDL Cholesterol',
  'Hemoglobin',
  'Serum Creatinine',
  'TSH',
];

export const RecordPulseTimelineAndBiomarkerPanel: React.FC<{
  dashboard: PatientDashboardData;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ dashboard, onRefresh, onNotify }) => {
  const [selectedMarker, setSelectedMarker] = useState<string>('HbA1c');
  const [newReadingVal, setNewReadingVal] = useState('');
  const [newReadingMonth, setNewReadingMonth] = useState(
    new Date().toISOString().slice(0, 7),
  );
  const [savingBiomarker, setSavingBiomarker] = useState(false);

  const [timelineFilter, setTimelineFilter] = useState<string>('ALL');
  const [timelineQuery, setTimelineQuery] = useState('');

  const seriesData = useMemo(() => {
    return (dashboard.biomarkerLogs ?? [])
      .filter((b) => b.biomarkerName === selectedMarker)
      .slice()
      .sort((a, b) => a.recordedMonth.localeCompare(b.recordedMonth));
  }, [dashboard.biomarkerLogs, selectedMarker]);

  const latestReading = seriesData[seriesData.length - 1];

  const filteredTimeline = useMemo(() => {
    return (dashboard.longitudinalTimeline ?? []).filter((item) => {
      if (timelineFilter !== 'ALL' && item.category !== timelineFilter) return false;
      if (timelineQuery.trim()) {
        const q = timelineQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.severity.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [dashboard.longitudinalTimeline, timelineFilter, timelineQuery]);

  async function handleLogBiomarker(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(newReadingVal);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      onNotify('Enter a valid positive biomarker value.', 'error');
      return;
    }
    setSavingBiomarker(true);
    try {
      const res = await authFetch('/api/patient/biomarkers', {
        method: 'POST',
        body: JSON.stringify({
          biomarkerName: selectedMarker,
          value: numeric,
          recordedMonth: newReadingMonth,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log biomarker.');
      onNotify(
        `Logged ${selectedMarker} ${data.biomarker.value} ${data.biomarker.unit} (${data.biomarker.silentTrendStatus.replace(/_/g, ' ')}).`,
        data.biomarker.silentTrendStatus === 'STABLE' ? 'success' : 'info',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Biomarker error.', 'error');
    } finally {
      setSavingBiomarker(false);
    }
  }

  const sentinel = dashboard.readmissionSentinel;

  return (
    <div className="space-y-6">
      {/* Clinical Guideline & Readmission Risk Sentinel */}
      <div className="glass-panel-warm rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Clinical Guideline &amp; Readmission Risk Summary
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {sentinel.summary}
            </p>
            <p className="text-xs font-medium text-cyan-800 dark:text-cyan-300">
              Recommended pathway: {sentinel.pathway}
            </p>
          </div>

          <div className="rounded-xl border border-cyan-200/70 bg-white/80 px-4 py-2.5 text-right dark:border-cyan-500/25 dark:bg-slate-900/70">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              30-Day Readmission Risk
            </p>
            <p
              className={`font-mono text-lg font-bold tabular-nums ${
                sentinel.riskLevel === 'HIGH'
                  ? 'text-rose-700 dark:text-rose-300'
                  : sentinel.riskLevel === 'ELEVATED'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {sentinel.riskScore}% ({sentinel.riskLevel})
            </p>
          </div>
        </div>
      </div>

      {/* Biomarker Trajectory & Silent-Trend Predictor */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="glass-panel rounded-2xl p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
                <TrendingUp className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                Laboratory Biomarker Trends
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Monitors multi-month laboratory trajectories to identify gradual shifts before they fall outside reference ranges.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TRACKED_BIOMARKERS.map((marker) => (
                <button
                  key={marker}
                  type="button"
                  onClick={() => setSelectedMarker(marker)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    selectedMarker === marker
                      ? 'luminous-cta-btn'
                      : 'border border-cyan-200/70 bg-white/80 text-slate-600 hover:bg-cyan-50 dark:border-cyan-500/25 dark:bg-slate-900/65 dark:text-slate-300'
                  }`}
                >
                  {marker}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            {seriesData.length === 0 ? (
              <div className="flex h-[220px] items-center justify-center rounded-xl border border-cyan-200/60 bg-white/40 text-xs text-slate-500 dark:border-cyan-500/20 dark:bg-slate-900/40 dark:text-slate-400">
                No logged readings yet for {selectedMarker}. Add your first measurement on the right.
              </div>
            ) : (
              <GlowingSplineChart
                data={seriesData.map((b) => ({
                  recordedMonth: b.recordedMonth,
                  value: b.value,
                }))}
                xKey="recordedMonth"
                yKey="value"
                seriesName={`${selectedMarker} (${latestReading?.unit || ''})`}
                height={220}
              />
            )}
          </div>

          {latestReading && (
            <div className="mt-4 rounded-xl border border-cyan-200/70 bg-cyan-50/55 p-3.5 text-xs dark:border-cyan-500/25 dark:bg-slate-900/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-cyan-50">
                  Latest: <span className="font-mono tabular-nums">{latestReading.value} {latestReading.unit}</span> (Normal: {latestReading.normalRange})
                </span>
                <span
                  className={`font-mono font-semibold ${
                    latestReading.silentTrendStatus === 'STABLE'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : latestReading.silentTrendStatus === 'BORDERLINE'
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {latestReading.silentTrendStatus.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                {latestReading.driftNote}
              </p>
            </div>
          )}
        </div>

        {/* Log New Biomarker Reading */}
        <div className="glass-panel rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Log New Biomarker Panel
            </h3>
            <Activity className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add a lab measurement to recalculate multi-month silent drift slopes across your EHR.
          </p>

          <form onSubmit={handleLogBiomarker} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Biomarker
              </label>
              <select
                value={selectedMarker}
                onChange={(e) => setSelectedMarker(e.target.value)}
                className="mt-1 w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-xs font-medium text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              >
                {TRACKED_BIOMARKERS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Measured Value
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  placeholder="Enter value"
                  value={newReadingVal}
                  onChange={(e) => setNewReadingVal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Month (YYYY-MM)
                </label>
                <input
                  type="month"
                  required
                  value={newReadingMonth}
                  onChange={(e) => setNewReadingMonth(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingBiomarker}
              className="luminous-cta-btn w-full rounded-xl px-4 py-2 text-xs font-semibold"
            >
              {savingBiomarker ? 'Analyzing silent drift...' : 'Log reading & predict trend'}
            </button>
          </form>

          <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
            {seriesData.slice(-4).reverse().map((row) => (
              <div key={row.id} className="flex items-center justify-between py-2 text-xs">
                <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  {row.recordedMonth}
                </span>
                <span className="font-mono font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
                  {row.value} {row.unit}
                </span>
                <span className="text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                  {row.silentTrendStatus.replace(/_/g, ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* RecordPulse AI Longitudinal Health Timeline */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-200/60 pb-4 dark:border-cyan-500/20">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
              <FileClock className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
              Longitudinal Medical History Timeline
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Chronological clinical record linking consultations, prescriptions, laboratory panels, biomarker logs, and recovery check-ins.
            </p>
          </div>
          <input
            type="text"
            value={timelineQuery}
            onChange={(e) => setTimelineQuery(e.target.value)}
            placeholder="Search longitudinal records..."
            className="rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {['ALL', 'APPOINTMENT', 'PRESCRIPTION', 'BIOMARKER', 'LAB_SCAN', 'DERMA', 'RECOVERY'].map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTimelineFilter(cat)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  timelineFilter === cat
                    ? 'luminous-cta-btn'
                    : 'border border-cyan-200/70 bg-white/75 text-slate-600 hover:bg-cyan-50 dark:border-cyan-500/25 dark:bg-slate-900/60 dark:text-slate-300'
                }`}
              >
                {cat.replace(/_/g, ' ')}
              </button>
            ),
          )}
        </div>

        <div className="mt-4 divide-y divide-cyan-200/60 dark:divide-cyan-500/20">
          {filteredTimeline.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No longitudinal records match this filter.
            </p>
          ) : (
            filteredTimeline.slice(0, 18).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(ev.date).toLocaleDateString()}
                    </span>
                    <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                      {ev.category.replace(/_/g, ' ')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-cyan-50">
                      {ev.title}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {ev.summary}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-semibold ${
                    ev.severity === 'ALERT'
                      ? 'text-rose-700 dark:text-rose-300'
                      : ev.severity === 'WATCH'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {ev.severity}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * Universal Multi-Format Report Vault, Always-Updated Living Master Summary,
 * Omni-Report Threads, Med Efficacy, Care-Gap Watchdog & 24/7 Continuous Sentinel
 * ========================================================================== */
export const UniversalReportAndMonitorPanel: React.FC<{
  dashboard: PatientDashboardData;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ dashboard, onRefresh, onNotify }) => {
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('application/pdf');
  const [reportType, setReportType] = useState<
    'LAB_PANEL' | 'IMAGING' | 'DISCHARGE_SUMMARY' | 'PRESCRIPTION_SCAN'
  >('LAB_PANEL');
  const [rawText, setRawText] = useState('');
  const [base64Data, setBase64Data] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);

  const [runningSentinel, setRunningSentinel] = useState(false);
  const [acknowledgingId, setAcknowledgingId] = useState<number | null>(null);

  // Multilingual Vernacular Report & Living Summary Explainer (#20)
  const [targetLang, setTargetLang] = useState('Hindi');
  const [translatingSummary, setTranslatingSummary] = useState(false);
  const [translatedDigest, setTranslatedDigest] = useState<{
    language: string;
    translatedText: string;
    keyTakeaways: string[];
    speechLangCode: string;
  } | null>(null);

  const summary = dashboard.livingSummary;

  const parsedSummary = useMemo(() => {
    const safeJson = <T,>(raw: string | undefined, fallback: T): T => {
      if (!raw) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    };
    return {
      improved: safeJson<string[]>(summary?.improvedHighlights, []),
      worsened: safeJson<string[]>(summary?.worsenedHighlights, []),
      threads: safeJson<
        Array<{ thread: string; status: string; reportCount: number; latestSummary: string }>
      >(summary?.conditionThreadsJson, []),
      careGaps: safeJson<
        Array<{ gap: string; guideline: string; dueStatus: string; rationale: string }>
      >(summary?.careGapsJson, []),
      medEfficacy: safeJson<
        Array<{
          medication: string;
          targetBiomarker: string;
          beforeValue: string;
          afterValue: string;
          efficacyVerdict: string;
          note: string;
        }>
      >(summary?.medEfficacyJson, []),
    };
  }, [summary]);

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type || 'application/pdf');
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx !== -1) {
        setBase64Data(result.slice(commaIdx + 1));
      }
    };
    reader.readAsDataURL(file);
  }

  async function submitReportIngest(payload: {
    fileName: string;
    mimeType: string;
    reportType: string;
    rawText?: string;
    base64Data?: string;
  }) {
    setUploading(true);
    try {
      const res = await authFetch('/api/patient/reports/upload', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Report upload failed.');
      const isCrit = Boolean(data.report?.criticalFlag);
      onNotify(
        isCrit
          ? `Critical lab alert: ${data.report.criticalReason || data.report.fileName}`
          : `Report "${data.report.fileName}" processed and health summary updated.`,
        isCrit ? 'error' : 'success',
      );
      setFileName('');
      setRawText('');
      setBase64Data(undefined);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const resolvedName = fileName.trim() || `${reportType}_Upload_${new Date().toISOString().slice(0, 10)}.pdf`;
    if (!rawText.trim() && !base64Data) {
      onNotify('Select a PDF or image file, or paste report text before uploading.', 'info');
      return;
    }
    await submitReportIngest({
      fileName: resolvedName,
      mimeType,
      reportType,
      rawText: rawText.trim() || undefined,
      base64Data,
    });
  }

  async function handleRunSentinelScan() {
    setRunningSentinel(true);
    try {
      const res = await authFetch('/api/patient/sentinel/run', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Health audit failed.');
      onNotify(
        data.newAlerts?.length > 0
          ? `Health audit found ${data.newAlerts.length} new clinical alert(s) and updated your summary.`
          : 'Health audit complete — consolidated summary is up to date.',
        data.newAlerts?.length > 0 ? 'info' : 'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to complete health audit.', 'error');
    } finally {
      setRunningSentinel(false);
    }
  }

  async function handleAcknowledgeAlert(alertId: number) {
    setAcknowledgingId(alertId);
    try {
      const res = await authFetch(`/api/patient/alerts/${alertId}/acknowledge`, {
        method: 'PATCH',
      });
      if (!res.ok) throw new Error('Failed to acknowledge alert.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error acknowledging alert.', 'error');
    } finally {
      setAcknowledgingId(null);
    }
  }

  async function handleTranslateDigest(customSourceText?: string) {
    setTranslatingSummary(true);
    try {
      const res = await authFetch('/api/patient/reports/translate', {
        method: 'POST',
        body: JSON.stringify({
          targetLanguage: targetLang,
          sourceText: customSourceText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Translation failed.');
      setTranslatedDigest({
        language: targetLang,
        translatedText: data.translatedText,
        keyTakeaways: data.keyTakeaways || [],
        speechLangCode: data.speechLangCode || 'en-IN',
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Translation error.', 'error');
    } finally {
      setTranslatingSummary(false);
    }
  }

  function handleSpeakDigest() {
    if (!translatedDigest || !('speechSynthesis' in window)) {
      onNotify('Browser speech synthesis unavailable.', 'info');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(
      `${translatedDigest.translatedText}. ${translatedDigest.keyTakeaways.join('. ')}`,
    );
    utter.lang = translatedDigest.speechLangCode;
    window.speechSynthesis.speak(utter);
  }

  const unackCount = (dashboard.monitoringAlerts ?? []).filter((a) => !a.isAcknowledged).length;

  return (
    <div className="space-y-6">
      {/* 1. Always-Updated Living Master Health Summary + Multilingual Explainer */}
      <div className="glass-panel-warm rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Consolidated Health Summary
              </h3>
              {summary && (
                <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                  Score {summary.overallHealthScore}/100 · Updated{' '}
                  {new Date(summary.updatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {summary?.patientDigest ||
                'Upload a laboratory report or imaging scan below to generate your consolidated health summary.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
            >
              {['Hindi', 'Tamil', 'Bengali', 'Telugu', 'Marathi', 'Spanish', 'Arabic', 'French'].map(
                (lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ),
              )}
            </select>
            <button
              type="button"
              disabled={translatingSummary}
              onClick={() => handleTranslateDigest()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-white px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/35 dark:bg-slate-900 dark:text-cyan-200"
            >
              <Languages className="h-3.5 w-3.5" />
              {translatingSummary ? 'Translating...' : 'Explain in language'}
            </button>
            <button
              type="button"
              disabled={runningSentinel}
              onClick={handleRunSentinelScan}
              className="luminous-cta-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${runningSentinel ? 'animate-spin' : ''}`} />
              {runningSentinel ? 'Reviewing records...' : 'Refresh Health Audit'}
            </button>
          </div>
        </div>

        {translatedDigest && (
          <div className="mt-4 rounded-xl border border-cyan-300/60 bg-white/80 p-4 text-xs dark:border-cyan-500/35 dark:bg-slate-900/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-cyan-800 dark:text-cyan-300">
                Vernacular Health Digest ({translatedDigest.language})
              </span>
              <button
                type="button"
                onClick={handleSpeakDigest}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-cyan-700"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Listen aloud
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-800 dark:text-cyan-50">
              {translatedDigest.translatedText}
            </p>
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
              {translatedDigest.keyTakeaways.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-200/70 bg-white/75 p-4 dark:border-emerald-500/25 dark:bg-slate-900/65">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Improved &amp; Steady Signals
            </p>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {parsedSummary.improved.length === 0 ? (
                <li>All baseline metrics awaiting first report comparison.</li>
              ) : (
                parsedSummary.improved.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{item}</span>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="rounded-xl border border-amber-200/70 bg-white/75 p-4 dark:border-amber-500/25 dark:bg-slate-900/65">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              Watch &amp; Drift Signals
            </p>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {parsedSummary.worsened.length === 0 ? (
                <li>No adverse drifts detected across recent intervals.</li>
              ) : (
                parsedSummary.worsened.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{item}</span>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* 2. Universal Report Upload + 24/7 Continuous Sentinel Alert Stream */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Medical Report Upload &amp; Record Parsing
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Upload laboratory PDFs, imaging reports, or paste clinical notes to extract standardized LOINC/ICD-10 codes and check critical thresholds.
              </p>
            </div>
            <UploadCloud className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
          </div>

          <form onSubmit={handleFormSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={reportType}
                onChange={(e) =>
                  setReportType(
                    e.target.value as
                      | 'LAB_PANEL'
                      | 'IMAGING'
                      | 'DISCHARGE_SUMMARY'
                      | 'PRESCRIPTION_SCAN',
                  )
                }
                className="rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
              >
                <option value="LAB_PANEL">Lab Blood / Metabolic Panel</option>
                <option value="IMAGING">Imaging / X-Ray / ECG / MRI</option>
                <option value="DISCHARGE_SUMMARY">Hospital Discharge Summary</option>
                <option value="PRESCRIPTION_SCAN">Scanned Prescription / Clinical Note</option>
              </select>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-cyan-300 bg-cyan-50/50 px-3 py-2 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/40 dark:bg-slate-900/65 dark:text-cyan-200">
                <UploadCloud className="h-4 w-4" />
                <span className="truncate">{fileName || 'Choose PDF / Image / Scan'}</span>
                <input
                  type="file"
                  accept="application/pdf,image/*,.txt"
                  onChange={handleFileSelected}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              rows={3}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste lab measurements or clinical findings (e.g., LDL Cholesterol: 142 mg/dL, HbA1c: 5.8%, Hemoglobin: 11.9 g/dL, Potassium: 4.4 mmol/L)..."
              className="w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={uploading}
                className="luminous-cta-btn rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {uploading ? 'Processing report...' : 'Upload & Process Report'}
              </button>
            </div>
          </form>
        </div>

        {/* Continuous Clinical Alert Feed */}
        <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Continuous Clinical &amp; Lab Alerts
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Automated notifications covering critical lab thresholds, vital sign trends, and overdue preventive screenings ({unackCount} unread).
              </p>
            </div>
            <BellRing className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
          </div>

          <div className="mt-4 max-h-72 space-y-2.5 overflow-y-auto pr-1">
            {(dashboard.monitoringAlerts ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                All continuous vitals and labs are currently clear.
              </p>
            ) : (
              dashboard.monitoringAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`rounded-xl border p-3.5 text-xs ${
                    alert.severity === 'CRITICAL'
                      ? 'border-rose-300/75 bg-rose-50/75 dark:border-rose-500/40 dark:bg-rose-950/35'
                      : alert.severity === 'WATCH'
                        ? 'border-amber-200/75 bg-amber-50/70 dark:border-amber-500/35 dark:bg-amber-950/30'
                        : 'border-cyan-200/70 bg-white/75 dark:border-cyan-500/25 dark:bg-slate-900/65'
                  } ${alert.isAcknowledged ? 'opacity-65' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        alert.severity === 'CRITICAL'
                          ? 'text-rose-800 dark:text-rose-200'
                          : alert.severity === 'WATCH'
                            ? 'text-amber-800 dark:text-amber-200'
                            : 'text-slate-900 dark:text-cyan-50'
                      }`}
                    >
                      [{alert.severity}] {alert.title}
                    </span>
                    {!alert.isAcknowledged ? (
                      <button
                        type="button"
                        disabled={acknowledgingId === alert.id}
                        onClick={() => handleAcknowledgeAlert(alert.id)}
                        className="rounded-lg border border-cyan-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/35 dark:bg-slate-800 dark:text-cyan-200"
                      >
                        {acknowledgingId === alert.id ? '...' : 'Acknowledge'}
                      </button>
                    ) : (
                      <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        Acknowledged
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">{alert.message}</p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono">{alert.metricHighlight || alert.sourceType}</span>
                    {alert.autoPriorityBooked && (
                      <span className="font-semibold text-rose-700 dark:text-rose-300">
                        Urgent Escalation Dispatched
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 3. Omni-Report Condition Threads + Medication Efficacy + Automated Care-Gap Watchdog */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="glass-panel rounded-2xl p-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
            Condition History Threads
          </h4>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Groups multi-visit clinical reports by active medical condition.
          </p>
          <div className="mt-3 space-y-2.5">
            {parsedSummary.threads.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload clinical reports to organize records by medical condition.
              </p>
            ) : (
              parsedSummary.threads.map((th, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 text-xs dark:border-cyan-500/25 dark:bg-slate-900/65"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-cyan-50">
                      {th.thread}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        th.status === 'CRITICAL'
                          ? 'text-rose-700 dark:text-rose-300'
                          : th.status === 'WATCH'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {th.status} ({th.reportCount})
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{th.latestSummary}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
            Treatment Response &amp; Lab Comparison
          </h4>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Compares laboratory markers before and after initiating prescribed therapy.
          </p>
          <div className="mt-3 space-y-2.5">
            {parsedSummary.medEfficacy.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload at least two laboratory panels to review medication response trends.
              </p>
            ) : (
              parsedSummary.medEfficacy.map((med, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 text-xs dark:border-cyan-500/25 dark:bg-slate-900/65"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-cyan-50">
                      {med.medication}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                      {med.beforeValue} → {med.afterValue}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{med.note}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
            Preventive Screening Reminders
          </h4>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Tracks routine diagnostic screenings recommended under standard clinical guidelines.
          </p>
          <div className="mt-3 space-y-2.5">
            {parsedSummary.careGaps.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No overdue guideline screenings flagged yet.
              </p>
            ) : (
              parsedSummary.careGaps.map((gap, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 text-xs dark:border-cyan-500/25 dark:bg-slate-900/65"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-cyan-50">
                      {gap.gap}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        gap.dueStatus === 'OVERDUE'
                          ? 'text-rose-700 dark:text-rose-300'
                          : gap.dueStatus === 'DUE_SOON'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {gap.dueStatus.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{gap.rationale}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 4. Standardized LOINC / ICD-10 Uploaded Report Archive */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex items-center justify-between gap-2 border-b border-cyan-200/60 pb-3 dark:border-cyan-500/20">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
              <FileText className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
              Uploaded Clinical Reports ({(dashboard.uploadedReports ?? []).length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Every uploaded PDF, image, or clinical note parsed into standardized LOINC metrics and plain-language summaries.
            </p>
          </div>
        </div>

        <div className="mt-4 divide-y divide-cyan-200/60 dark:divide-cyan-500/20">
          {(dashboard.uploadedReports ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No uploaded clinical reports yet.
            </p>
          ) : (
            dashboard.uploadedReports.map((rpt) => {
              let metrics: ExtractedReportMetric[] = [];
              try {
                metrics = JSON.parse(rpt.extractedMetricsJson) as ExtractedReportMetric[];
              } catch {
                metrics = [];
              }
              return (
                <div key={rpt.id} className="space-y-2 py-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-cyan-50">
                        {rpt.fileName}
                      </span>
                      <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-300">
                        {rpt.conditionThread} · ICD-10: {rpt.icd10Codes}
                      </span>
                      {rpt.criticalFlag && (
                        <span className="font-mono text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          CRITICAL LAB ALERT
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTranslateDigest(rpt.plainSummary)}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-200"
                    >
                      <Languages className="h-3 w-3" />
                      Explain in {targetLang}
                    </button>
                  </div>
                  <p className="text-slate-700 dark:text-slate-200">{rpt.plainSummary}</p>
                  <div className="flex flex-wrap gap-2">
                    {metrics.map((m, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg border border-cyan-200/70 bg-white/80 px-2.5 py-1 font-mono text-[11px] text-slate-800 dark:border-cyan-500/25 dark:bg-slate-900/70 dark:text-cyan-100"
                      >
                        {m.metric} [{m.loincCode}]: {m.value} {m.unit} ({m.status})
                      </span>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

