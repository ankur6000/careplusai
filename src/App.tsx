import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { io, type Socket } from 'socket.io-client';
import {
  Activity,
  Bell,
  CheckCircle2,
  Compass,
  Eye,
  Info,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Sun,
  UserCog,
  X,
} from 'lucide-react';
import { AdminPortal } from './components/AdminPortal.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { ClinicalPreloader, InlinePulseLoader } from './components/ClinicalLoader.tsx';
import { DoctorPortal } from './components/DoctorPortal.tsx';
import {
  LandingExperience,
  type PublicPlatformOverview,
} from './components/LandingExperience.tsx';
import { NotificationDrawer } from './components/NotificationDrawer.tsx';
import { PatientPortal } from './components/PatientPortal.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';
import { auth, authFetch, getManualToken, logOut } from './lib/firebase.ts';
import type {
  AdminDashboardData,
  AppUser,
  Doctor,
  DoctorDashboardData,
  NotificationRecord,
  PatientDashboardData,
  PrescriptionRecord,
  ScannedMedicationRecord,
} from './types.ts';

type PortalView = 'patient' | 'doctor' | 'admin';

interface ToastBanner {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export default function App() {
  const [portal, setPortal] = useState<PortalView>('patient');
  const [patientSubView, setPatientSubView] = useState<'discover' | 'vault'>('discover');
  const [highContrastMode, setHighContrastMode] = useState(false);
  const [auroraTheme, setAuroraTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', auroraTheme === 'dark');
  }, [auroraTheme]);

  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorsLoading, setDoctorsLoading] = useState(false);

  const [patientDashboard, setPatientDashboard] = useState<PatientDashboardData | null>(
    null,
  );
  const [patientLoading, setPatientLoading] = useState(false);

  const [doctorDashboard, setDoctorDashboard] = useState<DoctorDashboardData | null>(null);
  const [doctorLoading, setDoctorLoading] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number | null>(null);

  const [adminDashboard, setAdminDashboard] = useState<AdminDashboardData | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);

  const [notificationsList, setNotificationsList] = useState<NotificationRecord[]>([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);

  // Public QR Medical Passport Verification View (if ?passport=<token> is in URL)
  const [publicPassport, setPublicPassport] = useState<{
    patient: { fullName: string; allergies: string; bloodGroup?: string };
    expiresAt: string;
    prescriptions: PrescriptionRecord[];
    scannedMedications?: ScannedMedicationRecord[];
  } | null>(null);

  const [toasts, setToasts] = useState<ToastBanner[]>([]);
  const [publicOverview, setPublicOverview] = useState<PublicPlatformOverview | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    fetch('/api/public/overview')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setPublicOverview(data as PublicPlatformOverview);
      })
      .catch(() => null);
  }, [currentUser]);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    [],
  );

  const fetchDoctors = useCallback(async () => {
    if (!getManualToken() && !auth.currentUser) return;
    setDoctorsLoading(true);
    try {
      const res = await authFetch('/api/doctors');
      const data = await res.json();
      if (res.ok && Array.isArray(data.doctors)) {
        setDoctors(data.doctors);
      }
    } catch (err) {
      console.error('Doctors load error:', err);
    } finally {
      setDoctorsLoading(false);
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!getManualToken() && !auth.currentUser) return;
    try {
      const res = await authFetch('/api/notifications');
      if (res.ok) {
        const data = await res.json();
        setNotificationsList(data.notifications ?? []);
      }
    } catch {
      // ignore unauth
    }
  }, []);

  const fetchPatientDashboard = useCallback(async () => {
    if (!getManualToken() && !auth.currentUser) return;
    setPatientLoading(true);
    try {
      const res = await authFetch('/api/patient/dashboard');
      if (res.ok) setPatientDashboard(await res.json());
    } finally {
      setPatientLoading(false);
    }
  }, []);

  const fetchDoctorDashboard = useCallback(async () => {
    if (!getManualToken() && !auth.currentUser) return;
    setDoctorLoading(true);
    try {
      const qs = selectedDoctorId ? `?doctorId=${selectedDoctorId}` : '';
      const res = await authFetch(`/api/doctor/dashboard${qs}`);
      if (res.ok) setDoctorDashboard(await res.json());
    } finally {
      setDoctorLoading(false);
    }
  }, [selectedDoctorId]);

  const fetchAdminDashboard = useCallback(async () => {
    if (!getManualToken() && !auth.currentUser) return;
    setAdminLoading(true);
    try {
      const res = await authFetch('/api/admin/dashboard');
      if (res.ok) setAdminDashboard(await res.json());
    } finally {
      setAdminLoading(false);
    }
  }, []);

  const refreshActiveData = useCallback(() => {
    if (!getManualToken() && !auth.currentUser) return;
    void fetchDoctors();
    void fetchNotifications();
    void fetchPatientDashboard();
    if (currentUser?.role === 'DOCTOR' || currentUser?.role === 'ADMIN') {
      void fetchDoctorDashboard();
    }
    if (currentUser?.role === 'ADMIN') {
      void fetchAdminDashboard();
    }
  }, [
    fetchDoctors,
    fetchNotifications,
    fetchPatientDashboard,
    fetchDoctorDashboard,
    fetchAdminDashboard,
    currentUser?.role,
  ]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const passportToken = params.get('passport');
    if (passportToken) {
      fetch(`/api/passport/${encodeURIComponent(passportToken)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) setPublicPassport(data);
        })
        .catch(() => null);
    }
  }, []);

  // Firebase Google OAuth session sync (when not using manual JWT)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (getManualToken()) {
        setAuthLoading(false);
        return;
      }
      if (!fbUser) {
        setCurrentUser(null);
        setDoctors([]);
        setPatientDashboard(null);
        setDoctorDashboard(null);
        setAdminDashboard(null);
        setNotificationsList([]);
        setAuthLoading(false);
        return;
      }

      try {
        const res = await authFetch('/api/auth/sync', { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
          const synced = data.user as AppUser;
          setCurrentUser(synced);
          if (synced.role === 'DOCTOR') setPortal('doctor');
          else if (synced.role === 'ADMIN') setPortal('admin');
        } else {
          notify(data.error || 'OAuth sign-in blocked.', 'error');
          await logOut();
        }
      } catch (err) {
        console.error('Auth sync error:', err);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, [notify]);

  useEffect(() => {
    if (!currentUser) return;
    void fetchDoctors();
    void fetchNotifications();
    void fetchPatientDashboard();
    if (currentUser.role === 'DOCTOR' || currentUser.role === 'ADMIN') {
      void fetchDoctorDashboard();
    }
    if (currentUser.role === 'ADMIN') {
      void fetchAdminDashboard();
    }
  }, [
    currentUser,
    fetchDoctors,
    fetchNotifications,
    fetchPatientDashboard,
    fetchDoctorDashboard,
    fetchAdminDashboard,
  ]);

  // Socket.io Real-Time Waitlist, Failover, Security Flags & Omnichannel Notifications
  useEffect(() => {
    const socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      if (currentUser?.uid) {
        socket.emit('join:user', { uid: currentUser.uid, role: currentUser.role });
      }
    });

    socket.on('slot:updated', () => refreshActiveData());
    socket.on('appointment:updated', () => refreshActiveData());

    socket.on('waitlist:promoted', (payload: { message?: string }) => {
      if (payload?.message) notify(payload.message, 'success');
      refreshActiveData();
    });

    socket.on('failover:alert', (payload: { doctorName?: string; department?: string }) => {
      notify(
        `Continuity failover alert: ${payload.doctorName ?? 'Your physician'} (${payload.department ?? 'Clinical'}) cancelled or is unavailable. Open Patient Portal or Notifications to auto-reroute.`,
        'error',
      );
      refreshActiveData();
    });

    socket.on(
      'roster:locked',
      (payload: { confirmedCount?: number; cancelledWaitlistCount?: number }) => {
        notify(
          `T-60 pre-consultation roster finalized (${payload.confirmedCount ?? 0} confirmed, ${payload.cancelledWaitlistCount ?? 0} waitlist closed).`,
          'info',
        );
        refreshActiveData();
      },
    );

    socket.on('security:flagged', (payload: { title?: string; message?: string }) => {
      if (currentUser?.role === 'ADMIN') {
        notify(`${payload.title}: ${payload.message}`, 'error');
        refreshActiveData();
      }
    });

    socket.on(
      'notification:user',
      (payload: { title?: string; message?: string }) => {
        if (payload?.message) {
          notify(`${payload.title ? `${payload.title}: ` : ''}${payload.message}`, 'info');
        }
        refreshActiveData();
      },
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [currentUser?.uid, currentUser?.role, refreshActiveData, notify]);

  async function handleSignOut() {
    await logOut();
    setCurrentUser(null);
    setDoctors([]);
    setPatientDashboard(null);
    setDoctorDashboard(null);
    setAdminDashboard(null);
    setNotificationsList([]);
    setPortal('patient');
    setPatientSubView('discover');
    notify('Signed out cleanly.', 'info');
  }

  function handleNavClick(nextPortal: PortalView, subView?: 'discover' | 'vault') {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setPortal(nextPortal);
    if (subView) setPatientSubView(subView);
  }

  const unreadCount = notificationsList.filter((n) => !n.isRead).length;
  const canAccessDoctor =
    currentUser?.role === 'DOCTOR' || currentUser?.role === 'ADMIN';
  const canAccessAdmin = currentUser?.role === 'ADMIN';

  return (
    <div
      className={`careplus-mesh-canvas min-h-screen text-slate-900 dark:text-cyan-50 ${
        highContrastMode ? 'high-contrast-mode' : ''
      }`}
    >
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="glass-panel sticky top-0 z-40 rounded-none border-x-0 border-t-0 border-b border-cyan-200/75 dark:border-cyan-500/20">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-3.5 py-2.5 sm:gap-6 sm:px-6 sm:py-3.5 lg:gap-8 lg:px-8">
          <button
            type="button"
            onClick={() => {
              if (currentUser?.role === 'DOCTOR') setPortal('doctor');
              else if (currentUser?.role === 'ADMIN') setPortal('admin');
              else {
                setPortal('patient');
                setPatientSubView('discover');
              }
            }}
            className="whitespace-nowrap shrink-0 font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-cyan-50"
          >
            CarePlus AI
          </button>

          <nav className="hidden md:flex items-center gap-4 text-xs font-medium text-slate-600 lg:gap-6 lg:text-sm dark:text-slate-300">
            {!currentUser ? (
              <>
                <a
                  href="#hero-showcase"
                  className="whitespace-nowrap shrink-0 underline-offset-8 transition-colors hover:text-cyan-700 hover:underline dark:hover:text-cyan-300"
                >
                  Overview
                </a>
                <a
                  href="#departments"
                  className="whitespace-nowrap shrink-0 underline-offset-8 transition-colors hover:text-cyan-700 hover:underline dark:hover:text-cyan-300"
                >
                  Departments
                </a>
                <a
                  href="#architecture-explorer"
                  className="whitespace-nowrap shrink-0 underline-offset-8 transition-colors hover:text-cyan-700 hover:underline dark:hover:text-cyan-300"
                >
                  Consoles
                </a>
              </>
            ) : currentUser.role === 'PATIENT' ? (
              <>
                <button
                  type="button"
                  onClick={() => handleNavClick('patient', 'discover')}
                  className={`whitespace-nowrap shrink-0 underline-offset-8 transition-colors hover:text-cyan-700 hover:underline dark:hover:text-cyan-300 ${
                    portal === 'patient' && patientSubView === 'discover'
                      ? 'font-semibold text-cyan-700 underline dark:text-cyan-300'
                      : ''
                  }`}
                >
                  Discover
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('patient', 'vault')}
                  className={`whitespace-nowrap shrink-0 underline-offset-8 transition-colors hover:text-cyan-700 hover:underline dark:hover:text-cyan-300 ${
                    portal === 'patient' && patientSubView === 'vault'
                      ? 'font-semibold text-cyan-700 underline dark:text-cyan-300'
                      : ''
                  }`}
                >
                  Health Vault
                </button>
              </>
            ) : currentUser.role === 'DOCTOR' ? (
              <button
                type="button"
                onClick={() => handleNavClick('doctor')}
                className="whitespace-nowrap shrink-0 font-semibold text-cyan-700 underline underline-offset-8 dark:text-cyan-300"
              >
                Doctor Console
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavClick('admin')}
                className="whitespace-nowrap shrink-0 font-semibold text-cyan-700 underline underline-offset-8 dark:text-cyan-300"
              >
                Admin Command
              </button>
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() =>
                setAuroraTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
              }
              aria-label="Toggle Aurora color theme"
              className="inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border border-cyan-200/80 bg-white/85 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-cyan-50 sm:px-3 sm:py-2 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-100 dark:hover:bg-slate-800/80"
            >
              {auroraTheme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-cyan-300" />
                  <span className="hidden lg:inline">Pearl-Cyan Light</span>
                  <span className="lg:hidden">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-sky-600" />
                  <span className="hidden lg:inline">Obsidian-Teal Dark</span>
                  <span className="lg:hidden">Dark</span>
                </>
              )}
            </button>

            {authLoading ? (
              <InlinePulseLoader
                label="Verifying..."
                className="text-xs text-slate-600 dark:text-slate-300"
              />
            ) : currentUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[38px] whitespace-nowrap shrink-0 rounded-xl border border-cyan-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-cyan-50 sm:px-4 sm:py-2 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50 dark:hover:bg-slate-800"
              >
                <span className="hidden sm:inline">
                  Sign out ({currentUser.fullName.split(' ')[0]})
                </span>
                <span className="sm:hidden">Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="luminous-cta-btn min-h-[38px] whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold sm:px-4 sm:py-2"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Workspace Role, Profile & Notification Toolbar (Post-Login Only) */}
      {currentUser && (
        <div className="border-b border-cyan-200/70 bg-white/60 backdrop-blur-sm dark:border-cyan-500/20 dark:bg-slate-950/55">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs text-slate-600 sm:gap-4 sm:px-6 lg:px-8 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Signed in as{' '}
                <strong className="text-slate-900 dark:text-cyan-50">
                  {currentUser.fullName}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Role:{' '}
                <strong className="font-semibold text-cyan-700 dark:text-cyan-300">
                  {currentUser.role === 'PATIENT'
                    ? 'Patient'
                    : currentUser.role === 'DOCTOR'
                      ? 'Doctor'
                      : 'Administrator'}
                </strong>
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline">
                Account status:{' '}
                <strong
                  className={
                    currentUser.status === 'PENDING_VERIFICATION'
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }
                >
                  {currentUser.status === 'PENDING_VERIFICATION'
                    ? 'Pending administrator approval'
                    : 'Verified'}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-cyan-50 sm:px-3 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-100 dark:hover:bg-slate-800"
              >
                <UserCog className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                <span>Profile</span>
              </button>

              <button
                type="button"
                onClick={() => setHighContrastMode((prev) => !prev)}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-cyan-50 sm:px-3 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-100 dark:hover:bg-slate-800"
              >
                <Eye className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                <span className="hidden sm:inline">
                  {highContrastMode ? 'Liquid glass mode' : 'Solid contrast mode'}
                </span>
                <span className="sm:hidden">
                  {highContrastMode ? 'Glass' : 'Contrast'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setNotifDrawerOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-cyan-50 sm:px-3 dark:border-cyan-500/30 dark:bg-slate-900/70 dark:text-cyan-100 dark:hover:bg-slate-800"
              >
                <Bell className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                <span>Alerts</span>
                {unreadCount > 0 && (
                  <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
                    ({unreadCount})
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Viewport */}
      <main
        className={`mx-auto max-w-[1440px] px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8 ${
          currentUser ? 'pb-24 md:pb-10' : 'pb-8'
        }`}
      >
        {publicPassport && (
          <section className="glass-panel-warm mb-8 rounded-2xl p-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                  Verified Read-Only QR Medical Passport
                </p>
                <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-cyan-50">
                  {publicPassport.patient.fullName}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Blood group: <strong>{publicPassport.patient.bloodGroup || 'O+'}</strong> ·
                  Allergies: <strong>{publicPassport.patient.allergies}</strong> · Expires{' '}
                  {new Date(publicPassport.expiresAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublicPassport(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-cyan-200"
              >
                Close passport
              </button>
            </div>
            <div className="mt-4 divide-y divide-cyan-200/60 border-t border-cyan-200/60 dark:divide-cyan-500/20 dark:border-cyan-500/20">
              {publicPassport.prescriptions.map((rx) => (
                <div key={rx.id} className="py-3 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-cyan-50">
                    {rx.diagnosis}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {rx.doctorName} ({rx.doctorSpecialty}) ·{' '}
                    {new Date(rx.issuedAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <AnimatePresence>
          {authLoading && (
            <ClinicalPreloader
              label="Synchronizing CarePlus Clinical Workspace"
              sublabel="Establishing secure RBAC session, roster lock rules, and real-time clinical telemetry"
            />
          )}
        </AnimatePresence>

        {/* Strict Post-Login Gate: All clinical modules unlock only after authentication */}
        {!currentUser ? (
          <LandingExperience overview={publicOverview} />
        ) : (
          <>
            {portal === 'patient' && (
              <PatientPortal
                doctors={doctors}
                doctorsLoading={doctorsLoading}
                currentUser={currentUser}
                dashboard={patientDashboard}
                dashboardLoading={patientLoading}
                activeSubView={patientSubView}
                onSubViewChange={setPatientSubView}
                onRequireSignIn={() => setAuthModalOpen(true)}
                onDataRefresh={refreshActiveData}
                onNotify={notify}
              />
            )}

            {portal === 'doctor' && (
              <>
                {!canAccessDoctor ? (
                  <div className="glass-panel rounded-2xl p-12 text-center">
                    <ShieldAlert className="mx-auto h-8 w-8 text-rose-600 dark:text-rose-400" />
                    <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-cyan-50">
                      Doctor Role Required
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-300">
                      Your current role is {currentUser.role}. Sign out and sign in with a Doctor or Admin account to open the physician console.
                    </p>
                  </div>
                ) : currentUser.role === 'DOCTOR' &&
                  currentUser.status === 'PENDING_VERIFICATION' ? (
                  <div className="glass-panel-warm rounded-2xl p-10">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                          Administrator Verification Pending
                        </p>
                        <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-cyan-50">
                          Your doctor profile is queued for verification
                        </h2>
                        <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
                          Hospital administration reviews every physician license number, degree, and department before enabling live clinical scheduling and e-prescriptions. You can update your credentials in Profile while awaiting review.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProfileModalOpen(true)}
                        className="luminous-cta-btn rounded-xl px-4 py-2 text-xs font-semibold"
                      >
                        Review or edit doctor profile
                      </button>
                    </div>
                  </div>
                ) : (
                  <DoctorPortal
                    dashboard={doctorDashboard}
                    loading={doctorLoading}
                    selectedDoctorId={selectedDoctorId}
                    onSelectDoctorId={setSelectedDoctorId}
                    onRefresh={refreshActiveData}
                    onNotify={notify}
                  />
                )}
              </>
            )}

            {portal === 'admin' && (
              <>
                {!canAccessAdmin ? (
                  <div className="glass-panel rounded-2xl p-12 text-center">
                    <ShieldAlert className="mx-auto h-8 w-8 text-rose-600 dark:text-rose-400" />
                    <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-cyan-50">
                      Administrator Access Restricted
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-300">
                      Admin access validates strictly against seeded or provisioned administrator credentials.
                    </p>
                  </div>
                ) : (
                  <AdminPortal
                    dashboard={adminDashboard}
                    loading={adminLoading}
                    onRefresh={refreshActiveData}
                    onNotify={notify}
                  />
                )}
              </>
            )}
          </>
        )}
      </main>

      <footer
        className={`border-t border-cyan-200/70 bg-white/50 py-6 backdrop-blur-sm dark:border-cyan-500/20 dark:bg-slate-950/50 ${
          currentUser ? 'pb-24 md:pb-6' : ''
        }`}
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-3.5 text-xs text-slate-600 sm:px-6 lg:px-8 dark:text-slate-300">
          <span>CarePlus AI • Enterprise Clinical Scheduling &amp; Hospital Intelligence</span>
          <span>T-60 Roster Finalization · Continuity Failover · Longitudinal Clinical Engine</span>
        </div>
      </footer>

      {/* Mobile Ergonomic Bottom Navigation Bar (< md, Post-Login Role-Isolated) */}
      {currentUser && (
        <nav
          aria-label="Mobile workspace navigation"
          className="glass-panel fixed inset-x-0 bottom-0 z-40 rounded-none border-x-0 border-b-0 border-t border-cyan-200/80 pb-safe md:hidden dark:border-cyan-500/25"
        >
          {currentUser.role === 'PATIENT' ? (
            <div className="grid h-15 grid-cols-4 items-center">
              <button
                type="button"
                onClick={() => handleNavClick('patient', 'discover')}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  portal === 'patient' && patientSubView === 'discover'
                    ? 'font-semibold text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Compass className="h-4 w-4" />
                <span>Discover</span>
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('patient', 'vault')}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  portal === 'patient' && patientSubView === 'vault'
                    ? 'font-semibold text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Activity className="h-4 w-4" />
                <span>Vault</span>
              </button>
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600 transition-colors dark:text-slate-300"
              >
                <UserCog className="h-4 w-4" />
                <span>Profile</span>
              </button>
              <button
                type="button"
                onClick={() => setNotifDrawerOpen(true)}
                className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600 transition-colors dark:text-slate-300"
              >
                <Bell className="h-4 w-4" />
                <span>Alerts</span>
              </button>
            </div>
          ) : (
            <div className="grid h-15 grid-cols-3 items-center">
              <button
                type="button"
                onClick={() =>
                  handleNavClick(currentUser.role === 'ADMIN' ? 'admin' : 'doctor')
                }
                className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-cyan-700 transition-colors dark:text-cyan-300"
              >
                {currentUser.role === 'ADMIN' ? (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span>Admin</span>
                  </>
                ) : (
                  <>
                    <Stethoscope className="h-4 w-4" />
                    <span>Console</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600 transition-colors dark:text-slate-300"
              >
                <UserCog className="h-4 w-4" />
                <span>Profile</span>
              </button>
              <button
                type="button"
                onClick={() => setNotifDrawerOpen(true)}
                className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600 transition-colors dark:text-slate-300"
              >
                <Bell className="h-4 w-4" />
                <span>Alerts</span>
              </button>
            </div>
          )}
        </nav>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(u) => {
          setCurrentUser(u);
          if (u.role === 'ADMIN') setPortal('admin');
          else if (u.role === 'DOCTOR') setPortal('doctor');
          else setPortal('patient');
        }}
        onNotify={notify}
      />

      {currentUser && (
        <ProfileModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          currentUser={currentUser}
          doctorProfile={doctorDashboard?.doctor}
          onUpdated={(updatedUser) => setCurrentUser(updatedUser)}
          onRefresh={refreshActiveData}
          onNotify={notify}
        />
      )}

      <NotificationDrawer
        open={notifDrawerOpen}
        onClose={() => setNotifDrawerOpen(false)}
        notifications={notificationsList}
        currentUser={currentUser}
        onRefresh={refreshActiveData}
        onNotify={notify}
      />

      {toasts.length > 0 && (
        <div
          className={`fixed inset-x-3 z-50 flex flex-col gap-2 sm:left-auto sm:right-5 sm:max-w-sm ${
            currentUser ? 'bottom-20 md:bottom-5' : 'bottom-5'
          }`}
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`glass-panel flex items-start gap-3 rounded-2xl p-4 ${
                toast.tone === 'error'
                  ? 'border-rose-300 text-rose-900 dark:border-rose-500/40 dark:text-rose-200'
                  : toast.tone === 'success'
                    ? 'border-emerald-300 text-emerald-900 dark:border-emerald-500/40 dark:text-emerald-200'
                    : 'border-cyan-200 text-slate-900 dark:border-cyan-500/35 dark:text-cyan-50'
              }`}
            >
              {toast.tone === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : toast.tone === 'error' ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-300" />
              )}
              <p className="flex-1 text-xs leading-relaxed">{toast.message}</p>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() =>
                  setToasts((prev) => prev.filter((item) => item.id !== toast.id))
                }
                className="text-slate-400 hover:text-slate-700 dark:hover:text-cyan-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
