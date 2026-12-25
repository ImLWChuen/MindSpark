/**
 * One-off, atomic, dry-run-capable SQLite -> Supabase PostgreSQL data migration script.
 *
 * Usage:
 *   # Preview counts without writing to PostgreSQL:
 *   npm run db:migrate:sqlite -- --dry-run
 *
 *   # Execute migration into a freshly migrated, UNSEEDED PostgreSQL database:
 *   DIRECT_URL="postgresql://..." DATABASE_URL="postgresql://..." npm run db:migrate:sqlite -- --sqlite prisma/dev.db
 *
 *   # Optional: resume/append into a partially populated database (aborts on any unique-key/ID mismatch):
 *   npm run db:migrate:sqlite -- --sqlite prisma/dev.db --allow-existing
 *
 * Notes:
 * - Reads the local SQLite database strictly in read-only mode via Node's built-in `node:sqlite`.
 * - Never deletes or modifies `dev.db`.
 * - By default requires an empty target PostgreSQL database so seeded IDs never collide with SQLite FKs.
 * - Executes inside a single PostgreSQL transaction and verifies strict post-migration count & ID parity.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';

type SqlRow = Record<string, unknown>;

function parseArgs(argv: string[]): {
  sqlitePath: string;
  dryRun: boolean;
  allowExisting: boolean;
} {
  let sqlitePath = path.resolve(process.cwd(), 'prisma/dev.db');
  let dryRun = false;
  let allowExisting = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--allow-existing') {
      allowExisting = true;
    } else if (arg === '--sqlite' && argv[i + 1]) {
      sqlitePath = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
    }
  }
  return { sqlitePath, dryRun, allowExisting };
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

function deriveIdentities(userRows: SqlRow[]) {
  return userRows.flatMap((r) => {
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
        email: asStr(r.email)?.trim().toLowerCase() ?? null,
        emailVerified: true,
        isPrivateEmail: false,
        displayName: asStr(r.fullName),
      });
    }
    if (r.appleSub) {
      const email = asStr(r.email)?.trim().toLowerCase() ?? null;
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
}

async function detectIdentityConflicts(
  prisma: PrismaClient,
  tables: Record<string, SqlRow[]>,
  derivedIdentities: ReturnType<typeof deriveIdentities>,
): Promise<string[]> {
  const conflicts: string[] = [];

  const existingUsers = await prisma.user.findMany({
    select: { id: true, email: true, username: true, googleSub: true, appleSub: true },
  });
  const byEmail = new Map(existingUsers.map((u) => [u.email.toLowerCase(), u.id]));
  const byUsername = new Map(existingUsers.map((u) => [u.username, u.id]));
  const byGoogle = new Map(
    existingUsers.filter((u) => u.googleSub).map((u) => [u.googleSub!, u.id]),
  );
  const byApple = new Map(existingUsers.filter((u) => u.appleSub).map((u) => [u.appleSub!, u.id]));

  for (const r of tables.User) {
    const id = String(r.id);
    const email = String(r.email).trim().toLowerCase();
    const username = String(r.username);
    const gSub = asStr(r.googleSub);
    const aSub = asStr(r.appleSub);

    const existingEmailId = byEmail.get(email);
    if (existingEmailId && existingEmailId !== id) {
      conflicts.push(`User email "${email}" exists with id=${existingEmailId}, source id=${id}`);
    }
    const existingUsernameId = byUsername.get(username);
    if (existingUsernameId && existingUsernameId !== id) {
      conflicts.push(
        `User username "${username}" exists with id=${existingUsernameId}, source id=${id}`,
      );
    }
    if (gSub && byGoogle.get(gSub) && byGoogle.get(gSub) !== id) {
      conflicts.push(`User googleSub "${gSub}" conflicts with id=${byGoogle.get(gSub)}`);
    }
    if (aSub && byApple.get(aSub) && byApple.get(aSub) !== id) {
      conflicts.push(`User appleSub "${aSub}" conflicts with id=${byApple.get(aSub)}`);
    }
  }

  const existingActivities = await prisma.activity.findMany({
    select: { id: true, code: true },
  });
  const byCode = new Map(existingActivities.map((a) => [a.code, a.id]));
  for (const r of tables.Activity) {
    const id = String(r.id);
    const code = String(r.code);
    const existingId = byCode.get(code);
    if (existingId && existingId !== id) {
      conflicts.push(`Activity code "${code}" exists with id=${existingId}, source id=${id}`);
    }
  }

  const existingAttempts = await prisma.attempt.findMany({
    select: { id: true, clientId: true },
  });
  const byAttemptClient = new Map(existingAttempts.map((a) => [a.clientId, a.id]));
  for (const r of tables.Attempt) {
    const id = String(r.id);
    const clientId = String(r.clientId);
    const existingId = byAttemptClient.get(clientId);
    if (existingId && existingId !== id) {
      conflicts.push(
        `Attempt clientId "${clientId}" exists with id=${existingId}, source id=${id}`,
      );
    }
  }

  const existingNotes = await prisma.educatorNote.findMany({
    where: { clientId: { not: null } },
    select: { id: true, clientId: true },
  });
  const byNoteClient = new Map(existingNotes.map((n) => [n.clientId!, n.id]));
  for (const r of tables.EducatorNote) {
    const clientId = asStr(r.clientId);
    if (!clientId) continue;
    const id = String(r.id);
    const existingId = byNoteClient.get(clientId);
    if (existingId && existingId !== id) {
      conflicts.push(
        `EducatorNote clientId "${clientId}" exists with id=${existingId}, source id=${id}`,
      );
    }
  }

  const existingIdentities = await prisma.authIdentity.findMany({
    select: { provider: true, providerAccountId: true, userId: true },
  });
  const byIdentityKey = new Map(
    existingIdentities.map((i) => [`${i.provider}:${i.providerAccountId}`, i.userId]),
  );
  for (const ident of derivedIdentities) {
    const existingUserId = byIdentityKey.get(`${ident.provider}:${ident.providerAccountId}`);
    if (existingUserId && existingUserId !== ident.userId) {
      conflicts.push(
        `AuthIdentity ${ident.provider}:${ident.providerAccountId} belongs to userId=${existingUserId}, source userId=${ident.userId}`,
      );
    }
  }

  return conflicts;
}

async function main() {
  const { sqlitePath, dryRun, allowExisting } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at ${sqlitePath}`);
  }

  console.log(`[migrate] Source SQLite: ${sqlitePath}`);
  console.log(
    `[migrate] Mode: ${dryRun ? 'DRY RUN (no writes)' : allowExisting ? 'LIVE MIGRATION (--allow-existing)' : 'LIVE MIGRATION (fresh target required)'}`,
  );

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

  const derivedIdentities = deriveIdentities(tables.User);

  console.log('[migrate] Source row counts:');
  for (const [name, rows] of Object.entries(tables)) {
    console.log(`  - ${name}: ${rows.length}`);
  }
  console.log(`  - AuthIdentity (derived): ${derivedIdentities.length}`);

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
    // Preflight 1: Refuse populated target unless operator explicitly passes --allow-existing
    const preflightCounts: Record<string, number> = {
      User: await prisma.user.count(),
      AuthIdentity: await prisma.authIdentity.count(),
      PasswordResetToken: await prisma.passwordResetToken.count(),
      Student: await prisma.student.count(),
      Preference: await prisma.preference.count(),
      EducatorStudentAccess: await prisma.educatorStudentAccess.count(),
      Activity: await prisma.activity.count(),
      Assignment: await prisma.assignment.count(),
      Session: await prisma.session.count(),
      Attempt: await prisma.attempt.count(),
      Response: await prisma.response.count(),
      RewardTransaction: await prisma.rewardTransaction.count(),
      EducatorNote: await prisma.educatorNote.count(),
      AuditLog: await prisma.auditLog.count(),
      Notification: await prisma.notification.count(),
    };

    const nonEmptyTables = Object.entries(preflightCounts).filter(([, c]) => c > 0);
    if (nonEmptyTables.length > 0 && !allowExisting) {
      throw new Error(
        `Target PostgreSQL database is not empty (${nonEmptyTables.map(([k, v]) => `${k}=${v}`).join(', ')}). Run SQLite migration against a freshly migrated, unseeded PostgreSQL database BEFORE running bootstrap/seed, or pass --allow-existing only if resuming a prior migration with identical IDs.`,
      );
    }

    // Preflight 2: Detect any unique-key / parent-ID conflicts before writing a single row
    if (nonEmptyTables.length > 0) {
      const conflicts = await detectIdentityConflicts(prisma, tables, derivedIdentities);
      if (conflicts.length > 0) {
        throw new Error(
          `Aborting migration due to parent identity conflict(s) between SQLite and PostgreSQL:\n- ${conflicts.join('\n- ')}`,
        );
      }
    }

    // Atomic transaction across all 14 tables + derived AuthIdentity rows
    await prisma.$transaction(
      async (tx) => {
        if (tables.User.length > 0) {
          await tx.user.createMany({
            skipDuplicates: allowExisting,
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

          if (derivedIdentities.length > 0) {
            await tx.authIdentity.createMany({
              skipDuplicates: allowExisting,
              data: derivedIdentities,
            });
          }
        }

        if (tables.PasswordResetToken.length > 0) {
          await tx.passwordResetToken.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.Student.length > 0) {
          await tx.student.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.Preference.length > 0) {
          await tx.preference.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.EducatorStudentAccess.length > 0) {
          await tx.educatorStudentAccess.createMany({
            skipDuplicates: allowExisting,
            data: tables.EducatorStudentAccess.map((r) => ({
              id: String(r.id),
              educatorId: String(r.educatorId),
              studentId: String(r.studentId),
              assignedAt: asDate(r.assignedAt) ?? new Date(),
            })),
          });
        }

        if (tables.Activity.length > 0) {
          await tx.activity.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.Assignment.length > 0) {
          await tx.assignment.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.Session.length > 0) {
          await tx.session.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.Attempt.length > 0) {
          await tx.attempt.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.Response.length > 0) {
          await tx.response.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.RewardTransaction.length > 0) {
          await tx.rewardTransaction.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.EducatorNote.length > 0) {
          await tx.educatorNote.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.AuditLog.length > 0) {
          await tx.auditLog.createMany({
            skipDuplicates: allowExisting,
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

        if (tables.Notification.length > 0) {
          await tx.notification.createMany({
            skipDuplicates: allowExisting,
            data: tables.Notification.map((r) => ({
              id: String(r.id),
              userId: String(r.userId),
              studentId: asStr(r.studentId),
              type: String(r.type),
              title: String(r.title),
              body: String(r.body),
              href: asStr(r.href),
              entityType: asStr(r.entityType),
              entityId: asStr(r.entityId),
              dedupeKey: asStr(r.dedupeKey),
              readAt: asDate(r.readAt),
              createdAt: asDate(r.createdAt) ?? new Date(),
            })),
          });
        }
      },
      { maxWait: 30_000, timeout: 120_000 },
    );

    // Post-migration strict parity verification (source IDs must all exist in PostgreSQL)
    const parityChecks: Array<{ table: string; sourceIds: string[]; targetCount: number }> = [
      {
        table: 'User',
        sourceIds: tables.User.map((r) => String(r.id)),
        targetCount: await prisma.user.count({
          where: { id: { in: tables.User.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'PasswordResetToken',
        sourceIds: tables.PasswordResetToken.map((r) => String(r.id)),
        targetCount: await prisma.passwordResetToken.count({
          where: { id: { in: tables.PasswordResetToken.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Student',
        sourceIds: tables.Student.map((r) => String(r.id)),
        targetCount: await prisma.student.count({
          where: { id: { in: tables.Student.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Preference',
        sourceIds: tables.Preference.map((r) => String(r.id)),
        targetCount: await prisma.preference.count({
          where: { id: { in: tables.Preference.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'EducatorStudentAccess',
        sourceIds: tables.EducatorStudentAccess.map((r) => String(r.id)),
        targetCount: await prisma.educatorStudentAccess.count({
          where: { id: { in: tables.EducatorStudentAccess.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Activity',
        sourceIds: tables.Activity.map((r) => String(r.id)),
        targetCount: await prisma.activity.count({
          where: { id: { in: tables.Activity.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Assignment',
        sourceIds: tables.Assignment.map((r) => String(r.id)),
        targetCount: await prisma.assignment.count({
          where: { id: { in: tables.Assignment.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Session',
        sourceIds: tables.Session.map((r) => String(r.id)),
        targetCount: await prisma.session.count({
          where: { id: { in: tables.Session.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Attempt',
        sourceIds: tables.Attempt.map((r) => String(r.id)),
        targetCount: await prisma.attempt.count({
          where: { id: { in: tables.Attempt.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Response',
        sourceIds: tables.Response.map((r) => String(r.id)),
        targetCount: await prisma.response.count({
          where: { id: { in: tables.Response.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'RewardTransaction',
        sourceIds: tables.RewardTransaction.map((r) => String(r.id)),
        targetCount: await prisma.rewardTransaction.count({
          where: { id: { in: tables.RewardTransaction.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'EducatorNote',
        sourceIds: tables.EducatorNote.map((r) => String(r.id)),
        targetCount: await prisma.educatorNote.count({
          where: { id: { in: tables.EducatorNote.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'AuditLog',
        sourceIds: tables.AuditLog.map((r) => String(r.id)),
        targetCount: await prisma.auditLog.count({
          where: { id: { in: tables.AuditLog.map((r) => String(r.id)) } },
        }),
      },
      {
        table: 'Notification',
        sourceIds: tables.Notification.map((r) => String(r.id)),
        targetCount: await prisma.notification.count({
          where: { id: { in: tables.Notification.map((r) => String(r.id)) } },
        }),
      },
    ];

    const mismatches = parityChecks.filter((c) => c.targetCount !== c.sourceIds.length);
    const targetIdentityCount = await prisma.authIdentity.count();
    if (derivedIdentities.length > 0 && targetIdentityCount < derivedIdentities.length) {
      mismatches.push({
        table: 'AuthIdentity',
        sourceIds: derivedIdentities.map((i) => `${i.provider}:${i.providerAccountId}`),
        targetCount: targetIdentityCount,
      });
    }

    if (mismatches.length > 0) {
      throw new Error(
        `Post-migration parity verification failed:\n${mismatches
          .map(
            (m) =>
              `  - ${m.table}: expected ${m.sourceIds.length} source IDs, found ${m.targetCount}`,
          )
          .join('\n')}`,
      );
    }

    const summary = Object.fromEntries(parityChecks.map((c) => [c.table, c.targetCount]));
    console.log('[migrate] Verified 100% identity & row-count parity in PostgreSQL:', {
      ...summary,
      AuthIdentity: targetIdentityCount,
    });
  } finally {
    sqlite.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[migrate] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
