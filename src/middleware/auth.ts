import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { doctors, riskAuditLogs, users } from '../db/schema.ts';

export type UserRole = 'PATIENT' | 'DOCTOR' | 'ADMIN';

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  authProvider: 'MANUAL' | 'GOOGLE';
  role: UserRole;
  status: string;
  phone: string | null;
  address: string;
  bloodGroup: string;
  allergies: string;
  licenseNumber: string;
  pastNoShows: number;
  pastBookings: number;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken | { uid: string; email: string; role: UserRole };
  appUser?: AppUserRecord;
}

const RUNTIME_JWT_SECRET =
  process.env['JWT_SECRET'] || crypto.randomBytes(32).toString('hex');

export function signManualJwt(user: AppUserRecord): string {
  return jwt.sign(
    {
      uid: user.uid,
      email: user.email,
      role: user.role,
    },
    RUNTIME_JWT_SECRET,
    { expiresIn: '24h' },
  );
}

export function verifyManualJwt(
  token: string,
): { uid: string; email: string; role: UserRole } | null {
  try {
    const decoded = jwt.verify(token, RUNTIME_JWT_SECRET) as {
      uid: string;
      email: string;
      role: UserRole;
    };
    if (!decoded?.uid) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function mapUserRow(row: typeof users.$inferSelect): AppUserRecord {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    authProvider: row.authProvider === 'MANUAL' ? 'MANUAL' : 'GOOGLE',
    role: (row.role as UserRole) || 'PATIENT',
    status: row.status,
    phone: row.phone,
    address: row.address || '',
    bloodGroup: row.bloodGroup || 'O+',
    allergies: row.allergies || 'None recorded',
    licenseNumber: row.licenseNumber || '',
    pastNoShows: row.pastNoShows,
    pastBookings: row.pastBookings,
  };
}

export async function getAppUserByUid(uid: string): Promise<AppUserRecord | null> {
  const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (rows.length === 0) return null;
  return mapUserRow(rows[0]);
}

export async function syncFirebaseUserToDb(
  decoded: DecodedIdToken,
  requestedRole: 'PATIENT' | 'DOCTOR' = 'PATIENT',
): Promise<AppUserRecord> {
  const email = (decoded.email ?? '').toLowerCase().trim();
  const displayName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    email.split('@')[0] ||
    'Verified User';
  const tokenPhone =
    typeof decoded.phone_number === 'string' ? decoded.phone_number : '';

  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existingByUid.length > 0) {
    const existing = existingByUid[0];
    if (existing.role === 'ADMIN') {
      throw new Error(
        'Admin accounts cannot authenticate via Google OAuth. Use manual Admin credentials.',
      );
    }
    return mapUserRow(existing);
  }

  if (email) {
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existingByEmail.length > 0) {
      const matched = existingByEmail[0];
      if (matched.role === 'ADMIN') {
        throw new Error(
          'Admin accounts cannot authenticate via Google OAuth. Use manual Admin credentials.',
        );
      }
      return mapUserRow(matched);
    }
  }

  const isDoctorSignup = requestedRole === 'DOCTOR';
  const accountStatus = isDoctorSignup ? 'PENDING_VERIFICATION' : 'ACTIVE';

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email: email || `${decoded.uid}@careplus.local`,
      fullName: displayName,
      authProvider: 'GOOGLE',
      role: isDoctorSignup ? 'DOCTOR' : 'PATIENT',
      status: accountStatus,
      phone: tokenPhone,
      address: '',
      bloodGroup: 'O+',
      allergies: 'None recorded',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: email || `${decoded.uid}@careplus.local`,
        fullName: displayName,
      },
    })
    .returning();

  if (isDoctorSignup) {
    const docInserted = await db
      .insert(doctors)
      .values({
        userUid: decoded.uid,
        fullName: displayName.startsWith('Dr.') ? displayName : `Dr. ${displayName}`,
        specialty: 'Internal Medicine',
        degree: 'MD',
        licenseNumber: 'Pending Verification',
        email: email || `${decoded.uid}@careplus.local`,
        phone: tokenPhone,
        qualifications: 'MD · Pending Admin Verification',
        experienceYears: 5,
        consultationFee: 850,
        rating: 0,
        reviewCount: 0,
        sentimentScore: 0,
        burnoutScore: 0,
        bio: 'Complete your medical degree, license number, and department in Profile for Admin approval.',
        avatarUrl: '',
        isVerified: false,
        status: 'PENDING_VERIFICATION',
      })
      .returning();

    await db.insert(riskAuditLogs).values({
      userUid: decoded.uid,
      actorEmail: email || decoded.uid,
      actionType: 'DOCTOR_SIGNUP',
      targetTable: 'doctors',
      targetId: docInserted[0].id,
      payloadJson: JSON.stringify({
        fullName: displayName,
        provider: 'GOOGLE_OAUTH',
        requiresAdminApproval: true,
      }),
      riskScore: 0.62,
      riskReasonsJson: JSON.stringify([
        'New Google OAuth doctor profile requires Admin verification of license & degree',
      ]),
      status: 'FLAGGED_FOR_ADMIN',
    });
  }

  return mapUserRow(inserted[0]);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  // 1. Check custom manual JWT first
  const manualDecoded = verifyManualJwt(token);
  if (manualDecoded) {
    const appUser = await getAppUserByUid(manualDecoded.uid);
    if (!appUser) {
      res.status(401).json({ error: 'Unauthorized: Account no longer exists.' });
      return;
    }
    if (appUser.status === 'SUSPENDED') {
      res.status(403).json({ error: 'Account is suspended. Contact hospital administration.' });
      return;
    }
    req.user = manualDecoded;
    req.appUser = appUser;
    next();
    return;
  }

  // 2. Fallback to Firebase Google OAuth ID token verification
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const requestedOAuthRole =
      req.headers['x-oauth-role'] === 'DOCTOR' ? 'DOCTOR' : 'PATIENT';
    const appUser = await syncFirebaseUserToDb(decoded, requestedOAuthRole);
    if (appUser.status === 'SUSPENDED') {
      res.status(403).json({ error: 'Account is suspended. Contact hospital administration.' });
      return;
    }
    req.appUser = appUser;
    next();
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unauthorized: Invalid token';
    res.status(401).json({ error: msg });
  }
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!allowedRoles.includes(req.appUser.role)) {
      res.status(403).json({
        error: `Forbidden: Requires ${allowedRoles.join(' or ')} role`,
      });
      return;
    }
    next();
  };
};
