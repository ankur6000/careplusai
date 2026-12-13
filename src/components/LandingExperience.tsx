import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Bone,
  Brain,
  ChevronLeft,
  ChevronRight,
  Clock3,
  HeartPulse,
  Lock,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
  Wind,
} from 'lucide-react';

export interface PublicDepartmentSummary {
  department: string;
  weightAvailability: number;
  weightSentiment: number;
  weightQueueLoad: number;
  weightSpeed: number;
  offPeakDiscountPct: number;
  doctorCount: number;
}

export interface PublicPlatformOverview {
  approvedDoctorsCount: number;
  departmentsCount: number;
  openSeatsCount: number;
  activeAppointmentsCount: number;
  prescriptionsCount: number;
  departments?: PublicDepartmentSummary[];
}

interface LandingExperienceProps {
  overview: PublicPlatformOverview | null;
}

interface HeroSlide {
  id: string;
  eyebrow: string;
  title: string;
  summary: string;
  image: string;
  imageAlt: string;
  accentGradient: string;
  specs: Array<{ label: string; detail: string }>;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'command-flagship',
    eyebrow: 'CarePlus Clinical OS · Multi-Role Hospital Intelligence',
    title: 'Real-Time Hospital Orchestration & Precision Patient Care',
    summary:
      'Synchronize verified physicians, atomic seat locking, FIFO waitlist promotion, and longitudinal health intelligence inside one luminous platform.',
    image: '/src/assets/images/hero_careplus_flagship_1797152046092.jpg',
    imageAlt: 'CarePlus AI clinical command theater with curved holographic diagnostic screens',
    accentGradient: 'from-cyan-400 via-sky-400 to-indigo-400',
    specs: [
      { label: 'Scheduling Core', detail: 'PostgreSQL atomic seat locks' },
      { label: 'Queue Engine', detail: 'FIFO promotion & T-60 lock' },
      { label: 'Audit Security', detail: 'SHA-256 hash-linked ledger' },
    ],
  },
  {
    id: 't60-roster',
    eyebrow: 'T-60 Roster Engine · Continuity Failover Automation',
    title: 'Zero-Overlap Scheduling with Automated Pre-Consult Cutoff',
    summary:
      'Open seats confirm immediately while waitlists promote automatically until 60 minutes prior to consultation, then lock rosters and enable continuity failover.',
    image: '/src/assets/images/showcase_t60_orchestration_1797152047696.jpg',
    imageAlt: 'Illuminated modern glass hospital scheduling concourse and physician coordination lounge',
    accentGradient: 'from-emerald-400 via-cyan-400 to-blue-400',
    specs: [
      { label: 'Cutoff Protocol', detail: 'T-60 min roster finalization' },
      { label: 'Failover Dispatch', detail: 'Alternate specialist rerouting' },
      { label: 'Arrival Windows', detail: 'Live queue cadence timing' },
    ],
  },
  {
    id: 'living-record',
    eyebrow: 'Medical Records · Lab Trends & Biometric Tracking',
    title: 'Consolidated Medical Records & Multi-Format Diagnostics',
    summary:
      'Organize lab PDFs, diagnostic scans, and daily vitals into unified condition histories with preventive screening reminders.',
    image: '/src/assets/images/diagnostic_imaging_suite_1797150507913.jpg',
    imageAlt: 'Clinical diagnostic imaging workstation with luminous ECG telemetry',
    accentGradient: 'from-sky-400 via-indigo-400 to-emerald-400',
    specs: [
      { label: 'Report Parsing', detail: 'LOINC & ICD-10 normalization' },
      { label: 'Silent Trends', detail: 'Multi-month biomarker drift' },
      { label: 'QR Passport', detail: 'Time-limited emergency sharing' },
    ],
  },
];

type ArchitectureTab = 'patient' | 'doctor' | 'admin';

const ARCHITECTURE_TABS: Record<
  ArchitectureTab,
  {
    title: string;
    subtitle: string;
    image: string;
    imageAlt: string;
    pipeline: Array<{ step: string; detail: string }>;
    capabilities: Array<{ index: string; heading: string; copy: string }>;
  }
> = {
  patient: {
    title: 'Patient Care & Longitudinal Health Vault',
    subtitle:
      'From symptom or voice triage through live FIFO waitlists, multi-format lab ingestion, and encrypted QR medical passports.',
    image: '/src/assets/images/showcase_wearable_biometrics_1797152047160.jpg',
    imageAlt: 'Clinical titanium smartwatch and biometric ECG patch on dark frosted glass',
    pipeline: [
      { step: 'Symptom & Voice Check', detail: 'Department & urgency routing' },
      { step: 'Slot Booking / Waitlist', detail: 'Instant seat lock or queue #' },
      { step: 'Medical Report Parser', detail: 'LOINC/ICD-10 normalization' },
      { step: 'Lab Alerts & QR Card', detail: 'Biomarker trends & passport' },
    ],
    capabilities: [
      {
        index: '01.',
        heading: 'Automated Waitlist & Continuity Rerouting',
        copy: 'Open seats confirm immediately; full windows assign numbered FIFO waitlist positions with automatic promotion until T-60 minutes and one-click failover if a physician becomes unavailable.',
      },
      {
        index: '02.',
        heading: 'Consolidated Medical Record Summary',
        copy: 'Uploaded lab PDFs, imaging scans, and vitals organize into condition history threads, screening checks, and plain-language summaries.',
      },
      {
        index: '03.',
        heading: 'Label Scanning, Skin Checks & Pharmacy Pricing',
        copy: 'Scan medication labels, document skin or pallor changes, organize daily dosing times, and check generic pharmacy options and insurance pre-authorization estimates.',
      },
    ],
  },
  doctor: {
    title: 'Physician Console & Clinical Documentation',
    subtitle:
      'Credential-verified clinician workspace combining T-60 locked rosters, structured SOAP charting, drug-interaction screening, and clinic schedule controls.',
    image: '/src/assets/images/showcase_omni_report_tablet_1797152047589.jpg',
    imageAlt: 'Frosted glass diagnostic tablet displaying live clinical waveforms beside a stethoscope',
    pipeline: [
      { step: 'T-60 Roster Lock', detail: 'Finalized patient manifest' },
      { step: 'Pre-Visit Summary', detail: 'Synthesized history & labs' },
      { step: 'Clinical SOAP Notes', detail: 'Structured notes & clarity' },
      { step: 'Verified E-Rx', detail: 'Digital signature & safety' },
    ],
    capabilities: [
      {
        index: '01.',
        heading: 'T-1 Hour Pre-Consultation Roster Finalization',
        copy: 'Rosters lock cleanly 60 minutes ahead of slot start, generating a finalized patient chart with attendance risk scores and pre-visit clinical summaries.',
      },
      {
        index: '02.',
        heading: 'Drug Interaction & Lab Redundancy Screening',
        copy: 'Real-time checks screen prescriptions against patient allergies and active medications while flagging recently completed diagnostic lab panels.',
      },
      {
        index: '03.',
        heading: 'Digital Signature Extraction & Case Reviews',
        copy: 'Convert wet-ink signature captures into clean transparent stamps and run multi-specialty differential reviews on complex cases.',
      },
    ],
  },
  admin: {
    title: 'Hospital Administration, Governance & Audit Ledger',
    subtitle:
      'Hospital governance with security anomaly reviews, physician credential approval, workload balance, and SHA-256 hash chaining.',
    image: '/src/assets/images/hero_medical_atrium_1797106761180.jpg',
    imageAlt: 'Modern architectural hospital pavilion atrium',
    pipeline: [
      { step: 'Credential Review', detail: 'License & degree approval' },
      { step: 'Security Screening', detail: 'Auto-approve or flag review' },
      { step: 'Workload & Capacity', detail: 'Break buffers & surge seats' },
      { step: 'SHA-256 Ledger', detail: 'Tamper-evident chain check' },
    ],
    capabilities: [
      {
        index: '01.',
        heading: 'Automated Approval & Security Queue',
        copy: 'Routine bookings execute immediately while velocity spikes, flagged prescriptions, and new doctor credentials route automatically to the Administrator approval queue.',
      },
      {
        index: '02.',
        heading: 'Physician Workload Monitor & Capacity Scaling',
        copy: 'Monitor clinician workload levels to insert 10-minute recovery breaks and expand department slot capacity during seasonal demand surges.',
      },
      {
        index: '03.',
        heading: 'Cryptographic SHA-256 Audit Verification',
        copy: 'Every critical scheduling, credential, and prescription action appends to a hash-linked ledger verifiable end to end with one click.',
      },
    ],
  },
};

const DEPARTMENT_META: Record<
  string,
  {
    icon: React.FC<{ className?: string }>;
    focus: string;
    glowClass: string;
  }
> = {
  Cardiology: {
    icon: HeartPulse,
    focus: 'ECG monitoring, lipid optimization, vascular care & acute triage',
    glowClass: 'from-cyan-500/20 via-sky-500/15 to-blue-600/20',
  },
  Neurology: {
    icon: Brain,
    focus: 'Migraine, cerebrovascular screening, EEG & cognitive diagnostics',
    glowClass: 'from-indigo-500/20 via-blue-500/15 to-cyan-500/20',
  },
  'Internal Medicine': {
    icon: Stethoscope,
    focus: 'Metabolic panels, HbA1c surveillance, multi-system longitudinal care',
    glowClass: 'from-emerald-500/20 via-cyan-500/15 to-sky-500/20',
  },
  Orthopedics: {
    icon: Bone,
    focus: 'Musculoskeletal imaging, joint mobility & post-surgical recovery',
    glowClass: 'from-sky-500/20 via-cyan-500/15 to-teal-500/20',
  },
  Dermatology: {
    icon: Sparkles,
    focus: 'Optical rash progression tracking, pallor checks & lesion triage',
    glowClass: 'from-cyan-400/20 via-teal-500/15 to-indigo-500/20',
  },
  Pulmonology: {
    icon: Wind,
    focus: 'Respiratory function, SpO2 sentinel alerts & airway follow-up',
    glowClass: 'from-teal-500/20 via-emerald-500/15 to-cyan-500/20',
  },
};

const FALLBACK_DEPARTMENTS: PublicDepartmentSummary[] = [
  'Cardiology',
  'Neurology',
  'Internal Medicine',
  'Orthopedics',
  'Dermatology',
  'Pulmonology',
].map((department) => ({
  department,
  weightAvailability: 0.4,
  weightSentiment: 0.3,
  weightQueueLoad: 0.2,
  weightSpeed: 0.1,
  offPeakDiscountPct: 15,
  doctorCount: 0,
}));

export const LandingExperience: React.FC<LandingExperienceProps> = ({
  overview,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [hoverPaused, setHoverPaused] = useState(false);

  const [activeTab, setActiveTab] = useState<ArchitectureTab>('patient');
  const departmentsList =
    overview?.departments && overview.departments.length > 0
      ? overview.departments
      : FALLBACK_DEPARTMENTS;
  const [selectedDepartment, setSelectedDepartment] = useState<string>(
    departmentsList[0]?.department || 'Cardiology',
  );

  useEffect(() => {
    if (!autoPlay || hoverPaused) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5800);
    return () => window.clearInterval(timer);
  }, [autoPlay, hoverPaused]);

  const activeSlide = HERO_SLIDES[slideIndex];
  const currentTab = ARCHITECTURE_TABS[activeTab];
  const activeDeptObj =
    departmentsList.find((d) => d.department === selectedDepartment) || departmentsList[0];

  return (
    <div className="space-y-12 sm:space-y-16">
      {/* 1. Multi-Glowing Animated Flagship Hero Carousel (Noise / Flipkart Launch Experience) */}
      <section
        id="hero-showcase"
        onMouseEnter={() => setHoverPaused(true)}
        onMouseLeave={() => setHoverPaused(false)}
        className="flagship-stage-shell relative overflow-hidden rounded-3xl p-5 text-white sm:p-8 lg:p-10"
      >
        {/* Multi-Glow Animated Ambient Auras (Compositor-Only Transforms) */}
        <div
          aria-hidden="true"
          className="careplus-aura-orb pointer-events-none absolute -top-24 -left-16 h-72 w-72 rounded-full bg-cyan-500/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="careplus-aura-orb pointer-events-none absolute -right-16 top-12 h-80 w-80 rounded-full bg-blue-600/25 blur-3xl"
          style={{ animationDelay: '2.5s' }}
        />
        <div
          aria-hidden="true"
          className="careplus-aura-orb pointer-events-none absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-emerald-500/20 blur-3xl"
          style={{ animationDelay: '4.5s' }}
        />

        {/* Top Animated Spectrum Hairline Sweep */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-white/10"
        >
          <div className="careplus-spectrum-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-cyan-300 to-emerald-300" />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeSlide.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8"
          >
            {/* Left Typographic & Spec Column */}
            <div className="flex flex-col justify-between space-y-6 lg:col-span-6">
              <div>
                <p
                  className={`inline-block bg-gradient-to-r ${activeSlide.accentGradient} bg-clip-text text-xs font-semibold tracking-wide text-transparent`}
                >
                  {activeSlide.eyebrow}
                </p>

                <h1 className="mt-3 max-w-2xl text-[clamp(2rem,3.8vw,3.45rem)] font-bold leading-[1.08] tracking-tight text-white [text-wrap:balance]">
                  {activeSlide.title}
                </h1>

                <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-[15px]">
                  {activeSlide.summary}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a
                    href="#departments"
                    className="luminous-cta-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold"
                  >
                    <span>Browse Departments</span>
                    <ArrowRight className="h-4 w-4" />
                  </a>
                  <a
                    href="#architecture-explorer"
                    className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
                  >
                    Explore Consoles
                  </a>
                </div>
              </div>

              {/* Slide-Specific Architectural Spec Strip */}
              <div className="grid grid-cols-1 gap-3 border-t border-white/15 pt-5 sm:grid-cols-3">
                {activeSlide.specs.map((sp) => (
                  <div key={sp.label}>
                    <p className="text-[11px] font-semibold text-cyan-300">{sp.label}</p>
                    <p className="mt-0.5 text-xs text-slate-200">{sp.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Multi-Glowing Visual Showcase Stage */}
            <div className="relative flex min-h-[300px] flex-col justify-between overflow-hidden rounded-2xl border border-white/20 bg-slate-950/60 p-4 sm:min-h-[390px] sm:p-6 lg:col-span-6">
              <motion.img
                key={activeSlide.image}
                src={activeSlide.image}
                alt={activeSlide.imageAlt}
                referrerPolicy="no-referrer"
                initial={{ scale: 1.04, opacity: 0.85 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-slate-950/20" />

              {/* Top Animated Clinical ECG Telemetry Strip */}
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="rounded-xl border border-white/20 bg-slate-950/70 px-3.5 py-2 backdrop-blur-md">
                  <p className="text-[11px] font-semibold text-cyan-300">
                    CarePlus Neural Telemetry
                  </p>
                  <p className="text-xs text-slate-200">
                    INR Billing · Cloud SQL · Socket.io Sync
                  </p>
                </div>

                <div className="rounded-xl border border-white/20 bg-slate-950/70 px-3 py-2 backdrop-blur-md">
                  <svg viewBox="0 0 140 28" className="h-6 w-28 overflow-visible" aria-hidden="true">
                    <path
                      d="M0 14 H32 L40 14 L46 4 L54 24 L62 8 L67 18 L73 14 H104 L110 7 L116 21 L122 14 H140"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M0 14 H32 L40 14 L46 4 L54 24 L62 8 L67 18 L73 14 H104 L110 7 L116 21 L122 14 H140"
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="careplus-ecg-path"
                    />
                  </svg>
                </div>
              </div>

              {/* Bottom Slide Progress & Controls Bar */}
              <div className="relative z-10 mt-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 backdrop-blur-md">
                <div className="flex items-center gap-2">
                  {HERO_SLIDES.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-label={`View slide ${idx + 1}: ${s.title}`}
                      onClick={() => setSlideIndex(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === slideIndex
                          ? 'w-8 bg-gradient-to-r from-cyan-400 to-blue-500'
                          : 'w-2.5 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  ))}
                  <span className="ml-2 font-mono text-[11px] text-slate-300 tabular-nums">
                    0{slideIndex + 1} / 0{HERO_SLIDES.length}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={autoPlay ? 'Pause slide rotation' : 'Play slide rotation'}
                    onClick={() => setAutoPlay((p) => !p)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white hover:bg-white/15"
                  >
                    {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Previous highlight slide"
                    onClick={() =>
                      setSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white hover:bg-white/15"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next highlight slide"
                    onClick={() => setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white hover:bg-white/15"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Full-Width Live Cloud SQL Telemetry Strip (Strictly Live PostgreSQL Counts) */}
        <div className="relative z-10 mt-8 grid grid-cols-2 gap-4 border-t border-white/15 pt-6 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <p className="text-[11px] font-medium text-slate-300">Verified Physicians</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
              {overview ? overview.approvedDoctorsCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <p className="text-[11px] font-medium text-slate-300">Active Departments</p>
            <p className="mt-1 font-mono text-2xl font-bold text-cyan-300 tabular-nums">
              {overview ? overview.departmentsCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <p className="text-[11px] font-medium text-slate-300">Open Slot Seats</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
              {overview ? overview.openSeatsCount : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <p className="text-[11px] font-medium text-slate-300">Scheduled Visits</p>
            <p className="mt-1 font-mono text-2xl font-bold text-sky-300 tabular-nums">
              {overview ? overview.activeAppointmentsCount : '—'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Flipkart-Inspired Interactive Department & Clinical Dispatch Navigator */}
      <section id="departments" className="space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
              Clinical Department Navigator
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-cyan-50 [text-wrap:balance]">
              Inspect Live Specialty Dispatch Rules Before You Book
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Select any department tile to preview live PostgreSQL ranking weights and off-peak fee discounts.
          </p>
        </div>

        {/* 6 Interactive Department Cards */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {departmentsList.map((dept) => {
            const meta = DEPARTMENT_META[dept.department] || {
              icon: Stethoscope,
              focus: 'Specialist consultation & diagnostic review',
              glowClass: 'from-cyan-500/20 via-sky-500/15 to-blue-600/20',
            };
            const Icon = meta.icon;
            const isSelected = activeDeptObj?.department === dept.department;

            return (
              <motion.button
                key={dept.department}
                type="button"
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => setSelectedDepartment(dept.department)}
                className={`multi-glow-card relative overflow-hidden rounded-2xl border p-4 text-left transition-all ${
                  isSelected
                    ? 'border-cyan-500 bg-white shadow-lg dark:border-cyan-400 dark:bg-slate-900/95'
                    : 'glass-panel border-slate-200/80 dark:border-cyan-500/20'
                }`}
              >
                {isSelected && (
                  <motion.div
                    layoutId="deptGlowHighlight"
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${meta.glowClass}`}
                    transition={{ duration: 0.25 }}
                  />
                )}
                <div className="relative z-10 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between">
                    <div
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${
                        isSelected
                          ? 'luminous-cta-btn'
                          : 'bg-cyan-500/10 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {dept.offPeakDiscountPct}% yield
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-cyan-50">
                      {dept.department}
                    </h3>
                    <p className="mt-1 font-mono text-[11px] text-cyan-700 dark:text-cyan-300 tabular-nums">
                      {dept.doctorCount} verified doctor{dept.doctorCount === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Selected Department Interactive Dispatch Matrix */}
        {activeDeptObj && (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeDeptObj.department}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="glass-panel-warm grid grid-cols-1 items-center gap-6 rounded-2xl p-6 lg:grid-cols-12"
            >
              <div className="space-y-2 lg:col-span-5">
                <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                  Smart Department Auto-Dispatch Profile
                </p>
                <h3 className="text-xl font-bold text-slate-900 dark:text-cyan-50">
                  {activeDeptObj.department}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {DEPARTMENT_META[activeDeptObj.department]?.focus ||
                    'Specialty consultation routing and automated clinical queue management.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:col-span-7">
                {[
                  { label: 'Availability Weight', val: activeDeptObj.weightAvailability },
                  { label: 'Sentiment Weight', val: activeDeptObj.weightSentiment },
                  { label: 'Low Queue Weight', val: activeDeptObj.weightQueueLoad },
                  { label: 'Speed Weight', val: activeDeptObj.weightSpeed },
                ].map((metric) => {
                  const pct = Math.round(metric.val * 100);
                  return (
                    <div
                      key={metric.label}
                      className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 dark:border-cyan-500/25 dark:bg-slate-900/70"
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {metric.label}
                      </p>
                      <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-cyan-50 tabular-nums">
                        {pct}%
                      </p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: Math.max(0.08, metric.val) }}
                          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                          style={{ transformOrigin: 'left' }}
                          className="h-full w-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </AnimatePresence>
        )}
      </section>

      <div className="multi-glow-divider" aria-hidden="true" />

      {/* 3. Noise-Style Interactive 3-Console Architecture Workbench */}
      <section id="architecture-explorer" className="glass-panel rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-6 lg:flex-row lg:items-end dark:border-cyan-500/20">
          <div>
            <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
              Synchronized Multi-Role Consoles
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-cyan-50 [text-wrap:balance]">
              Three Dedicated Workspaces Over One Real-Time Core
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Explore platform consoles"
            className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 lg:w-auto dark:border-cyan-500/25 dark:bg-slate-900/75"
          >
            {(
              [
                { id: 'patient', label: 'Patient Vault', icon: UserCheck },
                { id: 'doctor', label: 'Physician Console', icon: Stethoscope },
                { id: 'admin', label: 'Admin Governance', icon: Lock },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? 'luminous-cta-btn'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-cyan-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12"
          >
            <div className="flex flex-col justify-between space-y-6 lg:col-span-7">
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-cyan-50">
                  {currentTab.title}
                </h3>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {currentTab.subtitle}
                </p>
              </div>

              {/* Animated SVG Pipeline Flow Schematic */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-cyan-500/20 dark:bg-slate-900/60">
                <p className="mb-3 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                  Automated Execution Flow
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  {currentTab.pipeline.map((node, idx) => (
                    <div key={node.step} className="relative flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-300 tabular-nums">
                          0{idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-cyan-50">
                          {node.step}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {node.detail}
                      </p>
                      {idx < currentTab.pipeline.length - 1 && (
                        <svg
                          viewBox="0 0 60 8"
                          className="mt-2 hidden h-2 w-full overflow-visible sm:block"
                          aria-hidden="true"
                        >
                          <line
                            x1="0"
                            y1="4"
                            x2="60"
                            y2="4"
                            stroke="rgba(6, 182, 212, 0.6)"
                            strokeWidth="1.75"
                            className="careplus-flow-line"
                          />
                        </svg>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Clean Numbered Capabilities List */}
              <div className="divide-y divide-slate-200/80 border-t border-slate-200/80 dark:divide-cyan-500/20 dark:border-cyan-500/20">
                {currentTab.capabilities.map((cap) => (
                  <div key={cap.index} className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12">
                    <div className="font-mono text-xs font-semibold text-cyan-700 sm:col-span-1 dark:text-cyan-300">
                      {cap.index}
                    </div>
                    <div className="sm:col-span-4">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-cyan-50">
                        {cap.heading}
                      </h4>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 sm:col-span-7 dark:text-slate-300">
                      {cap.copy}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flagship-stage-shell relative min-h-[280px] overflow-hidden rounded-2xl lg:col-span-5">
              <img
                src={currentTab.image}
                alt={currentTab.imageAlt}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                <p className="text-xs font-semibold text-cyan-300">{currentTab.title}</p>
                <p className="mt-1 text-[11px] text-slate-300">
                  Real-time telemetry backed by Cloud SQL PostgreSQL
                </p>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* 4. Graphical Multi-Glowing Clinical Intelligence Bento Showcase */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Card 1: T-60 Pre-Consultation Roster & Waitlist Graph */}
        <motion.article
          whileHover={{ y: -3 }}
          transition={{ duration: 0.18 }}
          className="multi-glow-card flagship-stage-shell overflow-hidden rounded-3xl p-6 text-white lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-cyan-300">
              01 · Queue &amp; T-60 Roster Engine
            </span>
            <Clock3 className="h-4 w-4 text-cyan-300" />
          </div>
          <h3 className="mt-2.5 text-xl font-bold text-white">
            Automated FIFO Waitlist Promotion &amp; T-60 Cutoff Graph
          </h3>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-300">
            Concurrent patient bookings lock seats inside atomic PostgreSQL transactions. Cancellations trigger instant queue promotions up to 60 minutes pre-consultation, then freeze the roster for physician prep.
          </p>

          {/* Graphical Inline SVG Multi-Glow Scheduling Timeline */}
          <div className="mt-5 rounded-2xl border border-white/15 bg-slate-950/65 p-4">
            <svg viewBox="0 0 640 120" className="h-28 w-full" aria-label="T-60 pre-consultation roster finalization graph">
              <defs>
                <linearGradient id="t60LineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#06B6D4" />
                  <stop offset="55%" stopColor="#3B82F6" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              <line x1="40" y1="54" x2="600" y2="54" stroke="rgba(148,163,184,0.28)" strokeWidth="2" />
              <line
                x1="40"
                y1="54"
                x2="600"
                y2="54"
                stroke="url(#t60LineGrad)"
                strokeWidth="3"
                className="careplus-flow-line"
              />
              {[
                { x: 70, label: 'Slot Published', sub: 'Open capacity', color: '#06B6D4' },
                { x: 240, label: 'FIFO Waitlist', sub: 'Auto-promotion active', color: '#3B82F6' },
                { x: 420, label: 'T-60 Cutoff', sub: 'Roster locked', color: '#F59E0B' },
                { x: 570, label: 'Consult Live', sub: 'Failover ready', color: '#10B981' },
              ].map((node) => (
                <g key={node.label}>
                  <circle cx={node.x} cy="54" r="10" fill={node.color} fillOpacity="0.22" />
                  <circle cx={node.x} cy="54" r="5" fill={node.color} />
                  <text x={node.x} y="82" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="600">
                    {node.label}
                  </text>
                  <text x={node.x} y="98" textAnchor="middle" fill="#94A3B8" fontSize="9.5">
                    {node.sub}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </motion.article>

        {/* Card 2: Cryptographic Ledger & Wearable Biometrics Visual */}
        <motion.article
          whileHover={{ y: -3 }}
          transition={{ duration: 0.18 }}
          className="multi-glow-card glass-panel-warm flex flex-col justify-between rounded-3xl p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                02 · Security &amp; Diagnostics
              </span>
              <ShieldCheck className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
            </div>
            <h3 className="mt-2.5 text-xl font-bold text-slate-900 dark:text-cyan-50">
              Tamper-Evident SHA-256 Chain &amp; Biomarker Surveillance
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Every physician credential decision, digital prescription, and T-60 roster lock appends a SHA-256 hash block while background checks screen lab panels for silent clinical drift.
            </p>
          </div>

          {/* Graphical Multi-Glow Biomarker Curve SVG */}
          <div className="mt-5 rounded-2xl border border-cyan-200/70 bg-white/80 p-4 dark:border-cyan-500/25 dark:bg-slate-950/70">
            <svg viewBox="0 0 320 96" className="h-24 w-full" aria-hidden="true">
              <defs>
                <linearGradient id="driftStroke" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#06B6D4" />
                  <stop offset="50%" stopColor="#2563EB" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
                <linearGradient id="driftArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path
                d="M10 74 C 65 70, 95 40, 145 48 C 195 56, 225 22, 310 18 L 310 90 L 10 90 Z"
                fill="url(#driftArea)"
              />
              <path
                d="M10 74 C 65 70, 95 40, 145 48 C 195 56, 225 22, 310 18"
                fill="none"
                stroke="url(#driftStroke)"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <circle cx="145" cy="48" r="4" fill="#2563EB" />
              <circle cx="310" cy="18" r="4.5" fill="#10B981" />
            </svg>
            <div className="mt-2 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[11px] font-medium text-slate-600 dark:border-cyan-500/20 dark:text-slate-300">
              <span>Hash-Chained Audit Trail</span>
              <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                SHA-256 · JWT · OAuth
              </span>
            </div>
          </div>
        </motion.article>
      </section>
    </div>
  );
};
