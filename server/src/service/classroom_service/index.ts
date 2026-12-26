/**
 * server/src/service/classroom_service
 * Responsibility: Persistence-first classroom live controls (Global Pause "Eyes on Teacher",
 * Send Hint, Unlock Next Module, View Current Card), Vercel-compatible Supabase Realtime
 * Broadcast dispatch, command acknowledgements, and Live Classroom Monitor state computation.
 */
import {
  DEFAULT_SENSORY_CONFIG,
  NEEDS_PROMPT_IDLE_MS,
  NEEDS_PROMPT_RETRY_THRESHOLD,
  type ClassroomCommandAckRecord,
  type ClassroomCommandRecord,
  type ClassroomCommandType,
  type ClassroomTargetScope,
  type LiveLearnerMonitorItem,
  type LiveLearnerStatus,
  type Student,
  type UserRole,
} from '@shared/models/index.js';
import type { IStudentRepository } from '@data/repositories/index.js';
import { PrismaClassroomCommandRepository } from '@data/repositories/classroom.repositories.js';
import { prisma } from '@data/database_adapter/index.js';
import { config } from '@infra/configuration/index.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { withTimeout } from '@infra/resilience/index.js';

export interface IssueClassroomCommandInput {
  commandType: ClassroomCommandType;
  targetScope: ClassroomTargetScope;
  targetStudentId?: string;
  classroomGroup?: string;
  payload?: Record<string, unknown>;
  ttlSeconds?: number;
}

export interface LiveSessionSnapshot {
  studentId: string;
  sessionId?: string;
  currentActivityId?: string;
  currentActivityTitle?: string;
  currentCardId?: string;
  currentCardRetries: number;
  inCalmCorner: boolean;
  calmCornerEnteredAt?: string | null;
  pausedByTeacherAt?: string | null;
  lastHeartbeatAt?: string | null;
  hasCompletedRecentAssignment: boolean;
  hasPendingAssignments: boolean;
}

/**
 * Pure deterministic computation of Live Classroom Monitor learner status.
 * Exported for unit testing and server-side monitor aggregation.
 */
export function computeLiveLearnerStatus(
  snapshot: LiveSessionSnapshot,
  nowMs: number,
): {
  status: LiveLearnerStatus;
  reason: string;
  connectivity: 'ONLINE' | 'STALE' | 'OFFLINE';
  idleSeconds: number;
  calmCornerDurationSeconds: number;
} {
  const lastBeatMs = snapshot.lastHeartbeatAt ? Date.parse(snapshot.lastHeartbeatAt) : NaN;
  const idleMs = Number.isNaN(lastBeatMs) ? Infinity : Math.max(0, nowMs - lastBeatMs);
  const idleSeconds = Number.isFinite(idleMs) ? Math.floor(idleMs / 1000) : 0;

  let connectivity: 'ONLINE' | 'STALE' | 'OFFLINE' = 'OFFLINE';
  if (snapshot.sessionId && Number.isFinite(idleMs)) {
    if (idleMs <= 30_000) connectivity = 'ONLINE';
    else if (idleMs <= 120_000) connectivity = 'STALE';
    else connectivity = 'OFFLINE';
  }

  const calmEnteredMs = snapshot.calmCornerEnteredAt
    ? Date.parse(snapshot.calmCornerEnteredAt)
    : NaN;
  const calmCornerDurationSeconds =
    snapshot.inCalmCorner && !Number.isNaN(calmEnteredMs)
      ? Math.max(0, Math.floor((nowMs - calmEnteredMs) / 1000))
      : 0;

  if (snapshot.inCalmCorner) {
    return {
      status: 'IN_CALM_CORNER',
      reason: `Taking a self-paced Calm Corner break (${calmCornerDurationSeconds}s).`,
      connectivity,
      idleSeconds,
      calmCornerDurationSeconds,
    };
  }

  if (
    !snapshot.sessionId &&
    snapshot.hasCompletedRecentAssignment &&
    !snapshot.hasPendingAssignments
  ) {
    return {
      status: 'LESSON_COMPLETE',
      reason: 'Assigned learning queue completed.',
      connectivity,
      idleSeconds,
      calmCornerDurationSeconds: 0,
    };
  }

  if (snapshot.currentCardRetries >= NEEDS_PROMPT_RETRY_THRESHOLD) {
    return {
      status: 'NEEDS_PROMPT',
      reason: `${snapshot.currentCardRetries} retries on the current card.`,
      connectivity,
      idleSeconds,
      calmCornerDurationSeconds: 0,
    };
  }

  if (snapshot.sessionId && idleMs > NEEDS_PROMPT_IDLE_MS) {
    return {
      status: 'NEEDS_PROMPT',
      reason: `Idle for ${idleSeconds}s (> 45s threshold).`,
      connectivity,
      idleSeconds,
      calmCornerDurationSeconds: 0,
    };
  }

  return {
    status: 'ACTIVE',
    reason: snapshot.sessionId
      ? 'Actively engaged in current learning card.'
      : 'Ready to begin assigned learning activity.',
    connectivity,
    idleSeconds,
    calmCornerDurationSeconds: 0,
  };
}

/**
 * Publishes a minimal, PII-free notification to Supabase Realtime Broadcast REST API
 * when configured. Never blocks or fails command persistence if Realtime is unavailable.
 */
async function publishSupabaseRealtimeBroadcast(
  topic: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) {
    return false;
  }
  const url = `${config.SUPABASE_URL.replace(/\/+$/, '')}/realtime/v1/api/broadcast`;
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: config.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
        },
        body: JSON.stringify({
          messages: [
            {
              topic,
              event,
              payload,
            },
          ],
        }),
      }),
      2000,
      'supabase_realtime_broadcast',
    );
    return res.ok;
  } catch {
    return false;
  }
}

export class ClassroomService {
  constructor(
    private readonly studentRepo: IStudentRepository,
    private readonly commandRepo = new PrismaClassroomCommandRepository(),
  ) {}

  private async getAuthorizedStudents(actorId: string, actorRole: UserRole): Promise<Student[]> {
    const students =
      actorRole === 'ADMIN'
        ? await this.studentRepo.listAll()
        : await this.studentRepo.listByEducator(actorId);
    return students.filter((s) => s.isActive);
  }

  async issueCommand(
    actorId: string,
    actorRole: UserRole,
    input: IssueClassroomCommandInput,
  ): Promise<{ command: ClassroomCommandRecord; broadcastDispatched: boolean }> {
    if (input.targetScope === 'STUDENT') {
      if (!input.targetStudentId) {
        throw new ValidationError('targetStudentId is required when targetScope is STUDENT.');
      }
      const student = await this.studentRepo.findById(input.targetStudentId);
      if (!student) {
        throw new NotFoundError('Learner not found.');
      }
      if (actorRole !== 'ADMIN') {
        const assigned = await this.studentRepo.isEducatorAssigned(actorId, input.targetStudentId);
        if (!assigned) {
          throw new ForbiddenError('You are not assigned to this learner.');
        }
      }
    }

    if (input.targetScope === 'CLASSROOM' && !input.classroomGroup?.trim()) {
      throw new ValidationError('classroomGroup is required when targetScope is CLASSROOM.');
    }

    const ttlSeconds = Math.min(Math.max(15, input.ttlSeconds ?? 300), 3600);
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    // Persist BEFORE broadcast (ADR-0001)
    const command = await this.commandRepo.createCommand({
      issuerId: actorId,
      commandType: input.commandType,
      targetScope: input.targetScope,
      targetStudentId: input.targetStudentId,
      classroomGroup: input.classroomGroup?.trim(),
      payload: input.payload ?? {},
      expiresAt,
    });

    // Update active sessions immediately for GLOBAL_PAUSE / RESUME
    if (input.commandType === 'GLOBAL_PAUSE' || input.commandType === 'RESUME') {
      const authorizedStudents = await this.getAuthorizedStudents(actorId, actorRole);
      const targetIds = authorizedStudents
        .filter((s) => {
          if (input.targetScope === 'STUDENT') return s.id === input.targetStudentId;
          if (input.targetScope === 'CLASSROOM') return s.classroomGroup === input.classroomGroup;
          return true;
        })
        .map((s) => s.id);

      if (targetIds.length > 0) {
        await prisma.session.updateMany({
          where: { studentId: { in: targetIds }, endedAt: null },
          data: {
            pausedByTeacherAt: input.commandType === 'GLOBAL_PAUSE' ? new Date() : null,
          },
        });
      }
    }

    await recordAudit({
      userId: actorId,
      action: `CLASSROOM_COMMAND_${input.commandType}`,
      resource:
        input.targetScope === 'STUDENT'
          ? `student:${input.targetStudentId}`
          : `classroom:${input.classroomGroup ?? 'all_assigned'}`,
      details: `Issued ${input.commandType} (commandId=${command.id}, expiresAt=${command.expiresAt})`,
    });

    const topic =
      input.targetScope === 'STUDENT'
        ? `classroom:student:${input.targetStudentId}`
        : `classroom:educator:${actorId}`;
    const broadcastDispatched = await publishSupabaseRealtimeBroadcast(topic, 'classroom_command', {
      commandId: command.id,
      commandType: command.commandType,
      targetScope: command.targetScope,
      targetStudentId: command.targetStudentId ?? null,
      classroomGroup: command.classroomGroup ?? null,
      issuedAt: command.issuedAt,
      expiresAt: command.expiresAt,
      payload: command.payload,
    });

    return { command, broadcastDispatched };
  }

  async getActiveCommandsForStudent(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
  ): Promise<ClassroomCommandRecord[]> {
    const student = await this.studentRepo.findById(studentId);
    if (!student) {
      throw new NotFoundError('Learner not found.');
    }
    if (actorRole !== 'ADMIN') {
      const assigned = await this.studentRepo.isEducatorAssigned(actorId, studentId);
      if (!assigned) {
        throw new ForbiddenError('You are not assigned to this learner.');
      }
    }
    return this.commandRepo.listActiveCommandsForStudent(
      student.id,
      student.classroomGroup,
      student.assignedEducators,
    );
  }

  async acknowledgeCommand(
    actorId: string,
    actorRole: UserRole,
    input: { commandId: string; studentId: string; deviceId: string; latencyMs?: number },
  ): Promise<ClassroomCommandAckRecord> {
    if (actorRole !== 'ADMIN') {
      const assigned = await this.studentRepo.isEducatorAssigned(actorId, input.studentId);
      if (!assigned) {
        throw new ForbiddenError('You are not assigned to this learner.');
      }
    }
    return this.commandRepo.acknowledgeCommand(input);
  }

  async getLiveClassroomMonitor(
    actorId: string,
    actorRole: UserRole,
    now: Date = new Date(),
  ): Promise<{
    generatedAt: string;
    realtimeTransport: 'supabase_broadcast' | 'polling_fallback';
    learners: LiveLearnerMonitorItem[];
    recentCommands: ClassroomCommandRecord[];
  }> {
    const students = await this.getAuthorizedStudents(actorId, actorRole);
    const studentIds = students.map((s) => s.id);
    const nowMs = now.getTime();

    const [activeSessions, assignments, recentCommands] = await Promise.all([
      studentIds.length > 0
        ? prisma.session.findMany({
            where: { studentId: { in: studentIds }, endedAt: null },
            orderBy: { startedAt: 'desc' },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? prisma.assignment.findMany({
            where: { studentId: { in: studentIds } },
            select: { studentId: true, status: true, activityId: true },
          })
        : Promise.resolve([]),
      this.commandRepo.listRecentCommandsForEducator(actorId, 10),
    ]);

    const activityIds = Array.from(
      new Set(
        activeSessions.map((s) => s.currentActivityId).filter((id): id is string => Boolean(id)),
      ),
    );
    const activities =
      activityIds.length > 0
        ? await prisma.activity.findMany({
            where: { id: { in: activityIds } },
            select: { id: true, title: true },
          })
        : [];
    const activityTitleById = new Map(activities.map((a) => [a.id, a.title]));

    const latestSessionByStudent = new Map<string, (typeof activeSessions)[number]>();
    for (const s of activeSessions) {
      if (!latestSessionByStudent.has(s.studentId)) {
        latestSessionByStudent.set(s.studentId, s);
      }
    }

    const learners: LiveLearnerMonitorItem[] = students.map((student) => {
      const session = latestSessionByStudent.get(student.id);
      const stuAssignments = assignments.filter((a) => a.studentId === student.id);
      const hasPendingAssignments = stuAssignments.some((a) => a.status !== 'COMPLETED');
      const hasCompletedRecentAssignment = stuAssignments.some((a) => a.status === 'COMPLETED');

      const computed = computeLiveLearnerStatus(
        {
          studentId: student.id,
          sessionId: session?.id,
          currentActivityId: session?.currentActivityId ?? undefined,
          currentActivityTitle: session?.currentActivityId
            ? activityTitleById.get(session.currentActivityId)
            : undefined,
          currentCardId: session?.currentCardId ?? undefined,
          currentCardRetries: session?.currentCardRetries ?? 0,
          inCalmCorner: session?.inCalmCorner ?? false,
          calmCornerEnteredAt: session?.calmCornerEnteredAt?.toISOString() ?? null,
          pausedByTeacherAt: session?.pausedByTeacherAt?.toISOString() ?? null,
          lastHeartbeatAt: (session?.lastHeartbeatAt ?? session?.startedAt)?.toISOString() ?? null,
          hasCompletedRecentAssignment,
          hasPendingAssignments,
        },
        nowMs,
      );

      return {
        studentId: student.id,
        displayName: student.displayName,
        avatarColor: student.avatarColor,
        developmentalTier: student.developmentalTier ?? 'PRIMARY',
        classroomGroup: student.classroomGroup,
        status: computed.status,
        statusReason: computed.reason,
        connectivity: computed.connectivity,
        sessionId: session?.id,
        currentActivityId: session?.currentActivityId ?? undefined,
        currentActivityTitle: session?.currentActivityId
          ? activityTitleById.get(session.currentActivityId)
          : undefined,
        currentCardId: session?.currentCardId ?? undefined,
        currentCardRetries: session?.currentCardRetries ?? 0,
        idleSeconds: computed.idleSeconds,
        inCalmCorner: session?.inCalmCorner ?? false,
        calmCornerDurationSeconds: computed.calmCornerDurationSeconds,
        pausedByTeacher: Boolean(session?.pausedByTeacherAt),
        lastEventAt: (session?.lastHeartbeatAt ?? session?.startedAt)?.toISOString(),
        activeSensoryConfig: student.preferences.sensoryConfig ?? DEFAULT_SENSORY_CONFIG,
      };
    });

    return {
      generatedAt: now.toISOString(),
      realtimeTransport:
        config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
          ? 'supabase_broadcast'
          : 'polling_fallback',
      learners,
      recentCommands,
    };
  }
}
