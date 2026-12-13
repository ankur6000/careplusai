# CarePlus AI — Local & Multi-Service Setup Guide

This guide covers running the live Node/Express + PostgreSQL + Gemini web platform locally alongside the companion Python FastAPI CV microservice and Flutter frosted-glass client blueprints.

## 1. Environment Variables
Create `.env` from `.env.example` and configure:
- `GEMINI_API_KEY`: Server-side Gemini API key (never exposed to browser bundles).
- `DATABASE_URL`: PostgreSQL connection string (`postgresql://...`).
- `JWT_SECRET`: Secret for manual email/password JWT signing.
- `REDIS_URL`: Optional Redis instance for distributed FIFO waitlist locking (`redis://localhost:6379`).
- `APP_URL`: Application origin (`http://localhost:3000`).

## 2. Web Platform (React + Express + Socket.io + PostgreSQL)
```bash
npm install
npx drizzle-kit push
npm run dev
```
The server starts on `http://localhost:3000` with automatic seeding for Patient (`amara.patel@example.com`), Doctor (`elena.vance@careplus.in`), and Super Admin (`admin@careplus.in` / `admin001`).

## 3. Python FastAPI Signature CV Microservice
```bash
cd reference-blueprints
python -m venv .venv && source .venv/bin/activate
pip install fastapi uvicorn opencv-python numpy pillow
uvicorn signature_cv_fastapi:app --host 0.0.0.0 --port 8001
```

## 4. Flutter 3.50 / Dart 3.14 Cross-Platform Client Blueprint
1. Create a Flutter 3.50+ project (`flutter create careplus_mobile`) with `fl_chart` and `google_sign_in` in `pubspec.yaml`.
2. Copy `reference-blueprints/flutter_glass_dashboard.dart` into `lib/screens/glass_dashboard.dart`.
3. Point HTTP/Socket calls to your Express backend (`APP_URL`) using the same JWT/OAuth endpoints (`/api/auth/login`, `/api/patient/dashboard`, `/api/patient/reports/upload`, `/api/patient/reports/translate`, `/api/patient/sentinel/run`, `/api/patient/biomarkers`, `/api/doctor/patient-brief/:appointmentId`, `/api/doctor/dashboard`, `/api/admin/dashboard`), all priced in Indian Rupees (`Rs.` / `INR`).
4. Run on Web (Wasm/CanvasKit), Android, or Desktop:
```bash
flutter run -d chrome
```
