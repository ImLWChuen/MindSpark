/**
 * One-off, idempotent, dry-run-capable SQLite -> Supabase PostgreSQL data migration script.
 *
 * Usage:
 *   # Preview counts without writing to PostgreSQL:
 *   npm run db:migrate:sqlite -- --dry-run
 *
 *   # Execute migration from server/prisma/dev.db into DIRECT_URL / DATABASE_URL:
 *   DIRECT_URL="postgresql://..." DATABASE_URL="postgresql://..." npm run db:migrate:sqlite -- --sqlite prisma/dev.db
 *
 * Notes:
 * - Reads the local SQLite database strictly in read-only mode via Node's built-in `node:sqlite`.
 * - Never deletes or modifies `dev.db`.
 * - Uses `skipDuplicates` / `upsert` in strict foreign-key order so rerunning is safe.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';

type SqlRow = Record<string, unknown>;

function parseArgs(argv: string[]): { sqlitePath: string; dryRun: boolean } {
  let sqlitePath = path.resolve(process.cwd(), 'prisma/dev.db');
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--sqlite' && argv[i + 1]) {
      sqlitePath = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
    }
  }
  return { sqlitePath, dryRun };
}

function asDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  if (typeof value === 'string') {
    const numeric = Number(value);
    if (!Number.isNaN(numeric) && /^\d+$/.test(value.trim())) {
      return new Date(numeric);
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function asBool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value === '1' || value.toLowerCase() === 'true';
  return fallback;
}

function asStr(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

function readTable(db: DatabaseSync, tableName: string): SqlRow[] {
  const exists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
    .get(tableName);
  if (!exists) return [];
  return db.prepare(`SELECT * FROM "${tableName}"`).all() as SqlRow[];
}

async function main() {
  const { sqlitePath, dryRun } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at ${sqlitePath}`);
  }

  console.log(`[migrate] Source SQLite: ${sqlitePath}`);
  console.log(`[migrate] Mode: ${dryRun ? 'DRY RUN (no writes)' : 'LIVE MIGRATION'}`);

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });

  const tables = {
    User: readTable(sqlite, 'User'),
    PasswordResetToken: readTable(sqlite, 'PasswordResetToken'),
    Student: readTable(sqlite, 'Student'),
    Preference: readTable(sqlite, 'Preference'),
    EducatorStudentAccess: readTable(sqlite, 'EducatorStudentAccess'),
    Activity: readTable(sqlite, 'Activity'),
    Assignment: readTable(sqlite, 'Assignment'),
    Session: readTable(sqlite, 'Session'),
    Attempt: readTable(sqlite, 'Attempt'),
    Response: readTable(sqlite, 'Response'),
    RewardTransaction: readTable(sqlite, 'RewardTransaction'),
    EducatorNote: readTable(sqlite, 'EducatorNote'),
    AuditLog: readTable(sqlite, 'AuditLog'),
    Notification: readTable(sqlite, 'Notification'),
  };

  console.log('[migrate] Source row counts:');
  for (const [name, rows] of Object.entries(tables)) {
    console.log(`  - ${name}: ${rows.length}`);
  }

  if (dryRun) {
    sqlite.close();
    console.log('[migrate] Dry run finished cleanly. Re-run without --dry-run to apply.');
    return;
  }

  const targetUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (
    !targetUrl ||
    (!targetUrl.startsWith('postgres://') && !targetUrl.startsWith('postgresql://'))
  ) {
    sqlite.close();
    throw new Error(
      'Set DIRECT_URL (or DATABASE_URL) to your Supabase PostgreSQL connection string before running a live migration.',
    );
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: targetUrl } },
  });

  try {
    // 1. Users (+ derive AuthIdentity rows for googleSub / appleSub)
    if (tables.User.length > 0) {
      await prisma.user.createMany({
        skipDuplicates: true,
        data: tables.User.map((r) => ({
          id: String(r.id),
          username: String(r.username),
          email: String(r.email).trim().toLowerCase(),
          fullName: String(r.fullName),
          title: asStr(r.title),
          titlePlacement: asStr(r.titlePlacement),
          avatarUrl: asStr(r.avatarUrl),
          dateOfBirth: asStr(r.dateOfBirth),
          homeAddress: asStr(r.homeAddress),
          nationality: asStr(r.nationality),
          qualifications: asStr(r.qualifications),
          gender: asStr(r.gender),
          officePhone: asStr(r.officePhone),
          personalPhone: asStr(r.personalPhone),
          roomNumber: asStr(r.roomNumber),
          passwordHash: asStr(r.passwordHash),
          role: String(r.role),
          approvalStatus: asStr(r.approvalStatus) ?? 'APPROVED',
          googleSub: asStr(r.googleSub),
          appleSub: asStr(r.appleSub),
          termsAcceptedVersion: asStr(r.termsAcceptedVersion),
          privacyAcceptedVersion: asStr(r.privacyAcceptedVersion),
          legalAcceptedAt: asDate(r.legalAcceptedAt),
          isActive: asBool(r.isActive, true),
          createdAt: asDate(r.createdAt) ?? new Date(),
          updatedAt: asDate(r.updatedAt) ?? new Date(),
        })),
      });

      const identities = tables.User.flatMap((r) => {
        const list: Array<{
          userId: string;
          provider: string;
          providerAccountId: string;
          email: string | null;
          emailVerified: boolean;
          isPrivateEmail: boolean;
          displayName: string | null;
        }> = [];
        if (r.googleSub) {
          list.push({
            userId: String(r.id),
            provider: 'google',
            providerAccountId: String(r.googleSub),
            email: asStr(r.email),
            emailVerified: true,
            isPrivateEmail: false,
            displayName: asStr(r.fullName),
          });
        }
        if (r.appleSub) {
          const email = asStr(r.email);
          list.push({
            userId: String(r.id),
            provider: 'apple',
            providerAccountId: String(r.appleSub),
            email,
            emailVerified: true,
            isPrivateEmail: Boolean(email?.endsWith('@privaterelay.appleid.com')),
            displayName: asStr(r.fullName),
          });
        }
        return list;
      });
      if (identities.length > 0) {
        await prisma.authIdentity.createMany({ skipDuplicates: true, data: identities });
      }
    }

    // 2. PasswordResetToken
    if (tables.PasswordResetToken.length > 0) {
      await prisma.passwordResetToken.createMany({
        skipDuplicates: true,
        data: tables.PasswordResetToken.map((r) => ({
          id: String(r.id),
          userId: String(r.userId),
          tokenHash: String(r.tokenHash),
          expiresAt: asDate(r.expiresAt) ?? new Date(),
          usedAt: asDate(r.usedAt),
          createdAt: asDate(r.createdAt) ?? new Date(),
        })),
      });
    }

    // 3. Student
    if (tables.Student.length > 0) {
      await prisma.student.createMany({
        skipDuplicates: true,
        data: tables.Student.map((r) => ({
          id: String(r.id),
          displayName: String(r.displayName),
          ageGroup: asStr(r.ageGroup),
          avatarColor: asStr(r.avatarColor) ?? '#2563EB',
          notes: asStr(r.notes),
          isActive: asBool(r.isActive, true),
          createdAt: asDate(r.createdAt) ?? new Date(),
          updatedAt: asDate(r.updatedAt) ?? new Date(),
        })),
      });
    }

    // 4. Preference
    if (tables.Preference.length > 0) {
      await prisma.preference.createMany({
        skipDuplicates: true,
        data: tables.Preference.map((r) => ({
          id: String(r.id),
          studentId: String(r.studentId),
          audioEnabled: asBool(r.audioEnabled, true),
          animationEnabled: asBool(r.animationEnabled, false),
          difficulty: asStr(r.difficulty) ?? 'EASY',
          rewardsEnabled: asBool(r.rewardsEnabled, true),
          celebrationSoundEnabled: asBool(r.celebrationSoundEnabled, false),
          visualHighContrast: asBool(r.visualHighContrast, true),
          updatedAt: asDate(r.updatedAt) ?? new Date(),
        })),
      });
    }

    // 5. EducatorStudentAccess
    if (tables.EducatorStudentAccess.length > 0) {
      await prisma.educatorStudentAccess.createMany({
        skipDuplicates: true,
        data: tables.EducatorStudentAccess.map((r) => ({
          id: String(r.id),
          educatorId: String(r.educatorId),
          studentId: String(r.studentId),
          assignedAt: asDate(r.assignedAt) ?? new Date(),
        })),
      });
    }

    // 6. Activity
    if (tables.Activity.length > 0) {
      await prisma.activity.createMany({
        skipDuplicates: true,
        data: tables.Activity.map((r) => ({
          id: String(r.id),
          code: String(r.code),
          title: String(r.title),
          description: String(r.description),
          type: String(r.type),
          supportedDifficulties: String(r.supportedDifficulties),
          estimatedMinutes: Number(r.estimatedMinutes ?? 5),
          questionsJson: String(r.questionsJson),
          isActive: asBool(r.isActive, true),
          createdAt: asDate(r.createdAt) ?? new Date(),
          updatedAt: asDate(r.updatedAt) ?? new Date(),
        })),
      });
    }

    // 7. Assignment
    if (tables.Assignment.length > 0) {
      await prisma.assignment.createMany({
        skipDuplicates: true,
        data: tables.Assignment.map((r) => ({
          id: String(r.id),
          studentId: String(r.studentId),
          activityId: String(r.activityId),
          assignedByEducatorId: String(r.assignedByEducatorId),
          difficulty: String(r.difficulty),
          status: asStr(r.status) ?? 'PENDING',
          queueOrder: Number(r.queueOrder ?? 0),
          assignedAt: asDate(r.assignedAt) ?? new Date(),
          completedAt: asDate(r.completedAt),
        })),
      });
    }

    // 8. Session
    if (tables.Session.length > 0) {
      await prisma.session.createMany({
        skipDuplicates: true,
        data: tables.Session.map((r) => ({
          id: String(r.id),
          studentId: String(r.studentId),
          educatorId: String(r.educatorId),
          deviceId: String(r.deviceId),
          startedAt: asDate(r.startedAt) ?? new Date(),
          endedAt: asDate(r.endedAt),
        })),
      });
    }

    // 9. Attempt
    if (tables.Attempt.length > 0) {
      await prisma.attempt.createMany({
        skipDuplicates: true,
        data: tables.Attempt.map((r) => ({
          id: String(r.id),
          clientId: String(r.clientId),
          sessionId: asStr(r.sessionId),
          assignmentId: asStr(r.assignmentId),
          studentId: String(r.studentId),
          activityId: String(r.activityId),
          difficulty: String(r.difficulty),
          status: String(r.status),
          totalQuestions: Number(r.totalQuestions ?? 0),
          correctCount: Number(r.correctCount ?? 0),
          accuracy: Number(r.accuracy ?? 0),
          retries: Number(r.retries ?? 0),
          syncState: asStr(r.syncState) ?? 'SYNCED',
          startedAt: asDate(r.startedAt) ?? new Date(),
          completedAt: asDate(r.completedAt),
          createdAt: asDate(r.createdAt) ?? new Date(),
        })),
      });
    }

    // 10. Response
    if (tables.Response.length > 0) {
      await prisma.response.createMany({
        skipDuplicates: true,
        data: tables.Response.map((r) => ({
          id: String(r.id),
          attemptId: String(r.attemptId),
          questionId: String(r.questionId),
          selectedOptionId: String(r.selectedOptionId),
          isCorrect: asBool(r.isCorrect, false),
          retryCount: Number(r.retryCount ?? 0),
          responseTimeMs: Number(r.responseTimeMs ?? 0),
          answeredAt: asDate(r.answeredAt) ?? new Date(),
        })),
      });
    }

    // 11. RewardTransaction
    if (tables.RewardTransaction.length > 0) {
      await prisma.rewardTransaction.createMany({
        skipDuplicates: true,
        data: tables.RewardTransaction.map((r) => ({
          id: String(r.id),
          studentId: String(r.studentId),
          attemptId: String(r.attemptId),
          rewardType: String(r.rewardType),
          amount: Number(r.amount ?? 0),
          badgeCode: asStr(r.badgeCode),
          status: asStr(r.status) ?? 'CONFIRMED',
          validatedAt: asDate(r.validatedAt),
          createdAt: asDate(r.createdAt) ?? new Date(),
        })),
      });
    }

    // 12. EducatorNote
    if (tables.EducatorNote.length > 0) {
      await prisma.educatorNote.createMany({
        skipDuplicates: true,
        data: tables.EducatorNote.map((r) => ({
          id: String(r.id),
          clientId: asStr(r.clientId),
          attemptId: String(r.attemptId),
          studentId: String(r.studentId),
          educatorId: String(r.educatorId),
          assistanceLevel: String(r.assistanceLevel),
          text: String(r.text ?? ''),
          createdAt: asDate(r.createdAt) ?? new Date(),
        })),
      });
    }

    // 13. AuditLog
    if (tables.AuditLog.length > 0) {
      await prisma.auditLog.createMany({
        skipDuplicates: true,
        data: tables.AuditLog.map((r) => ({
          id: String(r.id),
          userId: asStr(r.userId),
          action: String(r.action),
          resource: String(r.resource),
          details: asStr(r.details),
          createdAt: asDate(r.createdAt) ?? new Date(),
        })),
      });
    }

    // 14. Notification
    if (tables.Notification.length > 0) {
      await prisma.notification.createMany({
        skipDuplicates: true,
        data: tables.Notification.map((r) => ({
          id: String(r.id),
          userId: String(r.userId),
          type: String(r.type),
          title: String(r.title),
          body: String(r.body),
          href: asStr(r.href),
          entityType: asStr(r.entityType),
          entityId: asStr(r.entityId),
          readAt: asDate(r.readAt),
          createdAt: asDate(r.createdAt) ?? new Date(),
        })),
      });
    }

    const counts = {
      User: await prisma.user.count(),
      Student: await prisma.student.count(),
      Activity: await prisma.activity.count(),
      Assignment: await prisma.assignment.count(),
      Session: await prisma.session.count(),
      Attempt: await prisma.attempt.count(),
      RewardTransaction: await prisma.rewardTransaction.count(),
      EducatorNote: await prisma.educatorNote.count(),
      Notification: await prisma.notification.count(),
    };
    console.log('[migrate] Target PostgreSQL row counts after migration:', counts);
  } finally {
    sqlite.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[migrate] Error:', err);
  process.exit(1);
});
