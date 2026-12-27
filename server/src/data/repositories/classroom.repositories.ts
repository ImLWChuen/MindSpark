/**
 * server/src/data/repositories/classroom.repositories.ts
 * Responsibility: Repositories for ClassroomCommand/Ack, Curriculum/IEP mappings,
 * Visual Schedules, Private Lesson Assets, Audit trails (tier/sensory), and DB catalogs.
 */
import { prisma } from '../database_adapter/index.js';
import type {
  ActivityCurriculumMapRecord,
  ClassroomCommandAckRecord,
  ClassroomCommandRecord,
  ClassroomCommandType,
  ClassroomTargetScope,
  CurriculumFramework,
  CurriculumStandard,
  DevelopmentalTier,
  HomePracticeActivityRecord,
  IepGoal,
  LessonAssetRecord,
  LessonAssetType,
  RewardCatalogItemRecord,
  SchoolSettingRecord,
  SensoryConfig,
  SensoryProfileAuditEntry,
  StudentRewardGoalRecord,
  StudentTierAuditEntry,
  VisualScheduleRecord,
} from '@shared/models/index.js';

export class PrismaClassroomCommandRepository {
  async createCommand(input: {
    issuerId: string;
    commandType: ClassroomCommandType;
    targetScope: ClassroomTargetScope;
    targetStudentId?: string;
    classroomGroup?: string;
    payload?: Record<string, unknown>;
    expiresAt: Date;
  }): Promise<ClassroomCommandRecord> {
    const row = await prisma.classroomCommand.create({
      data: {
        issuerId: input.issuerId,
        commandType: input.commandType,
        targetScope: input.targetScope,
        targetStudentId: input.targetStudentId ?? null,
        classroomGroup: input.classroomGroup ?? null,
        payloadJson: JSON.stringify(input.payload ?? {}),
        expiresAt: input.expiresAt,
      },
      include: { issuer: { select: { fullName: true } }, acks: { select: { studentId: true } } },
    });
    return this.mapCommand(row);
  }

  async findCommandById(
    commandId: string,
  ): Promise<(ClassroomCommandRecord & { issuerRole?: string }) | null> {
    const row = await prisma.classroomCommand.findUnique({
      where: { id: commandId },
      include: {
        issuer: { select: { fullName: true, role: true, isActive: true } },
        acks: { select: { studentId: true } },
      },
    });
    if (!row) return null;
    return { ...this.mapCommand(row), issuerRole: row.issuer?.role };
  }

  /**
   * Expires active GLOBAL_PAUSE commands targeting the given audience when a RESUME is issued (#62).
   */
  async expireActivePausesForAudience(input: {
    issuerId: string;
    issuerRole: string;
    targetScope: ClassroomTargetScope;
    targetStudentId?: string;
    classroomGroup?: string;
    now?: Date;
  }): Promise<void> {
    const now = input.now ?? new Date();
    const issuerFilter = input.issuerRole === 'ADMIN' ? {} : { issuerId: input.issuerId };
    await prisma.classroomCommand.updateMany({
      where: {
        commandType: 'GLOBAL_PAUSE',
        expiresAt: { gt: now },
        ...issuerFilter,
        ...(input.targetScope === 'STUDENT' && input.targetStudentId
          ? { targetStudentId: input.targetStudentId }
          : input.targetScope === 'CLASSROOM' && input.classroomGroup
            ? { classroomGroup: input.classroomGroup }
            : {}),
      },
      data: { expiresAt: now },
    });
  }

  /**
   * Retrieves unexpired commands whose issuer STILL holds authority over `studentId`
   * (either issuer is an active ADMIN or is currently assigned to `studentId`) (#40, #63, Arch #3).
   */
  async listActiveCommandsForStudent(
    studentId: string,
    classroomGroup?: string,
    educatorIds: string[] = [],
  ): Promise<ClassroomCommandRecord[]> {
    const now = new Date();
    const issuerAuthorityFilter = {
      OR: [
        { issuer: { role: 'ADMIN', isActive: true } },
        ...(educatorIds.length > 0 ? [{ issuerId: { in: educatorIds } }] : []),
      ],
    };

    const rows = await prisma.classroomCommand.findMany({
      where: {
        expiresAt: { gt: now },
        AND: [
          issuerAuthorityFilter,
          {
            OR: [
              { targetScope: 'STUDENT', targetStudentId: studentId },
              ...(classroomGroup ? [{ targetScope: 'CLASSROOM', classroomGroup }] : []),
              { targetScope: 'ALL_ASSIGNED' },
            ],
          },
        ],
      },
      include: { issuer: { select: { fullName: true } }, acks: { select: { studentId: true } } },
      orderBy: { issuedAt: 'desc' },
      take: 20,
    });
    return rows.map((r) => this.mapCommand(r));
  }

  async listActivePauseCommands(now = new Date()): Promise<
    Array<{
      id: string;
      issuerId: string;
      issuerRole: string;
      targetScope: ClassroomTargetScope;
      targetStudentId: string | null;
      classroomGroup: string | null;
      issuedAt: Date;
    }>
  > {
    const rows = await prisma.classroomCommand.findMany({
      where: {
        commandType: 'GLOBAL_PAUSE',
        expiresAt: { gt: now },
      },
      include: { issuer: { select: { role: true, isActive: true } } },
      orderBy: { issuedAt: 'desc' },
    });
    return rows
      .filter((r) => r.issuer.isActive)
      .map((r) => ({
        id: r.id,
        issuerId: r.issuerId,
        issuerRole: r.issuer.role,
        targetScope: r.targetScope as ClassroomTargetScope,
        targetStudentId: r.targetStudentId,
        classroomGroup: r.classroomGroup,
        issuedAt: r.issuedAt,
      }));
  }

  async acknowledgeCommand(input: {
    commandId: string;
    studentId: string;
    deviceId: string;
    latencyMs?: number;
  }): Promise<ClassroomCommandAckRecord> {
    const row = await prisma.classroomCommandAck.upsert({
      where: {
        commandId_studentId: { commandId: input.commandId, studentId: input.studentId },
      },
      update: {
        deviceId: input.deviceId,
        latencyMs: input.latencyMs ?? null,
        acknowledgedAt: new Date(),
      },
      create: {
        commandId: input.commandId,
        studentId: input.studentId,
        deviceId: input.deviceId,
        latencyMs: input.latencyMs ?? null,
      },
    });
    return {
      id: row.id,
      commandId: row.commandId,
      studentId: row.studentId,
      deviceId: row.deviceId,
      latencyMs: row.latencyMs ?? undefined,
      acknowledgedAt: row.acknowledgedAt.toISOString(),
    };
  }

  async listRecentCommandsForEducator(
    issuerId: string,
    limit = 20,
  ): Promise<ClassroomCommandRecord[]> {
    const rows = await prisma.classroomCommand.findMany({
      where: { issuerId },
      include: { issuer: { select: { fullName: true } }, acks: { select: { studentId: true } } },
      orderBy: { issuedAt: 'desc' },
      take: limit,
    });
    return rows.map((r) => this.mapCommand(r));
  }

  private mapCommand(row: {
    id: string;
    issuerId: string;
    commandType: string;
    targetScope: string;
    targetStudentId: string | null;
    classroomGroup: string | null;
    payloadJson: string;
    issuedAt: Date;
    expiresAt: Date;
    issuer?: { fullName: string } | null;
    acks?: Array<{ studentId: string }>;
  }): ClassroomCommandRecord {
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
    } catch {
      payload = {};
    }
    return {
      id: row.id,
      issuerId: row.issuerId,
      issuerName: row.issuer?.fullName,
      commandType: row.commandType as ClassroomCommandType,
      targetScope: row.targetScope as ClassroomTargetScope,
      targetStudentId: row.targetStudentId ?? undefined,
      classroomGroup: row.classroomGroup ?? undefined,
      payload,
      issuedAt: row.issuedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      acknowledgedByStudentIds: row.acks?.map((a) => a.studentId) ?? [],
    };
  }
}

export class PrismaCurriculumRepository {
  async listFrameworks(): Promise<CurriculumFramework[]> {
    const rows = await prisma.curriculumFramework.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description ?? undefined,
      isActive: r.isActive,
    }));
  }

  async createFramework(input: {
    code: string;
    name: string;
    description?: string;
  }): Promise<CurriculumFramework> {
    const r = await prisma.curriculumFramework.create({ data: input });
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description ?? undefined,
      isActive: r.isActive,
    };
  }

  async listStandards(frameworkId?: string): Promise<CurriculumStandard[]> {
    const rows = await prisma.curriculumStandard.findMany({
      where: { isActive: true, ...(frameworkId ? { frameworkId } : {}) },
      orderBy: [{ domain: 'asc' }, { code: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      frameworkId: r.frameworkId,
      code: r.code,
      domain: r.domain,
      skill: r.skill,
      description: r.description,
      recommendedTier: (r.recommendedTier as DevelopmentalTier | null) ?? undefined,
      isActive: r.isActive,
    }));
  }

  async createStandard(input: {
    frameworkId: string;
    code: string;
    domain: string;
    skill: string;
    description: string;
    recommendedTier?: DevelopmentalTier;
  }): Promise<CurriculumStandard> {
    const r = await prisma.curriculumStandard.create({ data: input });
    return {
      id: r.id,
      frameworkId: r.frameworkId,
      code: r.code,
      domain: r.domain,
      skill: r.skill,
      description: r.description,
      recommendedTier: (r.recommendedTier as DevelopmentalTier | null) ?? undefined,
      isActive: r.isActive,
    };
  }

  async listIepGoalsByStudent(studentId: string): Promise<IepGoal[]> {
    const rows = await prisma.iepGoal.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      standardId: r.standardId ?? undefined,
      title: r.title,
      description: r.description,
      targetMasteryPct: r.targetMasteryPct,
      targetDate: r.targetDate?.toISOString(),
      status: r.status as IepGoal['status'],
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async createIepGoal(input: {
    studentId: string;
    standardId?: string;
    title: string;
    description: string;
    targetMasteryPct?: number;
    targetDate?: Date;
    createdById: string;
  }): Promise<IepGoal> {
    const r = await prisma.iepGoal.create({
      data: {
        studentId: input.studentId,
        standardId: input.standardId ?? null,
        title: input.title,
        description: input.description,
        targetMasteryPct: input.targetMasteryPct ?? 80,
        targetDate: input.targetDate ?? null,
        createdById: input.createdById,
      },
    });
    return {
      id: r.id,
      studentId: r.studentId,
      standardId: r.standardId ?? undefined,
      title: r.title,
      description: r.description,
      targetMasteryPct: r.targetMasteryPct,
      targetDate: r.targetDate?.toISOString(),
      status: r.status as IepGoal['status'],
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async updateIepGoal(
    goalId: string,
    input: {
      title?: string;
      description?: string;
      targetMasteryPct?: number;
      targetDate?: Date | null;
      status?: 'ACTIVE' | 'ACHIEVED' | 'PAUSED' | 'ARCHIVED';
    },
  ): Promise<IepGoal | null> {
    const existing = await prisma.iepGoal.findUnique({ where: { id: goalId } });
    if (!existing) return null;
    const r = await prisma.iepGoal.update({
      where: { id: goalId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.targetMasteryPct !== undefined
          ? { targetMasteryPct: input.targetMasteryPct }
          : {}),
        ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    return {
      id: r.id,
      studentId: r.studentId,
      standardId: r.standardId ?? undefined,
      title: r.title,
      description: r.description,
      targetMasteryPct: r.targetMasteryPct,
      targetDate: r.targetDate?.toISOString(),
      status: r.status as IepGoal['status'],
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async findIepGoalById(goalId: string): Promise<IepGoal | null> {
    const r = await prisma.iepGoal.findUnique({ where: { id: goalId } });
    if (!r) return null;
    return {
      id: r.id,
      studentId: r.studentId,
      standardId: r.standardId ?? undefined,
      title: r.title,
      description: r.description,
      targetMasteryPct: r.targetMasteryPct,
      targetDate: r.targetDate?.toISOString(),
      status: r.status as IepGoal['status'],
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async listActivityMappings(activityId?: string): Promise<ActivityCurriculumMapRecord[]> {
    const rows = await prisma.activityCurriculumMap.findMany({
      where: activityId ? { activityId } : undefined,
      include: { standard: true },
    });
    return rows.map((r) => ({
      id: r.id,
      activityId: r.activityId,
      standardId: r.standardId,
      standardCode: r.standard.code,
      domain: r.standard.domain,
      skill: r.standard.skill,
      iepGoalId: r.iepGoalId ?? undefined,
    }));
  }

  async mapActivityToStandard(input: {
    activityId: string;
    standardId: string;
    iepGoalId?: string;
  }): Promise<ActivityCurriculumMapRecord> {
    const r = await prisma.activityCurriculumMap.upsert({
      where: {
        activityId_standardId: {
          activityId: input.activityId,
          standardId: input.standardId,
        },
      },
      update: { iepGoalId: input.iepGoalId ?? null },
      create: {
        activityId: input.activityId,
        standardId: input.standardId,
        iepGoalId: input.iepGoalId ?? null,
      },
      include: { standard: true },
    });
    return {
      id: r.id,
      activityId: r.activityId,
      standardId: r.standardId,
      standardCode: r.standard.code,
      domain: r.standard.domain,
      skill: r.standard.skill,
      iepGoalId: r.iepGoalId ?? undefined,
    };
  }

  async unmapActivityStandard(activityId: string, standardId: string): Promise<void> {
    await prisma.activityCurriculumMap.deleteMany({
      where: { activityId, standardId },
    });
  }
}

export class PrismaVisualScheduleRepository {
  async listSchedules(filter: {
    studentId?: string;
    classroomGroup?: string;
    scheduledDate?: string;
    allowedStudentIds?: string[];
    allowedClassroomGroups?: string[];
  }): Promise<VisualScheduleRecord[]> {
    const scopeFilter =
      filter.allowedStudentIds !== undefined
        ? {
            OR: [
              ...(filter.allowedStudentIds.length > 0
                ? [{ studentId: { in: filter.allowedStudentIds } }]
                : []),
              ...(filter.allowedClassroomGroups && filter.allowedClassroomGroups.length > 0
                ? [
                    {
                      studentId: null,
                      classroomGroup: { in: filter.allowedClassroomGroups },
                    },
                  ]
                : []),
            ],
          }
        : undefined;

    if (scopeFilter && scopeFilter.OR.length === 0) {
      return [];
    }

    const rows = await prisma.visualSchedule.findMany({
      where: {
        isActive: true,
        ...(scopeFilter ?? {}),
        ...(filter.studentId ? { studentId: filter.studentId } : {}),
        ...(filter.classroomGroup ? { classroomGroup: filter.classroomGroup } : {}),
        ...(filter.scheduledDate ? { scheduledDate: filter.scheduledDate } : {}),
      },
      include: {
        items: {
          include: { activity: { select: { title: true, type: true } } },
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapSchedule(r));
  }

  async findScheduleByItemId(itemId: string): Promise<{
    scheduleId: string;
    studentId: string | null;
    classroomGroup: string | null;
    createdById: string;
  } | null> {
    const item = await prisma.visualScheduleItem.findUnique({
      where: { id: itemId },
      include: {
        schedule: {
          select: { id: true, studentId: true, classroomGroup: true, createdById: true },
        },
      },
    });
    if (!item) return null;
    return {
      scheduleId: item.schedule.id,
      studentId: item.schedule.studentId,
      classroomGroup: item.schedule.classroomGroup,
      createdById: item.schedule.createdById,
    };
  }

  async createSchedule(input: {
    title: string;
    studentId?: string;
    classroomGroup?: string;
    scheduledDate: string;
    createdById: string;
    items: Array<{ activityId: string; difficulty?: string; sortOrder: number }>;
  }): Promise<VisualScheduleRecord> {
    // Sort items by sortOrder BEFORE assigning initial CURRENT status (#41)
    const sortedItems = [...input.items].sort((a, b) => a.sortOrder - b.sortOrder);
    const row = await prisma.visualSchedule.create({
      data: {
        title: input.title,
        studentId: input.studentId ?? null,
        classroomGroup: input.classroomGroup ?? null,
        scheduledDate: input.scheduledDate,
        createdById: input.createdById,
        items: {
          create: sortedItems.map((item, idx) => ({
            activityId: item.activityId,
            difficulty: item.difficulty ?? 'EASY',
            sortOrder: idx,
            status: idx === 0 ? 'CURRENT' : 'UPCOMING',
          })),
        },
      },
      include: {
        items: {
          include: { activity: { select: { title: true, type: true } } },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
    return this.mapSchedule(row);
  }

  async updateItemStatus(
    itemId: string,
    status: 'UPCOMING' | 'CURRENT' | 'COMPLETED',
  ): Promise<VisualScheduleRecord | null> {
    const item = await prisma.visualScheduleItem.findUnique({ where: { id: itemId } });
    if (!item) return null;
    await prisma.visualScheduleItem.update({
      where: { id: itemId },
      data: {
        status,
        completedAt: status === 'COMPLETED' ? new Date() : null,
      },
    });
    const schedule = await prisma.visualSchedule.findUnique({
      where: { id: item.scheduleId },
      include: {
        items: {
          include: { activity: { select: { title: true, type: true } } },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
    return schedule ? this.mapSchedule(schedule) : null;
  }

  private mapSchedule(row: {
    id: string;
    title: string;
    studentId: string | null;
    classroomGroup: string | null;
    scheduledDate: string;
    createdById: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    items: Array<{
      id: string;
      scheduleId: string;
      activityId: string;
      difficulty: string;
      sortOrder: number;
      status: string;
      completedAt: Date | null;
      activity?: { title: string; type: string } | null;
    }>;
  }): VisualScheduleRecord {
    return {
      id: row.id,
      title: row.title,
      studentId: row.studentId ?? undefined,
      classroomGroup: row.classroomGroup ?? undefined,
      scheduledDate: row.scheduledDate,
      createdById: row.createdById,
      isActive: row.isActive,
      items: row.items.map((it) => ({
        id: it.id,
        scheduleId: it.scheduleId,
        activityId: it.activityId,
        activityTitle: it.activity?.title,
        activityType: it.activity?.type,
        difficulty: it.difficulty as 'EASY' | 'MEDIUM' | 'HARD',
        sortOrder: it.sortOrder,
        status: it.status as 'UPCOMING' | 'CURRENT' | 'COMPLETED',
        completedAt: it.completedAt?.toISOString(),
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

export class PrismaLessonAssetRepository {
  async create(input: {
    activityId?: string;
    studentId?: string;
    assetType: LessonAssetType;
    title: string;
    altText: string;
    aacSymbolCode?: string;
    language: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    contentBase64?: string;
    uploadedById: string;
  }): Promise<LessonAssetRecord> {
    const r = await prisma.lessonAsset.create({
      data: {
        activityId: input.activityId ?? null,
        studentId: input.studentId ?? null,
        assetType: input.assetType,
        title: input.title,
        altText: input.altText,
        aacSymbolCode: input.aacSymbolCode ?? null,
        language: input.language,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        storageKey: input.storageKey,
        contentBase64: input.contentBase64 ?? null,
        uploadedById: input.uploadedById,
      },
    });
    return this.mapAsset(r);
  }

  async findByIdWithContent(id: string) {
    return prisma.lessonAsset.findUnique({ where: { id } });
  }

  async list(filter: {
    activityId?: string;
    studentId?: string;
    assetType?: LessonAssetType;
    allowedStudentIds?: string[];
  }): Promise<LessonAssetRecord[]> {
    const visibilityFilter =
      filter.allowedStudentIds !== undefined
        ? {
            OR: [
              { studentId: null },
              ...(filter.allowedStudentIds.length > 0
                ? [{ studentId: { in: filter.allowedStudentIds } }]
                : []),
            ],
          }
        : undefined;

    const rows = await prisma.lessonAsset.findMany({
      where: {
        ...(visibilityFilter ?? {}),
        ...(filter.activityId ? { activityId: filter.activityId } : {}),
        ...(filter.studentId ? { studentId: filter.studentId } : {}),
        ...(filter.assetType ? { assetType: filter.assetType } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapAsset(r));
  }

  async delete(id: string): Promise<void> {
    await prisma.lessonAsset.delete({ where: { id } });
  }

  private mapAsset(r: {
    id: string;
    activityId: string | null;
    studentId: string | null;
    assetType: string;
    title: string;
    altText: string;
    aacSymbolCode: string | null;
    language: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    uploadedById: string;
    createdAt: Date;
  }): LessonAssetRecord {
    return {
      id: r.id,
      activityId: r.activityId ?? undefined,
      studentId: r.studentId ?? undefined,
      assetType: r.assetType as LessonAssetType,
      title: r.title,
      altText: r.altText,
      aacSymbolCode: r.aacSymbolCode ?? undefined,
      language: r.language,
      mimeType: r.mimeType,
      sizeBytes: r.sizeBytes,
      storageKey: r.storageKey,
      uploadedById: r.uploadedById,
      createdAt: r.createdAt.toISOString(),
    };
  }
}

export class PrismaProfileAuditRepository {
  async recordTierChange(input: {
    studentId: string;
    previousTier: DevelopmentalTier | null;
    newTier: DevelopmentalTier;
    changedById: string;
    reason?: string;
  }): Promise<StudentTierAuditEntry> {
    const r = await prisma.studentTierAudit.create({
      data: {
        studentId: input.studentId,
        previousTier: input.previousTier,
        newTier: input.newTier,
        changedById: input.changedById,
        reason: input.reason ?? null,
      },
    });
    return {
      id: r.id,
      studentId: r.studentId,
      previousTier: (r.previousTier as DevelopmentalTier | null) ?? null,
      newTier: r.newTier as DevelopmentalTier,
      changedById: r.changedById,
      reason: r.reason ?? undefined,
      createdAt: r.createdAt.toISOString(),
    };
  }

  async listTierHistory(studentId: string): Promise<StudentTierAuditEntry[]> {
    const rows = await prisma.studentTierAudit.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      previousTier: (r.previousTier as DevelopmentalTier | null) ?? null,
      newTier: r.newTier as DevelopmentalTier,
      changedById: r.changedById,
      reason: r.reason ?? undefined,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async recordSensoryAudit(input: {
    studentId: string;
    actorId: string;
    action: SensoryProfileAuditEntry['action'];
    previousSnapshot?: SensoryConfig | null;
    nextSnapshot: SensoryConfig;
    locked: boolean;
    reason?: string;
  }): Promise<SensoryProfileAuditEntry> {
    const r = await prisma.sensoryProfileAudit.create({
      data: {
        studentId: input.studentId,
        actorId: input.actorId,
        action: input.action,
        previousSnapshotJson: input.previousSnapshot
          ? JSON.stringify(input.previousSnapshot)
          : null,
        nextSnapshotJson: JSON.stringify(input.nextSnapshot),
        locked: input.locked,
        reason: input.reason ?? null,
      },
    });
    return {
      id: r.id,
      studentId: r.studentId,
      actorId: r.actorId,
      action: r.action as SensoryProfileAuditEntry['action'],
      previousSnapshot: input.previousSnapshot ?? null,
      nextSnapshot: input.nextSnapshot,
      locked: r.locked,
      reason: r.reason ?? undefined,
      createdAt: r.createdAt.toISOString(),
    };
  }

  async listSensoryHistory(studentId: string): Promise<SensoryProfileAuditEntry[]> {
    const rows = await prisma.sensoryProfileAudit.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      actorId: r.actorId,
      action: r.action as SensoryProfileAuditEntry['action'],
      previousSnapshot: r.previousSnapshotJson
        ? (JSON.parse(r.previousSnapshotJson) as SensoryConfig)
        : null,
      nextSnapshot: JSON.parse(r.nextSnapshotJson) as SensoryConfig,
      locked: r.locked,
      reason: r.reason ?? undefined,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}

export class PrismaCatalogRepository {
  async getSchoolSetting(): Promise<SchoolSettingRecord> {
    const row = await prisma.schoolSetting.findUnique({ where: { id: 'default' } });
    if (!row) {
      return {
        id: 'default',
        schoolName: 'PPDK Universiti Sains Malaysia (USM)',
        programmeName: 'MindSpark Inclusive Digital Learning Programme',
        defaultTimezone: 'Asia/Kuala_Lumpur',
        masteredMinPct: 80,
        developingMinPct: 50,
        masteredMinSessions: 2,
        bottleneckThresholdPct: 40,
        groupAMinIndependentPct: 85,
        groupBMinIndependentPct: 60,
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      id: row.id,
      schoolName: row.schoolName,
      programmeName: row.programmeName,
      defaultTimezone: row.defaultTimezone,
      masteredMinPct: row.masteredMinPct,
      developingMinPct: row.developingMinPct,
      masteredMinSessions: row.masteredMinSessions,
      bottleneckThresholdPct: row.bottleneckThresholdPct,
      groupAMinIndependentPct: row.groupAMinIndependentPct,
      groupBMinIndependentPct: row.groupBMinIndependentPct,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updateSchoolSetting(
    patch: Partial<Omit<SchoolSettingRecord, 'id' | 'updatedAt'>>,
  ): Promise<SchoolSettingRecord> {
    const row = await prisma.schoolSetting.upsert({
      where: { id: 'default' },
      update: patch,
      create: { id: 'default', ...patch },
    });
    return {
      ...row,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listRewardCatalog(tier?: DevelopmentalTier): Promise<RewardCatalogItemRecord[]> {
    const rows = await prisma.rewardCatalogItem.findMany({
      where: {
        isActive: true,
        ...(tier ? { OR: [{ tierScope: null }, { tierScope: tier }] } : {}),
      },
      orderBy: { starsRequired: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      iconKey: r.iconKey,
      starsRequired: r.starsRequired,
      tierScope: (r.tierScope as DevelopmentalTier | null) ?? undefined,
      isActive: r.isActive,
    }));
  }

  async getActiveRewardGoal(studentId: string): Promise<StudentRewardGoalRecord | null> {
    const row = await prisma.studentRewardGoal.findFirst({
      where: { studentId, isActive: true },
      include: { catalogItem: true },
      orderBy: { selectedAt: 'desc' },
    });
    if (!row) return null;
    return {
      id: row.id,
      studentId: row.studentId,
      catalogItemId: row.catalogItemId,
      catalogItem: {
        id: row.catalogItem.id,
        code: row.catalogItem.code,
        name: row.catalogItem.name,
        description: row.catalogItem.description,
        iconKey: row.catalogItem.iconKey,
        starsRequired: row.catalogItem.starsRequired,
        tierScope: (row.catalogItem.tierScope as DevelopmentalTier | null) ?? undefined,
        isActive: row.catalogItem.isActive,
      },
      isActive: row.isActive,
      selectedAt: row.selectedAt.toISOString(),
      achievedAt: row.achievedAt?.toISOString(),
    };
  }

  async setActiveRewardGoal(
    studentId: string,
    catalogItemId: string,
  ): Promise<StudentRewardGoalRecord> {
    const row = await prisma.$transaction(async (tx) => {
      // Lock the parent Student row so concurrent target selections never leave two active goals (#67)
      await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${studentId} FOR UPDATE`;
      await tx.studentRewardGoal.updateMany({
        where: { studentId, isActive: true },
        data: { isActive: false },
      });
      return tx.studentRewardGoal.create({
        data: {
          studentId,
          catalogItemId,
          isActive: true,
        },
        include: { catalogItem: true },
      });
    });
    return {
      id: row.id,
      studentId: row.studentId,
      catalogItemId: row.catalogItemId,
      catalogItem: {
        id: row.catalogItem.id,
        code: row.catalogItem.code,
        name: row.catalogItem.name,
        description: row.catalogItem.description,
        iconKey: row.catalogItem.iconKey,
        starsRequired: row.catalogItem.starsRequired,
        tierScope: (row.catalogItem.tierScope as DevelopmentalTier | null) ?? undefined,
        isActive: row.catalogItem.isActive,
      },
      isActive: row.isActive,
      selectedAt: row.selectedAt.toISOString(),
      achievedAt: row.achievedAt?.toISOString(),
    };
  }

  async listHomePracticeActivities(
    tier?: DevelopmentalTier,
    domains?: string[],
  ): Promise<HomePracticeActivityRecord[]> {
    const rows = await prisma.homePracticeActivity.findMany({
      where: {
        isActive: true,
        ...(tier ? { OR: [{ tierScope: null }, { tierScope: tier }] } : {}),
        ...(domains && domains.length > 0 ? { domain: { in: domains } } : {}),
      },
      orderBy: { code: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      description: r.description,
      domain: r.domain,
      tierScope: (r.tierScope as DevelopmentalTier | null) ?? undefined,
      estimatedMinutes: r.estimatedMinutes,
      isActive: r.isActive,
    }));
  }
}
