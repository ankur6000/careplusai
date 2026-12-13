import React, { useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  AlertTriangle,
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  FileDown,
  HeartHandshake,
  Lock,
  Mic,
  Navigation,
  QrCode,
  RefreshCw,
  Search,
  ShieldOff,
  Sparkles,
  Square,
  Star,
  Stethoscope,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadPrescriptionPdf } from '../lib/pdfPrescription.ts';
import { ClinicalPreloader, InlinePulseLoader } from './ClinicalLoader.tsx';
import {
  CircadianAndVitalPanels,
  DermaScanPanel,
  LogisticsAndCoveragePanels,
  MultilingualRxTranslator,
  PatientGlowingOverview,
  RecordPulseTimelineAndBiomarkerPanel,
  UniversalReportAndMonitorPanel,
} from './PatientFrontierPanels.tsx';
import type {
  AppUser,
  Doctor,
  MedicationItem,
  PatientAppointment,
  PatientDashboardData,
  PrescriptionRecord,
  TimeSlot,
  TriageResult,
} from '../types.ts';

interface PatientPortalProps {
  doctors: Doctor[];
  doctorsLoading: boolean;
  currentUser: AppUser | null;
  dashboard: PatientDashboardData | null;
  dashboardLoading: boolean;
  activeSubView: 'discover' | 'vault';
  onSubViewChange: (view: 'discover' | 'vault') => void;
  onRequireSignIn: () => void;
  onDataRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const PatientPortal: React.FC<PatientPortalProps> = ({
  doctors,
  doctorsLoading,
  currentUser,
  dashboard,
  dashboardLoading,
  activeSubView,
  onSubViewChange,
  onRequireSignIn,
  onDataRefresh,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState('All');
  const [availabilityFilter, setAvailabilityFilter] = useState<
    'All' | 'Available' | 'Filling Fast' | 'Waitlist Only'
  >('All');
  const [sortBy, setSortBy] = useState<'sentiment' | 'rating' | 'fee_asc' | 'exp_desc'>(
    'sentiment',
  );

  // AI Symptom & VoicePulse Triage State
  const [triageOpen, setTriageOpen] = useState(false);
  const [symptomsInput, setSymptomsInput] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [triageResult, setTriageResult] = useState<TriageResult | null>(null);

  // VoicePulse Audio Recording State
  const [recording, setRecording] = useState(false);
  const [voiceNotes, setVoiceNotes] = useState('');
  const [voiceAnalyzing, setVoiceAnalyzing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Department Smart Auto-Dispatch
  const [dispatchDept, setDispatchDept] = useState('Cardiology');
  const [dispatchPriority, setDispatchPriority] = useState<'STANDARD' | 'EMERGENCY'>(
    'STANDARD',
  );
  const [dispatchSymptoms, setDispatchSymptoms] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [lastDispatchInfo, setLastDispatchInfo] = useState<{
    doctorName: string;
    slotDate: string;
    startTime: string;
    dispatchScore: number;
    quarantined?: boolean;
  } | null>(null);

  // Booking Modal State
  const [bookingTarget, setBookingTarget] = useState<{
    doctor: Doctor;
    slot: TimeSlot;
  } | null>(null);
  const [priorityLevel, setPriorityLevel] = useState<'STANDARD' | 'EMERGENCY'>('STANDARD');
  const [bookingSymptoms, setBookingSymptoms] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [reroutingId, setReroutingId] = useState<number | null>(null);

  // SmartLeave Sync State
  const [smartLeaveTravelMins, setSmartLeaveTravelMins] = useState(18);
  const [smartLeaveMsg, setSmartLeaveMsg] = useState<Record<number, string>>({});

  // MediLens Pill & Lab Scanner State
  const [scanType, setScanType] = useState<'PILL' | 'LAB_REPORT'>('PILL');
  const [scanTextInput, setScanTextInput] = useState('');
  const [scanningMediLens, setScanningMediLens] = useState(false);

  // Recovery Drift Check-In State
  const [recoveryNotes, setRecoveryNotes] = useState('');
  const [submittingCheckinRxId, setSubmittingCheckinRxId] = useState<number | null>(null);

  // Family Health Mesh State
  const [familyName, setFamilyName] = useState('');
  const [familyRelationship, setFamilyRelationship] = useState('Parent (Senior Care)');
  const [familyAge, setFamilyAge] = useState('68');
  const [familyAllergies, setFamilyAllergies] = useState('None recorded');
  const [familyBlood, setFamilyBlood] = useState('O+');
  const [addingFamily, setAddingFamily] = useState(false);

  // Review Modal State
  const [reviewTarget, setReviewTarget] = useState<PatientAppointment | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // QR Medical Passport State
  const [passportModal, setPassportModal] = useState<{
    qrDataUrl: string;
    token: string;
    expiresAt: string;
    prescriptions: PrescriptionRecord[];
    allergies: string;
    bloodGroup: string;
    patientName: string;
  } | null>(null);
  const [generatingPassport, setGeneratingPassport] = useState(false);
  const [revokingPassport, setRevokingPassport] = useState(false);

  // Progressive-disclosure Health Vault sub-tabs
  const [vaultTab, setVaultTab] = useState<
    'overview' | 'reports' | 'records' | 'scanners' | 'care' | 'logistics'
  >('overview');
  const [selectedWayfindingApptId, setSelectedWayfindingApptId] = useState<number | null>(
    null,
  );

  const specialties = useMemo(() => {
    const list = Array.from(new Set(doctors.map((d) => d.specialty)));
    return ['All', ...list];
  }, [doctors]);

  const topAiDoctors = useMemo(
    () =>
      doctors
        .filter((d) => d.aiTopRecommended && !d.isUnavailableToday)
        .slice(0, 3),
    [doctors],
  );

  const filteredDoctors = useMemo(() => {
    return doctors
      .filter((doc) => {
        if (selectedSpecialty !== 'All' && doc.specialty !== selectedSpecialty) {
          return false;
        }
        if (availabilityFilter !== 'All' && doc.overallStatus !== availabilityFilter) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            doc.fullName.toLowerCase().includes(q) ||
            doc.specialty.toLowerCase().includes(q) ||
            doc.bio.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'fee_asc') return a.consultationFee - b.consultationFee;
        if (sortBy === 'exp_desc') return b.experienceYears - a.experienceYears;
        if (sortBy === 'rating') return b.rating - a.rating;
        return b.sentimentScore - a.sentimentScore;
      });
  }, [doctors, selectedSpecialty, availabilityFilter, searchQuery, sortBy]);

  const totalOpenSeats = useMemo(
    () => doctors.reduce((acc, d) => acc + d.totalOpenSeats, 0),
    [doctors],
  );

  const totalWaitlistActive = useMemo(
    () =>
      doctors.reduce(
        (acc, d) =>
          acc + d.slots.reduce((sAcc, s) => sAcc + (s.waitlistCount ?? 0), 0),
        0,
      ),
    [doctors],
  );

  async function handleRunTriage(e: React.FormEvent) {
    e.preventDefault();
    if (!symptomsInput.trim()) return;
    setTriageLoading(true);
    setTriageError(null);
    try {
      const res = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symptoms: symptomsInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Triage evaluation failed.');
      setTriageResult(data as TriageResult);
    } catch (err) {
      setTriageError(err instanceof Error ? err.message : 'Unable to evaluate symptoms.');
    } finally {
      setTriageLoading(false);
    }
  }

  async function startVoiceRecording() {
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('Microphone not supported here; enter voice check-in notes below.', 'info');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1];
          await submitVoiceTriage(voiceNotes, base64, blob.type);
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      onNotify('Microphone permission denied; type your check-in note instead.', 'info');
    }
  }

  function stopVoiceRecording() {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  }

  async function submitVoiceTriage(
    notesText: string,
    audioBase64?: string,
    audioMimeType?: string,
  ) {
    setVoiceAnalyzing(true);
    try {
      const res = await authFetch('/api/ai/voice-triage', {
        method: 'POST',
        body: JSON.stringify({ notesText, audioBase64, audioMimeType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'VoicePulse analysis failed.');
      onNotify(
        `Voice check-in assessed: ${data.vocalTriage.urgencyLabel} priority (+${data.vocalTriage.triageBoostScore} triage score).`,
        'success',
      );
      setVoiceNotes('');
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to complete voice check-in.', 'error');
    } finally {
      setVoiceAnalyzing(false);
    }
  }

  async function handleSmartAutoDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setDispatching(true);
    try {
      const res = await authFetch('/api/appointments/auto-dispatch', {
        method: 'POST',
        body: JSON.stringify({
          department: dispatchDept,
          priorityLevel: dispatchPriority,
          symptoms: dispatchSymptoms.trim() || `${dispatchDept} consultation`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Department dispatch failed.');

      setLastDispatchInfo({
        doctorName: data.matched.doctorName,
        slotDate: data.slot.slotDate,
        startTime: data.slot.startTime,
        dispatchScore: data.matched.dispatchScore,
        quarantined: Boolean(data.quarantined),
      });

      if (data.quarantined) {
        onNotify(
          `Dispatch request queued for administrator review (${(data.riskReasons || []).join(', ')}).`,
          'info',
        );
      } else {
        onNotify(
          `Auto-dispatched to ${data.matched.doctorName} on ${data.slot.slotDate} at ${data.slot.startTime}.`,
          'success',
        );
      }
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Dispatch error.', 'error');
    } finally {
      setDispatching(false);
    }
  }

  function openBookingModal(doctor: Doctor, slot: TimeSlot) {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setPriorityLevel('STANDARD');
    setBookingSymptoms(symptomsInput.trim());
    setBookingTarget({ doctor, slot });
  }

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!bookingTarget) return;
    setBookingSubmitting(true);
    try {
      const res = await authFetch('/api/appointments/book', {
        method: 'POST',
        body: JSON.stringify({
          slotId: bookingTarget.slot.id,
          priorityLevel,
          symptoms: bookingSymptoms,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking failed.');

      if (data.quarantined) {
        onNotify(
          'This booking request was flagged by security screening and queued for administrative review.',
          'info',
        );
      } else if (data.appointment.status === 'WAITLISTED') {
        onNotify(
          `Joined waitlist at WL #${data.appointment.waitlistPosition} for ${bookingTarget.doctor.fullName}.`,
          'info',
        );
      } else {
        onNotify(
          `Confirmed with ${bookingTarget.doctor.fullName} (${bookingTarget.slot.startTime}).`,
          'success',
        );
      }
      setBookingTarget(null);
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to complete booking.', 'error');
    } finally {
      setBookingSubmitting(false);
    }
  }

  async function handleCancelAppointment(appointmentId: number) {
    setCancellingId(appointmentId);
    try {
      const res = await authFetch(`/api/appointments/${appointmentId}/cancel`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cancellation failed.');
      const promotedCount = Array.isArray(data.promoted) ? data.promoted.length : 0;
      onNotify(
        promotedCount > 0
          ? 'Appointment cancelled. Waitlist #1 automatically promoted to Confirmed.'
          : 'Appointment cancelled and refunded.',
        'info',
      );
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cancellation error.', 'error');
    } finally {
      setCancellingId(null);
    }
  }

  async function handleFailoverReroute(appointmentId: number, targetSlotId?: number) {
    setReroutingId(appointmentId);
    try {
      const res = await authFetch(`/api/appointments/${appointmentId}/failover-reroute`, {
        method: 'POST',
        body: JSON.stringify(targetSlotId ? { targetSlotId } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reroute failed.');
      onNotify(
        `Transferred seamlessly to ${data.newDoctor.fullName} (${data.newSlot.slotDate} ${data.newSlot.startTime}).`,
        'success',
      );
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reroute failed.', 'error');
    } finally {
      setReroutingId(null);
    }
  }

  async function handleSmartLeaveSync(appointmentId: number) {
    try {
      const res = await authFetch('/api/patient/smart-leave', {
        method: 'POST',
        body: JSON.stringify({ appointmentId, travelMins: smartLeaveTravelMins }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'SmartLeave check failed.');
      setSmartLeaveMsg((prev) => ({ ...prev, [appointmentId]: data.message }));
      onNotify(data.message, 'info');
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SmartLeave error.', 'error');
    }
  }

  async function handleMediLensImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanningMediLens(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1];
        const res = await authFetch('/api/patient/medilens-scan', {
          method: 'POST',
          body: JSON.stringify({
            itemType: scanType,
            imageBase64: base64,
            mimeType: file.type || 'image/jpeg',
            textInput: scanTextInput,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Label extraction failed.');
        onNotify(`Extracted record: ${data.scannedItem.name}.`, 'success');
        setScanTextInput('');
        onDataRefresh();
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to process label.', 'error');
      } finally {
        setScanningMediLens(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleMediLensTextScan(e: React.FormEvent) {
    e.preventDefault();
    if (!scanTextInput.trim()) return;
    setScanningMediLens(true);
    try {
      const res = await authFetch('/api/patient/medilens-scan', {
        method: 'POST',
        body: JSON.stringify({
          itemType: scanType,
          textInput: scanTextInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Label extraction failed.');
      onNotify(`Added ${data.scannedItem.name} to your medication and lab profile.`, 'success');
      setScanTextInput('');
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to process entry.', 'error');
    } finally {
      setScanningMediLens(false);
    }
  }

  async function handleRecoveryCheckin(
    prescriptionId: number,
    status: 'IMPROVING' | 'SAME' | 'WORSENING',
  ) {
    setSubmittingCheckinRxId(prescriptionId);
    try {
      const res = await authFetch('/api/patient/recovery-checkin', {
        method: 'POST',
        body: JSON.stringify({ prescriptionId, status, notes: recoveryNotes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Check-in failed.');
      onNotify(
        status === 'WORSENING'
          ? 'Priority follow-up appointment scheduled with your prescribing physician.'
          : '48-hour post-visit recovery status saved.',
        status === 'WORSENING' ? 'info' : 'success',
      );
      setRecoveryNotes('');
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Check-in error.', 'error');
    } finally {
      setSubmittingCheckinRxId(null);
    }
  }

  async function handleAddFamilyMember(e: React.FormEvent) {
    e.preventDefault();
    if (!familyName.trim()) return;
    setAddingFamily(true);
    try {
      const res = await authFetch('/api/patient/family', {
        method: 'POST',
        body: JSON.stringify({
          memberName: familyName.trim(),
          relationship: familyRelationship,
          memberAge: Number(familyAge),
          allergies: familyAllergies.trim(),
          bloodGroup: familyBlood,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add family member.');
      onNotify(`Linked ${data.member.memberName} to your family care records.`, 'success');
      setFamilyName('');
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to link family dependent.', 'error');
    } finally {
      setAddingFamily(false);
    }
  }

  async function handleRemoveFamilyMember(id: number) {
    await authFetch(`/api/patient/family/${id}`, { method: 'DELETE' });
    onNotify('Removed dependent from your family care profile.', 'info');
    onDataRefresh();
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTarget || reviewComment.trim().length < 3) return;
    setSubmittingReview(true);
    try {
      const res = await authFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: reviewTarget.id,
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Review submission failed.');
      onNotify(
        `Thank you! Consultation sentiment recorded (${data.review.sentimentLabel.toLowerCase()}).`,
        'success',
      );
      setReviewTarget(null);
      setReviewComment('');
      onDataRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Review error.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleGeneratePassport() {
    if (!currentUser || !dashboard) return;
    setGeneratingPassport(true);
    try {
      const res = await authFetch('/api/patient/passport', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Passport generation failed.');
      const verifyUrl = `${window.location.origin}/?passport=${data.token}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
        width: 220,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      setPassportModal({
        qrDataUrl,
        token: data.token,
        expiresAt: data.expiresAt,
        prescriptions: dashboard.prescriptions,
        allergies: currentUser.allergies || 'None recorded',
        bloodGroup: currentUser.bloodGroup || 'O+',
        patientName: currentUser.fullName,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Passport error.', 'error');
    } finally {
      setGeneratingPassport(false);
    }
  }

  async function handleRevokePassport() {
    if (!passportModal) return;
    setRevokingPassport(true);
    try {
      const res = await authFetch(
        `/api/patient/passport/${encodeURIComponent(passportModal.token)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) throw new Error('Revocation failed.');
      onNotify('QR Medical Passport immediately revoked.', 'info');
      setPassportModal(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Revocation error.', 'error');
    } finally {
      setRevokingPassport(false);
    }
  }

  const physicianFailovers = useMemo(
    () =>
      (dashboard?.appointments ?? []).filter(
        (a) =>
          (a.status === 'CONFIRMED' && a.isDoctorUnavailableToday) ||
          a.status === 'CANCELLED_BY_PHYSICIAN',
      ),
    [dashboard?.appointments],
  );

  const rosterCancelledWaitlists = useMemo(
    () =>
      (dashboard?.appointments ?? []).filter(
        (a) => a.status === 'AUTO_CANCELLED_ROSTER_LOCKED',
      ),
    [dashboard?.appointments],
  );

  return (
    <div className="space-y-8">
      {/* Sub-navigation bar */}
      <div className="flex flex-col gap-3 border-b border-cyan-200/75 pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-cyan-500/20">
        <div className="glass-panel no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-xl p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => onSubViewChange('discover')}
            className={`min-h-[40px] flex-1 whitespace-nowrap shrink-0 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:flex-none sm:px-4 sm:text-sm ${
              activeSubView === 'discover'
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-200'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-cyan-100'
            }`}
          >
            Specialist Directory &amp; Booking
          </button>
          <button
            type="button"
            onClick={() => onSubViewChange('vault')}
            className={`min-h-[40px] flex-1 whitespace-nowrap shrink-0 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:flex-none sm:px-4 sm:text-sm ${
              activeSubView === 'vault'
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-200'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-cyan-100'
            }`}
          >
            Patient Dashboard &amp; Records
          </button>
        </div>

        <button
          type="button"
          onClick={() => setTriageOpen((prev) => !prev)}
          className="luminous-cta-btn inline-flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold sm:w-auto sm:text-sm"
        >
          <Sparkles className="h-4 w-4" />
          {triageOpen ? 'Close Symptom Pre-Assessment' : 'Symptom & Voice Pre-Assessment'}
        </button>
      </div>

      {/* Urgent Physician Cancellation / Unavailability Failover Alert Banner */}
      {physicianFailovers.length > 0 && (
        <section className="glass-panel-warm rounded-2xl border-rose-300/90 p-5 dark:border-rose-500/40">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-800 dark:text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Physician Cancellation &amp; Failover Transfer Notice
              </p>
              <p className="text-sm text-slate-800 dark:text-cyan-50">
                {physicianFailovers[0].status === 'CANCELLED_BY_PHYSICIAN'
                  ? `Your consultation with ${physicianFailovers[0].doctorName} (${physicianFailovers[0].specialty}) on ${physicianFailovers[0].slotDate} at ${physicianFailovers[0].startTime} was cancelled by the physician${physicianFailovers[0].cancellationReason ? ` (${physicianFailovers[0].cancellationReason})` : ''}. Transfer immediately to an open specialist window without losing consultation payment.`
                  : `${physicianFailovers[0].doctorName} (${physicianFailovers[0].specialty}) is unavailable today. Transfer your confirmed booking immediately without losing priority or consultation payment.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={reroutingId === physicianFailovers[0].id}
                onClick={() => handleFailoverReroute(physicianFailovers[0].id)}
                className="luminous-cta-btn inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {reroutingId === physicianFailovers[0].id ? (
                  <InlinePulseLoader label="Rerouting..." className="text-white" />
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>One-click auto-reroute</span>
                  </>
                )}
              </button>
              {(dashboard?.failoverAlternatives?.[physicianFailovers[0].id] ?? []).map(
                (alt) => (
                  <button
                    key={alt.slotId}
                    type="button"
                    disabled={reroutingId === physicianFailovers[0].id}
                    onClick={() =>
                      handleFailoverReroute(physicianFailovers[0].id, alt.slotId)
                    }
                    className="whitespace-nowrap shrink-0 rounded-xl border border-amber-300 bg-white/90 px-3 py-2 text-xs font-medium text-amber-950 hover:bg-amber-50 dark:border-amber-500/35 dark:bg-slate-900 dark:text-amber-200"
                  >
                    Switch to {alt.doctorName} ({alt.startTime})
                  </button>
                ),
              )}
            </div>
          </div>
        </section>
      )}

      {/* T-60 Pre-Consultation Roster Cutoff Waitlist Notice */}
      {rosterCancelledWaitlists.length > 0 && (
        <section className="glass-panel rounded-2xl border-amber-300/80 p-5 dark:border-amber-500/35">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <Lock className="h-3.5 w-3.5" />
                T-1 Hour Pre-Consultation Roster Cutoff Notice
              </p>
              <p className="text-sm text-slate-800 dark:text-cyan-50">
                Waitlist booking with {rosterCancelledWaitlists[0].doctorName} ({rosterCancelledWaitlists[0].specialty}) for {rosterCancelledWaitlists[0].slotDate} {rosterCancelledWaitlists[0].startTime} was automatically closed when the confirmed consultation chart locked 60 minutes before session start.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={
                  reroutingId === rosterCancelledWaitlists[0].id ||
                  (dashboard?.failoverAlternatives?.[rosterCancelledWaitlists[0].id] ?? [])
                    .length === 0
                }
                onClick={() => {
                  const firstAlt =
                    dashboard?.failoverAlternatives?.[rosterCancelledWaitlists[0].id]?.[0];
                  handleFailoverReroute(rosterCancelledWaitlists[0].id, firstAlt?.slotId);
                }}
                className="luminous-cta-btn inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {reroutingId === rosterCancelledWaitlists[0].id ? (
                  <InlinePulseLoader label="Rebooking..." className="text-white" />
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>One-Click Rebook Next Available Slot</span>
                  </>
                )}
              </button>
              {(
                dashboard?.failoverAlternatives?.[rosterCancelledWaitlists[0].id] ?? []
              ).map((alt) => (
                <button
                  key={alt.slotId}
                  type="button"
                  disabled={reroutingId === rosterCancelledWaitlists[0].id}
                  onClick={() =>
                    handleFailoverReroute(rosterCancelledWaitlists[0].id, alt.slotId)
                  }
                  className="whitespace-nowrap shrink-0 rounded-xl border border-cyan-300 bg-white/90 px-3 py-2 text-xs font-medium text-cyan-950 hover:bg-cyan-50 dark:border-cyan-500/35 dark:bg-slate-900 dark:text-cyan-200"
                >
                  Rebook {alt.doctorName} ({alt.slotDate} {alt.startTime})
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* AI Symptom-to-Specialist & VoicePulse Pre-Triage Panel */}
      {triageOpen && (
        <section className="glass-panel rounded-2xl p-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form onSubmit={handleRunTriage} className="space-y-4 lg:col-span-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-cyan-50">
                  Symptom-to-Specialist Triage
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Describe symptoms in plain text to receive ranked department matches and live open slots.
                </p>
              </div>
              <textarea
                rows={3}
                value={symptomsInput}
                onChange={(e) => setSymptomsInput(e.target.value)}
                placeholder="Example: Persistent chest tightness when climbing stairs, mild dizziness for the past 3 days..."
                className="w-full rounded-xl border border-cyan-200 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={triageLoading || symptomsInput.trim().length < 4}
                  className="luminous-cta-btn inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  {triageLoading ? 'Analyzing fit...' : 'Analyze symptoms'}
                </button>
              </div>
              {triageError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {triageError}
                </div>
              )}

              {triageResult && (
                <div className="space-y-3 border-t border-cyan-200/60 pt-4 dark:border-cyan-500/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Triage recommendation
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        triageResult.urgency === 'EMERGENCY'
                          ? 'text-rose-700 dark:text-rose-300'
                          : triageResult.urgency === 'URGENT'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      Urgency: {triageResult.urgency}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200">
                    {triageResult.summary}
                  </p>
                  {triageResult.redFlags.length > 0 && (
                    <div className="text-xs text-rose-700 dark:text-rose-300">
                      <span className="font-semibold">Warning flags: </span>
                      {triageResult.redFlags.join(' · ')}
                    </div>
                  )}
                  <div className="divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
                    {triageResult.recommendations.map((rec) => (
                      <div key={rec.specialty} className="py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                            {rec.specialty}
                          </span>
                          <span className="font-mono text-xs font-medium text-cyan-700 dark:text-cyan-300 tabular-nums">
                            {rec.matchScore}% match
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {rec.clinicalRationale}
                        </p>
                        {rec.doctors.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-3">
                            {rec.doctors.map((d) => (
                              <button
                                key={d.doctorId}
                                type="button"
                                onClick={() => {
                                  setSelectedSpecialty(d.specialty);
                                  setTriageOpen(false);
                                }}
                                className="text-xs font-medium text-cyan-700 underline-offset-4 hover:underline dark:text-cyan-300"
                              >
                                {d.fullName} ({d.openSeats} open seats)
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>

            {/* Vocal Fatigue & Respiratory Screening */}
            <div className="space-y-4 border-t border-cyan-200/60 pt-4 lg:col-span-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 dark:border-cyan-500/20">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-cyan-50">
                  Vocal Fatigue &amp; Respiratory Screening
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Record a brief 10-second voice sample or describe breathing discomfort so our triage desk can assign appropriate scheduling priority.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!recording ? (
                  <button
                    type="button"
                    disabled={voiceAnalyzing}
                    onClick={startVoiceRecording}
                    className="luminous-cta-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <Mic className="h-4 w-4" />
                    Record 10s voice check-in
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop &amp; analyze audio
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <textarea
                  rows={2}
                  value={voiceNotes}
                  onChange={(e) => setVoiceNotes(e.target.value)}
                  placeholder="Or describe your breathing/voice fatigue symptoms..."
                  className="w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                />
                <button
                  type="button"
                  disabled={voiceAnalyzing || !voiceNotes.trim()}
                  onClick={() => submitVoiceTriage(voiceNotes.trim())}
                  className="rounded-xl border border-cyan-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
                >
                  {voiceAnalyzing ? 'Analyzing vocal biomarkers...' : 'Analyze text check-in'}
                </button>
              </div>

              {(dashboard?.vocalTriages ?? []).length > 0 && (
                <div className="divide-y divide-cyan-200/60 border-t border-cyan-200/60 pt-2 dark:divide-cyan-500/20 dark:border-cyan-500/20">
                  {dashboard!.vocalTriages.slice(0, 2).map((vt) => (
                    <div key={vt.id} className="py-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-cyan-50">
                          {vt.urgencyLabel} · Cadence: {vt.respiratoryCadence} · Fatigue: {vt.fatigueLevel}
                        </span>
                        <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                          +{vt.triageBoostScore} boost
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{vt.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {activeSubView === 'discover' ? (
        <>
          {/* Hero Split + Smart Department Auto-Dispatch */}
          <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
            <div className="glass-panel flex flex-col justify-between rounded-2xl p-7 lg:col-span-7">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                  Clinical Scheduling · Automated Specialist Routing
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance] dark:text-cyan-50">
                  Find verified hospital specialists with real-time slot availability
                </h1>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Select a physician directly from the directory below, or choose a medical department to be matched automatically with the earliest qualified opening.
                </p>
              </div>

              {/* Department-Based Direct Assignment */}
              <form
                onSubmit={handleSmartAutoDispatch}
                className="mt-6 space-y-3 rounded-2xl border border-cyan-200/80 bg-cyan-50/55 p-4 dark:border-cyan-500/25 dark:bg-slate-900/65"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-cyan-50">
                    <Compass className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                    Need the earliest opening? Match by department
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Availability · Patient Rating · Queue Depth
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <select
                    aria-label="Medical Department"
                    value={dispatchDept}
                    onChange={(e) => setDispatchDept(e.target.value)}
                    className="rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 sm:col-span-4 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
                  >
                    {specialties
                      .filter((s) => s !== 'All')
                      .map((spec) => (
                        <option key={spec} value={spec}>
                          {spec}
                        </option>
                      ))}
                  </select>
                  <select
                    aria-label="Dispatch Priority"
                    value={dispatchPriority}
                    onChange={(e) =>
                      setDispatchPriority(e.target.value as 'STANDARD' | 'EMERGENCY')
                    }
                    className="rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 sm:col-span-3 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
                  >
                    <option value="STANDARD">Standard</option>
                    <option value="EMERGENCY">Emergency</option>
                  </select>
                  <input
                    type="text"
                    value={dispatchSymptoms}
                    onChange={(e) => setDispatchSymptoms(e.target.value)}
                    placeholder="Reason for visit (optional)"
                    className="rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs sm:col-span-5 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-50"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={dispatching}
                    className="luminous-cta-btn whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    {dispatching
                      ? 'Computing optimal match...'
                      : 'Auto-assign optimal specialist'}
                  </button>
                  {lastDispatchInfo && (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      {lastDispatchInfo.quarantined
                        ? 'Flagged for administrator review'
                        : `Matched: ${lastDispatchInfo.doctorName} (${lastDispatchInfo.slotDate} ${lastDispatchInfo.startTime} · Score ${lastDispatchInfo.dispatchScore})`}
                    </span>
                  )}
                </div>
              </form>
            </div>

            <div className="glass-panel relative min-h-[280px] overflow-hidden rounded-2xl lg:col-span-5">
              <img
                src="/src/assets/images/hero_medical_atrium_1797106761180.jpg"
                alt="CarePlus Medical Pavilion"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-5 text-white">
                <p className="text-sm font-medium">CarePlus Flagship Medical Center</p>
                <p className="text-xs text-cyan-100">
                  Real-time failover · Sentiment-ranked physicians · Zero-wait sync
                </p>
              </div>
            </div>
          </section>

          {/* 4-Column Operational KPI Strip */}
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="glass-panel rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Specialists
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-cyan-50 tabular-nums">
                {doctors.filter((d) => !d.isUnavailableToday).length} / {doctors.length}
              </p>
            </div>
            <div className="glass-panel rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Open Clinic Seats
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {totalOpenSeats}
              </p>
            </div>
            <div className="glass-panel rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Waitlist Queue
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                {totalWaitlistActive}
              </p>
            </div>
            <div className="glass-panel rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Off-Peak Incentives
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                Up to 15% off
              </p>
            </div>
          </section>

          {/* Top-Rated Specialists Strip */}
          {topAiDoctors.length > 0 && (
            <section className="glass-panel rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-200/60 pb-3 dark:border-cyan-500/20">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                    Top-Rated Hospital Specialists
                  </h2>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Ranked by verified consultation feedback
                </span>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {topAiDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-cyan-200/60 bg-white/75 p-3.5 dark:border-cyan-500/25 dark:bg-slate-900/65"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-cyan-50">
                        {doc.fullName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {doc.specialty} · Sentiment{' '}
                        <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                          {doc.sentimentScore.toFixed(2)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSpecialty(doc.specialty)}
                      className="whitespace-nowrap shrink-0 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                    >
                      View slots
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Search & Filter Toolbar */}
          <section className="glass-panel space-y-4 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doctors by name, specialty, or clinical focus..."
                  className="w-full rounded-xl border border-cyan-200 bg-white/90 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                />
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-cyan-100/70 p-1 dark:bg-slate-900/80">
                  {(['All', 'Available', 'Filling Fast', 'Waitlist Only'] as const).map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setAvailabilityFilter(status)}
                        className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          availabilityFilter === status
                            ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-200'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-cyan-100'
                        }`}
                      >
                        {status}
                      </button>
                    ),
                  )}
                </div>

                <select
                  aria-label="Sort doctors"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as 'sentiment' | 'rating' | 'fee_asc' | 'exp_desc',
                    )
                  }
                  className="min-h-[38px] w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 sm:w-auto dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
                >
                  <option value="sentiment">Patient satisfaction score</option>
                  <option value="rating">Highest rated</option>
                  <option value="fee_asc">Fee: low to high</option>
                  <option value="exp_desc">Most experienced</option>
                </select>
              </div>
            </div>

            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-cyan-200/60 pt-3 sm:flex-wrap dark:border-cyan-500/20">
              {specialties.map((spec) => (
                <button
                  key={spec}
                  type="button"
                  onClick={() => setSelectedSpecialty(spec)}
                  className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    selectedSpecialty === spec
                      ? 'luminous-cta-btn'
                      : 'bg-white/75 text-slate-600 hover:bg-cyan-50 hover:text-slate-900 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {spec}
                </button>
              ))}
            </div>
          </section>

          {/* Doctor Directory Grid */}
          {doctorsLoading ? (
            <ClinicalPreloader
              fullscreen={false}
              label="Synchronizing Specialist Availability"
              sublabel="Loading live clinic windows, waitlist depths, and triage readiness"
            />
          ) : doctors.length === 0 ? (
            <div className="glass-panel rounded-2xl p-12 text-center">
              <Stethoscope className="mx-auto h-8 w-8 text-cyan-600 dark:text-cyan-300" />
              <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-cyan-50">
                No verified physicians published yet
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Specialists appear in the directory as soon as they register with their medical license credentials and receive Hospital Administration approval.
              </p>
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="glass-panel rounded-2xl p-12 text-center">
              <Stethoscope className="mx-auto h-8 w-8 text-slate-400" />
              <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-cyan-50">
                No matching specialists found
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedSpecialty('All');
                  setAvailabilityFilter('All');
                }}
                className="luminous-cta-btn mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {filteredDoctors.map((doctor) => {
                const initials = doctor.fullName
                  .replace('Dr. ', '')
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2);

                return (
                  <article
                    key={doctor.id}
                    className="glass-panel flex flex-col justify-between rounded-2xl p-6"
                  >
                    <div>
                      <div className="flex items-start gap-4">
                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-cyan-200/80 bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-900">
                          {doctor.avatarUrl ? (
                            <img
                              src={doctor.avatarUrl}
                              alt={doctor.fullName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-cyan-100 font-display text-lg font-semibold text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200">
                              {initials}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h3 className="text-lg font-semibold text-slate-900 dark:text-cyan-50">
                              {doctor.fullName}
                            </h3>
                            <span
                              className={`text-xs font-semibold ${
                                doctor.isUnavailableToday
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : doctor.overallStatus === 'Available'
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : doctor.overallStatus === 'Filling Fast'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {doctor.overallStatus}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {doctor.specialty}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{doctor.experienceYears} yrs</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-slate-800 dark:text-cyan-100">
                              Rs. {doctor.consultationFee}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Sentiment {doctor.sentimentScore.toFixed(2)}/5.0
                            </span>
                            {doctor.aiTopRecommended && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                                  Top rated
                                </span>
                              </>
                            )}
                          </div>

                          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                            {doctor.qualifications}
                          </p>
                        </div>
                      </div>

                      <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {doctor.bio}
                      </p>
                    </div>

                    <div className="mt-5 border-t border-cyan-200/60 pt-4 dark:border-cyan-500/20">
                      {doctor.isUnavailableToday ? (
                        <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200">
                          Unavailable today ({doctor.unavailableReason || 'Clinic leave'}). Use Smart Department Auto-Dispatch for an immediate {doctor.specialty} match.
                        </div>
                      ) : (
                        <div className="divide-y divide-cyan-200/60 dark:divide-cyan-500/20">
                          {doctor.slots.map((slot) => {
                            const isRosterClosed = Boolean(slot.rosterLocked || slot.isLocked);
                            const openSeats = isRosterClosed
                              ? 0
                              : (slot.availableSeats ??
                                Math.max(0, slot.totalCapacity - slot.bookedCount));
                            const waitlistCount = slot.waitlistCount ?? 0;
                            const myWaitlistEntry = currentUser
                              ? slot.waitlistQueue?.find(
                                  (w) => w.patientUid === currentUser.uid,
                                )
                              : undefined;
                            const discountedFee =
                              slot.discountPct > 0
                                ? Math.round(
                                    doctor.consultationFee * (1 - slot.discountPct / 100),
                                  )
                                : doctor.consultationFee;

                            return (
                              <div
                                key={slot.id}
                                className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-cyan-50">
                                    <Calendar className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                                    <span className="font-mono tabular-nums">
                                      {slot.slotDate} · {slot.startTime}–{slot.endTime}
                                    </span>
                                    {slot.discountPct > 0 && !isRosterClosed && (
                                      <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                                        {slot.discountPct}% off-peak (Rs. {discountedFee})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                    {isRosterClosed ? (
                                      <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
                                        <Lock className="h-3 w-3 text-cyan-600 dark:text-cyan-300" />
                                        T-60 Roster Finalized
                                      </span>
                                    ) : (
                                      <span
                                        className={`font-mono tabular-nums font-medium ${
                                          openSeats === 0
                                            ? 'text-rose-700 dark:text-rose-300'
                                            : openSeats === 1
                                              ? 'text-amber-700 dark:text-amber-300'
                                              : 'text-emerald-700 dark:text-emerald-300'
                                        }`}
                                      >
                                        {openSeats} of {slot.totalCapacity} open
                                      </span>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      ~{slot.estimatedDelayMins ?? 0}m delay
                                    </span>
                                    {!isRosterClosed && waitlistCount > 0 && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                                          {waitlistCount} WL
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {isRosterClosed ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="whitespace-nowrap shrink-0 cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-1.5 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400"
                                  >
                                    Roster closed
                                  </button>
                                ) : myWaitlistEntry ? (
                                  <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                                    Active: WL #{myWaitlistEntry.waitlistPosition}
                                  </span>
                                ) : openSeats > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => openBookingModal(doctor, slot)}
                                    className="luminous-cta-btn whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                                  >
                                    Book consultation
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openBookingModal(doctor, slot)}
                                    className="whitespace-nowrap shrink-0 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200"
                                  >
                                    Join waitlist (WL #{waitlistCount + 1})
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Patient Glowing Dashboard, Scanners, Chronobiology, Wayfinding & QR Medical Passport */
        <section className="space-y-6">
          {!currentUser ? (
            <div className="glass-panel rounded-2xl p-12 text-center">
              <UserCheck className="mx-auto h-9 w-9 text-cyan-600 dark:text-cyan-300" />
              <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-cyan-50">
                Sign in to access your Longitudinal Health Vault
              </h2>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="luminous-cta-btn mt-5 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                Patient Portal Access
              </button>
            </div>
          ) : dashboardLoading || !dashboard ? (
            <ClinicalPreloader
              fullscreen={false}
              label="Synchronizing Patient Health Vault"
              sublabel="Compiling longitudinal records, prescriptions, and biomarker trends"
            />
          ) : (
            <>
              {/* Executive Patient Dashboard Header */}
              <div className="glass-panel flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                    Patient Health Workspace
                  </p>
                  <h1 className="mt-0.5 text-xl font-bold text-slate-900 sm:text-2xl dark:text-cyan-50">
                    {currentUser.fullName}&apos;s Medical Dashboard
                  </h1>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Manage your appointments, digital prescriptions, laboratory reports, vitals, and hospital visit logistics in one place.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSubViewChange('discover')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-cyan-200 bg-white/90 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
                  >
                    <Calendar className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                    Book Appointment
                  </button>
                  <button
                    type="button"
                    disabled={generatingPassport}
                    onClick={handleGeneratePassport}
                    className="luminous-cta-btn inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {generatingPassport ? 'Generating...' : 'QR Medical Passport'}
                  </button>
                </div>
              </div>

              {/* Patient Summary KPIs */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="glass-panel rounded-2xl p-5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Confirmed Visits
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {dashboard.analytics.activeBookings}
                  </p>
                </div>
                <div className="glass-panel rounded-2xl p-5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Waitlist Queue
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                    {dashboard.analytics.activeWaitlist}
                  </p>
                </div>
                <div className="glass-panel rounded-2xl p-5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Blood Group &amp; Allergies
                  </p>
                  <p className="mt-2 truncate text-sm font-semibold text-slate-900 dark:text-cyan-50">
                    {currentUser.bloodGroup || 'O+'} · {currentUser.allergies || 'None recorded'}
                  </p>
                </div>
                <div className="glass-panel-warm rounded-2xl p-5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Unread Health Alerts
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                    {(dashboard.monitoringAlerts ?? []).filter((a) => !a.isAcknowledged).length}
                  </p>
                </div>
              </div>

              {/* Organized Patient Workspace Sub-Tabs */}
              <div className="glass-panel no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5 lg:flex-wrap">
                {(
                  [
                    {
                      id: 'overview',
                      label: 'Overview & Appointments',
                    },
                    {
                      id: 'reports',
                      label: `Reports & Alerts${
                        (dashboard.monitoringAlerts ?? []).filter((a) => !a.isAcknowledged).length > 0
                          ? ` (${(dashboard.monitoringAlerts ?? []).filter((a) => !a.isAcknowledged).length})`
                          : ''
                      }`,
                    },
                    { id: 'records', label: 'Medical History & Labs' },
                    { id: 'scanners', label: 'Medication & Skin Checks' },
                    { id: 'care', label: 'Daily Schedule & Family' },
                    { id: 'logistics', label: 'Directions, Pharmacy & Insurance' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVaultTab(tab.id)}
                    className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      vaultTab === tab.id
                        ? 'luminous-cta-btn'
                        : 'text-slate-600 hover:bg-cyan-50/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-cyan-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {vaultTab === 'overview' && (
                <div className="space-y-6">
                  {/* Consolidated Health Summary Banner */}
                  {dashboard.livingSummary && (
                    <div className="glass-panel rounded-2xl p-5">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="max-w-3xl space-y-1">
                          <p className="text-xs font-semibold text-cyan-800 dark:text-cyan-300">
                            Consolidated Health Summary (Score {dashboard.livingSummary.overallHealthScore}/100) ·{' '}
                            {(dashboard.uploadedReports ?? []).length} Report(s) On File
                          </p>
                          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                            {dashboard.livingSummary.patientDigest}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setVaultTab('reports')}
                          className="luminous-cta-btn whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold"
                        >
                          Open Reports &amp; Alerts
                        </button>
                      </div>
                    </div>
                  )}

                  <PatientGlowingOverview
                    dashboard={dashboard}
                    doctors={doctors}
                    onSelectDoctorSpecialty={(spec) => {
                      setSelectedSpecialty(spec);
                      onSubViewChange('discover');
                    }}
                    onJumpToWayfinding={(apptId) => {
                      setSelectedWayfindingApptId(apptId);
                      setVaultTab('logistics');
                    }}
                  />

                  {/* Concise Readmission & Biomarker Summary */}
                  <div className="glass-panel-warm flex flex-wrap items-center justify-between gap-4 rounded-2xl px-6 py-4">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-cyan-800 dark:text-cyan-300">
                        Care Continuity &amp; Readmission Risk · {dashboard.readmissionSentinel.riskScore}% ({dashboard.readmissionSentinel.riskLevel})
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {dashboard.readmissionSentinel.pathway} — {dashboard.biomarkerLogs.length} lab measurement(s) and {dashboard.longitudinalTimeline.length} medical record event(s) on file.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVaultTab('records')}
                      className="luminous-cta-btn whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold"
                    >
                      View Medical History
                    </button>
                  </div>

                  {/* Appointments & Arrival Sync Table */}
                  <div className="glass-panel rounded-2xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                          Appointments, Arrival Timing &amp; Reviews
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Track confirmed visits, waitlist positions, and estimated hospital arrival times based on live clinic flow.
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="text-xs text-slate-600 dark:text-slate-300">
                          Travel time (mins):
                          <input
                            type="number"
                            min={5}
                            max={120}
                            value={smartLeaveTravelMins}
                            onChange={(e) => setSmartLeaveTravelMins(Number(e.target.value))}
                            className="ml-2 w-16 rounded-lg border border-cyan-200 bg-white px-2 py-1 font-mono text-xs tabular-nums dark:border-cyan-500/30 dark:bg-slate-900 dark:text-cyan-50"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => onSubViewChange('discover')}
                          className="text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                        >
                          + Book another visit
                        </button>
                      </div>
                    </div>

                    {dashboard.appointments.length === 0 ? (
                      <div className="border-t border-cyan-200/60 py-8 text-center text-sm text-slate-500 dark:border-cyan-500/20 dark:text-slate-400">
                        You have no scheduled appointments yet. Visit the specialist directory to book your first consultation.
                      </div>
                    ) : (
                      <>
                        {/* Mobile Ergonomic Card List */}
                        <div className="divide-y divide-cyan-200/60 md:hidden dark:divide-cyan-500/20">
                          {dashboard.appointments.map((appt) => (
                            <div key={appt.id} className="space-y-2.5 py-4 first:pt-2 last:pb-0">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                                    {appt.doctorName}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {appt.specialty} · Rs. {appt.consultationFee}
                                  </p>
                                </div>
                                <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                                  {appt.slotDate} · {appt.startTime}
                                </span>
                              </div>

                              <div>
                                {appt.status === 'WAITLISTED' ? (
                                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                                    <Clock className="h-3.5 w-3.5" />
                                    WL #{appt.waitlistPosition} ({appt.priorityLevel.toLowerCase()})
                                  </span>
                                ) : appt.status === 'FLAGGED_FOR_ADMIN' ? (
                                  <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                                    Pending administrator review
                                  </span>
                                ) : appt.status === 'CANCELLED_BY_PHYSICIAN' ? (
                                  <div className="space-y-0.5">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                                      <AlertTriangle className="h-3.5 w-3.5" />
                                      Cancelled by Physician
                                    </span>
                                    {appt.cancellationReason && (
                                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                        {appt.cancellationReason}
                                      </p>
                                    )}
                                  </div>
                                ) : appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED' ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                                    <Lock className="h-3.5 w-3.5" />
                                    Waitlist Closed (T-60)
                                  </span>
                                ) : appt.status === 'CONFIRMED' ? (
                                  <div className="space-y-0.5">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Confirmed{appt.promotedAt ? ' · Auto-promoted' : ''}
                                    </span>
                                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                      {smartLeaveMsg[appt.id] ||
                                        `Turn window: ~${appt.arrivalWindowMins || 20} mins before slot`}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    {appt.status.replace(/_/g, ' ').toLowerCase()}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {(appt.status === 'CANCELLED_BY_PHYSICIAN' ||
                                  appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED') && (
                                  <button
                                    type="button"
                                    disabled={reroutingId === appt.id}
                                    onClick={() => {
                                      const firstAlt =
                                        dashboard?.failoverAlternatives?.[appt.id]?.[0];
                                      handleFailoverReroute(appt.id, firstAlt?.slotId);
                                    }}
                                    className="luminous-cta-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    {appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED'
                                      ? 'Rebook next slot'
                                      : 'Auto-reroute'}
                                  </button>
                                )}
                                {appt.status === 'CONFIRMED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleSmartLeaveSync(appt.id)}
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-cyan-700 dark:border-cyan-500/30 dark:bg-slate-900 dark:text-cyan-300"
                                  >
                                    <Navigation className="h-3.5 w-3.5" />
                                    Check arrival time
                                  </button>
                                )}
                                {appt.status === 'COMPLETED' && !appt.hasReview && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewRating(5);
                                      setReviewComment('');
                                      setReviewTarget(appt);
                                    }}
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-cyan-700 dark:border-cyan-500/30 dark:bg-slate-900 dark:text-cyan-300"
                                  >
                                    <Star className="h-3.5 w-3.5" />
                                    Leave review
                                  </button>
                                )}
                                {(appt.status === 'CONFIRMED' ||
                                  appt.status === 'WAITLISTED') && (
                                  <button
                                    type="button"
                                    disabled={cancellingId === appt.id}
                                    onClick={() => handleCancelAppointment(appt.id)}
                                    className="min-h-[38px] rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 disabled:opacity-50 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-300"
                                  >
                                    {cancellingId === appt.id ? 'Cancelling...' : 'Cancel'}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Tablet / Laptop / Desktop Table View */}
                        <div className="hidden overflow-x-auto md:block">
                          <table className="w-full min-w-[680px] text-left text-sm">
                          <thead className="border-y border-cyan-200/60 bg-cyan-50/50 text-xs font-medium text-slate-600 dark:border-cyan-500/20 dark:bg-slate-900/60 dark:text-slate-300">
                            <tr>
                              <th className="px-4 py-3">Specialist</th>
                              <th className="px-4 py-3">Schedule</th>
                              <th className="px-4 py-3">Status &amp; Turn Window</th>
                              <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-cyan-200/50 dark:divide-cyan-500/20">
                            {dashboard.appointments.map((appt) => (
                              <tr key={appt.id} className="hover:bg-cyan-50/35 dark:hover:bg-slate-900/40">
                                <td className="px-4 py-3">
                                  <div className="font-medium text-slate-900 dark:text-cyan-50">
                                    {appt.doctorName}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
                                    {appt.specialty} · Rs. {appt.consultationFee}
                                    {appt.reroutedFromDoctorId ? ' · Auto-rerouted' : ''}
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">
                                  {appt.slotDate} · {appt.startTime}–{appt.endTime}
                                </td>
                                <td className="px-4 py-3">
                                  {appt.status === 'WAITLISTED' ? (
                                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                                      <Clock className="h-3.5 w-3.5" />
                                      WL #{appt.waitlistPosition} ({appt.priorityLevel.toLowerCase()})
                                    </span>
                                  ) : appt.status === 'FLAGGED_FOR_ADMIN' ? (
                                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                                      Pending administrator review
                                    </span>
                                  ) : appt.status === 'CANCELLED_BY_PHYSICIAN' ? (
                                    <div className="space-y-1">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                                        <AlertTriangle className="h-3.5 w-3.5" />
                                        Cancelled by Physician
                                      </span>
                                      {appt.cancellationReason && (
                                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                          {appt.cancellationReason}
                                        </p>
                                      )}
                                    </div>
                                  ) : appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED' ? (
                                    <div className="space-y-1">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                                        <Lock className="h-3.5 w-3.5" />
                                        Waitlist Closed (T-60)
                                      </span>
                                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                        Consultation chart locked 60 minutes prior to session start.
                                      </p>
                                    </div>
                                  ) : appt.status === 'CONFIRMED' ? (
                                    <div className="space-y-1">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Confirmed{appt.promotedAt ? ' · Auto-promoted' : ''}
                                      </span>
                                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                        {smartLeaveMsg[appt.id] ||
                                          `Turn window: ~${appt.arrivalWindowMins || 20} mins before slot`}
                                      </p>
                                    </div>
                                  ) : (
                                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                      {appt.status.replace(/_/g, ' ').toLowerCase()}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="flex flex-wrap items-center justify-end gap-3">
                                    {(appt.status === 'CANCELLED_BY_PHYSICIAN' ||
                                      appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED') && (
                                      <button
                                        type="button"
                                        disabled={reroutingId === appt.id}
                                        onClick={() => {
                                          const firstAlt =
                                            dashboard?.failoverAlternatives?.[appt.id]?.[0];
                                          handleFailoverReroute(appt.id, firstAlt?.slotId);
                                        }}
                                        className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-cyan-700 hover:underline disabled:opacity-50 dark:text-cyan-300"
                                      >
                                        <RefreshCw className="h-3.5 w-3.5" />
                                        {appt.status === 'AUTO_CANCELLED_ROSTER_LOCKED'
                                          ? 'Rebook next slot'
                                          : 'Auto-reroute'}
                                      </button>
                                    )}
                                    {appt.status === 'CONFIRMED' && (
                                      <button
                                        type="button"
                                        onClick={() => handleSmartLeaveSync(appt.id)}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                                      >
                                        <Navigation className="h-3.5 w-3.5" />
                                        Check arrival time
                                      </button>
                                    )}
                                    {appt.status === 'COMPLETED' && !appt.hasReview && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReviewRating(5);
                                          setReviewComment('');
                                          setReviewTarget(appt);
                                        }}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                                      >
                                        <Star className="h-3.5 w-3.5" />
                                        Leave review
                                      </button>
                                    )}
                                    {(appt.status === 'CONFIRMED' ||
                                      appt.status === 'WAITLISTED') && (
                                      <button
                                        type="button"
                                        disabled={cancellingId === appt.id}
                                        onClick={() => handleCancelAppointment(appt.id)}
                                        className="text-xs font-medium text-rose-700 hover:underline disabled:opacity-50 dark:text-rose-300"
                                      >
                                        {cancellingId === appt.id ? 'Cancelling...' : 'Cancel'}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Prescriptions, Regional Language Support & 48-Hour Follow-Up Check-Ins */}
                  <div className="glass-panel rounded-2xl p-6">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                          Digital Prescriptions, Language Translation &amp; 48-Hour Recovery Check-In
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Download verified prescription PDFs, translate instructions into your preferred language, or report how you feel after starting treatment.
                        </p>
                      </div>
                      <Activity className="h-5 w-5 text-cyan-600 dark:text-cyan-300" />
                    </div>

                    <div className="mt-4">
                      <input
                        type="text"
                        value={recoveryNotes}
                        onChange={(e) => setRecoveryNotes(e.target.value)}
                        placeholder="Optional 48-hour recovery check-in note (e.g., dizziness resolved or mild rash appeared)..."
                        className="w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                      />
                    </div>

                    <div className="mt-4 divide-y divide-cyan-200/60 dark:divide-cyan-500/20">
                      {dashboard.prescriptions.length === 0 ? (
                        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                          No digital prescriptions issued to your account yet.
                        </p>
                      ) : (
                        dashboard.prescriptions.map((rx) => {
                          let meds: MedicationItem[] = [];
                          try {
                            meds = JSON.parse(rx.medicationsJson) as MedicationItem[];
                          } catch {
                            meds = [];
                          }
                          const latestCheckin = dashboard.recoveryCheckins.find(
                            (c) => c.prescriptionId === rx.id,
                          );
                          return (
                            <div key={rx.id} className="space-y-3 py-4">
                              <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="space-y-1">
                                  <div className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                                    {rx.diagnosis}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
                                    {rx.doctorName} · {rx.doctorSpecialty} ·{' '}
                                    {new Date(rx.issuedAt).toLocaleDateString()}
                                  </div>
                                  <div className="text-xs text-slate-600 dark:text-slate-300">
                                    {meds.map((m) => `${m.name} (${m.dosage})`).join(', ')}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => downloadPrescriptionPdf(rx)}
                                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-cyan-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
                                >
                                  <FileDown className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                                  Download PDF
                                </button>
                              </div>

                              <MultilingualRxTranslator
                                prescription={rx}
                                onNotify={onNotify}
                              />

                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cyan-50/60 px-3 py-2 text-xs dark:bg-slate-900/65">
                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                  {latestCheckin
                                    ? `48h Recovery check-in: ${latestCheckin.status.toLowerCase()}${latestCheckin.autoFollowupApptId ? ` (Follow-up #${latestCheckin.autoFollowupApptId} scheduled)` : ''}`
                                    : '48-Hour Post-Visit Recovery Check-In:'}
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={submittingCheckinRxId === rx.id}
                                    onClick={() => handleRecoveryCheckin(rx.id, 'IMPROVING')}
                                    className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-slate-800 dark:text-emerald-300"
                                  >
                                    Improving
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submittingCheckinRxId === rx.id}
                                    onClick={() => handleRecoveryCheckin(rx.id, 'WORSENING')}
                                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/35 dark:bg-slate-800 dark:text-rose-300"
                                  >
                                    Worsening (auto-book follow-up)
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}

              {vaultTab === 'reports' && (
                <UniversalReportAndMonitorPanel
                  dashboard={dashboard}
                  onRefresh={onDataRefresh}
                  onNotify={onNotify}
                />
              )}

              {vaultTab === 'records' && (
                <RecordPulseTimelineAndBiomarkerPanel
                  dashboard={dashboard}
                  onRefresh={onDataRefresh}
                  onNotify={onNotify}
                />
              )}

              {vaultTab === 'scanners' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                          Medication Label &amp; Lab Report Reader
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Upload a photo of a medicine strip or lab report to save dosage instructions, highlight abnormal results, and update your active medication profile.
                        </p>
                      </div>
                      <Camera className="h-5 w-5 text-cyan-600 dark:text-cyan-300" />
                    </div>

                    <form onSubmit={handleMediLensTextScan} className="mt-4 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={scanType}
                          onChange={(e) =>
                            setScanType(e.target.value as 'PILL' | 'LAB_REPORT')
                          }
                          className="rounded-xl border border-cyan-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-100"
                        >
                          <option value="PILL">Medicine / Pill Strip</option>
                          <option value="LAB_REPORT">Blood / Lab Report</option>
                        </select>
                        <label className="luminous-cta-btn cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold">
                          {scanningMediLens ? 'Scanning image...' : 'Upload photo / camera'}
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleMediLensImageUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={scanTextInput}
                          onChange={(e) => setScanTextInput(e.target.value)}
                          placeholder="Or paste label / lab lines (e.g., Serum Creatinine 1.9 mg/dL, Aspirin 81mg)..."
                          className="flex-1 rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                        />
                        <button
                          type="submit"
                          disabled={scanningMediLens || !scanTextInput.trim()}
                          className="rounded-xl border border-cyan-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
                        >
                          Extract
                        </button>
                      </div>
                    </form>

                    <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
                      {dashboard.scannedMedications.length === 0 ? (
                        <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                          No scanned pills or lab panels yet.
                        </p>
                      ) : (
                        dashboard.scannedMedications.map((item) => (
                          <div key={item.id} className="py-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-cyan-50">
                                {item.name}
                              </span>
                              <span className="text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                                {item.itemType === 'LAB_REPORT' ? 'Lab report' : 'Medication'}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                              {item.dosageSchedule} · Flags: {item.abnormalFlags}
                            </p>
                            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                              {item.clinicalSummary}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-6">
                    <DermaScanPanel
                      dashboard={dashboard}
                      onRefresh={onDataRefresh}
                      onNotify={onNotify}
                    />
                  </div>
                </div>
              )}

              {vaultTab === 'care' && (
                <div className="space-y-6">
                  <CircadianAndVitalPanels
                    dashboard={dashboard}
                    onRefresh={onDataRefresh}
                    onNotify={onNotify}
                  />

                  {/* Family Health Mesh & Caregiver Proxy Ring */}
                  <div className="glass-panel rounded-2xl p-6">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                          Family Dependents &amp; Caregiver Profile
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Link parents or children to manage allergies, blood group details, and priority appointment rescheduling on their behalf.
                        </p>
                      </div>
                      <HeartHandshake className="h-5 w-5 text-cyan-600 dark:text-cyan-300" />
                    </div>

                    <form onSubmit={handleAddFamilyMember} className="mt-4 space-y-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          required
                          value={familyName}
                          onChange={(e) => setFamilyName(e.target.value)}
                          placeholder="Dependent name"
                          className="rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                        />
                        <input
                          type="text"
                          value={familyRelationship}
                          onChange={(e) => setFamilyRelationship(e.target.value)}
                          placeholder="Relationship"
                          className="rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                        />
                        <input
                          type="number"
                          value={familyAge}
                          onChange={(e) => setFamilyAge(e.target.value)}
                          placeholder="Age"
                          className="rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={familyAllergies}
                          onChange={(e) => setFamilyAllergies(e.target.value)}
                          placeholder="Allergies"
                          className="flex-1 rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                        />
                        <select
                          value={familyBlood}
                          onChange={(e) => setFamilyBlood(e.target.value)}
                          className="rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 text-xs dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                        >
                          {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                            <option key={bg} value={bg}>
                              {bg}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          disabled={addingFamily}
                          className="luminous-cta-btn rounded-xl px-4 py-1.5 text-xs font-semibold"
                        >
                          {addingFamily ? 'Linking...' : 'Link dependent'}
                        </button>
                      </div>
                    </form>

                    <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
                      {dashboard.familyLinks.length === 0 ? (
                        <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                          No family dependents linked yet.
                        </p>
                      ) : (
                        dashboard.familyLinks.map((member) => (
                          <div
                            key={member.id}
                            className="flex items-center justify-between gap-3 py-3 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-cyan-50">
                                {member.memberName} ({member.relationship}, age {member.memberAge})
                              </p>
                              <p className="text-slate-500 dark:text-slate-400">
                                Blood {member.bloodGroup} · Allergies: {member.allergies} · Proxy reroute enabled
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label="Remove family dependent"
                              onClick={() => handleRemoveFamilyMember(member.id)}
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {vaultTab === 'logistics' && (
                <LogisticsAndCoveragePanels
                  dashboard={dashboard}
                  initialApptId={selectedWayfindingApptId}
                  onRefresh={onDataRefresh}
                  onNotify={onNotify}
                />
              )}
            </>
          )}
        </section>
      )}

      {/* Booking & Priority Waitlist Modal */}
      {bookingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4 backdrop-blur-sm">
          <div className="glass-panel-warm max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl p-4 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-cyan-50">
                  {(bookingTarget.slot.availableSeats ?? 0) > 0
                    ? 'Confirm Clinic Appointment'
                    : 'Join Automated Priority Waitlist'}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {bookingTarget.doctor.fullName} · {bookingTarget.doctor.specialty} ·{' '}
                  <span className="font-mono tabular-nums">
                    {bookingTarget.slot.slotDate} {bookingTarget.slot.startTime}
                  </span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close booking dialog"
                onClick={() => setBookingTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-cyan-100/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-cyan-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Triage priority level
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPriorityLevel('STANDARD')}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                      priorityLevel === 'STANDARD'
                        ? 'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-950/60 dark:text-cyan-100'
                        : 'border-cyan-200 text-slate-600 dark:border-cyan-500/25 dark:text-slate-300'
                    }`}
                  >
                    Standard FIFO queue
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriorityLevel('EMERGENCY')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                      priorityLevel === 'EMERGENCY'
                        ? 'border-rose-700 bg-rose-50 text-rose-800 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-200'
                        : 'border-cyan-200 text-slate-600 dark:border-cyan-500/25 dark:text-slate-300'
                    }`}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Emergency priority
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Reason for visit or symptoms
                </label>
                <textarea
                  rows={3}
                  value={bookingSymptoms}
                  onChange={(e) => setBookingSymptoms(e.target.value)}
                  placeholder="Briefly describe symptoms or follow-up details..."
                  className="mt-1.5 w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-cyan-200/60 pt-4 dark:border-cyan-500/20">
                <button
                  type="button"
                  onClick={() => setBookingTarget(null)}
                  className="rounded-xl border border-cyan-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingSubmitting}
                  className="luminous-cta-btn rounded-xl px-5 py-2 text-sm font-semibold"
                >
                  {bookingSubmitting ? 'Processing lock...' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Post-Consultation Verified Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4 backdrop-blur-sm">
          <div className="glass-panel-warm max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl p-4 sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
                  Review consultation with {reviewTarget.doctorName}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Sentiment analysis extracts punctuality, clarity, and bedside manner ratings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-cyan-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitReview} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Rating ({reviewRating} / 5)
                </label>
                <div className="mt-1.5 flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold ${
                        reviewRating >= star
                          ? 'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-950/60 dark:text-cyan-100'
                          : 'border-cyan-200 text-slate-500 dark:border-cyan-500/25 dark:text-slate-400'
                      }`}
                    >
                      {star} ★
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Written feedback
                </label>
                <textarea
                  rows={3}
                  required
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share feedback on punctuality, clarity of diagnosis, and care..."
                  className="mt-1.5 w-full rounded-xl border border-cyan-200 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="rounded-xl border border-cyan-200 bg-white px-4 py-2 text-xs font-medium dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="luminous-cta-btn rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  {submittingReview ? 'Submitting...' : 'Submit review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Medical Passport Modal with Instant Revocation */}
      {passportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4 backdrop-blur-sm">
          <div className="glass-panel-warm max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl p-4 sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-cyan-50">
                  Encrypted QR Medical Passport
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Valid 24 hours · Expires{' '}
                  {new Date(passportModal.expiresAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPassportModal(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-cyan-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center gap-4 border-y border-cyan-200/60 py-5 sm:flex-row dark:border-cyan-500/20">
              <img
                src={passportModal.qrDataUrl}
                alt="QR Medical Passport"
                className="h-40 w-40 rounded-xl border border-cyan-200 bg-white p-1"
              />
              <div className="space-y-2 text-xs">
                <p className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                  {passportModal.patientName}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong>Blood group:</strong> {passportModal.bloodGroup}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong>Allergies:</strong> {passportModal.allergies}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong>Signed prescriptions included:</strong>{' '}
                  {passportModal.prescriptions.length}
                </p>
                <button
                  type="button"
                  disabled={revokingPassport}
                  onClick={handleRevokePassport}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  {revokingPassport ? 'Revoking...' : 'Revoke passport immediately'}
                </button>
              </div>
            </div>

            <div className="mt-4 max-h-48 space-y-2 overflow-y-auto">
              {passportModal.prescriptions.map((rx) => (
                <div
                  key={rx.id}
                  className="rounded-xl border border-cyan-200/60 bg-white/80 p-3 text-xs dark:border-cyan-500/25 dark:bg-slate-900/70"
                >
                  <div className="font-semibold text-slate-900 dark:text-cyan-50">
                    {rx.diagnosis}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {rx.doctorName} · {new Date(rx.issuedAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
