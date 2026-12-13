import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  HeartPulse,
  KeyRound,
  Lock,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  setManualToken,
  setPendingOAuthRole,
  signInWithGoogle,
} from '../lib/firebase.ts';
import { InlinePulseLoader } from './ClinicalLoader.tsx';
import type { AppUser } from '../types.ts';

interface AuthPanelProps {
  onAuthenticated: (user: AppUser) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onClose?: () => void;
  embedded?: boolean;
}

const DEPARTMENTS = [
  'Cardiology',
  'Neurology',
  'Internal Medicine',
  'Orthopedics',
  'Dermatology',
  'Pulmonology',
];

type PortalRoleOption = 'PATIENT' | 'DOCTOR' | 'ADMIN';

const ROLE_STAGE_CONTENT: Record<
  PortalRoleOption,
  {
    portalName: string;
    signInHeading: string;
    registerHeading: string;
    subtitle: string;
    image: string;
    imageAlt: string;
    graphicLabel: string;
    highlights: Array<{ title: string; detail: string }>;
  }
> = {
  PATIENT: {
    portalName: 'Patient Portal',
    signInHeading: 'Patient Portal Sign In',
    registerHeading: 'Patient Account Registration',
    subtitle:
      'Access verified specialists, live FIFO waitlist tracking, lab report parsing, and your encrypted medical vault.',
    image: '/src/assets/images/showcase_wearable_biometrics_1797152047160.jpg',
    imageAlt: 'CarePlus Patient biometric smartwatch and clinical ECG sensor',
    graphicLabel: 'Longitudinal Health Vault · Patient Access',
    highlights: [
      {
        title: 'Instant Slot Booking & FIFO Waitlist',
        detail: 'Confirm open seats immediately or track automated queue promotion in real time.',
      },
      {
        title: 'Always-Updated Living Record',
        detail: 'Upload PDFs or imaging scans for automated LOINC/ICD-10 synthesis and alerts.',
      },
      {
        title: 'QR Medical Passport & Rx Vault',
        detail: 'Share time-limited emergency records and download verified digital prescriptions.',
      },
    ],
  },
  DOCTOR: {
    portalName: 'Physician Portal',
    signInHeading: 'Physician Console Sign In',
    registerHeading: 'Physician Credential Registration',
    subtitle:
      'Manage T-60 locked rosters, ambient Auto-SOAP charting, drug-interaction checks, and signed e-prescriptions.',
    image: '/src/assets/images/showcase_omni_report_tablet_1797152047589.jpg',
    imageAlt: 'CarePlus clinical diagnostic tablet and stethoscope',
    graphicLabel: 'Clinical Operations Desk · Physician Access',
    highlights: [
      {
        title: 'T-60 Pre-Consultation Roster Lock',
        detail: 'Finalize consultation manifests 60 minutes ahead with 30-second patient briefs.',
      },
      {
        title: 'Structured SOAP Notes & Safety',
        detail: 'Draft clinical consultation notes and check drug and allergy interactions automatically.',
      },
      {
        title: 'Wet-Ink Signature Extraction',
        detail: 'Convert captured signatures into transparent clinical stamps for PDF prescriptions.',
      },
    ],
  },
  ADMIN: {
    portalName: 'Admin Portal',
    signInHeading: 'Hospital Administration Sign In',
    registerHeading: 'Hospital Administration Sign In',
    subtitle:
      'Oversee physician credential clearance, security review queues, workload balance, and SHA-256 ledger integrity.',
    image: '/src/assets/images/hero_careplus_flagship_1797152046092.jpg',
    imageAlt: 'CarePlus Hospital Administration command theater',
    graphicLabel: 'Executive Governance · Strictly Provisioned RBAC',
    highlights: [
      {
        title: 'Physician Credential Clearance',
        detail: 'Verify degree, license number, and department assignment before clinic go-live.',
      },
      {
        title: 'Anomaly Quarantine & Risk Scoring',
        detail: 'Review high-risk bookings, velocity spikes, and flagged clinical prescriptions.',
      },
      {
        title: 'Tamper-Evident SHA-256 Audit Chain',
        detail: 'Validate cryptographic block integrity across all scheduling and Rx records.',
      },
    ],
  },
};

export const AuthPanel: React.FC<AuthPanelProps> = ({
  onAuthenticated,
  onNotify,
  onClose,
  embedded = false,
}) => {
  const [selectedPortal, setSelectedPortal] = useState<PortalRoleOption>('PATIENT');
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Shared credentials
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Patient fields
  const [address, setAddress] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [allergies, setAllergies] = useState('');

  // Doctor fields
  const [licenseNumber, setLicenseNumber] = useState('');
  const [degree, setDegree] = useState('MD');
  const [specialty, setSpecialty] = useState('Cardiology');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handlePortalChange(nextPortal: PortalRoleOption) {
    setSelectedPortal(nextPortal);
    setError(null);
    if (nextPortal === 'ADMIN') {
      setMode('login');
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const effectiveMode = selectedPortal === 'ADMIN' ? 'login' : mode;
    if (effectiveMode === 'register' && password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        effectiveMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        effectiveMode === 'login'
          ? { email, password }
          : selectedPortal === 'DOCTOR'
            ? {
                role: 'DOCTOR',
                fullName,
                licenseNumber,
                degree,
                specialty,
                email,
                phone,
                password,
              }
            : {
                role: 'PATIENT',
                fullName,
                address,
                email,
                phone,
                password,
                bloodGroup,
                allergies: allergies.trim() || 'None recorded',
              };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }

      const returnedUser = data.user as AppUser;
      if (effectiveMode === 'login' && returnedUser.role !== selectedPortal) {
        const targetLabel =
          returnedUser.role === 'ADMIN'
            ? 'Admin'
            : returnedUser.role === 'DOCTOR'
              ? 'Doctor'
              : 'Patient';
        throw new Error(
          `This account belongs to the ${targetLabel} portal. Select ${targetLabel} from the portal dropdown above.`,
        );
      }

      setManualToken(data.token as string);
      onAuthenticated(returnedUser);

      if (effectiveMode === 'register' && selectedPortal === 'DOCTOR') {
        onNotify(
          'Doctor account registered. Your profile is pending administrator approval for verification.',
          'info',
        );
      } else if (effectiveMode === 'register') {
        onNotify(`Welcome to CarePlus AI, ${returnedUser.fullName}.`, 'success');
      } else {
        onNotify(`Signed in as ${returnedUser.fullName}.`, 'success');
      }
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleOAuth(targetRole: 'PATIENT' | 'DOCTOR') {
    if (selectedPortal === 'ADMIN') return;
    setSubmitting(true);
    setError(null);
    try {
      setManualToken(null);
      setPendingOAuthRole(targetRole);
      await signInWithGoogle();
      onNotify(
        targetRole === 'DOCTOR'
          ? 'Google sign-in verified. Your doctor details are queued for Admin approval.'
          : 'Google sign-in verified. Your Patient Portal is ready.',
        targetRole === 'DOCTOR' ? 'info' : 'success',
      );
      onClose?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in failed or was cancelled.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const stage = ROLE_STAGE_CONTENT[selectedPortal];
  const effectiveMode = selectedPortal === 'ADMIN' ? 'login' : mode;
  const RoleIcon =
    selectedPortal === 'ADMIN'
      ? Lock
      : selectedPortal === 'DOCTOR'
        ? Stethoscope
        : UserCheck;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className={`glass-panel-warm overflow-hidden rounded-3xl ${
        embedded ? 'w-full' : 'max-h-[92dvh] w-full max-w-4xl overflow-y-auto'
      }`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left A1 Graphical Visual Stage — Strictly Scoped to the Selected Portal Only */}
        <div className="flagship-stage-shell relative flex flex-col justify-between overflow-hidden p-6 text-white sm:p-8 lg:col-span-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedPortal}
              initial={{ opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
            >
              <img
                src={stage.image}
                alt={stage.imageAlt}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover opacity-45"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-950/65 to-slate-950/95" />
            </motion.div>
          </AnimatePresence>

          {/* Animated Multi-Glow Auras */}
          <div
            aria-hidden="true"
            className="careplus-aura-orb pointer-events-none absolute -top-16 -left-12 h-52 w-52 rounded-full bg-cyan-500/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="careplus-aura-orb pointer-events-none absolute -bottom-16 -right-12 h-56 w-56 rounded-full bg-blue-600/25 blur-3xl"
            style={{ animationDelay: '3s' }}
          />

          <div className="relative z-10 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-300">
                <RoleIcon className="h-4 w-4" />
                <span>{stage.portalName}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-300">CarePlus AI</span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={`copy-${selectedPortal}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24 }}
                className="space-y-2"
              >
                <p className="text-[11px] font-medium text-cyan-200/80">{stage.graphicLabel}</p>
                <h3 className="text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
                  {effectiveMode === 'register' ? stage.registerHeading : stage.signInHeading}
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">{stage.subtitle}</p>
              </motion.div>
            </AnimatePresence>

            {/* Animated Inline SVG Graphic Tailored to the Selected Portal */}
            <div className="rounded-2xl border border-white/15 bg-slate-950/65 p-3.5 backdrop-blur-md">
              {selectedPortal === 'PATIENT' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-cyan-300">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <HeartPulse className="h-3.5 w-3.5" />
                      Patient Telemetry &amp; Queue Sync
                    </span>
                    <span className="font-mono text-emerald-300">Encrypted</span>
                  </div>
                  <svg viewBox="0 0 260 44" className="h-11 w-full overflow-visible" aria-hidden="true">
                    <path
                      d="M0 22 H55 L68 22 L76 6 L86 38 L96 12 L104 28 L112 22 H175 L186 10 L196 34 L206 22 H260"
                      fill="none"
                      stroke="rgba(255,255,255,0.18)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M0 22 H55 L68 22 L76 6 L86 38 L96 12 L104 28 L112 22 H175 L186 10 L196 34 L206 22 H260"
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="careplus-ecg-path"
                    />
                  </svg>
                </div>
              ) : selectedPortal === 'DOCTOR' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-cyan-300">
                    <span className="font-semibold">T-60 Roster &amp; SOAP Workflow</span>
                    <span className="font-mono text-sky-300">Verified MD</span>
                  </div>
                  <svg viewBox="0 0 260 44" className="h-11 w-full" aria-hidden="true">
                    <line x1="20" y1="22" x2="240" y2="22" stroke="rgba(255,255,255,0.22)" strokeWidth="2" />
                    <line
                      x1="20"
                      y1="22"
                      x2="240"
                      y2="22"
                      stroke="#38bdf8"
                      strokeWidth="2.5"
                      className="careplus-flow-line"
                    />
                    {[28, 98, 168, 232].map((cx, i) => (
                      <circle
                        key={cx}
                        cx={cx}
                        cy="22"
                        r="5.5"
                        fill={i === 3 ? '#10B981' : '#06B6D4'}
                      />
                    ))}
                  </svg>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-cyan-300">
                    <span className="font-semibold">SHA-256 Governance Chain</span>
                    <span className="font-mono text-amber-300">RBAC Strict</span>
                  </div>
                  <svg viewBox="0 0 260 44" className="h-11 w-full" aria-hidden="true">
                    {[16, 78, 140, 202].map((x, idx) => (
                      <g key={x}>
                        <rect
                          x={x}
                          y="10"
                          width="42"
                          height="24"
                          rx="6"
                          fill="rgba(6, 182, 212, 0.16)"
                          stroke="rgba(34, 211, 238, 0.55)"
                        />
                        <text
                          x={x + 21}
                          y="26"
                          textAnchor="middle"
                          fill="#e0f2fe"
                          fontSize="9"
                          fontFamily="monospace"
                        >
                          B0{idx + 1}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              )}
            </div>
          </div>

          <div className="relative z-10 mt-6 space-y-2.5 border-t border-white/15 pt-5">
            {stage.highlights.map((item) => (
              <div key={item.title} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                <div>
                  <p className="text-xs font-semibold text-white">{item.title}</p>
                  <p className="text-[11px] leading-relaxed text-slate-300">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Interactive Graphical Form Column */}
        <div className="p-5 sm:p-8 lg:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                CarePlus Identity Gateway
              </p>
              <h2 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-cyan-50">
                {effectiveMode === 'register' ? stage.registerHeading : stage.signInHeading}
              </h2>
            </div>
            {onClose && (
              <button
                type="button"
                aria-label="Close sign in dialog"
                onClick={onClose}
                className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-cyan-100/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-cyan-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Portal Selector Dropdown: Patient / Doctor / Admin */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="auth-portal-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Select Access Portal
              </label>
              <div className="relative mt-1.5">
                <select
                  id="auth-portal-select"
                  value={selectedPortal}
                  onChange={(e) => handlePortalChange(e.target.value as PortalRoleOption)}
                  className="w-full appearance-none rounded-xl border border-cyan-300/80 bg-white/95 py-2.5 pl-3.5 pr-9 text-sm font-semibold text-slate-900 shadow-sm transition-colors focus:border-cyan-500 focus:outline-none dark:border-cyan-500/35 dark:bg-slate-900/85 dark:text-cyan-50"
                >
                  <option value="PATIENT">Patient</option>
                  <option value="DOCTOR">Doctor</option>
                  <option value="ADMIN">Admin</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-600 dark:text-cyan-300" />
              </div>
            </div>

            {selectedPortal !== 'ADMIN' ? (
              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Account Action
                </span>
                <div className="mt-1.5 flex rounded-xl border border-cyan-200/80 bg-cyan-50/75 p-1 text-xs font-semibold dark:border-cyan-500/25 dark:bg-slate-900/75">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 transition-all ${
                      mode === 'login'
                        ? 'luminous-cta-btn shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-cyan-100'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 transition-all ${
                      mode === 'register'
                        ? 'luminous-cta-btn shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-cyan-100'
                    }`}
                  >
                    Register
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-end">
                <div className="w-full rounded-xl border border-amber-200/80 bg-amber-50/85 px-3 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-200">
                  Provisioned administrator sign-in only. Self-registration and OAuth disabled.
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="mt-5 space-y-3.5">
            {effectiveMode === 'register' && selectedPortal === 'PATIENT' && (
              <div className="space-y-3.5 rounded-2xl border border-cyan-200/70 bg-white/55 p-4 dark:border-cyan-500/20 dark:bg-slate-900/45">
                <p className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                  Patient Profile Details
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Residential Address
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street address, city, state"
                    className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Blood Group
                    </label>
                    <select
                      value={bloodGroup}
                      onChange={(e) => setBloodGroup(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    >
                      {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Known Allergies
                    </label>
                    <input
                      type="text"
                      value={allergies}
                      onChange={(e) => setAllergies(e.target.value)}
                      placeholder="Optional (e.g., None recorded)"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                </div>
              </div>
            )}

            {effectiveMode === 'register' && selectedPortal === 'DOCTOR' && (
              <div className="space-y-3.5 rounded-2xl border border-cyan-200/70 bg-white/55 p-4 dark:border-cyan-500/20 dark:bg-slate-900/45">
                <p className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                  Physician Licensing &amp; Specialty Details
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Doctor Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Physician full name"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      License Number
                    </label>
                    <input
                      type="text"
                      required
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="Medical registration ID"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 font-mono text-xs text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Medical Degree
                    </label>
                    <input
                      type="text"
                      required
                      value={degree}
                      onChange={(e) => setDegree(e.target.value)}
                      placeholder="MD, MS, DM"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Department
                    </label>
                    <select
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    >
                      {DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                </div>

                <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                  New physician accounts enter pending verification until approved by a hospital administrator.
                </p>
              </div>
            )}

            {/* Account Credentials Section */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3.5 py-2.5 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                />
              </div>

              <div
                className={`grid grid-cols-1 gap-3 ${
                  effectiveMode === 'register' ? 'sm:grid-cols-2' : ''
                }`}
              >
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Password
                  </label>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full rounded-xl border border-cyan-200/80 bg-white/95 py-2.5 pl-3.5 pr-10 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-700 dark:hover:text-cyan-300"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {effectiveMode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/95 px-3.5 py-2.5 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
                    />
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="luminous-cta-btn inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              {submitting ? (
                <InlinePulseLoader
                  label={
                    effectiveMode === 'register'
                      ? 'Creating CarePlus Account...'
                      : 'Authenticating Portal...'
                  }
                />
              ) : effectiveMode === 'login' ? (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>Sign In to {stage.portalName}</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  <span>Register {stage.portalName} Account</span>
                </>
              )}
            </button>
          </form>

          {selectedPortal !== 'ADMIN' && (
            <>
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-cyan-200/70 dark:bg-cyan-500/20" />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Or continue with Google OAuth
                </span>
                <div className="h-px flex-1 bg-cyan-200/70 dark:bg-cyan-500/20" />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  handleGoogleOAuth(selectedPortal === 'DOCTOR' ? 'DOCTOR' : 'PATIENT')
                }
                className="flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-cyan-200 bg-white/95 px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-cyan-50 disabled:opacity-50 dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-100 dark:hover:bg-slate-800"
              >
                <ShieldCheck className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                <span>Continue with Google ({stage.portalName})</span>
              </button>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
};

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: AppUser) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onAuthenticated,
  onNotify,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-5">
      <AuthPanel
        onAuthenticated={onAuthenticated}
        onNotify={onNotify}
        onClose={onClose}
      />
    </div>
  );
};
