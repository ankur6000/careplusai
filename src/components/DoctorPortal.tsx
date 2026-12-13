import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileClock,
  FileDown,
  FlaskConical,
  HeartPulse,
  Lock,
  Navigation,
  PenTool,
  Plus,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Trash2,
  TrendingUp,
  Upload,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadPrescriptionPdf } from '../lib/pdfPrescription.ts';
import { extractTransparentSignature } from '../lib/signatureExtractor.ts';
import type {
  DoctorDashboardData,
  DrugInteractionWarning,
  MedicationItem,
  PreVisitClinicalBrief,
  RosterManifestEntry,
  SecondOpinionRecord,
  SoapNoteRecord,
} from '../types.ts';
import { ClinicalPreloader, InlinePulseLoader } from './ClinicalLoader.tsx';
import {
  GlowingBarChart,
  GlowingRadialGauge,
  GlowingSplineChart,
} from './GlowingCharts.tsx';

interface TestRedundancyWarning {
  testName: string;
  previousDate: string;
  source: string;
  validityWindowDays: number;
  estimatedSavings: number;
  recommendation: string;
}

interface DoctorPortalProps {
  dashboard: DoctorDashboardData | null;
  loading: boolean;
  selectedDoctorId: number | null;
  onSelectDoctorId: (id: number) => void;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const DoctorPortal: React.FC<DoctorPortalProps> = ({
  dashboard,
  loading,
  selectedDoctorId,
  onSelectDoctorId,
  onRefresh,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<
    'operations' | 'consultlens' | 'consensus' | 'prescriptions' | 'analytics'
  >('operations');

  // Unavailability Failover Toggle & T-60 Roster Lock
  const [unavailReason, setUnavailReason] = useState('Emergency surgical duty');
  const [togglingUnavail, setTogglingUnavail] = useState(false);
  const [finalizingSlotId, setFinalizingSlotId] = useState<number | null>(null);
  const [cancellingApptId, setCancellingApptId] = useState<number | null>(null);
  const [selectedManifestSlotId, setSelectedManifestSlotId] = useState<number | null>(null);

  // Ripple-Effect Schedule Healing & DocGuard Burnout Shield
  const [healDelayMins, setHealDelayMins] = useState(25);
  const [healingSchedule, setHealingSchedule] = useState(false);
  const [activatingShield, setActivatingShield] = useState(false);

  // Create Slot Form
  const [slotDate, setSlotDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('17:00');
  const [endTime, setEndTime] = useState('18:30');
  const [newSlotCap, setNewSlotCap] = useState(4);
  const [creatingSlot, setCreatingSlot] = useState(false);

  // Signature Extraction State
  const [rawPaperImage, setRawPaperImage] = useState<string | null>(null);
  const [extractedSig, setExtractedSig] = useState<string | null>(null);
  const [thresholdSens, setThresholdSens] = useState(18);
  const [extractingSig, setExtractingSig] = useState(false);
  const [savingSig, setSavingSig] = useState(false);

  // Digital Prescription Form + Drug-Interaction Guardian + #17 Redundancy Blocker
  const [rxAppointmentId, setRxAppointmentId] = useState<number | ''>('');
  const [diagnosis, setDiagnosis] = useState('');
  const [labTests, setLabTests] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [medications, setMedications] = useState<MedicationItem[]>([
    { name: '', dosage: '', frequency: '', duration: '' },
  ]);
  const [interactionCheck, setInteractionCheck] = useState<{
    patientAllergies: string;
    hasCriticalConflict: boolean;
    warnings: DrugInteractionWarning[];
  } | null>(null);
  const [redundancyCheck, setRedundancyCheck] = useState<{
    warnings: TestRedundancyWarning[];
    totalSavings: number;
  } | null>(null);
  const [issuingRx, setIssuingRx] = useState(false);

  // ConsultLens Ambient SOAP Scribe & Empathy Analyzer
  const [soapAppointmentId, setSoapAppointmentId] = useState<number | ''>('');
  const [soapTranscript, setSoapTranscript] = useState('');
  const [generatingSoap, setGeneratingSoap] = useState(false);
  const [latestSoap, setLatestSoap] = useState<SoapNoteRecord | null>(null);

  // #14 Clinical Second-Opinion Multi-Agent Consensus Board
  const [consensusAppointmentId, setConsensusAppointmentId] = useState<number | ''>('');
  const [caseSummary, setCaseSummary] = useState('');
  const [runningConsensus, setRunningConsensus] = useState(false);
  const [latestOpinion, setLatestOpinion] = useState<SecondOpinionRecord | null>(null);

  // RecordPulse 30-Second Pre-Visit Clinical Executive Brief
  const [patientBrief, setPatientBrief] = useState<PreVisitClinicalBrief | null>(null);
  const [loadingBriefApptId, setLoadingBriefApptId] = useState<number | null>(null);

  useEffect(() => {
    if (rawPaperImage) {
      setExtractingSig(true);
      extractTransparentSignature(rawPaperImage, thresholdSens)
        .then((res) => setExtractedSig(res.pngDataUrl))
        .catch((err) => {
          onNotify(err instanceof Error ? err.message : 'Extraction failed.', 'error');
        })
        .finally(() => setExtractingSig(false));
    }
  }, [rawPaperImage, thresholdSens, onNotify]);

  // Real-time Drug-Interaction, Allergy & MediLens Guardian Scan
  useEffect(() => {
    const validMeds = medications.filter((m) => m.name.trim().length >= 2);
    if (!rxAppointmentId || validMeds.length === 0) {
      setInteractionCheck(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const res = await authFetch('/api/doctor/prescriptions/check-interactions', {
          method: 'POST',
          body: JSON.stringify({
            appointmentId: Number(rxAppointmentId),
            medications: validMeds,
          }),
        });
        if (res.ok) {
          setInteractionCheck(await res.json());
        }
      } catch {
        // ignore transient debounce error
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [rxAppointmentId, medications]);

  // #17 Real-time Diagnostic Test Redundancy & Duplicate-Order Blocker
  useEffect(() => {
    if (!rxAppointmentId || labTests.trim().length < 2) {
      setRedundancyCheck(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const res = await authFetch('/api/doctor/check-test-redundancy', {
          method: 'POST',
          body: JSON.stringify({
            appointmentId: Number(rxAppointmentId),
            orderedTests: labTests.trim(),
          }),
        });
        if (res.ok) {
          setRedundancyCheck(await res.json());
        }
      } catch {
        // ignore transient debounce error
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [rxAppointmentId, labTests]);

  if (loading || !dashboard) {
    return (
      <ClinicalPreloader
        fullscreen={false}
        label="Loading Physician Clinical Console"
        sublabel="Synchronizing clinic sessions, T-60 consultation rosters, and patient briefs"
      />
    );
  }

  const {
    doctor,
    allDoctors,
    slots,
    appointments,
    prescriptions,
    soapNotes,
    secondOpinions = [],
    reviews,
    yieldSuggestions,
    analytics,
  } = dashboard;

  if (!doctor) {
    return (
      <div className="glass-panel rounded-2xl p-12 text-center">
        <Stethoscope className="mx-auto h-8 w-8 text-cyan-600 dark:text-cyan-300" />
        <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-cyan-50">
          No Physician Desk Provisioned Yet
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          Register a physician account with license credentials and approve it in Administration Command to activate clinic slots, T-60 rosters, and digital prescribing.
        </p>
      </div>
    );
  }

  async function handleToggleUnavailability() {
    if (!doctor) return;
    setTogglingUnavail(true);
    try {
      const nextState = !doctor.isUnavailableToday;
      const res = await authFetch('/api/doctor/unavailability', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: doctor.id,
          isUnavailable: nextState,
          reason: unavailReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failover update failed.');

      onNotify(
        nextState
          ? `Marked unavailable today. Failover alerts sent to ${data.affectedAppointments.length} confirmed patient(s).`
          : `${doctor.fullName} restored to active clinic duty.`,
        nextState ? 'info' : 'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update error.', 'error');
    } finally {
      setTogglingUnavail(false);
    }
  }

  async function handleHealSchedule() {
    if (!doctor) return;
    setHealingSchedule(true);
    try {
      const res = await authFetch('/api/doctor/heal-schedule', {
        method: 'POST',
        body: JSON.stringify({ doctorId: doctor.id, delayMins: healDelayMins }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Schedule healing failed.');
      onNotify(
        `Shifted ${data.shiftedSlots} clinic windows by +${data.delayMins} mins and notified ${data.notifiedPatients} patient(s).`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Healing error.', 'error');
    } finally {
      setHealingSchedule(false);
    }
  }

  async function handleLoadPatientBrief(appointmentId: number) {
    setLoadingBriefApptId(appointmentId);
    try {
      const res = await authFetch(`/api/doctor/patient-brief/${appointmentId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load clinical brief.');
      const briefPayload = (data.brief ?? data) as PreVisitClinicalBrief;
      setPatientBrief(briefPayload);
      onNotify(`Loaded pre-visit clinical summary for ${briefPayload.patientName}.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load clinical summary.', 'error');
    } finally {
      setLoadingBriefApptId(null);
    }
  }

  async function handleActivateBurnoutShield() {
    if (!doctor) return;
    setActivatingShield(true);
    try {
      const res = await authFetch('/api/doctor/burnout-shield', {
        method: 'POST',
        body: JSON.stringify({ doctorId: doctor.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to insert recovery buffers.');
      onNotify(
        'Added 10-minute recovery buffers to your upcoming afternoon clinic sessions.',
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Burnout shield error.', 'error');
    } finally {
      setActivatingShield(false);
    }
  }

  async function handleCreateSlot(e: React.FormEvent) {
    e.preventDefault();
    if (!doctor) return;
    setCreatingSlot(true);
    try {
      const res = await authFetch('/api/doctor/slots', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: doctor.id,
          slotDate,
          startTime,
          endTime,
          totalCapacity: newSlotCap,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create slot.');
      onNotify(`Published clinic slot on ${slotDate} (${startTime}–${endTime}).`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create slot.', 'error');
    } finally {
      setCreatingSlot(false);
    }
  }

  async function handleIncreaseCapacity(slotId: number, currentCapacity: number) {
    try {
      const res = await authFetch(`/api/doctor/slots/${slotId}/capacity`, {
        method: 'PATCH',
        body: JSON.stringify({ totalCapacity: currentCapacity + 1 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Capacity update failed.');
      const promotedCount = Array.isArray(data.promoted) ? data.promoted.length : 0;
      onNotify(
        promotedCount > 0
          ? `Capacity increased to ${currentCapacity + 1}. ${promotedCount} waitlisted patient auto-promoted.`
          : `Slot capacity expanded to ${currentCapacity + 1} seats.`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  async function handleFinalizeRoster(slotId: number) {
    setFinalizingSlotId(slotId);
    try {
      const res = await authFetch(`/api/doctor/slots/${slotId}/finalize-roster`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to finalize consultation roster.');
      setSelectedManifestSlotId(slotId);
      onNotify(
        `T-60 pre-consultation roster finalized (${data.manifest?.length ?? 0} confirmed, ${data.cancelledWaitlistCount ?? 0} waitlist closed).`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Roster finalization error.', 'error');
    } finally {
      setFinalizingSlotId(null);
    }
  }

  async function handleCancelByPhysician(appointmentId: number, patientName: string) {
    setCancellingApptId(appointmentId);
    try {
      const res = await authFetch(
        `/api/doctor/appointments/${appointmentId}/cancel-by-physician`,
        {
          method: 'POST',
          body: JSON.stringify({
            reason: unavailReason || 'Physician clinical schedule conflict',
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel consultation.');
      onNotify(
        `Cancelled consultation for ${patientName}. Continuity failover alert dispatched with ${data.alternatives?.length ?? 0} open alternative(s).`,
        'info',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cancellation failed.', 'error');
    } finally {
      setCancellingApptId(null);
    }
  }

  async function handleApplyYieldIncentive(slotId: number) {
    try {
      const res = await authFetch(`/api/doctor/slots/${slotId}/apply-yield`, {
        method: 'POST',
        body: JSON.stringify({ discountPct: 15 }),
      });
      if (!res.ok) throw new Error('Yield update failed.');
      onNotify('Applied 15% off-peak incentive to underutilized clinic window.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to apply incentive.', 'error');
    }
  }

  async function handleSendReminder(appointmentId: number) {
    try {
      const res = await authFetch(`/api/appointments/${appointmentId}/reminder`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Reminder dispatch failed.');
      onNotify('Attendance reminder sent to patient.', 'info');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send reminder.', 'error');
    }
  }

  async function handleDispatchArrivalWindow(appointmentId: number) {
    try {
      const res = await authFetch(`/api/doctor/appointments/${appointmentId}/dispatch-arrival`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to push arrival window.');
      onNotify(
        `Arrival notice sent: estimated consultation turn in ~${data.arrivalWindowMins} minutes.`,
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Dispatch error.', 'error');
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setRawPaperImage(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveSignature() {
    if (!extractedSig || !doctor) return;
    setSavingSig(true);
    try {
      const res = await authFetch('/api/doctor/signature', {
        method: 'POST',
        body: JSON.stringify({ doctorId: doctor.id, signaturePng: extractedSig }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save signature.');
      onNotify('Extracted transparent signature saved to physician profile.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSavingSig(false);
    }
  }

  async function handleIssuePrescription(e: React.FormEvent) {
    e.preventDefault();
    const validMeds = medications.filter((m) => m.name.trim() && m.dosage.trim());
    if (!rxAppointmentId || !diagnosis.trim() || validMeds.length === 0) {
      onNotify('Select an appointment, enter a diagnosis, and include a medication.', 'error');
      return;
    }
    setIssuingRx(true);
    try {
      const res = await authFetch('/api/doctor/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: Number(rxAppointmentId),
          diagnosis: diagnosis.trim(),
          medications: validMeds,
          labTests: labTests.trim(),
          clinicalNotes: clinicalNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to issue prescription.');
      onNotify(
        data.flaggedForAudit
          ? 'Prescription issued and queued in Admin Risk Review for interaction verification.'
          : 'Signed digital prescription issued and synced to patient vault.',
        data.flaggedForAudit ? 'info' : 'success',
      );
      setDiagnosis('');
      setLabTests('');
      setClinicalNotes('');
      setRedundancyCheck(null);
      setMedications([{ name: '', dosage: '', frequency: '', duration: '' }]);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Prescription error.', 'error');
    } finally {
      setIssuingRx(false);
    }
  }

  async function handleGenerateSoap(e: React.FormEvent) {
    e.preventDefault();
    if (!soapAppointmentId || soapTranscript.trim().length < 10) {
      onNotify('Select an appointment and enter visit dialogue notes.', 'error');
      return;
    }
    setGeneratingSoap(true);
    try {
      const res = await authFetch('/api/doctor/consult-lens', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: Number(soapAppointmentId),
          transcript: soapTranscript.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to generate SOAP note.');
      setLatestSoap(data.soapNote as SoapNoteRecord);
      onNotify('SOAP clinical note and consultation metrics saved.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SOAP note error.', 'error');
    } finally {
      setGeneratingSoap(false);
    }
  }

  async function handleRunSecondOpinion(e: React.FormEvent) {
    e.preventDefault();
    if (!doctor) return;
    if (caseSummary.trim().length < 12) {
      onNotify('Enter a concise clinical presentation to start a case review.', 'error');
      return;
    }
    setRunningConsensus(true);
    try {
      const res = await authFetch('/api/doctor/second-opinion', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: doctor.id,
          appointmentId: consensusAppointmentId ? Number(consensusAppointmentId) : null,
          caseSummary: caseSummary.trim(),
          specialty: doctor.specialty,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Case review request failed.');
      setLatestOpinion(data.secondOpinion as SecondOpinionRecord);
      onNotify('Multi-specialty case review and guideline summary completed.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to complete case review.', 'error');
    } finally {
      setRunningConsensus(false);
    }
  }

  function applySoapToPrescription(note: SoapNoteRecord) {
    setRxAppointmentId(note.appointmentId);
    setDiagnosis(note.assessment.slice(0, 140));
    setClinicalNotes(note.plan.slice(0, 240));
    setActiveTab('prescriptions');
    onNotify('Copied SOAP assessment and care plan into the prescription draft.', 'info');
  }

  const burnoutPct = Math.round((analytics.burnoutScore || 0) * 100);
  const burnoutLabel =
    analytics.burnoutStatus === 'PROTECTED'
      ? 'Protected'
      : analytics.burnoutStatus === 'HIGH'
        ? 'High load'
        : analytics.burnoutStatus === 'ELEVATED'
          ? 'Elevated'
          : 'Nominal';

  const newMixCount = analytics.patientMix.find((m) => m.name.includes('New'))?.value ?? 0;
  const retMixCount = analytics.patientMix.find((m) => m.name.includes('Returning'))?.value ?? 0;
  const totalMixCount = newMixCount + retMixCount;
  const returningSharePct =
    totalMixCount > 0 ? Math.round((retMixCount / totalMixCount) * 100) : 0;

  const inputClass =
    'w-full rounded-xl border border-cyan-200/80 dark:border-cyan-500/30 bg-white/90 dark:bg-slate-900/70 px-3 py-2 text-sm text-slate-900 dark:text-cyan-50 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-cyan-500';

  const compactInputClass =
    'w-full rounded-xl border border-cyan-200/80 dark:border-cyan-500/30 bg-white/90 dark:bg-slate-900/70 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-cyan-50 outline-none focus:border-cyan-500';

  return (
    <div className="space-y-8">
      {/* Physician Header, Duty Status & Console Navigation */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
              Attending Physician Console
            </p>
            <h1 className="mt-0.5 text-xl font-bold text-slate-900 sm:text-2xl dark:text-cyan-50">
              {doctor.fullName}
            </h1>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              {doctor.specialty}
              {doctor.degree ? ` · ${doctor.degree}` : ''}
              {doctor.licenseNumber ? ` · License ${doctor.licenseNumber}` : ''} · Patient rating{' '}
              <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                {doctor.sentimentScore.toFixed(2)}
              </span>{' '}
              · Average consult{' '}
              <span className="font-mono tabular-nums">{doctor.avgConsultMins}m</span>
            </p>
          </div>

          {allDoctors.length > 1 && (
            <select
              aria-label="Select physician profile"
              value={selectedDoctorId ?? doctor.id}
              onChange={(e) => onSelectDoctorId(Number(e.target.value))}
              className="rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50"
            >
              {allDoctors.map((d) => (
                <option key={d.id} value={d.id}>
                  Manage: {d.fullName} ({d.specialty})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex w-full flex-col gap-3 lg:w-auto lg:flex-row lg:flex-wrap lg:items-center">
          {/* Emergency Unavailability Failover Control */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {!doctor.isUnavailableToday && (
              <input
                type="text"
                value={unavailReason}
                onChange={(e) => setUnavailReason(e.target.value)}
                placeholder="Reason (e.g. Surgical duty)"
                className="min-h-[38px] w-full rounded-xl border border-cyan-200/80 bg-white/90 px-2.5 py-1.5 text-xs text-slate-800 sm:w-44 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50"
              />
            )}
            <button
              type="button"
              disabled={togglingUnavail}
              onClick={handleToggleUnavailability}
              className={`min-h-[38px] whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                doctor.isUnavailableToday
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60'
              }`}
            >
              {togglingUnavail
                ? 'Updating status...'
                : doctor.isUnavailableToday
                  ? 'Restore active duty'
                  : 'Mark unavailable today'}
            </button>
          </div>

          <div className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-cyan-200/60 bg-cyan-50/75 p-1 lg:w-auto dark:border-cyan-500/20 dark:bg-slate-900/60">
            {(
              [
                { id: 'operations', label: 'Schedule & Queue' },
                { id: 'consultlens', label: 'Clinical Notes (SOAP)' },
                { id: 'consensus', label: 'Case Consultation' },
                { id: 'prescriptions', label: 'Prescriptions & Safety' },
                { id: 'analytics', label: 'Practice Analytics' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white text-cyan-800 shadow-sm font-semibold dark:bg-cyan-500/20 dark:text-cyan-200'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-cyan-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Strip + Workload Monitor */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Consultation Revenue
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
            Rs. {analytics.totalRevenue}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Consultations
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
            {analytics.totalAppointments}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Waitlist Conversion
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {analytics.waitlistConversionRate}%
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Patient Feedback Score
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
            {doctor.sentimentScore.toFixed(2)} / 5.0
          </p>
        </div>
        <div className="glass-panel-warm rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-cyan-800 dark:text-cyan-200">
              Physician Workload
            </p>
            <HeartPulse className="h-4 w-4 text-sky-600 dark:text-cyan-300" />
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 dark:text-cyan-50 tabular-nums">
            {burnoutPct}% · {burnoutLabel}
          </p>
          <button
            type="button"
            disabled={activatingShield}
            onClick={handleActivateBurnoutShield}
            className="mt-2.5 w-full rounded-lg border border-cyan-300 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-500/35 dark:bg-slate-900/70 dark:text-cyan-200 dark:hover:bg-slate-800"
          >
            {activatingShield ? 'Updating schedule...' : 'Add 10-min recovery breaks'}
          </button>
        </div>
      </div>

      {activeTab === 'operations' && (
        <div className="space-y-6">
          {/* Downstream Schedule Adjustment */}
          <div className="glass-panel-warm flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
            <div className="flex items-start gap-3">
              <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                  Downstream Schedule Adjustment
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Shift upcoming appointment windows if an emergency delays clinic hours, notify waiting patients, and enable off-peak incentives.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <select
                aria-label="Delay shift duration"
                value={healDelayMins}
                onChange={(e) => setHealDelayMins(Number(e.target.value))}
                className="rounded-xl border border-cyan-200/80 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              >
                <option value={15}>+15 min shift</option>
                <option value={25}>+25 min shift</option>
                <option value={40}>+40 min shift</option>
              </select>
              <button
                type="button"
                disabled={healingSchedule}
                onClick={handleHealSchedule}
                className="luminous-cta-btn whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {healingSchedule ? 'Adjusting schedule...' : `Shift schedule (+${healDelayMins}m)`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Dynamic Slot & T-60 Roster Manager */}
            <div className="glass-panel space-y-6 rounded-2xl p-6 lg:col-span-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Clinic Sessions &amp; T-60 Roster Management
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Adding seats automatically promotes waitlisted patients until 60 minutes prior to consultation start, when the roster locks.
                </p>
              </div>

              <form
                onSubmit={handleCreateSlot}
                className="grid grid-cols-2 gap-3 border-b border-cyan-200/60 pb-5 dark:border-cyan-500/20"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Date
                  </label>
                  <input
                    type="date"
                    value={slotDate}
                    onChange={(e) => setSlotDate(e.target.value)}
                    className={`mt-1 ${compactInputClass}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Seats
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={newSlotCap}
                    onChange={(e) => setNewSlotCap(Number(e.target.value))}
                    className={`mt-1 ${compactInputClass}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Start
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className={`mt-1 ${compactInputClass}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    End
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className={`mt-1 ${compactInputClass}`}
                  />
                </div>
                <div className="col-span-2">
                  <button
                    type="submit"
                    disabled={creatingSlot}
                    className="luminous-cta-btn inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {creatingSlot ? (
                      <InlinePulseLoader label="Publishing clinic window..." />
                    ) : (
                      'Publish Clinic Session'
                    )}
                  </button>
                </div>
              </form>

              <div className="divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {slots.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No clinic sessions published yet. Use the form above to add consultation hours.
                  </p>
                ) : (
                  slots.map((slot) => {
                  const isLocked = Boolean(slot.rosterLocked || slot.isLocked);
                  let manifestCount = 0;
                  try {
                    manifestCount = (
                      JSON.parse(slot.rosterManifestJson || '[]') as RosterManifestEntry[]
                    ).length;
                  } catch {
                    manifestCount = 0;
                  }

                  return (
                    <div
                      key={slot.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0"
                    >
                      <div>
                        <div className="flex items-center gap-2 font-mono text-xs font-medium text-slate-900 dark:text-cyan-50 tabular-nums">
                          <span>
                            {slot.slotDate} · {slot.startTime}–{slot.endTime}
                          </span>
                          {isLocked && (
                            <span className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <Lock className="h-3 w-3" />
                              T-60 Locked
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          Booked {slot.bookedCount} / {slot.totalCapacity}
                          {slot.discountPct > 0 ? ` · ${slot.discountPct}% off-peak` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {!isLocked ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleIncreaseCapacity(slot.id, slot.totalCapacity)}
                              className="whitespace-nowrap shrink-0 rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
                            >
                              +1 seat
                            </button>
                            <button
                              type="button"
                              disabled={finalizingSlotId === slot.id}
                              onClick={() => handleFinalizeRoster(slot.id)}
                              className="whitespace-nowrap shrink-0 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/60"
                            >
                              {finalizingSlotId === slot.id ? (
                                <InlinePulseLoader label="Finalizing..." />
                              ) : (
                                'Finalize T-60'
                              )}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedManifestSlotId(slot.id)}
                            className="whitespace-nowrap shrink-0 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-200"
                          >
                            View Chart ({manifestCount})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
                )}
              </div>
            </div>

            {/* Patient Queue, No-Show Risk & Continuity Cancel */}
            <div className="glass-panel rounded-2xl p-4 sm:p-6 lg:col-span-7">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Patient Queue, Attendance Risk &amp; Continuity Controls
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Send arrival notices, inspect pre-visit clinical summaries, issue digital prescriptions, or manage emergency cancellations.
              </p>

              {appointments.length === 0 ? (
                <div className="mt-4 border-t border-cyan-200/60 py-12 text-center text-xs text-slate-500 dark:border-cyan-500/20 dark:text-slate-400">
                  No patient appointments scheduled yet. Confirmed and waitlisted visits will appear here automatically.
                </div>
              ) : (
              <>
              {/* Mobile Card View (< md) */}
              <div className="mt-4 divide-y divide-cyan-200/60 md:hidden dark:divide-cyan-500/20">
                {appointments.map((appt) => {
                  const isInactive =
                    appt.status === 'CANCELLED' ||
                    appt.status === 'CANCELLED_BY_PHYSICIAN' ||
                    appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED';
                  return (
                    <div key={appt.id} className="space-y-2.5 py-3.5 first:pt-1 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                            {appt.patientName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {appt.slotDate} {appt.startTime}
                          </p>
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            appt.noShowRiskLabel === 'HIGH'
                              ? 'text-rose-700 dark:text-rose-300'
                              : appt.noShowRiskLabel === 'MEDIUM'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          Risk {Math.round(appt.noShowRiskScore * 100)}%
                        </span>
                      </div>

                      <div className="text-xs font-semibold">
                        {appt.status === 'WAITLISTED' ? (
                          <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                            Waitlist #{appt.waitlistPosition}
                          </span>
                        ) : appt.status === 'CONFIRMED' ? (
                          <span className="text-emerald-700 dark:text-emerald-300">Confirmed</span>
                        ) : appt.status === 'COMPLETED' ? (
                          <span className="text-cyan-700 dark:text-cyan-300">Completed</span>
                        ) : appt.status === 'CANCELLED_BY_PHYSICIAN' ? (
                          <span className="text-rose-700 dark:text-rose-300">
                            Cancelled by Physician
                          </span>
                        ) : appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED' ? (
                          <span className="text-amber-700 dark:text-amber-300">
                            Waitlist Closed (T-60)
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">{appt.status}</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {appt.status === 'CONFIRMED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDispatchArrivalWindow(appt.id)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-cyan-200 bg-white/90 px-2.5 py-1 text-xs font-medium text-cyan-700 dark:border-cyan-500/30 dark:bg-slate-900 dark:text-cyan-300"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              Send arrival notice
                            </button>
                            <button
                              type="button"
                              disabled={appt.reminderSent}
                              onClick={() => handleSendReminder(appt.id)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-cyan-200 bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-700 disabled:text-emerald-700 dark:border-cyan-500/30 dark:bg-slate-900 dark:text-slate-200 dark:disabled:text-emerald-300"
                            >
                              <Bell className="h-3.5 w-3.5" />
                              {appt.reminderSent ? 'Reminded' : 'Remind'}
                            </button>
                          </>
                        )}
                        {!isInactive && (
                          <>
                            <button
                              type="button"
                              disabled={loadingBriefApptId === appt.id}
                              onClick={() => handleLoadPatientBrief(appt.id)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 dark:border-cyan-500/30 dark:bg-slate-900 dark:text-cyan-200"
                            >
                              <FileClock className="h-3.5 w-3.5" />
                              {loadingBriefApptId === appt.id ? 'Brief...' : 'Brief'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSoapAppointmentId(appt.id);
                                setActiveTab('consultlens');
                              }}
                              className="min-h-[36px] rounded-xl border border-cyan-200 bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-cyan-500/30 dark:bg-slate-900 dark:text-slate-200"
                            >
                              SOAP
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRxAppointmentId(appt.id);
                                setActiveTab('prescriptions');
                              }}
                              className="luminous-cta-btn min-h-[36px] rounded-xl px-2.5 py-1 text-xs font-semibold"
                            >
                              Issue Rx
                            </button>
                          </>
                        )}
                        {(appt.status === 'CONFIRMED' || appt.status === 'WAITLISTED') && (
                          <button
                            type="button"
                            disabled={cancellingApptId === appt.id}
                            onClick={() => handleCancelByPhysician(appt.id, appt.patientName)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 disabled:opacity-50 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-300"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {cancellingApptId === appt.id ? 'Cancelling...' : 'Cancel visit'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet / Laptop / Desktop Table View */}
              <div className="mt-4 hidden overflow-x-auto md:block">
                <table className="w-full min-w-[660px] text-left text-sm">
                  <thead className="border-y border-cyan-200/70 bg-cyan-50/70 text-xs font-semibold text-slate-700 dark:border-cyan-500/25 dark:bg-slate-900/60 dark:text-cyan-100">
                    <tr>
                      <th className="px-3 py-2.5">Patient</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">No-show risk</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                    {appointments.map((appt) => {
                      const isInactive =
                        appt.status === 'CANCELLED' ||
                        appt.status === 'CANCELLED_BY_PHYSICIAN' ||
                        appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED';
                      return (
                        <tr
                          key={appt.id}
                          className="hover:bg-cyan-50/50 dark:hover:bg-cyan-500/10"
                        >
                          <td className="px-3 py-3">
                            <div className="font-medium text-slate-900 dark:text-cyan-50">
                              {appt.patientName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {appt.slotDate} {appt.startTime}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-xs font-semibold">
                            {appt.status === 'WAITLISTED' ? (
                              <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                                Waitlist #{appt.waitlistPosition}
                              </span>
                            ) : appt.status === 'CONFIRMED' ? (
                              <span className="text-emerald-700 dark:text-emerald-300">Confirmed</span>
                            ) : appt.status === 'COMPLETED' ? (
                              <span className="text-cyan-700 dark:text-cyan-300">Completed</span>
                            ) : appt.status === 'CANCELLED_BY_PHYSICIAN' ? (
                              <span className="text-rose-700 dark:text-rose-300">
                                Cancelled by Physician
                              </span>
                            ) : appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED' ? (
                              <span className="text-amber-700 dark:text-amber-300">
                                Waitlist Closed (T-60)
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">{appt.status}</span>
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs tabular-nums">
                            <span
                              className={`font-semibold ${
                                appt.noShowRiskLabel === 'HIGH'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : appt.noShowRiskLabel === 'MEDIUM'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {appt.noShowRiskLabel === 'HIGH'
                                ? 'High'
                                : appt.noShowRiskLabel === 'MEDIUM'
                                  ? 'Medium'
                                  : 'Low'}{' '}
                              ({Math.round(appt.noShowRiskScore * 100)}%)
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <div className="flex flex-wrap items-center justify-end gap-3">
                              {appt.status === 'CONFIRMED' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDispatchArrivalWindow(appt.id)}
                                    className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-cyan-700 hover:underline dark:text-cyan-300"
                                    title="Send clinic arrival notification"
                                  >
                                    <Navigation className="h-3.5 w-3.5" />
                                    Send arrival notice
                                  </button>
                                  <button
                                    type="button"
                                    disabled={appt.reminderSent}
                                    onClick={() => handleSendReminder(appt.id)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:text-emerald-700 dark:text-slate-300 dark:hover:text-cyan-100 dark:disabled:text-emerald-300"
                                  >
                                    <Bell className="h-3.5 w-3.5" />
                                    {appt.reminderSent ? 'Reminded' : 'Remind'}
                                  </button>
                                </>
                              )}
                              {!isInactive && (
                                <>
                                  <button
                                    type="button"
                                    disabled={loadingBriefApptId === appt.id}
                                    onClick={() => handleLoadPatientBrief(appt.id)}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-cyan-200"
                                  >
                                    <FileClock className="h-3.5 w-3.5" />
                                    {loadingBriefApptId === appt.id ? 'Brief...' : 'Pre-visit brief'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSoapAppointmentId(appt.id);
                                      setActiveTab('consultlens');
                                    }}
                                    className="text-xs font-medium text-slate-700 hover:text-cyan-700 hover:underline dark:text-slate-300 dark:hover:text-cyan-200"
                                  >
                                    SOAP note
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRxAppointmentId(appt.id);
                                      setActiveTab('prescriptions');
                                    }}
                                    className="text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                                  >
                                    Issue Rx
                                  </button>
                                </>
                              )}
                              {(appt.status === 'CONFIRMED' || appt.status === 'WAITLISTED') && (
                                <button
                                  type="button"
                                  disabled={cancellingApptId === appt.id}
                                  onClick={() =>
                                    handleCancelByPhysician(appt.id, appt.patientName)
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline disabled:opacity-50 dark:text-rose-300"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  {cancellingApptId === appt.id ? 'Cancelling...' : 'Cancel visit'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
              )}
            </div>
          </div>

          {/* Finalized T-1 Hr Consultation Chart (Locked Manifest) */}
          {(() => {
            const lockedSlots = slots.filter((s) => s.rosterLocked || s.isLocked);
            if (lockedSlots.length === 0) return null;
            const activeLockedSlot =
              lockedSlots.find((s) => s.id === selectedManifestSlotId) ?? lockedSlots[0];
            let manifest: RosterManifestEntry[] = [];
            try {
              manifest = JSON.parse(
                activeLockedSlot.rosterManifestJson || '[]',
              ) as RosterManifestEntry[];
            } catch {
              manifest = [];
            }

            return (
              <div className="glass-panel-warm rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-200/70 pb-4 dark:border-cyan-500/20">
                  <div className="flex items-center gap-2.5">
                    <Lock className="h-5 w-5 text-emerald-700 dark:text-emerald-300" />
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                        Finalized T-1 Hour Consultation Chart
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Session {activeLockedSlot.slotDate} ({activeLockedSlot.startTime}–
                        {activeLockedSlot.endTime}) · Locked{' '}
                        {activeLockedSlot.rosterLockedAt
                          ? new Date(activeLockedSlot.rosterLockedAt).toLocaleString()
                          : 'at T-60 cutoff'}{' '}
                        · {manifest.length} Confirmed Patient(s)
                      </p>
                    </div>
                  </div>
                  {lockedSlots.length > 1 && (
                    <select
                      aria-label="Select finalized session"
                      value={activeLockedSlot.id}
                      onChange={(e) => setSelectedManifestSlotId(Number(e.target.value))}
                      className="rounded-xl border border-cyan-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900 dark:text-cyan-100"
                    >
                      {lockedSlots.map((ls) => (
                        <option key={ls.id} value={ls.id}>
                          {ls.slotDate} · {ls.startTime}–{ls.endTime}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {manifest.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No confirmed patients were scheduled in this finalized session.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-cyan-200/60 dark:divide-cyan-500/20">
                    {manifest.map((entry) => (
                      <div
                        key={entry.appointmentId}
                        className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0 lg:flex-row lg:items-center lg:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                              {entry.patientName}
                            </span>
                            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                              Blood {entry.bloodGroup} · Allergies: {entry.allergies}
                            </span>
                            {entry.priorityLevel === 'EMERGENCY' && (
                              <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                                Priority Emergency
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-200">
                            <span className="font-semibold">Symptoms:</span> {entry.symptoms}
                          </p>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            <span className="font-semibold text-cyan-800 dark:text-cyan-300">
                              Clinical Summary:
                            </span>{' '}
                            {entry.clinicalDigest}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleLoadPatientBrief(entry.appointmentId)}
                          className="luminous-cta-btn whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold"
                        >
                          Open Full Clinical Brief
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Pre-Visit Patient Clinical Summary */}
          <div className="glass-panel-warm rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-200/60 pb-3 dark:border-cyan-500/20">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-cyan-50">
                  <FileClock className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
                  Pre-Visit Patient Clinical Summary
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Consolidates active prescriptions, laboratory trends, recorded allergies, and 30-day readmission risk prior to consultation.
                </p>
              </div>
              {appointments.filter((a) => a.status !== 'CANCELLED').length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleLoadPatientBrief(
                      appointments.filter((a) => a.status !== 'CANCELLED')[0].id,
                    )
                  }
                  className="luminous-cta-btn rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                >
                  Load next patient summary
                </button>
              )}
            </div>

            {!patientBrief ? (
              <p className="py-5 text-xs text-slate-600 dark:text-slate-300">
                Select &ldquo;Pre-visit brief&rdquo; on any queued patient above to review their medical history, active medications, lab trends, and recommended care pathway.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-cyan-50">
                      <span>{patientBrief.patientName}</span>
                      <span className="font-mono text-xs text-cyan-700 dark:text-cyan-300">
                        Blood {patientBrief.bloodGroup} · Allergies: {patientBrief.allergies}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                      {patientBrief.executiveSummary}
                    </p>
                  </div>
                  <div className="rounded-xl border border-cyan-200/80 bg-white/85 px-4 py-2 text-right dark:border-cyan-500/25 dark:bg-slate-900/70">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      30-Day Readmission Risk
                    </p>
                    <p
                      className={`font-mono text-base font-bold tabular-nums ${
                        patientBrief.readmissionRiskLevel === 'HIGH'
                          ? 'text-rose-700 dark:text-rose-300'
                          : patientBrief.readmissionRiskLevel === 'ELEVATED'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {patientBrief.readmissionRiskScore}% ({patientBrief.readmissionRiskLevel})
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/20 dark:bg-slate-900/65">
                    <p className="font-semibold text-slate-900 dark:text-cyan-50">
                      Active Medications ({patientBrief.activeMedications.length})
                    </p>
                    <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
                      {patientBrief.activeMedications.length === 0 ? (
                        <li>None active</li>
                      ) : (
                        patientBrief.activeMedications.map((m, idx) => <li key={idx}>{m}</li>)
                      )}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/20 dark:bg-slate-900/65">
                    <p className="font-semibold text-slate-900 dark:text-cyan-50">
                      Silent Biomarker Alerts
                    </p>
                    <ul className="mt-1.5 space-y-1 text-amber-800 dark:text-amber-300">
                      {patientBrief.silentBiomarkerAlerts.length === 0 ? (
                        <li className="text-emerald-700 dark:text-emerald-300">
                          All tracked biomarkers stable
                        </li>
                      ) : (
                        patientBrief.silentBiomarkerAlerts.map((a, idx) => <li key={idx}>{a}</li>)
                      )}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/20 dark:bg-slate-900/65">
                    <p className="font-semibold text-slate-900 dark:text-cyan-50">
                      Guideline Pathway &amp; Outreach
                    </p>
                    <p className="mt-1.5 font-medium text-cyan-800 dark:text-cyan-300">
                      {patientBrief.guidelinePathway}
                    </p>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      {patientBrief.outreachRecommendation}
                    </p>
                  </div>
                </div>

                {patientBrief.livingSummary && (
                  <div className="rounded-xl border border-cyan-300/60 bg-cyan-50/55 p-4 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-cyan-800 dark:text-cyan-300">
                        Consolidated Medical Digest
                      </span>
                      <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                        Health Index {patientBrief.livingSummary.overallHealthScore}/100
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-slate-200">
                      {patientBrief.livingSummary.doctorBrief}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/20 dark:bg-slate-900/65">
                    <p className="font-semibold text-slate-900 dark:text-cyan-50">
                      Normalized LOINC / ICD-10 Reports ({(patientBrief.recentReports ?? []).length})
                    </p>
                    <div className="mt-2 space-y-2">
                      {(patientBrief.recentReports ?? []).length === 0 ? (
                        <p className="text-slate-500 dark:text-slate-400">
                          No uploaded lab or imaging documents yet.
                        </p>
                      ) : (
                        (patientBrief.recentReports ?? []).map((rpt) => (
                          <div key={rpt.id} className="border-t border-cyan-200/50 pt-1.5 first:border-0 first:pt-0 dark:border-cyan-500/15">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-cyan-100">
                                {rpt.fileName}
                              </span>
                              <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-300">
                                {rpt.conditionThread}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                              {rpt.clinicalBrief}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-cyan-200/60 bg-white/75 p-3 dark:border-cyan-500/20 dark:bg-slate-900/65">
                    <p className="font-semibold text-slate-900 dark:text-cyan-50">
                      Continuous Clinical Alerts ({(patientBrief.monitoringAlerts ?? []).length})
                    </p>
                    <div className="mt-2 space-y-2">
                      {(patientBrief.monitoringAlerts ?? []).length === 0 ? (
                        <p className="text-emerald-700 dark:text-emerald-300">
                          No active continuous monitoring escalations.
                        </p>
                      ) : (
                        (patientBrief.monitoringAlerts ?? []).map((al) => (
                          <div key={al.id} className="border-t border-cyan-200/50 pt-1.5 first:border-0 first:pt-0 dark:border-cyan-500/15">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`font-semibold ${
                                  al.severity === 'CRITICAL'
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : al.severity === 'WATCH'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-slate-800 dark:text-cyan-100'
                                }`}
                              >
                                [{al.severity}] {al.title}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {al.metricHighlight}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-300">{al.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'consultlens' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="glass-panel space-y-5 rounded-2xl p-6 lg:col-span-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Consultation Documentation &amp; SOAP Notes
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Convert consultation notes into structured SOAP documentation and review communication balance metrics.
                </p>
              </div>
              <Sparkles className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
            </div>

            <form onSubmit={handleGenerateSoap} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Patient consultation
                </label>
                <select
                  value={soapAppointmentId}
                  onChange={(e) => setSoapAppointmentId(Number(e.target.value))}
                  className={`mt-1 ${inputClass}`}
                >
                  <option value="">Choose consultation...</option>
                  {appointments
                    .filter((a) => a.status !== 'CANCELLED')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        #{a.id} — {a.patientName} ({a.slotDate} {a.startTime})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Consultation dialogue transcript
                </label>
                <textarea
                  rows={6}
                  value={soapTranscript}
                  onChange={(e) => setSoapTranscript(e.target.value)}
                  placeholder="Paste or dictate the patient-doctor visit dialogue..."
                  className={`mt-1.5 ${inputClass}`}
                />
              </div>

              <button
                type="submit"
                disabled={generatingSoap}
                className="luminous-cta-btn inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                <ClipboardList className="h-4 w-4" />
                {generatingSoap
                  ? 'Structuring SOAP clinical note...'
                  : 'Generate Structured SOAP Note'}
              </button>
            </form>

            {latestSoap && (
              <div className="glass-panel-warm space-y-3 rounded-2xl p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-200/70 pb-2 dark:border-cyan-500/25">
                  <span className="font-semibold text-slate-900 dark:text-cyan-50">
                    Generated SOAP record #{latestSoap.id}
                  </span>
                  <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                    Empathy {Math.round(latestSoap.empathyScore)}/100 · Talk ratio{' '}
                    {Math.round(latestSoap.doctorTalkRatio)}% / {Math.round(latestSoap.patientTalkRatio)}%
                  </span>
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-cyan-50">Subjective:</strong>{' '}
                  <span className="text-slate-700 dark:text-slate-300">{latestSoap.subjective}</span>
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-cyan-50">Objective:</strong>{' '}
                  <span className="text-slate-700 dark:text-slate-300">{latestSoap.objective}</span>
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-cyan-50">Assessment:</strong>{' '}
                  <span className="text-slate-700 dark:text-slate-300">{latestSoap.assessment}</span>
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-cyan-50">Plan:</strong>{' '}
                  <span className="text-slate-700 dark:text-slate-300">{latestSoap.plan}</span>
                </div>
                <button
                  type="button"
                  onClick={() => applySoapToPrescription(latestSoap)}
                  className="mt-2 rounded-xl border border-cyan-300 bg-white px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/35 dark:bg-slate-900/70 dark:text-cyan-200 dark:hover:bg-slate-800"
                >
                  Copy assessment &amp; plan into e-prescription
                </button>
              </div>
            )}
          </div>

          <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Saved SOAP Clinical Notes
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Structured consultation records and communication metrics saved to your practice log.
            </p>
            <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
              {soapNotes.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No SOAP records generated yet. Select a visit on the left to create one.
                </p>
              ) : (
                soapNotes.map((note) => (
                  <div key={note.id} className="space-y-2 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-cyan-50">
                        Appointment #{note.appointmentId} · {new Date(note.createdAt).toLocaleDateString()}
                      </span>
                      <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                        Empathy {Math.round(note.empathyScore)}/100 · Doctor {Math.round(note.doctorTalkRatio)}% / Patient {Math.round(note.patientTalkRatio)}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">
                      <strong>Assessment:</strong> {note.assessment}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      <strong>Plan:</strong> {note.plan}
                    </p>
                    <button
                      type="button"
                      onClick={() => applySoapToPrescription(note)}
                      className="text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                    >
                      Use in e-prescription
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* #14 Clinical Second-Opinion Multi-Agent Consensus Board */}
      {activeTab === 'consensus' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="glass-panel space-y-5 rounded-2xl p-6 lg:col-span-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Multi-Specialty Case Consultation Board
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Evaluate complex clinical presentations across Attending Specialist, Internal Medicine, and Clinical Pharmacology perspectives.
                </p>
              </div>
              <BrainCircuit className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
            </div>

            <form onSubmit={handleRunSecondOpinion} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Link patient consultation (optional)
                </label>
                <select
                  value={consensusAppointmentId}
                  onChange={(e) =>
                    setConsensusAppointmentId(e.target.value ? Number(e.target.value) : '')
                  }
                  className={`mt-1 ${inputClass}`}
                >
                  <option value="">General specialty case review...</option>
                  {appointments
                    .filter((a) => a.status !== 'CANCELLED')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        #{a.id} — {a.patientName} ({a.slotDate} {a.startTime})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Complex clinical presentation &amp; labs
                </label>
                <textarea
                  rows={5}
                  value={caseSummary}
                  onChange={(e) => setCaseSummary(e.target.value)}
                  placeholder="Describe symptoms, comorbidities, vitals, and lab values..."
                  className={`mt-1.5 ${inputClass}`}
                />
              </div>

              <button
                type="submit"
                disabled={runningConsensus}
                className="luminous-cta-btn inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                <BrainCircuit className="h-4 w-4" />
                {runningConsensus
                  ? 'Compiling multi-specialty review...'
                  : 'Run Multi-Specialty Case Review'}
              </button>
            </form>

            {latestOpinion && (
              <div className="glass-panel-warm space-y-3 rounded-2xl p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-200/70 pb-2 dark:border-cyan-500/25">
                  <span className="font-semibold text-slate-900 dark:text-cyan-50">
                    Consensus Diagnosis: {latestOpinion.consensusDiagnosis}
                  </span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {latestOpinion.confidenceScore}% agreement
                  </span>
                </div>
                <div className="space-y-2">
                  {(() => {
                    let diffs: Array<{
                      condition: string;
                      likelihood: string;
                      rationale: string;
                    }> = [];
                    try {
                      diffs = JSON.parse(latestOpinion.differentialListJson);
                    } catch {
                      diffs = [];
                    }
                    return diffs.map((d, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-cyan-200/60 bg-white/75 p-2.5 dark:border-cyan-500/20 dark:bg-slate-900/60"
                      >
                        <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-cyan-50">
                          <span>{d.condition}</span>
                          <span className="font-mono text-cyan-700 dark:text-cyan-300">
                            {d.likelihood}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{d.rationale}</p>
                      </div>
                    ));
                  })()}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  <strong>Clinical guidelines:</strong> {latestOpinion.guidelineCitations}
                </p>
              </div>
            )}
          </div>

          <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Archived second-opinion consensus reviews
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Peer-synthesized differentials and guideline pathways stored for this specialty desk.
            </p>
            <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
              {secondOpinions.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No second-opinion consensus records saved yet. Run a complex case on the left.
                </p>
              ) : (
                secondOpinions.map((op) => (
                  <div key={op.id} className="space-y-1.5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-cyan-50">
                        {op.consensusDiagnosis}
                      </span>
                      <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                        {op.confidenceScore}% consensus · {new Date(op.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{op.caseSummary}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Guidelines: {op.guidelineCitations}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'prescriptions' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Signature Extraction Pipeline */}
          <div className="glass-panel space-y-4 rounded-2xl p-6 lg:col-span-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Signature extractor (adaptive thresholding)
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Extract clean transparent PNG signatures from white paper scans for automated prescription signing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-cyan-200/80 bg-white/90 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                Upload paper signature
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {rawPaperImage && (
              <div className="space-y-3 border-t border-cyan-200/60 pt-4 dark:border-cyan-500/20">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>Adaptive threshold sensitivity</span>
                    <span className="font-mono tabular-nums">{thresholdSens}</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={40}
                    value={thresholdSens}
                    onChange={(e) => setThresholdSens(Number(e.target.value))}
                    className="mt-1.5 w-full accent-cyan-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="overflow-hidden rounded-xl border border-cyan-200/80 bg-white p-2 dark:border-cyan-500/30">
                    <img
                      src={rawPaperImage}
                      alt="Original paper signature"
                      className="h-24 w-full object-contain"
                    />
                  </div>
                  <div
                    className="flex h-[114px] items-center justify-center overflow-hidden rounded-xl border border-cyan-200/80 p-2 dark:border-cyan-500/30"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #ecfeff 25%, transparent 25%), linear-gradient(-45deg, #ecfeff 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ecfeff 75%), linear-gradient(-45deg, transparent 75%, #ecfeff 75%)',
                      backgroundSize: '12px 12px',
                      backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
                    }}
                  >
                    {extractingSig ? (
                      <span className="text-xs text-slate-500">Extracting...</span>
                    ) : extractedSig ? (
                      <img
                        src={extractedSig}
                        alt="Extracted transparent signature"
                        className="max-h-20 object-contain"
                      />
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!extractedSig || savingSig}
                  onClick={handleSaveSignature}
                  className="luminous-cta-btn inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <PenTool className="h-3.5 w-3.5" />
                  {savingSig ? 'Saving...' : 'Save transparent signature'}
                </button>
              </div>
            )}

            <div className="border-t border-cyan-200/60 pt-4 dark:border-cyan-500/20">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Active signature on file
              </p>
              <div className="mt-2 flex h-20 items-center justify-center rounded-xl border border-cyan-200/80 bg-white/85 p-3 dark:border-cyan-500/30">
                {doctor.signaturePng ? (
                  <img
                    src={doctor.signaturePng}
                    alt="Active doctor signature"
                    className="max-h-14 object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">No signature stored</span>
                )}
              </div>
            </div>
          </div>

          {/* Digital Prescription Generator + Drug Safety + Lab Redundancy Check */}
          <div className="glass-panel space-y-6 rounded-2xl p-6 lg:col-span-7">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Digital Prescriptions, Drug Safety &amp; Lab Redundancy Check
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Screens drafted prescriptions against recorded allergies and drug interactions, and checks for recently completed diagnostic lab panels.
              </p>
            </div>

            <form onSubmit={handleIssuePrescription} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Select patient visit
                  </label>
                  <select
                    value={rxAppointmentId}
                    onChange={(e) => setRxAppointmentId(Number(e.target.value))}
                    className={`mt-1 ${inputClass}`}
                  >
                    <option value="">Choose appointment...</option>
                    {appointments
                      .filter((a) => a.status !== 'CANCELLED')
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          #{a.id} — {a.patientName} ({a.slotDate} {a.startTime})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Primary diagnosis
                  </label>
                  <input
                    type="text"
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="e.g. Essential Hypertension (I10)"
                    className={`mt-1 ${inputClass}`}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Medications
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setMedications((prev) => [
                          ...prev,
                          { name: '', dosage: '', frequency: '', duration: '' },
                        ])
                      }
                      className="text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                    >
                      + Add medication
                    </button>
                  </div>
                </div>

                {medications.map((med, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-2 gap-2 rounded-xl border border-cyan-200/40 bg-white/40 p-2.5 sm:grid-cols-12 sm:border-0 sm:bg-transparent sm:p-0 dark:border-cyan-500/20 dark:bg-slate-900/30 sm:dark:bg-transparent"
                  >
                    <input
                      type="text"
                      placeholder="Medication name"
                      value={med.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMedications((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: val } : item)),
                        );
                      }}
                      className="col-span-2 rounded-xl border border-cyan-200/80 bg-white/90 px-2.5 py-2 text-xs text-slate-900 sm:col-span-4 sm:py-1.5 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50"
                    />
                    <input
                      type="text"
                      placeholder="Dosage (10mg)"
                      value={med.dosage}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMedications((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, dosage: val } : item,
                          ),
                        );
                      }}
                      className="col-span-1 rounded-xl border border-cyan-200/80 bg-white/90 px-2.5 py-2 text-xs text-slate-900 sm:col-span-2 sm:py-1.5 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50"
                    />
                    <input
                      type="text"
                      placeholder="Frequency"
                      value={med.frequency}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMedications((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, frequency: val } : item,
                          ),
                        );
                      }}
                      className="col-span-1 rounded-xl border border-cyan-200/80 bg-white/90 px-2.5 py-2 text-xs text-slate-900 sm:col-span-3 sm:py-1.5 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50"
                    />
                    <input
                      type="text"
                      placeholder="Duration"
                      value={med.duration}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMedications((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, duration: val } : item,
                          ),
                        );
                      }}
                      className="col-span-1 rounded-xl border border-cyan-200/80 bg-white/90 px-2.5 py-2 text-xs text-slate-900 sm:col-span-2 sm:py-1.5 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-50"
                    />
                    <button
                      type="button"
                      aria-label="Remove medication"
                      onClick={() =>
                        setMedications((prev) =>
                          prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev,
                        )
                      }
                      className="col-span-1 flex min-h-[34px] items-center justify-center rounded-xl border border-rose-200/60 text-slate-400 hover:text-rose-600 sm:border-0 dark:border-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Live Drug-Interaction & Allergy Guardian Panel */}
              {interactionCheck && (
                <div
                  className={`rounded-xl border p-3.5 text-xs ${
                    interactionCheck.warnings.length > 0
                      ? 'border-rose-300 bg-rose-50/90 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-100'
                      : 'border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-950/45 dark:text-emerald-100'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      {interactionCheck.warnings.length > 0 ? (
                        <ShieldAlert className="h-4 w-4 text-rose-700 dark:text-rose-300" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-300" />
                      )}
                      Drug Interaction &amp; Allergy Check
                    </span>
                    <span className="font-mono text-[11px]">
                      Allergies: {interactionCheck.patientAllergies}
                    </span>
                  </div>
                  {interactionCheck.warnings.length === 0 ? (
                    <p className="mt-1">
                      No contraindications or drug-to-drug conflicts detected against patient history or scanned medications.
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {interactionCheck.warnings.map((w, i) => (
                        <div
                          key={i}
                          className="border-t border-rose-200 pt-2 dark:border-rose-500/30"
                        >
                          <div className="font-semibold text-rose-800 dark:text-rose-200">
                            <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                            [{w.severity}] {w.drugA} vs {w.conflictWith}
                          </div>
                          <p className="mt-0.5">{w.clinicalEffect}</p>
                          <p className="mt-0.5 font-medium">Recommendation: {w.recommendation}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ordered lab tests
                  </label>
                  <input
                    type="text"
                    value={labTests}
                    onChange={(e) => setLabTests(e.target.value)}
                    placeholder="Lipid Panel, HbA1c, BMP"
                    className={`mt-1 ${inputClass}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Clinical follow-up notes
                  </label>
                  <input
                    type="text"
                    value={clinicalNotes}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    placeholder="Monitor blood pressure daily, review in 4 weeks"
                    className={`mt-1 ${inputClass}`}
                  />
                </div>
              </div>

              {/* Duplicate Diagnostic Lab Test Check */}
              {redundancyCheck && redundancyCheck.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/45 dark:text-amber-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <FlaskConical className="h-4 w-4 text-amber-700 dark:text-amber-300" />
                      Duplicate Lab Test Check
                    </span>
                    <span className="font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                      Est. duplicate savings: Rs. {redundancyCheck.totalSavings}
                    </span>
                  </div>
                  <div className="mt-2 space-y-2">
                    {redundancyCheck.warnings.map((w, i) => (
                      <div
                        key={i}
                        className="border-t border-amber-200/80 pt-2 dark:border-amber-500/25"
                      >
                        <div className="font-semibold">
                          Duplicate window: {w.testName} (valid {w.validityWindowDays}d · prior on{' '}
                          {w.previousDate} via {w.source})
                        </div>
                        <p className="mt-0.5">{w.recommendation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={issuingRx}
                  className="luminous-cta-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {issuingRx ? 'Issuing prescription...' : 'Issue Signed Prescription'}
                </button>
              </div>
            </form>

            {/* Issued Prescriptions History */}
            <div className="border-t border-cyan-200/60 pt-4 dark:border-cyan-500/20">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                Recently Issued Prescriptions
              </h3>
              <div className="mt-3 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {prescriptions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No prescriptions issued from this desk yet.
                  </p>
                ) : (
                  prescriptions.map((rx) => (
                  <div
                    key={rx.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-cyan-50">
                        {rx.patientName} — {rx.diagnosis}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Rx #{rx.id} · {new Date(rx.issuedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadPrescriptionPdf(rx)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-100 dark:hover:bg-slate-800"
                    >
                      <FileDown className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                      Download PDF
                    </button>
                  </div>
                ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Practice Analytics Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-6 lg:col-span-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Daily Consultation Revenue
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Daily earned consultation fees (Rs.)
              </p>
              <div className="mt-4">
                <GlowingSplineChart
                  data={analytics.dailyTrend}
                  xKey="date"
                  yKey="revenue"
                  seriesName="Revenue (Rs.)"
                  height={240}
                />
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-6 lg:col-span-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                Patient Footfall &amp; Waitlist Load
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Booked consultations vs. queued demand
              </p>
              <div className="mt-4">
                <GlowingBarChart
                  data={analytics.dailyTrend}
                  xKey="date"
                  barKey="patients"
                  barName="Patients"
                  secondaryKey="waitlisted"
                  secondaryName="Waitlisted"
                  height={240}
                />
              </div>
            </div>

            <div className="glass-panel-warm flex flex-col items-center justify-between rounded-2xl p-6 lg:col-span-3">
              <div className="w-full text-center">
                <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Workload &amp; Patient Retention
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Session load vs. returning patients
                </p>
              </div>
              <div className="my-3 flex flex-wrap items-center justify-center gap-5">
                <GlowingRadialGauge
                  value={burnoutPct}
                  label="Workload Index"
                  sublabel={burnoutLabel}
                  size={112}
                  accent="violet"
                />
                <GlowingRadialGauge
                  value={returningSharePct}
                  label="Returning Mix"
                  sublabel={`${retMixCount}/${totalMixCount} visits`}
                  size={112}
                  accent="emerald"
                />
              </div>
              <div className="flex w-full justify-around border-t border-cyan-200/60 pt-3 text-xs text-slate-600 dark:border-cyan-500/20 dark:text-slate-300">
                <span className="font-mono tabular-nums">New: {newMixCount}</span>
                <span className="font-mono tabular-nums">Returning: {retMixCount}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Session Utilization & Off-Peak Pricing */}
            <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Session Utilization &amp; Off-Peak Pricing
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Balances off-peak clinic booking rates against peak demand periods.
              </p>
              <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {yieldSuggestions.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Publish clinic sessions to view utilization and pricing recommendations.
                  </p>
                ) : (
                  yieldSuggestions.map((item) => (
                  <div
                    key={item.slotId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
                        {item.slotDate} {item.startTime} · {item.utilizationPct}% utilized
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {item.recommendation}
                      </div>
                    </div>
                    {item.utilizationPct < 45 && item.currentDiscountPct === 0 && (
                      <button
                        type="button"
                        onClick={() => handleApplyYieldIncentive(item.slotId)}
                        className="whitespace-nowrap rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
                      >
                        Apply 15% off-peak
                      </button>
                    )}
                  </div>
                ))
                )}
              </div>
            </div>

            {/* Verified Patient Reviews & Feedback Trends */}
            <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Verified Patient Reviews &amp; Feedback Breakdown
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Consultation ratings scored across punctuality, diagnosis clarity, and bedside manner.
              </p>
              <div className="mt-4 divide-y divide-cyan-200/50 dark:divide-cyan-500/15">
                {reviews.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No verified patient reviews recorded yet.
                  </p>
                ) : (
                  reviews.map((rev) => {
                    let aspects = { punctuality: 5, diagnosisClarity: 5, bedsideManner: 5 };
                    try {
                      aspects = JSON.parse(rev.aspectsJson);
                    } catch {
                      // ignore
                    }
                    return (
                      <div key={rev.id} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-cyan-50">
                            {rev.rating} ★ ·{' '}
                            {rev.sentimentLabel === 'POSITIVE'
                              ? 'Positive'
                              : rev.sentimentLabel === 'NEGATIVE'
                                ? 'Negative'
                                : 'Neutral'}
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            Punctuality {aspects.punctuality} · Clarity {aspects.diagnosisClarity} · Manner{' '}
                            {aspects.bedsideManner}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                          {rev.comment}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
