# 🏥 CarePlus AI — Intelligent Healthcare Scheduling, Clinical Decision Support & Longitudinal Telemetry Platform

<div align="center">

![TypeScript](https://img.shields.io/badge/TypeScript-5.x%20%2F%207.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19.0-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-4.21-000000?style=for-the-badge&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle%20ORM-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-Real--Time-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google%20Gemini-Multimodal%20AI-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)

**A production-grade smart clinical operating system combining predictive Machine Learning, Multimodal Generative AI, Computer Vision, Atomic Transaction Concurrency, and Real-Time Telemetry across Patient, Doctor, and Super Admin portals.**

</div>

---

## 📑 Table of Contents

- [✨ Core Vision & Role Isolation](#-core-vision--role-isolation)
- [🏗️ System Architecture & Data Flow](#️-system-architecture--data-flow)
- [📂 Repository Structure](#-repository-structure)
- [🧠 Machine Learning, Statistical, NLP & AI Algorithms (Deep Dive)](#-machine-learning-statistical-nlp--ai-algorithms-deep-dive)
  - [1. Logistic Regression No-Show Classifier](#1-logistic-regression-no-show-classifier-srcservicesmlenginets)
  - [2. Linear Regression Dynamic Queue Delay Estimator](#2-linear-regression-dynamic-queue-delay-estimator-srcservicesmlenginets)
  - [3. Gemini Symptom-to-Specialty Triage Classifier](#3-gemini-symptom-to-specialty-triage-classifier-srcservicesmlenginets)
  - [4. Multi-Criteria Decision Analysis (MCDA) Smart Dispatch](#4-multi-criteria-decision-analysis-mcda-smart-dispatch-srcservicesdispatchandfailoverts)
  - [5. Per-Slot Mutex & Priority-Aware Waitlist Engine](#5-per-slot-mutex--priority-aware-waitlist-engine-srcserviceswaitlistengients)
  - [6. Aspect-Based Clinical Review Sentiment NLP](#6-aspect-based-clinical-review-sentiment-nlp-srcservicesnlpclinicalenginets)
  - [7. Drug-Drug, Allergy & Renal Clearance Safety Engine](#7-drug-drug-allergy--renal-clearance-safety-engine-srcservicesnlpclinicalenginets)
  - [8. Behavioral Anomaly & Quarantine Gatekeeper](#8-behavioral-anomaly--quarantine-gatekeeper-srcservicesriskenginets)
  - [9. Biomarker Silent-Drift Time-Series Predictor](#9-biomarker-silent-drift-time-series-predictor-srcservicesfrontieraits)
  - [10. 30-Day Readmission Risk Sentinel](#10-30-day-readmission-risk-sentinel-srcservicesfrontieraits)
  - [11. Hybrid LOINC/ICD-10 Report Extractor & 24/7 Watchdog](#11-hybrid-loincicd-10-report-extractor--247-watchdog-srcservicesfrontieraits)
  - [12. Multimodal Generative AI & Clinical Chronobiology Suite](#12-multimodal-generative-ai--clinical-chronobiology-suite)
  - [13. Computer Vision Integral-Image Signature Extractor](#13-computer-vision-integral-image-signature-extractor-srclibsignatureextractorts)
  - [14. Vector Graph & Telemetry Prescription PDF Engine](#14-vector-graph--telemetry-prescription-pdf-engine-srclibpdfprescriptionts)
  - [15. SHA-256 Hash-Chained Medicolegal Audit Ledger](#15-sha-256-hash-chained-medicolegal-audit-ledger-srcservicesfrontieraits)
- [🗄️ Database Schema (28 PostgreSQL Tables)](#️-database-schema-28-postgresql-tables)
- [📡 Real-Time WebSockets & REST API Surface](#-real-time-websockets--rest-api-surface)
- [🔐 Security & Authentication Architecture](#-security--authentication-architecture)
- [🚀 Local Setup, Build & Verification](#-local-setup-build--verification)

---

## ✨ Core Vision & Role Isolation

**CarePlus AI** addresses the hardest operational and clinical bottlenecks in modern hospital ecosystems—appointment no-shows, unprioritized waitlists, physician overload, medication errors, fragmented PDF lab reports, and missed early biomarker drift—using a clean, strictly **Role-Based Access Controlled (RBAC)** full-stack architecture.

| Workspace | Access Portal | Core Capabilities |
| :--- | :--- | :--- |
| **🧑‍⚕️ Patient Portal** | `Patient` Gateway (Manual JWT or Google OAuth) | AI symptom triage, one-click MCDA smart dispatch or slot booking, live FIFO/Emergency waitlist tracking, **VoicePulse** acoustic check-ins, **MediLens** OCR pill/lab scanning, **DermaScan** optical screening, LOINC/ICD-10 universal report ingestion, **Living Master Health Summary**, interactive Recharts biomarker & vitality graphs, circadian medication scheduler, QR Health Passport, 48-hour recovery check-ins, and **CarePlus AI** clinical prescription PDF downloads with embedded vital & biomarker trajectory plots. |
| **👨‍⚕️ Doctor Console** | `Doctor` Gateway (Medical License + Admin Verification) | Real-time daily patient roster, **T-60 automated finalized manifest**, 30-second **Pre-Visit Clinical Executive Briefs**, **ConsultLens** ambient SOAP note scribe with empathy & talk-ratio telemetry, automated Drug-Allergy & Diagnostic Redundancy Guardrails, Multi-Agent **Second-Opinion Consensus Board**, Computer Vision wet-ink signature extraction, digital Rx issuance, and one-click emergency unavailability failover. |
| **🛡️ Admin Command** | `Admin` Gateway (Provisioned Credentials Only) | Physician onboarding & credential approval, real-time anomaly quarantine review (`risk_audit_logs`), dynamic department MCDA dispatch weight calibration, manual waitlist promotion & capacity overrides, immutable SHA-256 cryptographic ledger verification, and platform-wide 30-day readmission risk monitoring. |

---

## 🏗️ System Architecture & Data Flow

### High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["🖥️ Client Tier — React 19 + TypeScript + Tailwind CSS v4"]
        LP["LandingExperience.tsx\n(Animated Clinical Gateway)"]
        AM["AuthModal.tsx\n(Role-Isolated Sign In / Register)"]
        PP["PatientPortal.tsx + PatientFrontierPanels.tsx"]
        DP["DoctorPortal.tsx"]
        AP["AdminPortal.tsx"]
        CV["signatureExtractor.ts\n(CV Adaptive Thresholding)"]
        PDF["pdfPrescription.ts\n(jsPDF Vector Graph Renderer)"]
        CH["GlowingCharts.tsx (Recharts)"]
    end

    subgraph Transport["🔌 Transport & Real-Time Layer"]
        REST["Express REST API (/api/*)\nBearer Token Auth + RBAC Guards"]
        WS["Socket.IO Bidirectional Bus\n(slot:updated, waitlist:promoted,\nroster:locked, failover:alert)"]
    end

    subgraph Intelligence["🧠 Backend Engines & ML Pipelines (src/services/)"]
        ML["mlEngine.ts\nLogistic Reg. / Linear Reg."]
        NLP["nlpClinicalEngine.ts\nSentiment NLP / Drug Rules"]
        RISK["riskEngine.ts\nVelocity & Fraud Scorer"]
        MCDA["dispatchAndFailover.ts\nMCDA Routing & Failover"]
        WL["waitlistEngine.ts\nSlot Mutex & T-60 Sweep"]
        AI["aiInnovations.ts & frontierAi.ts\nGemini 4 Hydrogen + Sentinel"]
    end

    subgraph Data["🗄️ Persistence & Identity Infrastructure"]
        PG[("Cloud SQL PostgreSQL\n28 Normalized Tables\n(Drizzle ORM)")]
        FB["Firebase Admin SDK\n+ HS256 JWT Engine"]
    end

    Client <--> REST
    Client <--> WS
    REST --> FB
    REST --> Intelligence
    WS --> WL
    Intelligence --> PG
```

### Atomic Booking, Anomaly Gatekeeper & Waitlist Promotion Flow

```mermaid
flowchart TD
    A["📥 Patient Requests Booking / Smart Dispatch"] --> B{"⚙️ Slot Mutex Lock\nwithSlotLock(slotId)"}
    B --> C["📊 Run Logistic Regression\npredictNoShowRisk(features)"]
    C --> D["🧮 Run Linear Regression\nestimateQueueDelayMins(load)"]
    D --> E["🛡️ Run Anomaly Gatekeeper\nassessBookingRisk(velocity, history)"]
    E -->|Score >= 0.55| Q["🚨 Quarantine Booking\nFLAGGED_FOR_ADMIN + Notify Admins"]
    E -->|Score < 0.55| F{"💺 Open Seats > 0\n& Roster Unlocked?"}
    F -->|Yes| G["✅ Atomic TX: CONFIRMED\nDecrement Seats + Capture INR Payment"]
    F -->|No| H["⏳ Atomic TX: WAITLISTED\nAssign Queue Position (Priority-Aware)"]
    G --> I["📡 Emit Socket.IO\nslot:updated + notification:user"]
    H --> I

    J["❌ Existing Booking Cancelled\nor Capacity Increased"] --> K["🔄 promoteWaitlistInTx(slotId)"]
    K --> L["Sort Queue:\n1. EMERGENCY Priority First\n2. FIFO waitlistPosition ASC"]
    L --> M["⬆️ Auto-Promote Top Candidate\nCapture Hold Payment + Re-Index Queue"]
    M --> N["📡 Emit waitlist:promoted\n+ Audit Log + Push Notification"]
```

---

## 📂 Repository Structure

```text
.
├── server.ts                         # Unified Express REST API, Socket.IO server & T-60 background worker
├── vite.config.ts                    # Vite 8 + React + Tailwind CSS v4 bundler configuration
├── index.html                        # Entry HTML template & OpenGraph metadata
├── package.json                      # Dependencies, TypeScript check & production scripts
├── .env.example                      # Environment variable template (GEMINI_API_KEY, APP_URL)
├── README.md                         # Architecture & algorithm documentation
└── src/
    ├── App.tsx                       # Root RBAC router, Socket.IO client & notification state
    ├── types.ts                      # Shared strict TypeScript interfaces across client & server
    ├── index.css                     # Tailwind CSS v4 design tokens & animated clinical theme
    ├── db/
    │   ├── index.ts                  # PostgreSQL connection pool & Drizzle ORM instance
    │   ├── schema.ts                 # 28 relational tables, indexes & constraints
    │   ├── seed.ts                   # Idempotent Super Admin & department routing rule bootstrap
    │   └── drizzle.config.ts         # Drizzle Kit migration config
    ├── middleware/
    │   └── auth.ts                   # Dual Firebase ID Token + HS256 JWT verification & RBAC middleware
    ├── services/                     # Modular ML, Statistical, NLP, Concurrency & Gemini AI services
    │   ├── mlEngine.ts               # Logistic regression no-show, linear queue delay & Gemini triage
    │   ├── nlpClinicalEngine.ts      # Aspect sentiment NLP & pharmacological drug/allergy safety rules
    │   ├── riskEngine.ts             # Multi-signal behavioral anomaly detection & quarantine scorer
    │   ├── dispatchAndFailover.ts    # MCDA weighted department routing & emergency leave failover
    │   ├── waitlistEngine.ts         # Per-slot async mutex, atomic FIFO/emergency promotion & T-60 sweep
    │   ├── aiInnovations.ts          # VoicePulse acoustic triage, ConsultLens SOAP & MediLens OCR
    │   └── frontierAi.ts             # Silent-drift predictor, Readmission Sentinel, LOINC/ICD-10 & Ledger
    ├── lib/
    │   ├── firebase.ts               # Client Firebase Auth SDK & authenticated fetch wrapper
    │   ├── firebase-admin.ts         # Server Firebase Admin SDK initialization
    │   ├── signatureExtractor.ts     # Computer Vision summed-area table adaptive ink extractor
    │   └── pdfPrescription.ts        # A4 CarePlus AI Rx PDF generator with vector biomarker & vital plots
    └── components/
        ├── LandingExperience.tsx     # Animated clinical gateway homepage & interactive showcase
        ├── AuthModal.tsx             # Role-isolated portal login & registration modal
        ├── PatientPortal.tsx         # Patient scheduling, vault, Rx & analytics workspace
        ├── PatientFrontierPanels.tsx # Living health summary, universal report upload & 24/7 sentinel UI
        ├── DoctorPortal.tsx          # Clinician roster, SOAP scribe, Rx writer & consensus workspace
        ├── AdminPortal.tsx           # Governance console, routing weights, quarantine & ledger verification
        ├── GlowingCharts.tsx         # Recharts interactive telemetry & clinical analytics charts
        ├── GlassUI.tsx               # Glassmorphic clinical UI primitives
        ├── NotificationDrawer.tsx    # Live WebSocket clinical alerts feed
        ├── ProfileModal.tsx          # Patient/clinician blood group, allergy & profile manager
        └── ClinicalLoader.tsx        # Animated ECG waveform loading screen
```

---

## 🧠 Machine Learning, Statistical, NLP & AI Algorithms (Deep Dive)

All algorithmic logic lives cleanly inside `src/services/` and `src/lib/` with strict TypeScript contracts and zero opaque magic.

---

### 1. Logistic Regression No-Show Classifier (`src/services/mlEngine.ts`)

**Purpose:** Estimates the probability $P(\text{No-Show})$ at booking time so clinics can anticipate attendance variance and adjust overbooking or reminders proactively.

**Step-by-Step Execution (`predictNoShowRisk`):**
1. **Feature Extraction:**
   - Computes **booking lead time** in days: $\Delta t = \max\left(0, \frac{t_{\text{slot}} - t_{\text{now}}}{86400\text{s}}\right)$.
   - Extracts **day of week** ($0\text{–}6$) and **slot start hour** ($0\text{–}23$).
   - Computes **historical patient no-show ratio**: $r_{\text{past}} = \frac{\text{pastNoShows}}{\text{pastBookings}}$ (smooth cold-start prior of $0.08$ when $\text{pastBookings} = 0$).
2. **Linear Logit Computation:**
   $$\text{logit} = -2.15 + 0.65 \cdot \mathbb{I}(\Delta t > 7) - 0.45 \cdot \mathbb{I}(\Delta t \le 1) + 0.28 \cdot \mathbb{I}(\text{Mon} \lor \text{Fri}) + 0.34 \cdot \mathbb{I}(\text{hour} \le 8 \lor \text{hour} \ge 16) + 3.1 \cdot r_{\text{past}} - 1.4 \cdot \mathbb{I}(\text{EMERGENCY})$$
3. **Sigmoid Probability Activation & Calibration:**
   $$P(\text{No-Show}) = \text{clamp}\left(\frac{1}{1 + e^{-\text{logit}}},\ 0.04,\ 0.95\right)$$
4. **Decision Tier & Explainability:**
   - Classifies into **`HIGH`** ($\ge 0.55$), **`MEDIUM`** ($\ge 0.28$), or **`LOW`** ($< 0.28$), returning human-readable clinical risk `factors[]` alongside the probability score.

---

### 2. Linear Regression Dynamic Queue Delay Estimator (`src/services/mlEngine.ts`)

**Purpose:** Predicts real-time clinic waiting-room delay in minutes for any open or active slot (`estimateQueueDelayMins`).

**Mathematical Formulation:**
1. Compute capacity utilization: $U = \frac{\text{bookedCount}}{\max(1, \text{totalCapacity})}$.
2. Compute physician consultation duration drift above standard 15-minute baseline: $\Delta d = \max(0, \text{avgConsultMins} - 15)$.
3. Compute bounded linear delay regression:
   $$\hat{D}_{\text{mins}} = \min\Big(75,\ \max\big(0,\ \text{round}(1.35 \cdot U \cdot \Delta d + 2.2 \cdot \max(0, \text{bookedCount} - 2) + 3.5 \cdot \text{waitlistCount})\big)\Big)$$

---

### 3. Gemini Symptom-to-Specialty Triage Classifier (`src/services/mlEngine.ts`)

**Purpose:** Translates unstructured patient symptom narratives into structured clinical triage routing (`analyzeSymptomsWithGemini`).

**Pipeline Steps:**
1. Fetches live available clinical specialties directly from PostgreSQL (`Cardiology`, `Neurology`, `Internal Medicine`, `Orthopedics`, `Dermatology`, `Pulmonology`, etc.).
2. Invokes **`gemini-4-hydrogen`** (`@google/genai`) with conservative triage system instructions and strict JSON `responseSchema`.
3. Outputs ranked specialty recommendations (`matchScore` $0\text{–}100$, `clinicalRationale`), urgency classification (`ROUTINE | URGENT | EMERGENCY`), and immediate red-flag warnings without issuing unauthorized diagnoses.

---

### 4. Multi-Criteria Decision Analysis (MCDA) Smart Dispatch (`src/services/dispatchAndFailover.ts`)

**Purpose:** Automatically assigns the mathematically optimal physician and time slot when a patient selects *"Smart Department Dispatch"* instead of browsing manually (`dispatchByDepartmentAtomic`).

**Algorithm Steps:**
1. **Candidate Filtering:** Queries all `APPROVED`, currently available (`isUnavailableToday = false`) specialists in the requested department with unlocked, non-full slots (`bookedCount < totalCapacity`).
2. **Feature Normalization ($[0, 1]$):**
   - **Availability Score:** $S_{\text{avail}} = \frac{\text{totalCapacity} - \text{bookedCount}}{\text{totalCapacity}}$
   - **Sentiment Score:** $S_{\text{sent}} = \text{clamp}\left(\frac{\text{sentimentScore}}{5},\ 0,\ 1\right)$
   - **Low Queue Congestion Score:** $S_{\text{queue}} = 1 - \min\left(1,\ \frac{\text{waitlistCount}}{5}\right)$
   - **Throughput Speed Score:** $S_{\text{speed}} = \text{clamp}\left(\frac{35 - \text{avgConsultMins}}{25},\ 0,\ 1\right)$
3. **Configurable Weighted Sum:** Using live Admin weights stored in `department_routing_rules` (defaults: $w_1=0.40,\ w_2=0.30,\ w_3=0.20,\ w_4=0.10$):
   $$\text{DispatchScore} = w_1 S_{\text{avail}} + w_2 S_{\text{sent}} + w_3 S_{\text{queue}} + w_4 S_{\text{speed}}$$
4. **Winner Selection & Atomic Booking:** Sorts candidates descending by `dispatchScore`, locks the winning slot, runs no-show & anomaly gatekeeping, and books atomically.
5. **Automated Physician Leave Failover (`triggerDoctorUnavailabilityAtomic`):** If an attending physician declares emergency unavailability, the engine finds affected upcoming slots, scans same-specialty colleagues for nearest open alternatives, pushes `failover:alert` WebSocket notifications, and supports one-click atomic re-routing (`rerouteAppointmentAtomic`).

---

### 5. Per-Slot Mutex & Priority-Aware Waitlist Engine (`src/services/waitlistEngine.ts`)

**Purpose:** Guarantees **zero double-booking race conditions** under concurrent high-load requests and automates priority-aware FIFO waitlist promotion.

**Concurrency & Promotion Pipeline:**
1. **In-Memory Promise Mutex (`withSlotLock`):** Serializes concurrent operations targeting the same `slotId` before entering PostgreSQL ACID transactions (`db.transaction`).
2. **Priority-Aware Queue Sorting (`promoteWaitlistInTx`):**
   Orders waiting appointments strictly by:
   `CASE WHEN priorityLevel = 'EMERGENCY' THEN 0 ELSE 1 END ASC`, followed by `waitlistPosition ASC`, then `bookedAt ASC`.
3. **Auto-Promotion Side Effects:** Automatically promotes candidates into freed seats, transitions status to `CONFIRMED`, captures `AUTO_WAITLIST_HOLD` payments, re-indexes remaining waitlist positions, writes audit logs to `waitlist_logs`, and broadcasts real-time `waitlist:promoted` events over Socket.IO.
4. **Background T-60 Roster Finalization Sweep (`runAutomaticT60RosterSweep`):** Runs periodically on the server to freeze slots starting within 60 minutes, compiles an immutable clinical manifest (`rosterManifestJson` containing blood groups, allergies, symptoms, and pre-visit digests), and resolves leftover waitlists cleanly.

---

### 6. Aspect-Based Clinical Review Sentiment NLP (`src/services/nlpClinicalEngine.ts`)

**Purpose:** Converts qualitative post-visit patient reviews into structured physician quality metrics (`analyzeReviewSentiment`).

**Pipeline Steps:**
1. Tokenizes review text against curated clinical positive (`thorough`, `punctual`, `empathetic`, `explained`, etc.) and negative (`rushed`, `delayed`, `dismissive`, `confusing`, etc.) lexicons.
2. Blends star rating with lexical polarity differential:
   $$\text{SentimentScore} = \text{clamp}\left(0.75 \cdot \frac{\text{rating}}{5} + 0.15 + 0.06 \cdot (\text{posHits} - \text{negHits}),\ 0.08,\ 0.99\right)$$
3. Extracts three independent `1.0–5.0` aspect ratings—**Punctuality**, **Diagnosis Clarity**, and **Bedside Manner**—feeding directly back into MCDA Smart Dispatch weights.

---

### 7. Drug-Drug, Allergy & Renal Clearance Safety Engine (`src/services/nlpClinicalEngine.ts`)

**Purpose:** Prevents adverse drug events before digital prescriptions are signed (`checkDrugInteractionsAndAllergies`).

**4-Way Cross-Check Pipeline:**
1. **Input Aggregation:** Merges drafted Rx medications with (a) patient's active/historical Rx list, (b) **MediLens** OCR-scanned pill bottles, (c) MediLens lab flags, and (d) recorded allergies.
2. **Allergy Cross-Reactivity Matrix:** Screens Beta-Lactams/Penicillins, Sulfonamides, NSAIDs, and Statins against `patient.allergies`.
3. **Renal Biomarker Guardrail:** Automatically flags nephrotoxic or renally cleared drugs (`metformin`, `ibuprofen`, `naproxen`, `ketorolac`, `lisinopril`) if lab records contain `creatinine`, `eGFR`, or `renal` flags.
4. **Bidirectional Drug-Drug Interaction Rules:** Detects `CRITICAL` and `MODERATE` pairs—e.g., Anticoagulants + NSAIDs (GI/intracranial bleed risk), Triptans + SSRIs/SNRIs (Serotonin Syndrome), Non-DHP CCBs + Beta-Blockers (AV nodal block), Macrolides/Fluoroquinolones + QTc-prolonging agents (Torsades de Pointes), and ACEi/ARB + Potassium-sparing agents (hyperkalemia).

---

### 8. Behavioral Anomaly & Quarantine Gatekeeper (`src/services/riskEngine.ts`)

**Purpose:** Real-time fraud, abuse, and clinical safety anomaly detection across bookings, clinician signups, and prescriptions (`RISK_FLAG_THRESHOLD = 0.55`).

| Scorer Function | Heuristic & Telemetry Signals | Trigger Threshold |
| :--- | :--- | :--- |
| **`assessBookingRisk`** | Queries SQL booking velocity within trailing **5 minutes** ($\ge 3$ bookings $\rightarrow +0.48$), checks historical `pastNoShows >= 3` ($+0.36$), and flags repeat `EMERGENCY` priority abuse in one session ($+0.30$). | Quarantines appointment as `FLAGGED_FOR_ADMIN` & emits `security:flagged` alert. |
| **`assessDoctorSignupRisk`** | Validates license syntax against `^MD-[A-Z0-9]{4,10}$` or `^DOC-[0-9]{4,8}$` ($+0.52$ penalty on mismatch) and checks disposable email domains (`+0.35`). | Flags application inside Admin credential review queue. |
| **`assessPrescriptionRisk`** | Detects polypharmacy ($>5$ drugs per Rx, $+0.35$), dosage unit outliers ($>2000$, $+0.50$), duration outliers ($>180$ days, $+0.35$), and unaddressed critical drug interactions ($+0.25$). | Logs immutable quarantine event in `risk_audit_logs`. |

---

### 9. Biomarker Silent-Drift Time-Series Predictor (`src/services/frontierAi.ts`)

**Purpose:** Catches subtle, pre-pathological deterioration in lab trends **before** values cross standard clinical abnormality cutoffs (`evaluateBiomarkerSilentDrift`).

**Algorithm Logic:**
1. Sorts patient's longitudinal measurements chronologically by `recordedMonth` for tracked markers (`HbA1c`, `LDL Cholesterol`, `Hemoglobin`, `Serum Creatinine`, `TSH`).
2. Computes month-over-month delta: $\Delta = v_t - v_{t-1}$.
3. Applies boundary + early-warning zone rules:
   - **`BORDERLINE`**: Value crosses `highCutoff` or falls below `lowCutoff`.
   - **`SILENT_DRIFT_UP`**: Value is still normal ($< \text{highCutoff}$), yet $\Delta > 0$ AND $v_t \ge 0.92 \times \text{highCutoff}$ (within top 8% warning band).
   - **`SILENT_DRIFT_DOWN`**: Value is still normal, yet $\Delta < 0$ AND $v_t \le 1.08 \times \text{lowCutoff}$.
   - **`STABLE`**: Steady within safe physiological ranges.

---

### 10. 30-Day Readmission Risk Sentinel (`src/services/frontierAi.ts`)

**Purpose:** Computes a multi-modal readmission & escalation risk score (`evaluateReadmissionSentinel`) mapped to evidence-based clinical pathways.

**Scoring Matrix (Base = `18`, Clamped `[12, 94]`):**
- **Biomarker Drift / Borderline Markers:** $+\min(32,\ \text{driftCount} \times 10)$
- **Post-Rx Worsening Check-in (48h Recovery Loop):** $+30$
- **Urgent / Emergency VoicePulse Triage Signal:** $+18$
- **Active Polypharmacy ($\ge 2$ prescriptions):** $+8$
- **Classification & Clinical Pathway:**
  - **`HIGH` ($\ge 68$):** *ACC/AHA Transitional Care Outreach (48h tele-triage + lab re-check)*
  - **`ELEVATED` ($\ge 42$):** *Preventive Metabolic & Lipid Guideline Pathway (30-day follow-up)*
  - **`LOW` ($< 42$):** *Routine Longitudinal Wellness Maintenance*

---

### 11. Hybrid LOINC/ICD-10 Report Extractor & 24/7 Watchdog (`src/services/frontierAi.ts`)

```mermaid
flowchart LR
    UP["📄 Patient Uploads PDF / Image / Text Report"] --> DET["⚙️ Deterministic Regex Safety Parser\nExtracts K+, Troponin I, HbA1c,\nLDL, Hb, Creatinine, SpO2 + LOINC"]
    UP --> GEM["🤖 Gemini 4 Hydrogen Multimodal OCR\nExtracts All Metrics, Condition Thread,\nICD-10 Codes & Plain Summary"]
    DET --> MERGE["🛡️ Fail-Safe Merge Layer\nfinalCritical = gemini.critical || det.critical\n(LLM can NEVER suppress panic labs!)"]
    GEM --> MERGE
    MERGE --> DB["💾 Save to uploaded_reports"]
    DB --> LIV["🧬 synthesizeLivingSummaryAndSentinel()\n• Group Omni-Report Threads\n• Compute Med Before/After Efficacy\n• Audit USPSTF/AHA Care Gaps\n• Trigger 24/7 Critical Monitoring Alerts"]
```

**Guaranteed Critical Panic Thresholds (Deterministic Safety Floor):**
- **Serum Potassium:** $\ge 6.0$ or $\le 2.8\text{ mmol/L}$ (`LOINC 2823-3`)
- **Troponin I:** $\ge 0.4\text{ ng/mL}$ (`LOINC 10839-9`)
- **Oxygen Saturation ($\text{SpO}_2$):** $\le 90\%$ (`LOINC 59408-5`)
- **Hemoglobin:** $\le 7.5\text{ g/dL}$ (`LOINC 718-7`)
- **HbA1c:** $\ge 9.5\%$ (`LOINC 4548-4`)
- **Serum Creatinine:** $\ge 2.2\text{ mg/dL}$ (`LOINC 2160-0`)

---

### 12. Multimodal Generative AI & Clinical Chronobiology Suite

| Module | File | Technical Mechanism |
| :--- | :--- | :--- |
| **🎙️ VoicePulse AI** | `src/services/aiInnovations.ts` | Analyzes audio `inlineData` + patient notes via `gemini-4-hydrogen` to score `vocalJitterScore` ($0.05\text{–}0.95$), `respiratoryCadence`, `fatigueLevel`, and priority `triageBoostScore` ($0\text{–}35$). |
| **🩺 ConsultLens Scribe** | `src/services/aiInnovations.ts` | Converts consultation transcripts into structured `SOAP` notes (`Subjective`, `Objective`, `Assessment`, `Plan`) plus clinician `empathyScore` ($60\text{–}99$) and talk-time balance ratios. |
| **🔬 MediLens OCR** | `src/services/aiInnovations.ts` | Extracts active drugs, strengths, schedules, and abnormal lab markers from uploaded pill bottles or diagnostic images. |
| **👁️ DermaScan Lite** | `src/services/frontierAi.ts` | Multimodal optical risk screening for rash border progression, anemia pallor, and scleral icterus/jaundice. |
| **🧬 Diagnostic Redundancy Blocker** | `src/services/frontierAi.ts` | Checks requested lab/imaging orders against recent MediLens scans & prior prescriptions within modality validity windows (`Troponin: 14d`, `CBC/BMP/ECG: 30d`, `Lipid/HbA1c: 90d`, `CT: 120d`, `MRI: 180d`) to prevent duplicate spending (`Rs.`). |
| **⏰ Circadian Medication Scheduler** | `src/services/frontierAi.ts` | Aligns dosing times to patient wake/meal/sleep circadian phases (e.g., pre-breakfast empty-stomach PPIs/thyroid drugs vs. nocturnal hepatic cholesterol synthesis for statins). |
| **👥 Multi-Agent Second Opinion** | `src/services/frontierAi.ts` | Simulates a 3-specialist consensus panel (Attending + Internal Medicine + Clinical Pharmacologist) returning ranked differentials, AHA/NICE/IDSA citations, and confidence scores. |
| **💳 Cashless Insurance Copilot** | `src/services/frontierAi.ts` | Maps diagnoses to ICD-10 codes and computes transparent covered vs. out-of-pocket estimates in `Rs.`. |

---

### 13. Computer Vision Integral-Image Signature Extractor (`src/lib/signatureExtractor.ts`)

**Purpose:** Converts raw smartphone photos of handwritten doctor signatures on uneven or shadowed paper into clean, transparent-background PNG stamps for official Rx PDFs—running 100% client-side in HTML5 Canvas.

**Step-by-Step CV Pipeline (`extractTransparentSignature`):**
1. **Downsampling & Grayscale Luminance:** Resizes up to $900\text{px}$ max dimension and converts RGB to ITU-R BT.601 luminance:
   $$Y = 0.299 R + 0.587 G + 0.114 B$$
2. **$O(W \times H)$ Summed-Area Table (Integral Image):** Constructs prefix-sum table $I(x,y)$ so the local paper background mean $\mu(x,y)$ over any adaptive window radius $r = \max(8, \lfloor 0.035 \cdot \min(W,H) \rfloor)$ is queried in exact **$O(1)$ time per pixel**:
   $$\text{Sum} = I(x_2,y_2) - I(x_1,y_2) - I(x_2,y_1) + I(x_1,y_1)$$
3. **Adaptive Ink Segmentation:** Marks pixel as foreground ink if $Y(x,y) < \mu(x,y) - \text{sensitivity}$ and $Y(x,y) < 215$.
4. **Morphological Speckle Removal & Bounding-Box Crop:** Requires neighbor ink connectivity inside a $3 \times 3$ kernel, computes tight ink extrema `[minX..maxX, minY..maxY]` with `12px` padding, recolors strokes to crisp clinical ink, sets background alpha to `0`, and exports a transparent `PNG`.

---

### 14. Vector Graph & Telemetry Prescription PDF Engine (`src/lib/pdfPrescription.ts`)

**Purpose:** Renders a multi-page-aware, pharmacy-ready **CarePlus AI** clinical prescription PDF (`CarePlus_Rx_<id>_<patient>.pdf`) enriched with live longitudinal telemetry fetched from `GET /api/prescriptions/:id/pdf-context`.

**Generated Document Sections:**
1. **Header & Brand Emblem:** Canvas-generated high-DPI rounded gradient emblem with medical cross & ECG pulse + Rx ID, issue timestamp, and verification badge.
2. **Dual Metadata Cards:** Prescribing physician (specialty, degree, medical license, contact) + patient encounter profile (blood group, documented allergies, slot time).
3. **Diagnosis, Medications & Safety Alerts:** Primary diagnosis banner, `Rx` alternating-row medication table, and critical interaction alerts if present.
4. **6-Box Telemetry KPI Strip:** Displays `Vitality Score %`, `Resting HR (bpm)`, `SpO2 (%)`, `Sleep & Steps`, `Priority Credits`, and `30-Day Readmission Risk % & Level`.
5. **Native Vector-Plotted Clinical Graphs:**
   - **Biomarker Trajectory Charts (2-Column Grid):** Dynamically draws min/mid/max gridlines, connecting trend polylines, plotted data nodes with numeric values, month X-axis labels, reference limits, and drift status badges (`STABLE`, `DRIFT UP`, `IMPROVING`, `BORDERLINE`).
   - **Daily Vitals Progression Bar & Line Chart:** Plots Vitality Score bars alongside Resting HR and $\text{SpO}_2$ trajectories.
6. **Lab Orders, Clinical Notes & Wet-Ink Signature:** Appends ordered labs, follow-up notes, the extracted transparent physician signature PNG, and page-numbered footers.

---

### 15. SHA-256 Hash-Chained Medicolegal Audit Ledger (`src/services/frontierAi.ts`)

**Purpose:** Provides cryptographic tamper-evidence for sensitive clinical actions (`appendAuditLedgerHash`, `verifyAuditLedgerIntegrity`).

- Each new ledger entry computes:
  $$\text{payloadHash} = \text{SHA256}(\text{JSON}(\text{payload}))$$
  $$\text{entryHash}_n = \text{SHA256}(\text{entryHash}_{n-1} \parallel \text{actorUid} \parallel \text{actionType} \parallel \text{entityType} \parallel \text{payloadHash})$$
- Admins can execute a full chain walk verification from genesis block (`0x000...000`) via `GET /api/admin/audit-ledger/verify`.

---

## 🗄️ Database Schema (28 PostgreSQL Tables)

Modeled in `src/db/schema.ts` with Drizzle ORM:

| Domain | Tables |
| :--- | :--- |
| **👤 Identity & Governance** | `users`, `doctors`, `department_routing_rules`, `risk_audit_logs`, `audit_hashes`, `notifications` |
| **📅 Scheduling & Billing** | `time_slots`, `appointments`, `payments`, `waitlist_logs`, `health_passport_tokens` |
| **💊 Clinical Care & AI** | `prescriptions`, `soap_notes`, `second_opinions`, `reviews`, `recovery_checkins`, `circadian_schedules` |
| **📈 Telemetry & Longitudinal** | `biomarker_logs`, `uploaded_reports`, `living_summaries`, `monitoring_alerts`, `vital_streaks`, `vocal_triages`, `scanned_medications`, `derma_scans` |
| **👪 Care Coordination** | `family_links`, `insurance_claims`, `pharmacy_orders` |

---

## 📡 Real-Time WebSockets & REST API Surface

### Socket.IO Live Events
- `slot:updated` — Synchronizes open seat counts and waitlist badge states across all connected browsers in real time.
- `waitlist:promoted` — Broadcasts automatic priority promotions triggered by cancellations or capacity increases.
- `roster:locked` — Notifies physicians and patients when the T-60 automated roster finalization locks an upcoming clinic session.
- `failover:alert` — Pushes urgent physician unavailability alerts and one-click re-routing options to affected patients.
- `security:flagged` — Alerts the Super Admin room (`role:ADMIN`) immediately when the Anomaly Gatekeeper quarantines a high-risk action.
- `notification:user` — Targeted private user alerts (`user:<uid>`).

### Key REST Endpoints
- **Auth & Profile:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/profile`
- **Scheduling & Routing:** `GET /api/doctors`, `POST /api/appointments/book`, `POST /api/appointments/smart-dispatch`, `POST /api/appointments/:id/cancel`, `POST /api/appointments/:id/reroute`
- **Clinical AI & Vault:** `POST /api/ai/triage`, `POST /api/ai/voice-triage`, `POST /api/ai/medilens`, `POST /api/ai/derma-scan`, `POST /api/ai/soap`, `POST /api/ai/second-opinion`, `POST /api/patient/reports/upload`, `POST /api/patient/biomarkers`, `POST /api/patient/vitals`
- **Prescriptions & Telemetry PDF:** `POST /api/prescriptions`, `GET /api/prescriptions/:id/pdf-context`, `POST /api/ai/translate-rx`
- **Dashboards & Governance:** `GET /api/patient/dashboard`, `GET /api/doctor/dashboard`, `GET /api/admin/dashboard`, `POST /api/admin/doctors/:id/approve`, `PATCH /api/admin/routing-rules`, `GET /api/admin/audit-ledger/verify`

---

## 🔐 Security & Authentication Architecture

1. **Dual Auth Verification (`src/middleware/auth.ts`):** Supports **Firebase ID Tokens** (`firebase-admin`) for Google OAuth alongside `bcryptjs`-hashed credentials + **HS256 JWT** (`jsonwebtoken`) for manual portal access.
2. **Strict Role Isolation:** Super Admin accounts are blocked from OAuth login (`ADMIN` requires dedicated manual credentials), Doctors require `APPROVED` status by an Admin before accessing clinical rosters or prescribing, and Patient testing sandboxes are cleanly isolated from Doctor/Admin production metrics.
3. **Zero Client Secret Exposure:** All `@google/genai` calls, database pools, and Firebase Admin validations execute exclusively server-side inside `server.ts` and `src/services/`.

---

## 🚀 Local Setup, Build & Verification

### 1. Prerequisites
- **Node.js 20+** and `npm`
- **PostgreSQL** (`DATABASE_URL` or Cloud SQL connection)
- **Google Gemini API Key** (`GEMINI_API_KEY`)

### 2. Installation & Configuration
```bash
git clone <your-repo-url>
cd <repo-folder>
npm install
```

Create a local `.env` based on `.env.example`:
```env
GEMINI_API_KEY="your_gemini_api_key"
APP_URL="http://localhost:3000"
DATABASE_URL="postgresql://postgres:password@localhost:5432/careplus"
```

### 3. Run Development Server
Starts the unified Express + Socket.IO backend + Vite frontend on port `3000`:
```bash
npm run dev
```

### 4. Typecheck & Production Build
```bash
npm run lint   # Runs tsc --noEmit across client & server
npm run build  # Builds optimized Vite production bundle
```

### 5. Portal Access Verification Accounts
- **Admin Command:** Select **Admin** in the **Sign in** modal (`admin@careplus.in` / `admin001`)
- **Patient Testing Sandbox:** Select **Patient** in the **Sign in** modal (`patient@careplus.in` / `patient123`)

---

<div align="center">
  <sub>Built with TypeScript, React 19, PostgreSQL, Socket.IO, and Google Gemini AI.</sub>
</div>
