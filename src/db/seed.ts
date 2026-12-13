import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { departmentRoutingRules, users } from './schema.ts';

let seededChecked = false;
let seedPromise: Promise<void> | null = null;

/**
 * Ensures only mandatory system bootstrap records exist:
 * 1. Provisioned Super Admin account (admin@careplus.in / admin001)
 * 2. Default department smart-dispatch weighting configuration
 *
 * No sample patients, dummy doctors, fake appointments, or synthetic clinical data are seeded.
 */
export async function ensureSeeded(): Promise<void> {
  if (seededChecked) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const adminEmail = 'admin@careplus.in';
      const existingAdmin = await db
        .select()
        .from(users)
        .where(eq(users.email, adminEmail))
        .limit(1);

      if (existingAdmin.length === 0) {
        const adminHash = await bcrypt.hash('admin001', 10);
        await db
          .insert(users)
          .values({
            uid: 'admin-careplus-root',
            email: adminEmail,
            fullName: 'CarePlus Super Admin',
            passwordHash: adminHash,
            authProvider: 'MANUAL',
            role: 'ADMIN',
            status: 'ACTIVE',
            allergies: 'None recorded',
          })
          .onConflictDoNothing();
      }

      const departments = [
        'Cardiology',
        'Neurology',
        'Internal Medicine',
        'Orthopedics',
        'Dermatology',
        'Pulmonology',
      ];
      for (const dept of departments) {
        await db
          .insert(departmentRoutingRules)
          .values({
            department: dept,
            weightAvailability: 0.4,
            weightSentiment: 0.3,
            weightQueueLoad: 0.2,
            weightSpeed: 0.1,
            offPeakDiscountPct: 15,
          })
          .onConflictDoNothing();
      }

      seededChecked = true;
    } catch (err) {
      console.error('System bootstrap error:', err);
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}
