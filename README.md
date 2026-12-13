# CarePlus AI — Smart Clinical Scheduling, Triage & Longitudinal Health Platform

**CarePlus AI** is a full-stack intelligent healthcare operating system uniting **predictive machine learning**, **multimodal generative AI**, **computer vision**, **atomic concurrency control**, and **real-time WebSocket synchronization** across three strictly role-isolated workspaces (**Patient Portal**, **Doctor Console**, and **Admin Command Center**).

Built with **React 19**, **TypeScript**, **Express + Socket.IO**, **PostgreSQL (Cloud SQL + Drizzle ORM)**, **Firebase Authentication + JWT**, **Tailwind CSS v4**, **Recharts**, **jsPDF**, and **Google Gemini (`@google/genai`)**.

---

## Table of Contents

1. [Key Capabilities & Role Isolation](#key-capabilities--role-isolation)
2. [System Architecture](#system-architecture)
3. [Project Structure](#project-structure)
4. [ML, Statistical, NLP, Computer Vision & AI Algorithms](#ml-statistical-nlp-computer-vision--ai-algorithms)
   - [Predictive Scheduling & Triage ML (`src/services/mlEngine.ts`)](#1-predictive-scheduling--triage-ml-srcservicesmlenginets)
   - [Clinical NLP & Drug Safety Engine (`src/services/nlpClinicalEngine.ts`)](#2-clinical-nlp--drug-safety-engine-srcservicesnlpclinicalenginets)
   - [Behavioral Anomaly & Risk Gatekeeper (`src/services/riskEngine.ts`)](#3-behavioral-anomaly--risk-gatekeeper-srcservicesriskenginets)
   - [MCDA Smart Dispatch & Physician Failover (`src/services/dispatchAndFailover.ts`)](#4-mcda-smart-dispatch--physician-failover-srcservicesdispatchandfailoverts)
   - [Atomic Concurrency & Waitlist Auto-Promotion (`src/services/waitlistEngine.ts`)](#5-atomic-concurrency--waitlist-auto-promotion-srcserviceswaitlistengients)
   - [Multimodal Clinical AI Innovations (`src/services/aiInnovations.ts`)](#6-multimodal-clinical-ai-innovations-srcservicesaiinnovationsts)
   - [Longitudinal Sentinel, Trend Drift & Frontier AI (`src/services/frontierAi.ts`)](#7-longitudinal-sentinel-trend-drift--frontier-ai-srcservicesfrontieraits)
   - [Computer Vision Signature Extraction (`src/lib/signatureExtractor.ts`)](#8-computer-vision-signature-extraction-srclibsignatureextractorts)
   - [Vector Clinical Prescription & Graph PDF Engine (`src/lib/pdfPrescription.ts`)](#9-vector-clinical-prescription--graph-pdf-engine-srclibpdfprescriptionts)
5. [Database Schema (28 PostgreSQL Tables)](#database-schema-28-postgresql-tables)
6. [Getting Started & Local Development](#getting-started--local-development)
7. [API & Real-Time Event Surface](#api--real-time-event-surface)

---

## Key Capabilities & Role Isolation

| Portal | Access Model | Core Workflows |
| :--- | :--- | :--- |
| **Patient Portal** | Dedicated Patient Sign-In / Registration (`Google OAuth` or Email/Password) | Gemini symptom-to-specialty triage, instant slot booking & priority waitlist tracking, VoicePulse vocal pre-triage, MediLens OCR pill/lab scanning, DermaScan optical risk screening, Living Master Health Summary, LOINC/ICD-10 report ingestion, biomarker silent-drift charts, circadian medication scheduler, QR Health Passport, 48-hour recovery check-ins, and clinical Rx PDF downloads with plotted vital/biomarker graphs. |
| **Doctor Console** | Admin-approved Medical License Verification (`Doctor` gateway) | Real-time consultation queue & finalized T-60 clinical rosters, 30-second Pre-Visit Clinical Executive Briefs, ConsultLens ambient SOAP note scribe, Drug-Allergy & Diagnostic Redundancy Guardrails, Multi-Agent Second-Opinion Consensus Board, wet-ink signature extraction & digital Rx issuance, and automated emergency leave failover. |
| **Admin Command** | Provisioned Super Admin Gateway (`Admin` gateway) | Physician license verification & credential governance, department smart-dispatch weight tuning, anomaly quarantine review (`risk_audit_logs`), slot capacity overrides, SHA-256 cryptographic audit ledger integrity verification, and real-time readmission sentinel monitoring. |

---

## System Architecture

```text
+-----------------------------------------------------------------------------------+
|                        React 19 + TypeScript + Tailwind v4 SPA                    |
|  LandingExperience | AuthModal | PatientPortal | DoctorPortal | AdminPortal        |
|  GlowingCharts (Recharts) | CV Signature Extractor | jsPDF Graph Rx Generator      |
+-----------------------------------------+-----------------------------------------+
                                          | HTTPS REST (/api/*) + Socket.IO (WS)
+-----------------------------------------v-----------------------------------------+
|                    Express + Socket.IO Unified Server (server.ts)                  |
|  Auth Middleware (Firebase Admin Token / HS256 JWT + RBAC Guards)                 |
+---+---------------------------+---------------------------+-----------------------+
    |                           |                           |
    v                           v                           v
+-------------------+   +-----------------------+   +-------------------------------+
| Deterministic ML  |   | Concurrency & Routing |   | Multimodal AI (@google/genai) |
| - Logistic Reg.   |   | - Per-Slot Async Mutex|   | - gemini-4-hydrogen           |
| - Linear Reg.     |   | - MCDA Smart Dispatch |   | - Structured JSON Schemas     |
| - Aspect NLP      |   | - T-60 Roster Sweep   |   | - Deterministic Panic Hybrid  |
| - Drift Slope     |   | - SHA-256 Hash Chain  |   |   Safety Guardrails           |
+---------+---------+   +-----------+-----------+   +---------------+---------------+
          |                         |                               |
          +-------------------------+-------------------------------+
                                    | Drizzle ORM (pg-pool)
                                    v
                  +-----------------------------------+
                  | Cloud SQL PostgreSQL (28 Tables)  |
                  +-----------------------------------+
```

---

## Project Structure

```text
.
├── server.ts                         # Unified Express REST API, Socket.IO server & Vite SSR/SPA host
├── vite.config.ts                    # Vite + React + Tailwind v4 build config
├── index.html                        # HTML entry point & SEO metadata
├── package.json                      # Dependencies & TypeScript scripts
├── .env.example                      # Environment variable template (no committed secrets)
└── src/
    ├── App.tsx                       # Root application shell, Socket.IO listener & RBAC router
    ├── types.ts                      # Shared end-to-end TypeScript domain contracts
    ├── db/
    │   ├── index.ts                  # PostgreSQL connection pool & Drizzle client
    │   ├── schema.ts                 # 28 normalized PostgreSQL tables + relations
    │   ├── seed.ts                   # Idempotent Super Admin & routing weights bootstrap
    │   └── drizzle.config.ts         # Drizzle Kit migration config
    ├── middleware/
    │   └── auth.ts                   # Dual Firebase Admin + JWT verification & role guards
    ├── services/                     # All ML, NLP, Risk, Concurrency & Gemini AI engines
    │   ├── mlEngine.ts               # Logistic regression no-show, linear queue delay & Gemini triage
    │   ├── nlpClinicalEngine.ts      # Aspect sentiment analysis & drug/allergy safety rules
    │   ├── riskEngine.ts             # Behavioral anomaly scoring & quarantine gatekeeper
    │   ├── dispatchAndFailover.ts    # MCDA slot scoring & physician failover automation
    │   ├── waitlistEngine.ts         # Per-slot mutex, FIFO/Emergency waitlist & T-60 roster lock
    │   ├── aiInnovations.ts          # VoicePulse, ConsultLens SOAP scribe & MediLens OCR
    │   └── frontierAi.ts             # Biomarker silent drift, Readmission Sentinel, LOINC/ICD-10 & Ledger
    ├── lib/
    │   ├── firebase.ts               # Client Firebase Auth SDK & authenticated fetch helper
    │   ├── firebase-admin.ts         # Server Firebase Admin verification
    │   ├── signatureExtractor.ts     # Computer Vision adaptive-threshold ink extractor
    │   └── pdfPrescription.ts        # A4 CarePlus AI Rx PDF generator with vector graphs
    └── components/
        ├── LandingExperience.tsx     # Animated clinical gateway & architecture showcase
        ├── AuthModal.tsx             # Role-isolated portal login & registration UI
        ├── PatientPortal.tsx         # Patient scheduling, records, Rx & analytics hub
        ├── PatientFrontierPanels.tsx # Living summary, upload lab/report AI & 24/7 sentinel UI
        ├── DoctorPortal.tsx          # Clinician queue, SOAP scribe, Rx signer & clinical briefs
        ├── AdminPortal.tsx           # Governance, dispatch rules, fraud audit & ledger console
        ├── GlowingCharts.tsx         # Recharts interactive telemetry & analytics visualizations
        ├── GlassUI.tsx               # Reusable glassmorphic clinical design primitives
        ├── NotificationDrawer.tsx    # Real-time WebSocket clinical alerts drawer
        ├── ProfileModal.tsx          # Patient/physician profile, blood group & allergy vault
        └── ClinicalLoader.tsx        # Animated ECG loading state
```

---

## ML, Statistical, NLP, Computer Vision & AI Algorithms

Every machine learning model, heuristic scorer, NLP pipeline, and LLM call in this codebase is modularized inside `src/services/` and `src/lib/`.

### 1. Predictive Scheduling & Triage ML (`src/services/mlEngine.ts`)

| Component | Algorithm / Model | Input Features & Formulation | Output |
| :--- | :--- | :--- | :--- |
| **Appointment No-Show Classifier** (`predictNoShowRisk`) | **Logistic Regression Classifier** | Features: booking lead time ($\text{days}$), day-of-week variance (Mon/Fri weights), off-peak commute hours ($\le 8$ or $\ge 16$), historical no-show ratio ($\frac{\text{pastNoShows}}{\text{pastBookings}}$, fallback $0.08$), and priority flag.<br>Computes $\text{logit} = -2.15 + \sum w_i x_i$ and activates via $\sigma(\text{logit}) = \frac{1}{1 + e^{-\text{logit}}}$ clamped to $[0.04, 0.95]$. | `{ score, label: LOW \| MEDIUM \| HIGH, factors[] }` |
| **Dynamic Queue Delay Estimator** (`estimateQueueDelayMins`) | **Linear Regression Estimator** | Computes predicted clinic wait delay in minutes from slot capacity utilization ($\frac{\text{bookedCount}}{\text{totalCapacity}}$), physician consultation-time drift above 15 minutes ($\max(0, \text{avgConsultMins} - 15) \times 1.35$), active queue load, and waitlist depth ($\text{waitlistCount} \times 3.5$), bounded to $[0, 75]\text{ mins}$. | Estimated wait delay in minutes |
| **Symptom-to-Specialty Triage** (`analyzeSymptomsWithGemini`) | **LLM Structured Classification** (`gemini-4-hydrogen`) | Maps free-text patient symptoms against live hospital departments using constrained JSON schema decoding (`responseSchema`). | `{ urgency, summary, redFlags[], specialties[{ specialty, matchScore, clinicalRationale }] }` |

---

### 2. Clinical NLP & Drug Safety Engine (`src/services/nlpClinicalEngine.ts`)

| Component | Algorithm / Method | How It Works |
| :--- | :--- | :--- |
| **Aspect-Based Review Sentiment** (`analyzeReviewSentiment`) | **Lexical Polarity + Multi-Aspect NLP** | Combines normalized star rating ($0.75 \times \frac{\text{rating}}{5} + 0.15$) with domain lexicon hit differential ($(\text{posHits} - \text{negHits}) \times 0.06$) and extracts three independent clinical care aspect scores (`punctuality`, `diagnosisClarity`, `bedsideManner` on a `1.0–5.0` scale). |
| **Drug-Drug & Allergy Safety Guardrail** (`checkDrugInteractionsAndAllergies`) | **Pharmacological Rule Graph & Cross-Reactivity Matching** | Evaluates newly drafted medications against: (1) Patient documented allergies (Beta-Lactam/Penicillin, Sulfonamide, NSAID, Statin classes), (2) Active/historical prescriptions, (3) MediLens OCR scanned pill bottles, and (4) Renal clearance lab flags (`creatinine`, `eGFR`) to catch critical combinations (e.g., Anticoagulants + NSAIDs, SSRIs + Triptans, Verapamil/Diltiazem + Beta-Blockers, QTc-prolonging macrolides). |

---

### 3. Behavioral Anomaly & Risk Gatekeeper (`src/services/riskEngine.ts`)

| Scorer | Signals Monitored | Action |
| :--- | :--- | :--- |
| **Booking Velocity & Abuse Scorer** (`assessBookingRisk`) | 5-minute SQL burst velocity window ($\ge 3$ bookings adds $+0.48$), repeat no-show count, and repeated emergency-priority abuse in one session. | Actions scoring $\ge 0.55$ (`RISK_FLAG_THRESHOLD`) are quarantined (`FLAGGED_FOR_ADMIN`) and persisted to `risk_audit_logs`. |
| **Physician Credential Screening** (`assessDoctorSignupRisk`) | Regex validation of medical license formats (`MD-XXXX` / `DOC-XXXX`) and disposable email domain heuristics. | Flags suspicious registrations for manual Super Admin review. |
| **Prescription Outlier Detector** (`assessPrescriptionRisk`) | Flags polypharmacy ($>5$ drugs per Rx), extreme dosage quantities ($>2000\text{ mg/units}$), extended durations ($>180\text{ days}$), and unresolved critical interaction conflicts. | Records risk score & reasons in audit trail and notifies Admins on high-risk actions. |

---

### 4. MCDA Smart Dispatch & Physician Failover (`src/services/dispatchAndFailover.ts`)

- **Multi-Criteria Decision Analysis (MCDA) Routing (`dispatchByDepartmentAtomic`)**:
  Dynamically ranks open slots across all approved, available physicians in a target department using Admin-configurable department weights stored in `department_routing_rules`:
  $$\text{DispatchScore} = w_1 \cdot \text{Availability} + w_2 \cdot \text{Sentiment} + w_3 \cdot \text{LowQueueLoad} + w_4 \cdot \text{ConsultSpeed}$$
  Default weights: $w_1 = 0.40$ (open seat ratio), $w_2 = 0.30$ (normalized NLP review sentiment), $w_3 = 0.20$ ($1 - \min(1, \frac{\text{waitlist}}{5})$), $w_4 = 0.10$ (normalized consultation throughput).
- **Automated Leave Failover (`triggerDoctorUnavailabilityAtomic` / `rerouteAppointmentAtomic`)**:
  When a physician marks emergency unavailability, active bookings are atomically notified with nearest open same-specialty alternatives for one-click patient re-routing.

---

### 5. Atomic Concurrency & Waitlist Auto-Promotion (`src/services/waitlistEngine.ts`)

- **Per-Slot Async Mutex (`withSlotLock`) + Serializable DB Transactions**: Prevents double-booking race conditions under concurrent requests.
- **Priority-Aware FIFO Waitlist Promotion (`promoteWaitlistInTx`)**: On cancellation, slot capacity increase, or Admin override, `EMERGENCY` triage appointments are promoted ahead of `STANDARD` FIFO waitlist positions, automatically capturing hold payments, re-indexing queue positions, and emitting Socket.IO updates.
- **T-60 Roster Finalization Sweep (`runAutomaticT60RosterSweep`)**: Locks consultation slots 60 minutes prior to start time, builds an immutable `rosterManifestJson` snapshot (allergies, blood group, symptoms, clinical digest), and auto-resolves unpromoted waitlist items.

---

### 6. Multimodal Clinical AI Innovations (`src/services/aiInnovations.ts`)

- **VoicePulse AI (`analyzeVocalBiomarkersWithGemini`)**: Accepts audio recordings (`inlineData`) and intake text to evaluate acoustic indicators (`vocalJitterScore` `0.05–0.95`, `respiratoryCadence`, `fatigueLevel`) and assign a `triageBoostScore` (`0–35`) for urgent queue prioritization.
- **ConsultLens Ambient Scribe (`generateSoapNoteWithGemini`)**: Transforms doctor-patient consultation transcripts into structured **SOAP** documentation (`Subjective`, `Objective`, `Assessment`, `Plan`) while scoring communication balance (`empathyScore`, `doctorTalkRatio`, `patientTalkRatio`).
- **MediLens Scanner (`scanPillOrLabWithGemini`)**: Multimodal image/text OCR extractor normalizing pill packaging and lab sheets into structured medications, schedules, and abnormal clinical flags.

---

### 7. Longitudinal Sentinel, Trend Drift & Frontier AI (`src/services/frontierAi.ts`)

- **Biomarker Silent-Drift Predictor (`evaluateBiomarkerSilentDrift`)**: Evaluates longitudinal time-series readings (`HbA1c`, `LDL Cholesterol`, `Hemoglobin`, `Serum Creatinine`, `TSH`) to detect **silent upward/downward drift** when a value is still technically within normal limits yet $\ge 92\%$ toward an upper clinical cutoff (or $\le 108\%$ of a lower cutoff).
- **30-Day Readmission Risk Sentinel (`evaluateReadmissionSentinel`)**: Aggregates silent biomarker drift, `WORSENING` 48-hour recovery check-ins, non-routine VoicePulse triggers, and prescription complexity into a calibrated score (`12–94%`, `LOW | ELEVATED | HIGH`) paired with guideline pathways (e.g., *ACC/AHA Transitional Care Outreach*).
- **Hybrid LOINC / ICD-10 Universal Report Ingest (`extractAndThreadReportWithGemini` + `deterministicParseClinicalReport`)**: Combines deterministic regex clinical extraction with Gemini multimodal parsing so critical panic thresholds ($\text{Potassium} \ge 6.0 / \le 2.8$, $\text{Troponin I} \ge 0.4$, $\text{SpO}_2 \le 90\%$, $\text{Hemoglobin} \le 7.5$, $\text{HbA1c} \ge 9.5\%$) are guaranteed to trigger escalation alerts even if an upstream API fails.
- **Living Master Health Summary & 24/7 Continuous Watchdog (`synthesizeLivingSummaryAndSentinel`)**: Synthesizes omni-report condition threads, medication efficacy before/after deltas, USPSTF/AHA care-gap watchdogs, and patient/doctor handoff digests.
- **Additional Clinical Modules**:
  - **DermaScan Lite (`analyzeDermaScanWithGemini`)**: Optical risk screening for rash progression, anemia pallor, and scleral icterus.
  - **Diagnostic Redundancy Blocker (`detectDiagnosticTestRedundancy`)**: Prevents duplicate lab/imaging orders within modality-specific clinical validity windows (`14–180 days`) and estimates cost savings in `Rs.`.
  - **Chronobiology Circadian Scheduler (`buildCircadianMedicationSchedule`)**: Aligns drug absorption kinetics (e.g., morning empty-stomach PPIs/thyroid vs. nocturnal statin lipid synthesis).
  - **Multi-Agent Second-Opinion Consensus (`runSecondOpinionConsensusWithGemini`)**, **Insurance Cashless Pre-Auth Copilot (`generateInsurancePreAuthWithGemini`)**, **Generic Bio-Equivalent Radar**, **Multilingual Rx/Summary Translator**, and **Tamper-Evident SHA-256 Hash-Chained Audit Ledger (`appendAuditLedgerHash` / `verifyAuditLedgerIntegrity`)**.

---

### 8. Computer Vision Signature Extraction (`src/lib/signatureExtractor.ts`)

- **Integral-Image Adaptive Thresholding Pipeline (`extractTransparentSignature`)**:
  1. Converts uploaded physician signature photos to ITU-R BT.601 grayscale ($Y = 0.299R + 0.587G + 0.114B$).
  2. Constructs a 2D **Summed-Area Table (Integral Image)** in $O(W \times H)$ time to compute local window means in $O(1)$ per pixel—eliminating uneven paper lighting and shadows.
  3. Applies **morphological 3x3 neighbor connectivity filtering** to strip isolated speckle noise.
  4. Computes tight ink bounding boxes (`minX, maxX, minY, maxY`) and exports a cropped, transparent-background PNG ready for clinical PDF embedding.

---

### 9. Vector Clinical Prescription & Graph PDF Engine (`src/lib/pdfPrescription.ts`)

- Generates multi-page-aware A4 PDFs (`CarePlus_Rx_<id>_<patient>.pdf`) containing:
  - Canvas-rendered **CarePlus AI** brand emblem + verified physician credentials & license metadata.
  - Patient encounter metadata (blood group, documented allergies, appointment reference).
  - Structured `Rx` medication table and drug-interaction guardrail alerts.
  - 6-metric telemetry strip (`Vitality Score`, `Resting HR`, `SpO2`, `Sleep/Steps`, `Priority Credits`, `30d Readmission Risk`).
  - **Native vector-plotted Biomarker Trajectory Charts** and **Daily Vitals Progression Bar/Line Charts** drawn directly in `jsPDF`, plus embedded transparent wet-ink physician signatures.

---

## Database Schema (28 PostgreSQL Tables)

Defined cleanly in `src/db/schema.ts` using Drizzle ORM:

- **Core Identity & Scheduling**: `users`, `doctors`, `time_slots`, `appointments`, `payments`, `waitlist_logs`, `notifications`, `department_routing_rules`
- **Clinical Documentation & Safety**: `prescriptions`, `soap_notes`, `second_opinions`, `reviews`, `risk_audit_logs`, `audit_hashes`, `health_passport_tokens`
- **Longitudinal Telemetry & Multimodal AI**: `biomarker_logs`, `uploaded_reports`, `living_summaries`, `monitoring_alerts`, `vital_streaks`, `vocal_triages`, `scanned_medications`, `derma_scans`, `recovery_checkins`, `circadian_schedules`
- **Care Coordination & Billing**: `family_links`, `insurance_claims`, `pharmacy_orders`

---

## Getting Started & Local Development

### Prerequisites

- **Node.js 20+** and `npm`
- **PostgreSQL** database (`DATABASE_URL` or Cloud SQL configuration)
- **Google Gemini API Key** (`GEMINI_API_KEY`) for LLM & multimodal features

### Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables** (copy `.env.example` and supply secrets in your local `.env` or secret manager):
   ```env
   GEMINI_API_KEY="your_gemini_api_key"
   APP_URL="http://localhost:3000"
   DATABASE_URL="postgresql://user:password@localhost:5432/careplus"
   ```

3. **Run development server** (unified Express API + Socket.IO + Vite HMR on port `3000`):
   ```bash
   npm run dev
   ```

4. **Typecheck & Production Build**:
   ```bash
   npm run lint
   npm run build
   ```

---

## API & Real-Time Event Surface

- **Authentication & Profiles**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/profile`
- **Scheduling & Dispatch**: `GET /api/doctors`, `POST /api/appointments/book`, `POST /api/appointments/smart-dispatch`, `POST /api/appointments/:id/cancel`, `POST /api/appointments/:id/reroute`
- **Clinical AI & Diagnostics**: `POST /api/ai/triage`, `POST /api/ai/voice-triage`, `POST /api/ai/medilens`, `POST /api/ai/derma-scan`, `POST /api/ai/soap`, `POST /api/ai/second-opinion`, `POST /api/patient/reports/upload`, `POST /api/patient/biomarkers`, `POST /api/patient/vitals`
- **Prescriptions & PDF Context**: `POST /api/prescriptions`, `GET /api/prescriptions/:id/pdf-context`, `POST /api/ai/translate-rx`
- **Governance & Ledgers**: `GET /api/admin/dashboard`, `POST /api/admin/doctors/:id/approve`, `PATCH /api/admin/routing-rules`, `GET /api/admin/audit-ledger/verify`
- **Socket.IO Events**: Real-time emission of slot bookings, waitlist auto-promotions, T-60 roster finalizations, physician failover alerts, and panic lab escalations.
