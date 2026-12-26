import bcrypt from 'bcrypt';
import type { PrismaClient } from '@prisma/client';
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from '@shared/models/user.model.js';

export interface DemoStaffAccountSpec {
  username: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'EDUCATOR';
  password: string;
  isTeamEducator?: boolean;
}

export const DEMO_STAFF_ACCOUNTS: readonly DemoStaffAccountSpec[] = [
  {
    username: 'admin',
    email: 'admin@ppdk.usm.my',
    fullName: 'PPDK Administrator',
    role: 'ADMIN',
    password: 'admin123',
  },
  {
    username: 'cikgu_amina',
    email: 'amina@ppdk.usm.my',
    fullName: 'Cikgu Amina',
    role: 'EDUCATOR',
    password: 'educator123',
  },
  {
    username: 'cikgu_farid',
    email: 'farid@ppdk.usm.my',
    fullName: 'Cikgu Farid',
    role: 'EDUCATOR',
    password: 'educator123',
  },
  {
    username: 'lohwchuen',
    email: 'lohwchuen@student.usm.my',
    fullName: 'Loh Wei Chuen',
    role: 'EDUCATOR',
    password: '123456',
    isTeamEducator: true,
  },
  {
    username: 'limpeixuan8',
    email: 'limpeixuan8@student.usm.my',
    fullName: 'Lim Pei Xuan',
    role: 'EDUCATOR',
    password: '123456',
    isTeamEducator: true,
  },
  {
    username: 'koaykeying',
    email: 'koaykeying@student.usm.my',
    fullName: 'Koay Ke Ying',
    role: 'EDUCATOR',
    password: '123456',
    isTeamEducator: true,
  },
  {
    username: 'hanzheng05z',
    email: 'hanzheng05z@student.usm.my',
    fullName: 'Chong Han Zheng',
    role: 'EDUCATOR',
    password: '123456',
    isTeamEducator: true,
  },
  {
    username: 'chengxinyi',
    email: 'chengxinyi@student.usm.my',
    fullName: 'Cheng Xin Yi',
    role: 'EDUCATOR',
    password: '123456',
    isTeamEducator: true,
  },
];

/**
 * Idempotently ensures all demo/team staff accounts exist, are APPROVED & active,
 * and team educator accounts have access to initial students.
 * Safe to run both from `npm run db:seed` and automatically on dev server startup.
 */
export async function ensureDemoAccounts(
  prisma: PrismaClient,
  options?: { allowInProduction?: boolean },
): Promise<{
  adminId: string;
  aminaId: string;
  faridId: string;
  teamEducatorIds: string[];
}> {
  if (process.env.NODE_ENV === 'production' && !options?.allowInProduction) {
    throw new Error(
      'ensureDemoAccounts is disabled in production. Use bootstrap-production for production account provisioning.',
    );
  }
  const passwordHashes = new Map<string, string>();
  const ensuredUsers = new Map<string, string>();
  const teamEducatorIds: string[] = [];

  for (const spec of DEMO_STAFF_ACCOUNTS) {
    let hash = passwordHashes.get(spec.password);
    if (!hash) {
      hash = await bcrypt.hash(spec.password, 10);
      passwordHashes.set(spec.password, hash);
    }

    const normalizedEmail = spec.email.trim().toLowerCase();
    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ email: normalizedEmail }, { username: spec.username }],
      },
    });

    let userId: string;
    if (!existing) {
      const created = await prisma.user.create({
        data: {
          username: spec.username,
          email: normalizedEmail,
          fullName: spec.fullName,
          passwordHash: hash,
          role: spec.role,
          approvalStatus: 'APPROVED',
          isActive: true,
          termsAcceptedVersion: CURRENT_TERMS_VERSION,
          privacyAcceptedVersion: CURRENT_PRIVACY_VERSION,
          legalAcceptedAt: new Date(),
        },
      });
      userId = created.id;
    } else {
      const needsRepair =
        !existing.passwordHash || existing.approvalStatus !== 'APPROVED' || !existing.isActive;
      if (needsRepair) {
        await prisma.user.update({
          where: { id: existing.id },
          data: {
            approvalStatus: 'APPROVED',
            isActive: true,
            ...(existing.passwordHash ? {} : { passwordHash: hash }),
          },
        });
      }
      userId = existing.id;
    }

    ensuredUsers.set(spec.username, userId);
    if (spec.isTeamEducator) {
      teamEducatorIds.push(userId);
    }
  }

  // Ensure each team educator has access to the initial deterministic seed students if they have none yet.
  if (teamEducatorIds.length > 0) {
    const sampleStudents = await prisma.student.findMany({
      where: {
        isActive: true,
        id: { in: ['seed-student-aiman', 'seed-student-meiling', 'seed-student-danial'] },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });

    if (sampleStudents.length > 0) {
      for (const educatorId of teamEducatorIds) {
        const existingCount = await prisma.educatorStudentAccess.count({
          where: { educatorId },
        });
        if (existingCount === 0) {
          for (const student of sampleStudents) {
            await prisma.educatorStudentAccess.upsert({
              where: {
                educatorId_studentId: { educatorId, studentId: student.id },
              },
              update: {},
              create: { educatorId, studentId: student.id },
            });
          }
        }
      }
    }
  }

  return {
    adminId: ensuredUsers.get('admin')!,
    aminaId: ensuredUsers.get('cikgu_amina')!,
    faridId: ensuredUsers.get('cikgu_farid')!,
    teamEducatorIds,
  };
}
