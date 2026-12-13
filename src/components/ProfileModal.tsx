import React, { useEffect, useState } from 'react';
import { Save, ShieldAlert, UserCheck, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AppUser, Doctor } from '../types.ts';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: AppUser;
  doctorProfile?: Doctor | null;
  onUpdated: (user: AppUser) => void;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const DEPARTMENTS = [
  'Cardiology',
  'Neurology',
  'Internal Medicine',
  'Orthopedics',
  'Dermatology',
  'Pulmonology',
];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  onClose,
  currentUser,
  doctorProfile,
  onUpdated,
  onRefresh,
  onNotify,
}) => {
  const [fullName, setFullName] = useState(currentUser.fullName);
  const [email, setEmail] = useState(currentUser.email);
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [address, setAddress] = useState(currentUser.address || '');
  const [bloodGroup, setBloodGroup] = useState(currentUser.bloodGroup || 'O+');
  const [allergies, setAllergies] = useState(currentUser.allergies || 'None recorded');

  const [licenseNumber, setLicenseNumber] = useState(
    doctorProfile?.licenseNumber || currentUser.licenseNumber || '',
  );
  const [degree, setDegree] = useState(doctorProfile?.degree || 'MD');
  const [specialty, setSpecialty] = useState(doctorProfile?.specialty || 'Cardiology');
  const [consultationFee, setConsultationFee] = useState(
    String(doctorProfile?.consultationFee ?? 850),
  );
  const [bio, setBio] = useState(doctorProfile?.bio || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(currentUser.fullName);
    setEmail(currentUser.email);
    setPhone(currentUser.phone || '');
    setAddress(currentUser.address || '');
    setBloodGroup(currentUser.bloodGroup || 'O+');
    setAllergies(currentUser.allergies || 'None recorded');
    setLicenseNumber(doctorProfile?.licenseNumber || currentUser.licenseNumber || '');
    setDegree(doctorProfile?.degree || 'MD');
    setSpecialty(doctorProfile?.specialty || 'Cardiology');
    setConsultationFee(String(doctorProfile?.consultationFee ?? 850));
    setBio(doctorProfile?.bio || '');
  }, [currentUser, doctorProfile, open]);

  if (!open) return null;

  const isDoctor = currentUser.role === 'DOCTOR';

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(
          isDoctor
            ? {
                fullName,
                email,
                phone,
                address,
                licenseNumber,
                degree,
                specialty,
                consultationFee: Number(consultationFee),
                bio,
              }
            : {
                fullName,
                email,
                phone,
                address,
                bloodGroup,
                allergies,
              },
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update profile.');
      onUpdated(data.user as AppUser);
      onNotify(
        data.requiresAdminApproval
          ? 'Doctor profile updated and submitted for administrator verification.'
          : 'Profile details updated cleanly.',
        data.requiresAdminApproval ? 'info' : 'success',
      );
      onRefresh();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save error.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div className="glass-panel-warm max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-cyan-50">
              {isDoctor ? 'Doctor Profile & Credentials' : 'My Clinical Profile'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Signed in via {currentUser.authProvider === 'GOOGLE' ? 'Google OAuth' : 'Email & Password'} · Status: {currentUser.status.replace(/_/g, ' ')}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close profile dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-cyan-100/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-cyan-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isDoctor && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/85 p-3 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-200">
            {currentUser.status === 'PENDING_VERIFICATION' ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            ) : (
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
            )}
            <span>
              Updating doctor name, license number, degree, or department automatically submits your profile to the Administrator Approval Queue for verification.
            </span>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                {isDoctor ? 'Doctor Name' : 'Full Name'}
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Mobile Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Enter mobile number"
                className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
            />
          </div>

          {!isDoctor ? (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Residential Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Enter street address, city, state"
                  className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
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
                    className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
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
                    className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    License Number
                  </label>
                  <input
                    type="text"
                    required
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 font-mono text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Medical Degree
                  </label>
                  <input
                    type="text"
                    required
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Department
                  </label>
                  <select
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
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
                    Consultation Fee (Rs.)
                  </label>
                  <input
                    type="number"
                    min={100}
                    max={25000}
                    value={consultationFee}
                    onChange={(e) => setConsultationFee(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Clinical Biography
                </label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-cyan-200/80 bg-white/90 px-3 py-2 text-sm text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/75 dark:text-cyan-50"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-cyan-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="luminous-cta-btn inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-semibold"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save profile changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
