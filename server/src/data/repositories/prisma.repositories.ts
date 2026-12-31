import { Prisma } from '@prisma/client';
import { prisma } from '../database_adapter/index.js';
import { ensurePredefinedActivitiesSeeded } from '../database_adapter/ensurePredefinedActivities.js';
import {
  DEFAULT_PREFERENCES,
  buildDefaultSensoryConfigFromLegacy,
  deriveSuggestedTier,
  normalizeLearnerAccommodations,
  normalizeSensoryConfig,
  toActivitySummary,
  type Activity,
  type ActivityQuestion,
  type ActivityType,
  type ApprovalStatus,
  type Assignment,
  type AssignmentStatus,
  type AttemptStatus,
  type AuditLog,
  type CreateAssignmentInput,
  type CreateStudentInput,
  type CreateUserInput,
  type DevelopmentalTier,
  type DifficultyLevel,
  type LearnerAccommodations,
  type LearningStage,
  type Preference,
  type ProgressionLevel,
  type SensoryConfig,
  type Student,
  type UpdateStudentInput,
  type UpdateUserInput,
  type User,
  type UserRole,
} from '@shared/models/index.js';
import { ConflictError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { APP_LIMITS } from '@infra/configuration/index.js';
import { fieldEncryption } from '@infra/security/encryption.js';
import type { AdminAuditLogEntry } from '@shared/types/api.types.js';
import type {
  AuditLogQueryOptions,
  CreateActivityInput,
  IActivityRepository,
  IAssignmentRepository,
  IAuditLogRepository,
  IStudentRepository,
  IUserRepository,
  UpdateActivityInput,
} from './index.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const USER_AUTH_IDENTITIES_INCLUDE = {
  authIdentities: {
    select: {
      provider: true,
      email: true,
    },
  },
} as const;

function mapUser(row: {
  id: string;
  username: string;
  email: string;
  fullName: string;
  title?: string | null;
  titlePlacement?: string | null;
  avatarUrl?: string | null;
  dateOfBirth?: string | null;
  homeAddress?: string | null;
  nationality?: string | null;
  qualifications?: string | null;
  gender?: string | null;
  officePhone?: string | null;
  personalPhone?: string | null;
  roomNumber?: string | null;
  role: string;
  approvalStatus: string;
  passwordHash?: string | null;
  googleSub?: string | null;
  appleSub?: string | null;
  emailNotificationsEnabled?: boolean;
  emailSessionCompleted?: boolean;
  emailRewardUnlocked?: boolean;
  emailObservationAdded?: boolean;
  emailAssignmentUpdated?: boolean;
  emailWeeklyReportReady?: boolean;
  authIdentities?: Array<{ provider: string; email: string | null }>;
  termsAcceptedVersion: string | null;
  privacyAcceptedVersion: string | null;
  legalAcceptedAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): User {
  const googleIdentity = row.authIdentities?.find((i) => i.provider === 'google');
  const appleIdentity = row.authIdentities?.find((i) => i.provider === 'apple');
  const googleConnected = Boolean(row.googleSub || googleIdentity);
  const appleConnected = Boolean(row.appleSub || appleIdentity);

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.fullName,
    title: row.title ?? null,
    titlePlacement: (row.titlePlacement as User['titlePlacement']) ?? null,
    avatarUrl: row.avatarUrl ?? null,
    dateOfBirth: row.dateOfBirth ?? null,
    homeAddress: row.homeAddress ?? null,
    nationality: row.nationality ?? null,
    qualifications: row.qualifications ?? null,
    gender: row.gender ?? null,
    officePhone: row.officePhone ?? null,
    personalPhone: row.personalPhone ?? null,
    roomNumber: row.roomNumber ?? null,
    role: row.role as UserRole,
    approvalStatus: row.approvalStatus as ApprovalStatus,
    hasPassword: Boolean(row.passwordHash),
    googleConnected,
    appleConnected,
    googleEmail: googleConnected ? (googleIdentity?.email ?? row.email) : null,
    appleEmail: appleConnected ? (appleIdentity?.email ?? row.email) : null,
    emailNotifications: {
      enabled: row.emailNotificationsEnabled ?? true,
      sessionCompleted: row.emailSessionCompleted ?? true,
      rewardUnlocked: row.emailRewardUnlocked ?? true,
      observationAdded: row.emailObservationAdded ?? true,
      assignmentUpdated: row.emailAssignmentUpdated ?? true,
      weeklyReportReady: row.emailWeeklyReportReady ?? true,
    },
    termsAcceptedVersion: row.termsAcceptedVersion,
    privacyAcceptedVersion: row.privacyAcceptedVersion,
    legalAcceptedAt: row.legalAcceptedAt ? row.legalAcceptedAt.toISOString() : null,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parsePreferenceSensoryConfig(
  row: {
    audioEnabled: boolean;
    animationEnabled: boolean;
    celebrationSoundEnabled: boolean;
    visualHighContrast: boolean;
    sensoryConfigJson?: string | null;
  } | null,
): SensoryConfig {
  const legacy = row
    ? {
        audioEnabled: row.audioEnabled,
        animationEnabled: row.animationEnabled,
        celebrationSoundEnabled: row.celebrationSoundEnabled,
        visualHighContrast: row.visualHighContrast,
      }
    : undefined;
  if (!row?.sensoryConfigJson) {
    return buildDefaultSensoryConfigFromLegacy(legacy);
  }
  try {
    return normalizeSensoryConfig(JSON.parse(row.sensoryConfigJson), legacy);
  } catch {
    return buildDefaultSensoryConfigFromLegacy(legacy);
  }
}

function parseLearnerAccommodations(
  json: string | null | undefined,
  audioCuesRequired: boolean,
): LearnerAccommodations {
  if (!json) {
    return normalizeLearnerAccommodations(undefined, audioCuesRequired);
  }
  try {
    return normalizeLearnerAccommodations(
      JSON.parse(json) as Partial<LearnerAccommodations>,
      audioCuesRequired,
    );
  } catch {
    return normalizeLearnerAccommodations(undefined, audioCuesRequired);
  }
}

function mapStudent(row: {
  id: string;
  displayName: string;
  ageGroup: string | null;
  developmentalTier?: string;
  tierOverridden?: boolean;
  schoolLevel?: string | null;
  audioCuesRequired?: boolean;
  accommodationsJson?: string | null;
  classroomGroup?: string | null;
  avatarEmoji?: string | null;
  avatarColor: string;
  qrLoginTokenHash?: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  preferences: {
    audioEnabled: boolean;
    animationEnabled: boolean;
    difficulty: string;
    rewardsEnabled: boolean;
    celebrationSoundEnabled: boolean;
    visualHighContrast: boolean;
    sensoryConfigJson?: string | null;
    sensoryLocked?: boolean;
    sensoryLockedById?: string | null;
    sensoryLockedAt?: Date | null;
  } | null;
  educatorAccess: Array<{ educatorId: string }>;
}): Student {
  const tier =
    (row.developmentalTier as DevelopmentalTier | undefined) ?? deriveSuggestedTier(row.ageGroup);
  const audioCuesRequired = row.audioCuesRequired ?? false;
  return {
    id: row.id,
    displayName: row.displayName,
    ageGroup: row.ageGroup ?? undefined,
    developmentalTier: tier,
    tierOverridden: row.tierOverridden ?? false,
    schoolLevel: row.schoolLevel ?? undefined,
    audioCuesRequired,
    accommodations: parseLearnerAccommodations(row.accommodationsJson, audioCuesRequired),
    classroomGroup: row.classroomGroup ?? undefined,
    avatarEmoji: row.avatarEmoji ?? undefined,
    avatarColor: row.avatarColor,
    hasActiveQr: Boolean(row.qrLoginTokenHash),
    notes: fieldEncryption.decryptNullable(row.notes) ?? undefined,
    isActive: row.isActive,
    preferences: row.preferences
      ? {
          audioEnabled: row.preferences.audioEnabled,
          animationEnabled: row.preferences.animationEnabled,
          difficulty: row.preferences.difficulty as DifficultyLevel,
          rewardsEnabled: row.preferences.rewardsEnabled,
          celebrationSoundEnabled: row.preferences.celebrationSoundEnabled,
          visualHighContrast: row.preferences.visualHighContrast,
          sensoryConfig: parsePreferenceSensoryConfig(row.preferences),
          sensoryLocked: row.preferences.sensoryLocked ?? false,
          sensoryLockedById: row.preferences.sensoryLockedById ?? null,
          sensoryLockedAt: row.preferences.sensoryLockedAt
            ? row.preferences.sensoryLockedAt.toISOString()
            : null,
        }
      : {
          ...DEFAULT_PREFERENCES,
          sensoryConfig: buildDefaultSensoryConfigFromLegacy(DEFAULT_PREFERENCES),
          sensoryLocked: false,
          sensoryLockedById: null,
          sensoryLockedAt: null,
        },
    assignedEducators: row.educatorAccess.map((e) => e.educatorId),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function handleUniqueConflict(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    throw new ConflictError('An account with this email or username already exists.');
  }
  throw err;
}

export class PrismaUserRepository implements IUserRepository {
  async findById(id: string): Promise<User | null> {
    const row = await prisma.user.findUnique({
      where: { id },
      include: USER_AUTH_IDENTITIES_INCLUDE,
    });
    return row ? mapUser(row) : null;
  }

  private async findRowByNormalizedEmail(email: string) {
    const norm = normalizeEmail(email);
    const exact = await prisma.user.findUnique({
      where: { email: norm },
      include: USER_AUTH_IDENTITIES_INCLUDE,
    });
    if (exact) return exact;

    // Exact case-insensitive literal equality (avoids LIKE/ILIKE wildcard collisions on `_` or `%`)
    const matchedIds = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE LOWER("email") = ${norm} LIMIT 2
    `;
    if (matchedIds.length > 1) {
      throw new ConflictError(
        'Multiple accounts match this email. Please contact your centre administrator.',
        'ACCOUNT_COLLISION',
      );
    }
    if (matchedIds.length === 0) return null;
    return prisma.user.findUnique({
      where: { id: matchedIds[0].id },
      include: USER_AUTH_IDENTITIES_INCLUDE,
    });
  }

  async findByUsernameWithPassword(
    identifier: string,
  ): Promise<(User & { passwordHash: string | null }) | null> {
    const trimmed = identifier.trim();
    if (!trimmed) return null;

    if (trimmed.includes('@')) {
      const [emailMatch, legacyUsernameMatch] = await Promise.all([
        this.findRowByNormalizedEmail(trimmed),
        prisma.user.findUnique({
          where: { username: trimmed },
          include: USER_AUTH_IDENTITIES_INCLUDE,
        }),
      ]);

      if (emailMatch && legacyUsernameMatch && emailMatch.id !== legacyUsernameMatch.id) {
        throw new ConflictError(
          'This identifier matches multiple accounts. Please contact your centre administrator.',
          'ACCOUNT_COLLISION',
        );
      }

      const row = emailMatch ?? legacyUsernameMatch;
      return row ? { ...mapUser(row), passwordHash: row.passwordHash } : null;
    }

    const row = await prisma.user.findUnique({
      where: { username: trimmed },
      include: USER_AUTH_IDENTITIES_INCLUDE,
    });
    return row ? { ...mapUser(row), passwordHash: row.passwordHash } : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.findRowByNormalizedEmail(email);
    return row ? mapUser(row) : null;
  }

  async findByGoogleSub(googleSub: string): Promise<User | null> {
    const identity = await prisma.authIdentity.findUnique({
      where: { provider_providerAccountId: { provider: 'google', providerAccountId: googleSub } },
      include: { user: { include: USER_AUTH_IDENTITIES_INCLUDE } },
    });
    if (identity?.user) return mapUser(identity.user);
    const row = await prisma.user.findUnique({
      where: { googleSub },
      include: USER_AUTH_IDENTITIES_INCLUDE,
    });
    return row ? mapUser(row) : null;
  }

  async findByAppleSub(appleSub: string): Promise<User | null> {
    const identity = await prisma.authIdentity.findUnique({
      where: { provider_providerAccountId: { provider: 'apple', providerAccountId: appleSub } },
      include: { user: { include: USER_AUTH_IDENTITIES_INCLUDE } },
    });
    if (identity?.user) return mapUser(identity.user);
    const row = await prisma.user.findUnique({
      where: { appleSub },
      include: USER_AUTH_IDENTITIES_INCLUDE,
    });
    return row ? mapUser(row) : null;
  }

  async listEducators(): Promise<User[]> {
    const rows = await prisma.user.findMany({
      where: { role: 'EDUCATOR' },
      include: USER_AUTH_IDENTITIES_INCLUDE,
      orderBy: [{ approvalStatus: 'desc' }, { fullName: 'asc' }],
    });
    return rows.map(mapUser);
  }

  async create(input: CreateUserInput & { passwordHash: string }): Promise<User> {
    try {
      const email = normalizeEmail(input.email);
      const row = await prisma.user.create({
        data: {
          username: (input.username ?? email).trim(),
          email,
          fullName: input.fullName.trim(),
          passwordHash: input.passwordHash,
          role: input.role,
          approvalStatus: 'APPROVED',
          isActive: true,
        },
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async createPendingEducator(input: {
    username: string;
    email: string;
    fullName: string;
    passwordHash?: string;
    googleSub?: string;
    appleSub?: string;
    emailVerified?: boolean;
    isPrivateEmail?: boolean;
    termsAcceptedVersion?: string;
    privacyAcceptedVersion?: string;
    legalAcceptedAt?: Date;
  }): Promise<User> {
    try {
      const normalizedEmail = normalizeEmail(input.email);
      const identities: Array<{
        provider: string;
        providerAccountId: string;
        email: string;
        emailVerified: boolean;
        isPrivateEmail: boolean;
        displayName: string;
      }> = [];
      if (input.googleSub) {
        identities.push({
          provider: 'google',
          providerAccountId: input.googleSub,
          email: normalizedEmail,
          emailVerified: input.emailVerified ?? true,
          isPrivateEmail: false,
          displayName: input.fullName.trim(),
        });
      }
      if (input.appleSub) {
        identities.push({
          provider: 'apple',
          providerAccountId: input.appleSub,
          email: normalizedEmail,
          emailVerified: input.emailVerified ?? true,
          isPrivateEmail:
            input.isPrivateEmail ?? normalizedEmail.endsWith('@privaterelay.appleid.com'),
          displayName: input.fullName.trim(),
        });
      }

      const row = await prisma.user.create({
        data: {
          username: input.username.trim(),
          email: normalizedEmail,
          fullName: input.fullName.trim(),
          passwordHash: input.passwordHash ?? null,
          googleSub: input.googleSub ?? null,
          appleSub: input.appleSub ?? null,
          termsAcceptedVersion: input.termsAcceptedVersion ?? null,
          privacyAcceptedVersion: input.privacyAcceptedVersion ?? null,
          legalAcceptedAt: input.legalAcceptedAt ?? null,
          role: 'EDUCATOR',
          approvalStatus: 'PENDING',
          isActive: false,
          ...(identities.length > 0 ? { authIdentities: { create: identities } } : {}),
        },
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async update(id: string, input: UpdateUserInput & { passwordHash?: string }): Promise<User> {
    try {
      const row = await prisma.user.update({
        where: { id },
        include: USER_AUTH_IDENTITIES_INCLUDE,
        data: {
          email: input.email ? normalizeEmail(input.email) : undefined,
          fullName: input.fullName?.trim(),
          title: input.title,
          titlePlacement: input.titlePlacement,
          avatarUrl: input.avatarUrl,
          dateOfBirth: input.dateOfBirth,
          homeAddress: input.homeAddress,
          nationality: input.nationality,
          qualifications: input.qualifications,
          gender: input.gender,
          officePhone: input.officePhone,
          personalPhone: input.personalPhone,
          roomNumber: input.roomNumber,
          emailNotificationsEnabled: input.emailNotifications?.enabled,
          emailSessionCompleted: input.emailNotifications?.sessionCompleted,
          emailRewardUnlocked: input.emailNotifications?.rewardUnlocked,
          emailObservationAdded: input.emailNotifications?.observationAdded,
          emailAssignmentUpdated: input.emailNotifications?.assignmentUpdated,
          emailWeeklyReportReady: input.emailNotifications?.weeklyReportReady,
          isActive: input.isActive,
          approvalStatus: input.approvalStatus,
          passwordHash: input.passwordHash,
        },
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async linkProviderSub(
    id: string,
    provider: 'google' | 'apple',
    sub: string,
    meta?: {
      email?: string;
      emailVerified?: boolean;
      isPrivateEmail?: boolean;
      displayName?: string;
    },
  ): Promise<User> {
    try {
      const row = await prisma.$transaction(async (tx) => {
        const existingIdentity = await tx.authIdentity.findUnique({
          where: { provider_providerAccountId: { provider, providerAccountId: sub } },
        });
        if (existingIdentity && existingIdentity.userId !== id) {
          throw new ConflictError('This external account is already linked to another user.');
        }

        const updatedUser = await tx.user.update({
          where: { id },
          data: provider === 'google' ? { googleSub: sub } : { appleSub: sub },
        });

        await tx.authIdentity.upsert({
          where: { provider_providerAccountId: { provider, providerAccountId: sub } },
          update: {
            email: meta?.email ?? updatedUser.email,
            emailVerified: meta?.emailVerified ?? true,
            isPrivateEmail:
              meta?.isPrivateEmail ??
              updatedUser.email.toLowerCase().endsWith('@privaterelay.appleid.com'),
            displayName: meta?.displayName ?? updatedUser.fullName,
          },
          create: {
            userId: id,
            provider,
            providerAccountId: sub,
            email: meta?.email ?? updatedUser.email,
            emailVerified: meta?.emailVerified ?? true,
            isPrivateEmail:
              meta?.isPrivateEmail ??
              updatedUser.email.toLowerCase().endsWith('@privaterelay.appleid.com'),
            displayName: meta?.displayName ?? updatedUser.fullName,
          },
        });

        const reloaded = await tx.user.findUniqueOrThrow({
          where: { id },
          include: USER_AUTH_IDENTITIES_INCLUDE,
        });

        return reloaded;
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async createPasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });
  }

  async issueStaffQrToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.refreshToken.updateMany({
        where: {
          userId,
          familyId: 'staff_qr_pass',
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      await tx.refreshToken.create({
        data: {
          userId,
          tokenHash,
          familyId: 'staff_qr_pass',
          expiresAt,
        },
      });
    });
  }

  async findUserByStaffQrTokenHash(tokenHash: string): Promise<User | null> {
    const now = new Date();
    const record = await prisma.refreshToken.findFirst({
      where: {
        tokenHash,
        familyId: 'staff_qr_pass',
        revokedAt: null,
        expiresAt: { gt: now },
      },
      select: { userId: true },
    });
    if (!record) return null;
    return this.findById(record.userId);
  }

  async consumePasswordResetTokenAndUpdatePassword(
    tokenHash: string,
    passwordHash: string,
  ): Promise<string | null> {
    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          tokenHash,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count !== 1) {
        return null;
      }

      const tokenRow = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        select: { userId: true },
      });
      if (!tokenRow) {
        throw new Error('Claimed token record could not be loaded');
      }

      await tx.user.update({
        where: { id: tokenRow.userId },
        data: { passwordHash },
      });

      return tokenRow.userId;
    });
  }

  async deletePermanently(id: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.studentTierAudit.deleteMany({ where: { changedById: id } });
      await tx.sensoryProfileAudit.deleteMany({ where: { actorId: id } });
      await tx.educatorNote.deleteMany({ where: { educatorId: id } });
      await tx.classroomCommand.deleteMany({ where: { issuerId: id } });
      await tx.visualSchedule.deleteMany({ where: { createdById: id } });
      await tx.lessonAsset.deleteMany({ where: { uploadedById: id } });
      await tx.iepGoal.deleteMany({ where: { createdById: id } });
      await tx.session.deleteMany({ where: { educatorId: id } });
      await tx.assignment.deleteMany({ where: { assignedByEducatorId: id } });
      await tx.auditLog.deleteMany({ where: { userId: id } });
      await tx.preference.updateMany({
        where: { sensoryLockedById: id },
        data: { sensoryLockedById: null },
      });
      await tx.user.delete({ where: { id } });
    });
  }
}

export class PrismaStudentRepository implements IStudentRepository {
  async findById(id: string): Promise<Student | null> {
    const row = await prisma.student.findUnique({
      where: { id },
      include: { preferences: true, educatorAccess: true },
    });
    return row ? mapStudent(row) : null;
  }

  async listByEducator(educatorId: string): Promise<Student[]> {
    const rows = await prisma.student.findMany({
      where: { educatorAccess: { some: { educatorId } } },
      include: { preferences: true, educatorAccess: true },
      orderBy: { displayName: 'asc' },
    });
    return rows.map(mapStudent);
  }

  async listAll(): Promise<Student[]> {
    const rows = await prisma.student.findMany({
      include: { preferences: true, educatorAccess: true },
      orderBy: { displayName: 'asc' },
    });
    return rows.map(mapStudent);
  }

  async create(input: CreateStudentInput, assignedEducatorId?: string): Promise<Student> {
    const baseLegacy = {
      audioEnabled: input.preferences?.audioEnabled ?? DEFAULT_PREFERENCES.audioEnabled,
      animationEnabled: input.preferences?.animationEnabled ?? DEFAULT_PREFERENCES.animationEnabled,
      difficulty: input.preferences?.difficulty ?? DEFAULT_PREFERENCES.difficulty,
      rewardsEnabled: input.preferences?.rewardsEnabled ?? DEFAULT_PREFERENCES.rewardsEnabled,
      celebrationSoundEnabled:
        input.preferences?.celebrationSoundEnabled ?? DEFAULT_PREFERENCES.celebrationSoundEnabled,
      visualHighContrast:
        input.preferences?.visualHighContrast ?? DEFAULT_PREFERENCES.visualHighContrast,
    };
    const sensoryConfig = input.preferences?.sensoryConfig
      ? normalizeSensoryConfig(input.preferences.sensoryConfig, baseLegacy)
      : buildDefaultSensoryConfigFromLegacy(baseLegacy);
    // Synchronize legacy flags from supplied sensoryConfig (#42)
    const mergedLegacy = input.preferences?.sensoryConfig
      ? {
          ...baseLegacy,
          audioEnabled: sensoryConfig.audio.narrationVol > 0,
          animationEnabled: !sensoryConfig.visual.reduceMotion,
          celebrationSoundEnabled:
            sensoryConfig.audio.toneProfile !== 'mute' && sensoryConfig.audio.sfxVol > 0,
          visualHighContrast: sensoryConfig.visual.theme === 'high_contrast',
        }
      : baseLegacy;
    const derivedTier = deriveSuggestedTier(input.ageGroup);
    const developmentalTier = input.developmentalTier ?? derivedTier;
    const audioCuesRequired = Boolean(input.audioCuesRequired);
    const accommodations = normalizeLearnerAccommodations(input.accommodations, audioCuesRequired);
    const enforcedNarrationVol =
      audioCuesRequired && sensoryConfig.audio.narrationVol === 0
        ? 80
        : sensoryConfig.audio.narrationVol;
    const effectiveSensoryConfig: SensoryConfig = {
      ...sensoryConfig,
      audio: {
        ...sensoryConfig.audio,
        narrationVol: enforcedNarrationVol,
      },
    };
    const effectiveLegacy = audioCuesRequired
      ? { ...mergedLegacy, audioEnabled: true }
      : mergedLegacy;

    const row = await prisma.student.create({
      data: {
        displayName: input.displayName,
        ageGroup: input.ageGroup,
        developmentalTier,
        tierOverridden: Boolean(input.developmentalTier && input.developmentalTier !== derivedTier),
        schoolLevel: input.schoolLevel,
        audioCuesRequired,
        accommodationsJson: JSON.stringify(accommodations),
        classroomGroup: input.classroomGroup,
        avatarEmoji: input.avatarEmoji,
        avatarColor: input.avatarColor ?? '#2563EB',
        notes: fieldEncryption.encryptNullable(input.notes),
        preferences: {
          create: {
            ...effectiveLegacy,
            sensoryConfigJson: JSON.stringify(effectiveSensoryConfig),
            sensorySchemaVersion: 1,
            sensoryLocked: input.preferences?.sensoryLocked ?? false,
          },
        },
        educatorAccess: assignedEducatorId
          ? { create: { educatorId: assignedEducatorId } }
          : undefined,
      },
      include: { preferences: true, educatorAccess: true },
    });
    return mapStudent(row);
  }

  async update(
    id: string,
    input: UpdateStudentInput,
    tierAudit?: { actorId: string; previousTier: DevelopmentalTier | null; reason?: string },
  ): Promise<Student> {
    const row = await prisma.$transaction(async (tx) => {
      const existing = await tx.student.findUnique({
        where: { id },
        include: { preferences: true },
      });
      if (!existing) {
        throw new NotFoundError('Student not found');
      }
      const tierChanged = Boolean(
        input.developmentalTier && input.developmentalTier !== existing.developmentalTier,
      );
      const nextAudioCuesRequired =
        input.audioCuesRequired !== undefined
          ? input.audioCuesRequired
          : (existing.audioCuesRequired ?? false);
      const prevAccommodations = parseLearnerAccommodations(
        existing.accommodationsJson,
        nextAudioCuesRequired,
      );
      const nextAccommodations = input.accommodations
        ? normalizeLearnerAccommodations(
            { ...prevAccommodations, ...input.accommodations },
            nextAudioCuesRequired,
          )
        : nextAudioCuesRequired !== (existing.audioCuesRequired ?? false)
          ? normalizeLearnerAccommodations(prevAccommodations, nextAudioCuesRequired)
          : undefined;

      const updated = await tx.student.update({
        where: { id },
        data: {
          displayName: input.displayName,
          ageGroup: input.ageGroup,
          developmentalTier: input.developmentalTier,
          ...(tierChanged ? { tierOverridden: true } : {}),
          schoolLevel: input.schoolLevel === null ? null : (input.schoolLevel ?? undefined),
          audioCuesRequired:
            input.audioCuesRequired !== undefined ? input.audioCuesRequired : undefined,
          ...(nextAccommodations ? { accommodationsJson: JSON.stringify(nextAccommodations) } : {}),
          classroomGroup: input.classroomGroup === null ? null : input.classroomGroup,
          avatarEmoji: input.avatarEmoji === null ? null : input.avatarEmoji,
          avatarColor: input.avatarColor,
          notes:
            input.notes !== undefined ? fieldEncryption.encryptNullable(input.notes) : undefined,
          isActive: input.isActive,
        },
        include: { preferences: true, educatorAccess: true },
      });

      if (nextAudioCuesRequired && existing.preferences) {
        const currentSensory = parsePreferenceSensoryConfig(existing.preferences);
        if (!existing.preferences.audioEnabled || currentSensory.audio.narrationVol === 0) {
          const fixedSensory: SensoryConfig = {
            ...currentSensory,
            audio: {
              ...currentSensory.audio,
              narrationVol:
                currentSensory.audio.narrationVol === 0 ? 80 : currentSensory.audio.narrationVol,
            },
          };
          await tx.preference.update({
            where: { studentId: id },
            data: {
              audioEnabled: true,
              sensoryConfigJson: JSON.stringify(fixedSensory),
            },
          });
          updated.preferences = {
            ...existing.preferences,
            audioEnabled: true,
            sensoryConfigJson: JSON.stringify(fixedSensory),
          };
        }
      }

      if (tierChanged && input.developmentalTier && tierAudit) {
        await tx.studentTierAudit.create({
          data: {
            studentId: id,
            previousTier: tierAudit.previousTier,
            newTier: input.developmentalTier,
            changedById: tierAudit.actorId,
            reason: tierAudit.reason ?? null,
          },
        });
      }
      return updated;
    });
    return mapStudent(row);
  }

  async updatePreferences(
    studentId: string,
    prefs: Partial<Preference>,
    sensoryAudit?: {
      actorId: string;
      action?: 'UPDATE_SENSORY' | 'LOCK_SENSORY' | 'UNLOCK_SENSORY' | 'EDUCATOR_OVERRIDE';
      reason?: string;
    },
  ): Promise<Preference> {
    const row = await prisma.$transaction(async (tx) => {
      // Lock the parent Student row to serialize concurrent preference read-modify-writes (#43)
      await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${studentId} FOR UPDATE`;
      const existing = await tx.preference.findUnique({ where: { studentId } });
      const previousSensory = parsePreferenceSensoryConfig(existing);

      const legacyUpdate: Record<string, unknown> = {};
      if (prefs.audioEnabled !== undefined) legacyUpdate.audioEnabled = prefs.audioEnabled;
      if (prefs.animationEnabled !== undefined)
        legacyUpdate.animationEnabled = prefs.animationEnabled;
      if (prefs.difficulty !== undefined) legacyUpdate.difficulty = prefs.difficulty;
      if (prefs.rewardsEnabled !== undefined) legacyUpdate.rewardsEnabled = prefs.rewardsEnabled;
      if (prefs.celebrationSoundEnabled !== undefined) {
        legacyUpdate.celebrationSoundEnabled = prefs.celebrationSoundEnabled;
      }
      if (prefs.visualHighContrast !== undefined) {
        legacyUpdate.visualHighContrast = prefs.visualHighContrast;
      }

      let nextSensoryConfig: SensoryConfig;
      if (prefs.sensoryConfig) {
        nextSensoryConfig = normalizeSensoryConfig(prefs.sensoryConfig);
        legacyUpdate.audioEnabled = nextSensoryConfig.audio.narrationVol > 0;
        legacyUpdate.animationEnabled = !nextSensoryConfig.visual.reduceMotion;
        legacyUpdate.celebrationSoundEnabled =
          nextSensoryConfig.audio.toneProfile !== 'mute' && nextSensoryConfig.audio.sfxVol > 0;
        legacyUpdate.visualHighContrast = nextSensoryConfig.visual.theme === 'high_contrast';
      } else if (existing?.sensoryConfigJson) {
        nextSensoryConfig = normalizeSensoryConfig({
          ...previousSensory,
          audio: {
            ...previousSensory.audio,
            ...(prefs.audioEnabled !== undefined
              ? {
                  narrationVol: prefs.audioEnabled
                    ? Math.max(previousSensory.audio.narrationVol, 80)
                    : 0,
                }
              : {}),
            ...(prefs.celebrationSoundEnabled !== undefined
              ? {
                  toneProfile: prefs.celebrationSoundEnabled ? 'gentle_chime' : 'mute',
                  sfxVol: prefs.celebrationSoundEnabled
                    ? Math.max(previousSensory.audio.sfxVol, 40)
                    : 0,
                }
              : {}),
          },
          visual: {
            ...previousSensory.visual,
            ...(prefs.animationEnabled !== undefined
              ? { reduceMotion: !prefs.animationEnabled }
              : {}),
            ...(prefs.visualHighContrast !== undefined
              ? { theme: prefs.visualHighContrast ? 'high_contrast' : 'soft_cream' }
              : {}),
          },
        });
      } else {
        nextSensoryConfig = buildDefaultSensoryConfigFromLegacy({
          audioEnabled:
            (legacyUpdate.audioEnabled as boolean | undefined) ?? existing?.audioEnabled,
          animationEnabled:
            (legacyUpdate.animationEnabled as boolean | undefined) ?? existing?.animationEnabled,
          celebrationSoundEnabled:
            (legacyUpdate.celebrationSoundEnabled as boolean | undefined) ??
            existing?.celebrationSoundEnabled,
          visualHighContrast:
            (legacyUpdate.visualHighContrast as boolean | undefined) ??
            existing?.visualHighContrast,
        });
      }

      const lockUpdate: Record<string, unknown> = {};
      if (prefs.sensoryLocked !== undefined) {
        lockUpdate.sensoryLocked = prefs.sensoryLocked;
        lockUpdate.sensoryLockedById = prefs.sensoryLocked
          ? (prefs.sensoryLockedById ?? null)
          : null;
        lockUpdate.sensoryLockedAt = prefs.sensoryLocked ? new Date() : null;
      }

      const saved = await tx.preference.upsert({
        where: { studentId },
        update: {
          ...legacyUpdate,
          ...lockUpdate,
          sensoryConfigJson: JSON.stringify(nextSensoryConfig),
          sensorySchemaVersion: 1,
        },
        create: {
          studentId,
          ...DEFAULT_PREFERENCES,
          ...legacyUpdate,
          ...lockUpdate,
          sensoryConfigJson: JSON.stringify(nextSensoryConfig),
          sensorySchemaVersion: 1,
        },
      });

      const sensorySnapshotChanged =
        JSON.stringify(previousSensory) !== JSON.stringify(nextSensoryConfig);
      const lockChanged =
        prefs.sensoryLocked !== undefined &&
        prefs.sensoryLocked !== Boolean(existing?.sensoryLocked);

      if (sensoryAudit && (sensorySnapshotChanged || lockChanged)) {
        const action =
          sensoryAudit.action ??
          (prefs.sensoryLocked === true
            ? 'LOCK_SENSORY'
            : prefs.sensoryLocked === false
              ? 'UNLOCK_SENSORY'
              : 'UPDATE_SENSORY');
        await tx.sensoryProfileAudit.create({
          data: {
            studentId,
            actorId: sensoryAudit.actorId,
            action,
            previousSnapshotJson: JSON.stringify(previousSensory),
            nextSnapshotJson: JSON.stringify(nextSensoryConfig),
            locked: saved.sensoryLocked,
            reason: sensoryAudit.reason ?? null,
          },
        });
      }

      return saved;
    });

    return {
      audioEnabled: row.audioEnabled,
      animationEnabled: row.animationEnabled,
      difficulty: row.difficulty as DifficultyLevel,
      rewardsEnabled: row.rewardsEnabled,
      celebrationSoundEnabled: row.celebrationSoundEnabled,
      visualHighContrast: row.visualHighContrast,
      sensoryConfig: parsePreferenceSensoryConfig(row),
      sensoryLocked: row.sensoryLocked,
      sensoryLockedById: row.sensoryLockedById,
      sensoryLockedAt: row.sensoryLockedAt ? row.sensoryLockedAt.toISOString() : null,
    };
  }

  async assignEducator(studentId: string, educatorId: string): Promise<void> {
    await prisma.educatorStudentAccess.upsert({
      where: { educatorId_studentId: { educatorId, studentId } },
      update: {},
      create: { educatorId, studentId },
    });
  }

  async unassignEducator(studentId: string, educatorId: string): Promise<void> {
    await prisma.educatorStudentAccess.deleteMany({
      where: { educatorId, studentId },
    });
  }

  async isEducatorAssigned(educatorId: string, studentId: string): Promise<boolean> {
    const count = await prisma.educatorStudentAccess.count({
      where: { educatorId, studentId },
    });
    return count > 0;
  }

  async deletePermanently(id: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.deleteMany({ where: { resource: `STUDENT:${id}` } });
      await tx.student.delete({ where: { id } });
    });
  }
}

export class PrismaAuditLogRepository implements IAuditLogRepository {
  async record(entry: Omit<AuditLog, 'id' | 'createdAt'>): Promise<AuditLog> {
    const row = await prisma.auditLog.create({
      data: {
        userId: entry.userId,
        action: entry.action,
        resource: entry.resource,
        details: entry.details,
      },
    });
    return {
      id: row.id,
      userId: row.userId ?? undefined,
      action: row.action,
      resource: row.resource,
      details: row.details ?? undefined,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listRecent(
    options: AuditLogQueryOptions = {},
  ): Promise<{ logs: AdminAuditLogEntry[]; total: number }> {
    const limit = Math.min(
      Math.max(1, options.limit ?? APP_LIMITS.DEFAULT_AUDIT_LOG_LIMIT),
      APP_LIMITS.MAX_AUDIT_LOG_LIMIT,
    );
    const trimmedAction = options.action?.trim();
    const trimmedQuery = options.query?.trim();

    const where: Prisma.AuditLogWhereInput = {
      ...(trimmedAction ? { action: trimmedAction } : {}),
      ...(trimmedQuery
        ? {
            OR: [
              { action: { contains: trimmedQuery, mode: 'insensitive' } },
              { resource: { contains: trimmedQuery, mode: 'insensitive' } },
              { details: { contains: trimmedQuery, mode: 'insensitive' } },
              { user: { fullName: { contains: trimmedQuery, mode: 'insensitive' } } },
              { user: { email: { contains: trimmedQuery, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: {
          user: {
            select: {
              fullName: true,
              email: true,
            },
          },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      logs: rows.map((row) => ({
        id: row.id,
        userId: row.userId ?? undefined,
        actorName: row.user?.fullName ?? undefined,
        actorEmail: row.user?.email ?? undefined,
        action: row.action,
        resource: row.resource,
        details: row.details ?? undefined,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
    };
  }
}

function safeParseStringArray(json: string | null | undefined): string[] | undefined {
  if (!json) return undefined;
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : undefined;
  } catch {
    return undefined;
  }
}

function safeParseProgressionData(json: string | null | undefined): {
  progressionLevels?: ProgressionLevel[];
  questionsByProgression?: Partial<Record<ProgressionLevel, ActivityQuestion[]>>;
} {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json) as {
      progressionLevels?: ProgressionLevel[];
      questionsByProgression?: Partial<Record<ProgressionLevel, ActivityQuestion[]>>;
    };
    return {
      progressionLevels: parsed.progressionLevels,
      questionsByProgression: parsed.questionsByProgression,
    };
  } catch {
    return {};
  }
}

function mapActivity(row: {
  id: string;
  code: string;
  title: string;
  description: string;
  type: string;
  supportedDifficulties: string;
  estimatedMinutes: number;
  questionsJson: string;
  recommendedTier?: string | null;
  learningStage?: string | null;
  ageRange?: string | null;
  subject?: string | null;
  skillCategory?: string | null;
  learningObjectivesJson?: string | null;
  coverImageUrl?: string | null;
  progressionJson?: string | null;
  isActive: boolean;
}): Activity {
  const prog = safeParseProgressionData(row.progressionJson);
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    type: row.type as ActivityType,
    supportedDifficulties: JSON.parse(row.supportedDifficulties) as DifficultyLevel[],
    estimatedMinutes: row.estimatedMinutes,
    questionsByDifficulty: JSON.parse(row.questionsJson) as Record<
      DifficultyLevel,
      ActivityQuestion[]
    >,
    recommendedTier: (row.recommendedTier as DevelopmentalTier | null) ?? undefined,
    learningStage: (row.learningStage as LearningStage | null) ?? undefined,
    ageRange: row.ageRange ?? undefined,
    subject: row.subject ?? undefined,
    skillCategory: row.skillCategory ?? undefined,
    learningObjectives: safeParseStringArray(row.learningObjectivesJson),
    coverImageUrl: row.coverImageUrl ?? undefined,
    progressionLevels: prog.progressionLevels,
    questionsByProgression: prog.questionsByProgression,
    isActive: row.isActive,
  };
}

function mapAssignment(row: {
  id: string;
  studentId: string;
  activityId: string;
  assignedByEducatorId: string;
  difficulty: string;
  progressionLevel?: string | null;
  showTutorial: boolean;
  status: string;
  queueOrder: number;
  assignedAt: Date;
  completedAt: Date | null;
}): Assignment {
  return {
    id: row.id,
    studentId: row.studentId,
    activityId: row.activityId,
    assignedByEducatorId: row.assignedByEducatorId,
    difficulty: row.difficulty as DifficultyLevel,
    progressionLevel: (row.progressionLevel as ProgressionLevel | null) ?? undefined,
    showTutorial: row.showTutorial,
    status: row.status as AssignmentStatus,
    queueOrder: row.queueOrder,
    assignedAt: row.assignedAt.toISOString(),
    completedAt: row.completedAt?.toISOString(),
  };
}

const DEFAULT_ACTIVITY_CATALOG_CACHE_TTL_MS = 60_000;

let sharedActiveActivitiesCache: {
  expiresAt: number;
  generation: number;
  activities: Activity[];
} | null = null;
let sharedInflightActiveLoad: { generation: number; promise: Promise<Activity[]> } | null = null;
let sharedActivityCacheGeneration = 0;

export class PrismaActivityRepository implements IActivityRepository {
  private readonly cacheTtlMs: number;

  constructor(options?: { cacheTtlMs?: number }) {
    this.cacheTtlMs =
      options?.cacheTtlMs ??
      (process.env.NODE_ENV === 'test' ? 0 : DEFAULT_ACTIVITY_CATALOG_CACHE_TTL_MS);
  }

  invalidateCache(): void {
    sharedActivityCacheGeneration += 1;
    sharedActiveActivitiesCache = null;
    sharedInflightActiveLoad = null;
  }

  private async loadAllActiveActivities(): Promise<Activity[]> {
    const now = Date.now();
    const loadGeneration = sharedActivityCacheGeneration;
    if (
      this.cacheTtlMs > 0 &&
      sharedActiveActivitiesCache &&
      sharedActiveActivitiesCache.generation === loadGeneration &&
      sharedActiveActivitiesCache.expiresAt > now
    ) {
      return sharedActiveActivitiesCache.activities;
    }
    if (
      this.cacheTtlMs > 0 &&
      sharedInflightActiveLoad &&
      sharedInflightActiveLoad.generation === loadGeneration
    ) {
      return sharedInflightActiveLoad.promise;
    }

    const loadPromise = (async () => {
      await ensurePredefinedActivitiesSeeded();
      const rows = await prisma.activity.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
      });
      const mapped = rows.map(mapActivity);
      if (this.cacheTtlMs > 0 && sharedActivityCacheGeneration === loadGeneration) {
        sharedActiveActivitiesCache = {
          expiresAt: Date.now() + this.cacheTtlMs,
          generation: loadGeneration,
          activities: mapped,
        };
      }
      return mapped;
    })();

    if (this.cacheTtlMs > 0) {
      const inflightEntry = { generation: loadGeneration, promise: loadPromise };
      sharedInflightActiveLoad = inflightEntry;
      try {
        return await loadPromise;
      } finally {
        if (sharedInflightActiveLoad === inflightEntry) {
          sharedInflightActiveLoad = null;
        }
      }
    }

    return loadPromise;
  }

  async list(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
    learningStage?: LearningStage;
    subject?: string;
    skillCategory?: string;
    progressionLevel?: ProgressionLevel;
    summary?: boolean;
  }): Promise<Activity[]> {
    let activities = await this.loadAllActiveActivities();
    if (filter?.type) {
      activities = activities.filter((activity) => activity.type === filter.type);
    }
    if (filter?.learningStage) {
      activities = activities.filter((activity) => activity.learningStage === filter.learningStage);
    }
    if (filter?.difficulty) {
      activities = activities.filter((activity) =>
        activity.supportedDifficulties.includes(filter.difficulty!),
      );
    }
    if (filter?.subject) {
      const targetSubject = filter.subject.trim().toLowerCase();
      activities = activities.filter(
        (activity) => activity.subject?.trim().toLowerCase() === targetSubject,
      );
    }
    if (filter?.skillCategory) {
      const targetSkill = filter.skillCategory.trim().toLowerCase();
      activities = activities.filter(
        (activity) => activity.skillCategory?.trim().toLowerCase() === targetSkill,
      );
    }
    if (filter?.progressionLevel) {
      const targetProg = filter.progressionLevel;
      activities = activities.filter((activity) => {
        if (activity.progressionLevels && activity.progressionLevels.length > 0) {
          return activity.progressionLevels.includes(targetProg);
        }
        return true;
      });
    }
    if (filter?.summary) {
      return activities.map(toActivitySummary);
    }
    return activities.slice();
  }

  async findById(id: string): Promise<Activity | null> {
    if (
      this.cacheTtlMs > 0 &&
      sharedActiveActivitiesCache &&
      sharedActiveActivitiesCache.generation === sharedActivityCacheGeneration &&
      sharedActiveActivitiesCache.expiresAt > Date.now()
    ) {
      const cached = sharedActiveActivitiesCache.activities.find((a) => a.id === id);
      if (cached) return cached;
    }
    const row = await prisma.activity.findUnique({ where: { id } });
    return row ? mapActivity(row) : null;
  }

  async create(input: CreateActivityInput): Promise<Activity> {
    try {
      const progressionPayload =
        input.progressionLevels || input.questionsByProgression
          ? JSON.stringify({
              progressionLevels: input.progressionLevels,
              questionsByProgression: input.questionsByProgression,
            })
          : null;
      const row = await prisma.activity.create({
        data: {
          code: input.code.trim().toUpperCase(),
          title: input.title.trim(),
          description: input.description.trim(),
          type: input.type,
          supportedDifficulties: JSON.stringify(input.supportedDifficulties),
          estimatedMinutes: input.estimatedMinutes,
          questionsJson: JSON.stringify(input.questionsByDifficulty),
          recommendedTier: input.recommendedTier,
          learningStage: input.learningStage,
          ageRange: input.ageRange,
          subject: input.subject?.trim(),
          skillCategory: input.skillCategory?.trim(),
          learningObjectivesJson: input.learningObjectives
            ? JSON.stringify(input.learningObjectives)
            : null,
          coverImageUrl: input.coverImageUrl?.trim(),
          progressionJson: progressionPayload,
          isActive: true,
        },
      });
      this.invalidateCache();
      return mapActivity(row);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError('An activity with this code already exists.');
      }
      throw err;
    }
  }

  async update(id: string, input: UpdateActivityInput): Promise<Activity> {
    const progressionPayload =
      input.progressionLevels !== undefined || input.questionsByProgression !== undefined
        ? JSON.stringify({
            progressionLevels: input.progressionLevels,
            questionsByProgression: input.questionsByProgression,
          })
        : undefined;
    const row = await prisma.activity.update({
      where: { id },
      data: {
        title: input.title?.trim(),
        description: input.description?.trim(),
        type: input.type,
        supportedDifficulties: input.supportedDifficulties
          ? JSON.stringify(input.supportedDifficulties)
          : undefined,
        estimatedMinutes: input.estimatedMinutes,
        questionsJson: input.questionsByDifficulty
          ? JSON.stringify(input.questionsByDifficulty)
          : undefined,
        recommendedTier: input.recommendedTier,
        learningStage: input.learningStage,
        ageRange: input.ageRange,
        subject: input.subject?.trim(),
        skillCategory: input.skillCategory?.trim(),
        learningObjectivesJson:
          input.learningObjectives !== undefined
            ? JSON.stringify(input.learningObjectives)
            : undefined,
        coverImageUrl: input.coverImageUrl?.trim(),
        progressionJson: progressionPayload,
        isActive: input.isActive,
      },
    });
    this.invalidateCache();
    return mapActivity(row);
  }

  async updateAtomic(id: string, input: UpdateActivityInput): Promise<Activity> {
    const result = await prisma.$transaction(async (tx) => {
      // Lock the activity row so concurrent PATCH requests validate and persist atomically.
      await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${id} FOR UPDATE`;

      const existingRow = await tx.activity.findUnique({ where: { id } });
      if (!existingRow) {
        throw new NotFoundError('Activity not found.');
      }

      const existing = mapActivity(existingRow);
      const nextDifficulties = input.supportedDifficulties ?? existing.supportedDifficulties;
      const nextQuestions = input.questionsByDifficulty ?? existing.questionsByDifficulty;

      if (nextDifficulties.length === 0) {
        throw new ValidationError('Select at least one supported difficulty level.');
      }
      for (const level of nextDifficulties) {
        const questions = nextQuestions[level] ?? [];
        if (questions.length === 0) {
          throw new ValidationError(`Provide at least one question for ${level} difficulty.`);
        }
        for (const q of questions) {
          if (!q.options.some((opt) => opt.id === q.correctOptionId)) {
            throw new ValidationError(
              `Question "${q.id}" has a correctOptionId that does not match any option.`,
            );
          }
        }
      }

      const removedDifficulty =
        input.supportedDifficulties !== undefined &&
        existing.supportedDifficulties.some((d) => !nextDifficulties.includes(d));
      const modifiedQuestions =
        input.questionsByDifficulty !== undefined &&
        JSON.stringify(input.questionsByDifficulty) !== existingRow.questionsJson;

      if (removedDifficulty || modifiedQuestions) {
        const [attemptsCount, activeAssignmentsCount] = await Promise.all([
          tx.attempt.count({ where: { activityId: id } }),
          tx.assignment.count({
            where: { activityId: id, status: { in: ['PENDING', 'INCOMPLETE'] } },
          }),
        ]);
        if (attemptsCount > 0 || activeAssignmentsCount > 0) {
          throw new ConflictError(
            'Cannot modify questions or remove supported difficulties for an activity with existing attempts or active assignments. Update metadata (title, description, estimated time) or create a new activity instead.',
          );
        }
      }

      const progressionPayload =
        input.progressionLevels !== undefined || input.questionsByProgression !== undefined
          ? JSON.stringify({
              progressionLevels: input.progressionLevels ?? existing.progressionLevels,
              questionsByProgression:
                input.questionsByProgression ?? existing.questionsByProgression,
            })
          : undefined;

      const updated = await tx.activity.update({
        where: { id },
        data: {
          title: input.title?.trim(),
          description: input.description?.trim(),
          type: input.type,
          supportedDifficulties: input.supportedDifficulties
            ? JSON.stringify(input.supportedDifficulties)
            : undefined,
          estimatedMinutes: input.estimatedMinutes,
          questionsJson: input.questionsByDifficulty
            ? JSON.stringify(input.questionsByDifficulty)
            : undefined,
          recommendedTier: input.recommendedTier,
          learningStage: input.learningStage,
          ageRange: input.ageRange,
          subject: input.subject?.trim(),
          skillCategory: input.skillCategory?.trim(),
          learningObjectivesJson:
            input.learningObjectives !== undefined
              ? JSON.stringify(input.learningObjectives)
              : undefined,
          coverImageUrl: input.coverImageUrl?.trim(),
          progressionJson: progressionPayload,
          isActive: input.isActive,
        },
      });
      return mapActivity(updated);
    });
    this.invalidateCache();
    return result;
  }

  async archive(id: string): Promise<void> {
    await prisma.activity.update({
      where: { id },
      data: { isActive: false },
    });
    this.invalidateCache();
  }
}

export class PrismaAssignmentRepository implements IAssignmentRepository {
  async listByStudent(studentId: string): Promise<Assignment[]> {
    const rows = await prisma.assignment.findMany({
      where: { studentId },
      orderBy: [{ queueOrder: 'asc' }, { assignedAt: 'desc' }],
    });
    return rows.map(mapAssignment);
  }

  async listHydratedByStudent(
    studentId: string,
  ): Promise<Array<{ assignment: Assignment; activity: Activity | null }>> {
    const rows = await prisma.assignment.findMany({
      where: { studentId },
      orderBy: [{ queueOrder: 'asc' }, { assignedAt: 'desc' }],
      include: { activity: true },
    });
    return rows.map((row) => ({
      assignment: mapAssignment(row),
      activity: row.activity.isActive ? mapActivity(row.activity) : null,
    }));
  }

  async findById(id: string): Promise<Assignment | null> {
    const row = await prisma.assignment.findUnique({ where: { id } });
    return row ? mapAssignment(row) : null;
  }

  async create(educatorId: string, input: CreateAssignmentInput): Promise<Assignment> {
    const maxOrder = await prisma.assignment.aggregate({
      where: { studentId: input.studentId },
      _max: { queueOrder: true },
    });
    const nextOrder = (maxOrder._max.queueOrder ?? 0) + 1;
    const row = await prisma.assignment.create({
      data: {
        studentId: input.studentId,
        activityId: input.activityId,
        assignedByEducatorId: educatorId,
        difficulty: input.difficulty,
        progressionLevel: input.progressionLevel,
        showTutorial: input.showTutorial ?? true,
        status: 'PENDING',
        queueOrder: nextOrder,
      },
    });
    return mapAssignment(row);
  }

  async updateStatus(
    id: string,
    status: AssignmentStatus,
    completedAt?: string,
  ): Promise<Assignment> {
    const row = await prisma.assignment.update({
      where: { id },
      data: {
        status,
        completedAt: completedAt ? new Date(completedAt) : null,
      },
    });
    return mapAssignment(row);
  }

  async reorder(studentId: string, orderedAssignmentIds: string[]): Promise<Assignment[]> {
    await prisma.$transaction(
      orderedAssignmentIds.map((assignmentId, index) =>
        prisma.assignment.updateMany({
          where: { id: assignmentId, studentId },
          data: { queueOrder: index + 1 },
        }),
      ),
    );
    return this.listByStudent(studentId);
  }

  async remove(id: string): Promise<void> {
    await prisma.assignment.delete({ where: { id } });
  }
}

export interface ScopedAssignmentRow {
  id: string;
  studentId: string;
  studentName: string;
  studentAvatarColor: string;
  studentAvatarEmoji?: string;
  studentAudioCuesRequired?: boolean;
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  activityLearningStage?: LearningStage;
  estimatedMinutes: number;
  difficulty: DifficultyLevel;
  progressionLevel?: ProgressionLevel;
  showTutorial?: boolean;
  status: AssignmentStatus;
  queueOrder: number;
  assignedAt: string;
  completedAt?: string;
  hasInProgressAttempt: boolean;
  latestAttemptId?: string;
  latestAttemptAccuracy?: number;
}

export interface ScopedAttemptRow {
  id: string;
  studentId: string;
  studentName: string;
  studentAvatarColor: string;
  studentAvatarEmoji?: string;
  activityId: string;
  activityTitle: string;
  difficulty: DifficultyLevel;
  status: AttemptStatus;
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  startedAt: string;
  completedAt?: string;
}

export class PrismaDashboardRepository {
  async countActiveEducators(): Promise<number> {
    return prisma.user.count({
      where: {
        role: 'EDUCATOR',
        isActive: true,
        approvalStatus: 'APPROVED',
      },
    });
  }

  async listAssignmentsForStudents(studentIds: string[]): Promise<ScopedAssignmentRow[]> {
    if (studentIds.length === 0) return [];
    const rows = await prisma.assignment.findMany({
      where: { studentId: { in: studentIds } },
      include: {
        student: {
          select: {
            id: true,
            displayName: true,
            avatarColor: true,
            avatarEmoji: true,
            audioCuesRequired: true,
          },
        },
        activity: {
          select: {
            id: true,
            code: true,
            title: true,
            type: true,
            learningStage: true,
            estimatedMinutes: true,
          },
        },
        attempts: {
          orderBy: { startedAt: 'desc' },
          select: { id: true, status: true, accuracy: true },
        },
      },
      orderBy: [{ assignedAt: 'desc' }, { queueOrder: 'asc' }],
    });

    return rows.map((row) => {
      const inProgress = row.attempts.some((a) => a.status === 'IN_PROGRESS');
      const latestCompletedOrIncomplete = row.attempts.find(
        (a) => a.status === 'COMPLETED' || a.status === 'INCOMPLETE',
      );
      return {
        id: row.id,
        studentId: row.studentId,
        studentName: row.student.displayName,
        studentAvatarColor: row.student.avatarColor,
        studentAvatarEmoji: row.student.avatarEmoji ?? undefined,
        studentAudioCuesRequired: row.student.audioCuesRequired ?? false,
        activityId: row.activityId,
        activityCode: row.activity.code,
        activityTitle: row.activity.title,
        activityType: row.activity.type as ActivityType,
        activityLearningStage: (row.activity.learningStage as LearningStage | null) ?? undefined,
        estimatedMinutes: row.activity.estimatedMinutes,
        difficulty: row.difficulty as DifficultyLevel,
        progressionLevel: (row.progressionLevel as ProgressionLevel | null) ?? undefined,
        showTutorial: row.showTutorial,
        status: row.status as AssignmentStatus,
        queueOrder: row.queueOrder,
        assignedAt: row.assignedAt.toISOString(),
        completedAt: row.completedAt?.toISOString(),
        hasInProgressAttempt: inProgress,
        latestAttemptId: latestCompletedOrIncomplete?.id,
        latestAttemptAccuracy: latestCompletedOrIncomplete?.accuracy,
      };
    });
  }

  async listAttemptsForStudents(
    studentIds: string[],
    options?: { since?: Date; until?: Date; limit?: number },
  ): Promise<ScopedAttemptRow[]> {
    if (studentIds.length === 0) return [];
    const startedAtFilter =
      options?.since || options?.until
        ? {
            ...(options.since ? { gte: options.since } : {}),
            ...(options.until ? { lt: options.until } : {}),
          }
        : undefined;
    const rows = await prisma.attempt.findMany({
      where: {
        studentId: { in: studentIds },
        ...(startedAtFilter ? { startedAt: startedAtFilter } : {}),
      },
      include: {
        student: { select: { id: true, displayName: true, avatarColor: true, avatarEmoji: true } },
        activity: { select: { id: true, title: true } },
      },
      orderBy: [{ completedAt: 'desc' }, { startedAt: 'desc' }],
      ...(options?.limit ? { take: options.limit } : {}),
    });

    return rows.map((row) => ({
      id: row.id,
      studentId: row.studentId,
      studentName: row.student.displayName,
      studentAvatarColor: row.student.avatarColor,
      studentAvatarEmoji: row.student.avatarEmoji ?? undefined,
      activityId: row.activityId,
      activityTitle: row.activity.title,
      difficulty: row.difficulty as DifficultyLevel,
      status: row.status as AttemptStatus,
      accuracy: row.accuracy,
      correctCount: row.correctCount,
      totalQuestions: row.totalQuestions,
      startedAt: row.startedAt.toISOString(),
      completedAt: row.completedAt?.toISOString(),
    }));
  }
}

export interface OAuthHandoffRecord {
  id: string;
  provider: 'apple' | 'google';
  outcomeKind: 'SESSION' | 'PENDING' | 'CONSENT_REQUIRED' | 'LINK_REQUIRED' | 'ERROR';
  payloadJson: string;
}

export class PrismaOAuthHandoffRepository {
  async create(input: {
    codeHash: string;
    browserTokenHash: string;
    provider: 'apple' | 'google';
    outcomeKind: OAuthHandoffRecord['outcomeKind'];
    payloadJson: string;
    expiresAt: Date;
  }): Promise<void> {
    await prisma.oAuthHandoff.create({ data: input });
    // Opportunistically prune expired handoffs without blocking or failing the flow
    await prisma.oAuthHandoff
      .deleteMany({ where: { expiresAt: { lt: new Date() } } })
      .catch(() => {});
  }

  async consume(codeHash: string, browserTokenHash: string): Promise<OAuthHandoffRecord | null> {
    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.oAuthHandoff.updateMany({
        where: {
          codeHash,
          browserTokenHash,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) return null;

      const row = await tx.oAuthHandoff.findUnique({ where: { codeHash } });
      if (!row) return null;
      return {
        id: row.id,
        provider: row.provider as 'apple' | 'google',
        outcomeKind: row.outcomeKind as OAuthHandoffRecord['outcomeKind'],
        payloadJson: row.payloadJson,
      };
    });
  }
}
