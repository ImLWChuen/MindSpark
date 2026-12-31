/**
 * server/src/service/progress_service
 * Responsibility: Progress report calculation, session comparison, educator observation notes,
 * and educator dashboard summary aggregation (UC-12..UC-14).
 */
import type {
  AssistanceLevel,
  DifficultyLevel,
  EducatorNote,
  ObservationCategory,
  ProgressRecord,
  RewardSummary,
  SessionComparisonEntry,
  Student,
  UserRole,
} from '@shared/models/index.js';
import type {
  ActivityProgressSummary,
  CategoryProgressSummary,
  DashboardDailySession,
  DashboardRecentActivityItem,
  DashboardSummaryResponse,
  LearnerProgressOverviewItem,
  ProgressClassificationThresholds,
  ProgressOverviewResponse,
  ReportRange,
  SessionComparisonReport,
  SessionProgressSummary,
  StudentProgressReport,
  TeacherReportComments,
} from '@shared/types/index.js';
import {
  DEFAULT_REPORT_TIMEZONE,
  formatIsoWeek,
  getLocalDateKeyInTimeZone,
  resolveReportWindow,
} from '@shared/utils/reportWindow.js';
import { notificationService } from '@service/notification_service/index.js';
import {
  DEFAULT_CLASSIFICATION_THRESHOLDS,
  REPORT_THRESHOLDS_GOAL_SENTINEL,
  TEACHER_COMMENT_GOAL_SENTINEL,
  computeAssistanceDistribution,
  computeComparableHistoryGroups,
  computeSkillProgressList,
  countDistinctSessions,
  normalizeThresholds,
  parseTeacherCommentEnvelope,
  parseThresholdsEnvelope,
  serializeTeacherCommentEnvelope,
  serializeThresholdsEnvelope,
  weightedPct,
} from '@shared/utils/reportingMetrics.js';
import type {
  IActivityRepository,
  IProgressRepository,
  IStudentRepository,
  OverviewAttemptRow,
  ReportAttemptRow,
} from '@data/repositories/index.js';
import type {
  PrismaCatalogRepository,
  PrismaCurriculumRepository,
} from '@data/repositories/classroom.repositories.js';
import type { PrismaDashboardRepository } from '@data/repositories/prisma.repositories.js';
import { config } from '@infra/configuration/index.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { EDUCATOR_NOTE_MAX_LENGTH } from '@shared/models/index.js';

export const PROGRESS_SERVICE_PACKAGE = 'service.progress_service';

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export class ProgressService {
  constructor(
    private readonly studentRepo: IStudentRepository,
    private readonly activityRepo: IActivityRepository,
    private readonly dashboardRepo: PrismaDashboardRepository,
  ) {}

  async getDashboardSummary(
    actorId: string,
    actorRole: UserRole,
    now: Date = new Date(),
    recordTiming?: (phase: string, durationMs: number) => void,
    options?: { activitiesSummary?: boolean },
  ): Promise<DashboardSummaryResponse> {
    const measure = async <T>(phase: string, task: () => Promise<T>): Promise<T> => {
      const started = performance.now();
      try {
        return await task();
      } finally {
        recordTiming?.(phase, performance.now() - started);
      }
    };
    // The activity catalog and learner roster do not depend on each other. Start
    // both reads together so roster latency does not hold up catalog loading.
    const [students, activities] = await Promise.all([
      measure('roster', () =>
        actorRole === 'ADMIN'
          ? this.studentRepo.listAll()
          : this.studentRepo.listByEducator(actorId),
      ),
      measure('catalog', () =>
        this.activityRepo.list(options?.activitiesSummary ? { summary: true } : undefined),
      ),
    ]);
    const activeStudents = students.filter((s) => s.isActive);
    const studentIds = activeStudents.map((s) => s.id);

    const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startDay = new Date(endDay);
    startDay.setDate(endDay.getDate() - 6);

    const appTz = config.APP_TIMEZONE || DEFAULT_REPORT_TIMEZONE;
    const currentIsoWeek = formatIsoWeek(now, appTz);
    const isoWeekWindow = resolveReportWindow({ week: currentIsoWeek, timeZone: appTz, now });

    const isoWeekStart = isoWeekWindow.start ?? startDay;
    const isoWeekEnd = isoWeekWindow.end ?? endDay;
    const attemptsWindowStart = startDay < isoWeekStart ? startDay : isoWeekStart;
    const [assignments, recentAttempts, dashboardWindowAttempts, educatorsCount] =
      await Promise.all([
        measure('assignments', () => this.dashboardRepo.listAssignmentsForStudents(studentIds)),
        measure('recent', () =>
          this.dashboardRepo.listAttemptsForStudents(studentIds, { limit: 6 }),
        ),
        measure('attempts', () =>
          this.dashboardRepo.listAttemptsForStudents(studentIds, { since: attemptsWindowStart }),
        ),
        actorRole === 'ADMIN'
          ? measure('educators', () => this.dashboardRepo.countActiveEducators())
          : Promise.resolve(undefined),
      ]);

    // The 7-day cards and weekly notification use overlapping attempt windows.
    // Read the union once and split it in memory instead of issuing two scans.
    const windowAttempts = dashboardWindowAttempts.filter(
      (attempt) => new Date(attempt.startedAt) >= startDay,
    );
    const isoWeekAttempts = dashboardWindowAttempts.filter((attempt) => {
      const startedAt = new Date(attempt.startedAt);
      return startedAt >= isoWeekStart && startedAt < isoWeekEnd;
    });

    const dayBuckets = new Map<string, DashboardDailySession>();
    for (let offset = 0; offset < 7; offset += 1) {
      const d = new Date(startDay);
      d.setDate(startDay.getDate() + offset);
      const key = toLocalDateKey(d);
      dayBuckets.set(key, {
        date: key,
        dayLabel: d.toLocaleDateString('en-US', { weekday: 'short' }),
        fullDateLabel: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        completedCount: 0,
      });
    }

    const completedWindowAttempts = windowAttempts.filter(
      (attempt) => attempt.status === 'COMPLETED',
    );
    const activeLearnerIds = new Set<string>();
    let totalCompleted = 0;

    for (const attempt of completedWindowAttempts) {
      const occurred = new Date(attempt.completedAt ?? attempt.startedAt);
      const key = toLocalDateKey(occurred);
      const bucket = dayBuckets.get(key);
      if (bucket) {
        bucket.completedCount += 1;
        totalCompleted += 1;
        activeLearnerIds.add(attempt.studentId);
      }
    }

    const recentActivity: DashboardRecentActivityItem[] = recentAttempts.map((attempt) => ({
      id: attempt.id,
      studentId: attempt.studentId,
      studentName: attempt.studentName,
      studentAvatarColor: attempt.studentAvatarColor,
      studentAvatarEmoji: attempt.studentAvatarEmoji,
      activityId: attempt.activityId,
      activityTitle: attempt.activityTitle,
      difficulty: attempt.difficulty,
      status: attempt.status,
      accuracy: attempt.accuracy,
      correctCount: attempt.correctCount,
      totalQuestions: attempt.totalQuestions,
      occurredAt: attempt.completedAt ?? attempt.startedAt,
    }));

    // Compute ISO-week notification counts using the exact same Mon-Sun window opened by the notification link
    const completedIsoWeekAttempts = isoWeekAttempts.filter(
      (attempt) => attempt.status === 'COMPLETED',
    );
    const isoWeekActiveLearners = new Set(completedIsoWeekAttempts.map((a) => a.studentId));
    await measure('weekly', async () => {
      if (completedIsoWeekAttempts.length > 0) {
        await notificationService.ensureWeeklyReportReady({
          userId: actorId,
          week: currentIsoWeek,
          completedCount: completedIsoWeekAttempts.length,
          activeLearnersCount: isoWeekActiveLearners.size,
        });
      }
    });

    return {
      students: activeStudents,
      ...(educatorsCount !== undefined ? { educatorsCount } : {}),
      activities,
      weeklySummary: {
        completedActivitiesCount: totalCompleted,
        activeLearnersCount: activeLearnerIds.size,
        periodStart: toLocalDateKey(startDay),
        periodEnd: toLocalDateKey(endDay),
      },
      dailySessions: {
        startDate: toLocalDateKey(startDay),
        endDate: toLocalDateKey(endDay),
        totalCompleted,
        days: Array.from(dayBuckets.values()),
      },
      recentActivity,
      assignments,
    };
  }
}

// ---------------------------------------------------------------------------
// Module 5 — Progress tracking, reports and educator observations (UC-13..UC-15)
// ---------------------------------------------------------------------------

const RANGE_DAYS: Record<Exclude<ReportRange, 'all'>, number> = { '7d': 7, '30d': 30, '90d': 90 };

/** Start of the reporting window (local midnight, inclusive), or undefined for "all". */
export function rangeStart(range: ReportRange, now: Date = new Date()): Date | undefined {
  if (range === 'all') return undefined;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - (RANGE_DAYS[range] - 1));
  return start;
}

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function occurredAt(row: Pick<ReportAttemptRow, 'startedAt' | 'completedAt'>): string {
  return row.completedAt ?? row.startedAt;
}

function latestAssistance(notes: EducatorNote[]): AssistanceLevel | undefined {
  return notes.length > 0 ? notes[notes.length - 1].assistanceLevel : undefined;
}

export function toComparisonEntry(row: ReportAttemptRow): SessionComparisonEntry {
  return {
    attemptId: row.id,
    sessionId: row.sessionId,
    activityId: row.activityId,
    activityCode: row.activityCode,
    activityTitle: row.activityTitle,
    activityType: row.activityType,
    skillCategory: row.skillCategory,
    subject: row.subject,
    difficulty: row.difficulty,
    status: row.status,
    accuracy: row.accuracy,
    correctCount: row.correctCount,
    totalQuestions: row.totalQuestions,
    retries: row.retries,
    startedAt: row.startedAt,
    completedAt: occurredAt(row),
    educatorNotes: row.educatorNotes,
  };
}

/** Accuracy change between the first and latest COMPLETED attempts (oldest-first input). */
export function accuracyTrend(
  chronological: Array<Pick<ReportAttemptRow, 'status' | 'accuracy'>>,
): number {
  const completed = chronological.filter((a) => a.status === 'COMPLETED');
  if (completed.length < 2) return 0;
  return round1(completed[completed.length - 1].accuracy - completed[0].accuracy);
}

export function summariseByActivity(rows: ReportAttemptRow[]): ActivityProgressSummary[] {
  const groups = new Map<string, ReportAttemptRow[]>();
  for (const row of rows) {
    const key = `${row.activityId}:${row.difficulty}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const summaries: ActivityProgressSummary[] = [];
  for (const list of groups.values()) {
    const chronological = [...list].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const latest = chronological[chronological.length - 1];
    const completed = chronological.filter((a) => a.status === 'COMPLETED');
    const totalCorrect = completed.reduce((sum, a) => sum + a.correctCount, 0);
    const totalQuestions = completed.reduce((sum, a) => sum + a.totalQuestions, 0);
    const weighted = weightedPct(totalCorrect, totalQuestions);
    summaries.push({
      activityId: latest.activityId,
      activityCode: latest.activityCode,
      activityTitle: latest.activityTitle,
      activityType: latest.activityType,
      skillCategory: latest.skillCategory,
      difficulty: latest.difficulty,
      attemptsCount: chronological.length,
      completedCount: completed.length,
      latestAttemptId: latest.id,
      latestAccuracy: latest.accuracy,
      latestCorrectCount: latest.correctCount,
      latestTotalQuestions: latest.totalQuestions,
      latestAssistanceLevel: latestAssistance(latest.educatorNotes),
      bestAccuracy: completed.length > 0 ? Math.max(...completed.map((a) => a.accuracy)) : 0,
      averageAccuracy: weighted ?? 0,
      totalCorrect,
      totalQuestions,
      accuracyTrendDelta: accuracyTrend(chronological),
      lastAttemptAt: occurredAt(latest),
    });
  }
  return summaries.sort((a, b) => b.lastAttemptAt.localeCompare(a.lastAttemptAt));
}

export function summariseByCategory(rows: ReportAttemptRow[]): CategoryProgressSummary[] {
  const categories: Array<'LITERACY' | 'NUMERACY' | 'VISUAL_MATCHING'> = [
    'LITERACY',
    'NUMERACY',
    'VISUAL_MATCHING',
  ];
  return categories.map((category) => {
    const group = rows.filter((r) => r.activityType === category);
    const completed = group.filter((r) => r.status === 'COMPLETED');
    const totalCorrect = completed.reduce((sum, a) => sum + a.correctCount, 0);
    const totalQuestions = completed.reduce((sum, a) => sum + a.totalQuestions, 0);
    return {
      category,
      attemptsCount: group.length,
      completedCount: completed.length,
      averageAccuracy: weightedPct(totalCorrect, totalQuestions) ?? 0,
      totalCorrect,
      totalQuestions,
    };
  });
}

export function summariseBySession(
  rows: ReportAttemptRow[],
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): SessionProgressSummary[] {
  const groups = new Map<string, SessionProgressSummary>();
  const sorted = [...rows].sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  for (const row of sorted) {
    const key =
      row.sessionId ?? `day:${getLocalDateKeyInTimeZone(new Date(row.startedAt), timeZone)}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        sessionId: row.sessionId,
        startedAt: row.sessionStartedAt ?? row.startedAt,
        endedAt: row.sessionEndedAt,
        attemptsCount: 0,
        completedCount: 0,
        correctCount: 0,
        totalQuestions: 0,
        averageAccuracy: 0,
        notesCount: 0,
        attemptIds: [],
      };
      groups.set(key, group);
    }
    group.attemptsCount += 1;
    group.notesCount += row.educatorNotes.length;
    group.attemptIds.push(row.id);
    if (row.status === 'COMPLETED') {
      group.completedCount += 1;
      group.correctCount += row.correctCount;
      group.totalQuestions += row.totalQuestions;
    }
  }

  for (const group of groups.values()) {
    group.averageAccuracy = weightedPct(group.correctCount, group.totalQuestions) ?? 0;
  }
  return Array.from(groups.values()).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function buildProgressRecord(
  studentId: string,
  rows: ReportAttemptRow[],
  sessionsCount: number,
  rewards: RewardSummary,
): ProgressRecord {
  const completed = rows.filter((r) => r.status === 'COMPLETED');
  const totalCorrect = completed.reduce((sum, r) => sum + r.correctCount, 0);
  const totalQuestions = completed.reduce((sum, r) => sum + r.totalQuestions, 0);
  const weighted = weightedPct(totalCorrect, totalQuestions);
  const allNotes = rows.flatMap((r) => r.educatorNotes);
  const assistance = computeAssistanceDistribution(rows, allNotes);
  const lastSessionAt = rows.reduce<string | undefined>((latest, r) => {
    const at = occurredAt(r);
    return !latest || at > latest ? at : latest;
  }, undefined);
  return {
    studentId,
    totalAttempts: rows.length,
    completedAttempts: completed.length,
    incompleteAttempts: rows.length - completed.length,
    averageAccuracy: weighted ?? 0,
    weightedAccuracyPct: weighted,
    completionRatePct: weightedPct(completed.length, rows.length),
    totalCorrect,
    totalQuestions,
    totalRetries: rows.reduce((sum, r) => sum + r.retries, 0),
    sessionsCount,
    notesCount: allNotes.length,
    totalStarsEarned: rewards.totalStars,
    lastSessionAt,
    independentCount: assistance.independentResponses,
    knownAssistanceCount: assistance.knownAssistanceResponses,
    missingAssistanceCount: assistance.missingAssistanceResponses,
    independentRatePct: assistance.independentRatePct,
    retryResponsesCount: assistance.retryResponses,
    scoredResponsesCount: assistance.totalScoredResponses,
    retryRatePct: assistance.retryRatePct,
  };
}

export function summariseLearner(
  student: Pick<
    Student,
    | 'id'
    | 'displayName'
    | 'avatarColor'
    | 'avatarEmoji'
    | 'ageGroup'
    | 'developmentalTier'
    | 'schoolLevel'
  >,
  rows: OverviewAttemptRow[],
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): LearnerProgressOverviewItem {
  const completed = rows.filter((r) => r.status === 'COMPLETED');
  const totalCorrect = completed.reduce((sum, r) => sum + (r.correctCount ?? 0), 0);
  const totalQuestions = completed.reduce((sum, r) => sum + (r.totalQuestions ?? 0), 0);
  const weightedAccuracy =
    totalQuestions > 0
      ? weightedPct(totalCorrect, totalQuestions)
      : completed.length > 0
        ? round1(completed.reduce((sum, r) => sum + r.accuracy, 0) / completed.length)
        : null;
  const lastAttemptAt = rows.reduce<string | undefined>((latest, r) => {
    const at = r.completedAt ?? r.startedAt;
    return !latest || at > latest ? at : latest;
  }, undefined);
  const lastObservationAt = rows.reduce<string | undefined>((latest, r) => {
    if (!r.lastNoteAt) return latest;
    return !latest || r.lastNoteAt > latest ? r.lastNoteAt : latest;
  }, undefined);

  return {
    studentId: student.id,
    displayName: student.displayName,
    avatarColor: student.avatarColor,
    avatarEmoji: student.avatarEmoji,
    ageGroup: student.ageGroup,
    developmentalTier: student.developmentalTier,
    schoolLevel: student.schoolLevel,
    attemptsCount: rows.length,
    completedCount: completed.length,
    sessionsCount: countDistinctSessions(rows, timeZone),
    notesCount: rows.reduce((sum, r) => sum + r.notesCount, 0),
    totalCorrect,
    totalQuestions,
    averageAccuracy: weightedAccuracy,
    lastAttemptAt,
    lastObservationAt,
    attemptsWithoutNotes: rows.filter((r) => r.notesCount === 0).length,
  };
}

export interface AddNoteInput {
  clientId?: string;
  assistanceLevel: AssistanceLevel;
  category?: ObservationCategory;
  text: string;
}

export interface ReportQueryOptions {
  week?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
  assignedEducatorName?: string;
  now?: Date;
}

export class ProgressReportService {
  constructor(
    private readonly studentRepo: IStudentRepository,
    private readonly progressRepo: IProgressRepository,
    private readonly curriculumRepo?: PrismaCurriculumRepository,
    private readonly catalogRepo?: PrismaCatalogRepository,
  ) {}

  private async assertStudentAccess(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
  ): Promise<Student> {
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
    return student;
  }

  async getOverview(
    actorId: string,
    actorRole: UserRole,
    range: ReportRange,
    nowOrOptions: Date | ReportQueryOptions = new Date(),
  ): Promise<ProgressOverviewResponse> {
    const opts: ReportQueryOptions =
      nowOrOptions instanceof Date ? { now: nowOrOptions } : nowOrOptions;
    const now = opts.now ?? new Date();
    let window;
    try {
      window = resolveReportWindow({
        range,
        week: opts.week,
        startDate: opts.startDate,
        endDate: opts.endDate,
        timeZone: opts.timeZone || config.APP_TIMEZONE,
        now,
      });
    } catch (err) {
      throw new ValidationError(err instanceof Error ? err.message : 'Invalid reporting period.');
    }

    const students = (
      actorRole === 'ADMIN'
        ? await this.studentRepo.listAll()
        : await this.studentRepo.listByEducator(actorId)
    ).filter((s) => s.isActive);

    const rows = await this.progressRepo.listOverviewAttempts(
      students.map((s) => s.id),
      window.start || window.end ? { start: window.start, end: window.end } : undefined,
    );
    const byStudent = new Map<string, OverviewAttemptRow[]>();
    for (const row of rows) {
      const list = byStudent.get(row.studentId) ?? [];
      list.push(row);
      byStudent.set(row.studentId, list);
    }

    const learners = students
      .map((s) => summariseLearner(s, byStudent.get(s.id) ?? [], window.timeZone))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

    return {
      range: window.range,
      week: window.week,
      startDate: window.startDate,
      endDate: window.endDate,
      timeZone: window.timeZone,
      periodLabel: window.label,
      periodStartDate: window.periodStartDate,
      periodEndDate: window.periodEndDate,
      generatedAt: now.toISOString(),
      learners,
    };
  }

  async getStudentReport(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    range: ReportRange,
    nowOrOptions: Date | ReportQueryOptions = new Date(),
  ): Promise<StudentProgressReport> {
    const opts: ReportQueryOptions =
      nowOrOptions instanceof Date ? { now: nowOrOptions } : nowOrOptions;
    const now = opts.now ?? new Date();
    let window;
    try {
      window = resolveReportWindow({
        range,
        week: opts.week,
        startDate: opts.startDate,
        endDate: opts.endDate,
        timeZone: opts.timeZone || config.APP_TIMEZONE,
        now,
      });
    } catch (err) {
      throw new ValidationError(err instanceof Error ? err.message : 'Invalid reporting period.');
    }

    const student = await this.assertStudentAccess(actorId, actorRole, studentId);
    const dateWindow =
      window.start || window.end ? { start: window.start, end: window.end } : undefined;
    const [rows, rewards, rawGoals] = await Promise.all([
      this.progressRepo.listReportAttempts(studentId, dateWindow),
      this.progressRepo.getRewardSummary(studentId, dateWindow),
      this.curriculumRepo
        ? this.curriculumRepo.listIepGoalsByStudent(studentId).catch(() => [])
        : Promise.resolve([]),
    ]);

    const commentRow = rawGoals.find((g) => g.title === TEACHER_COMMENT_GOAL_SENTINEL);
    const teacherComments = (commentRow
      ? parseTeacherCommentEnvelope(commentRow.description)
      : null) ?? {
      comments: '',
      nextTeachingSteps: '',
    };

    const thresholdRow = rawGoals.find((g) => g.title === REPORT_THRESHOLDS_GOAL_SENTINEL);
    const thresholds =
      (thresholdRow ? parseThresholdsEnvelope(thresholdRow.description) : null) ??
      DEFAULT_CLASSIFICATION_THRESHOLDS;

    const sessions = summariseBySession(rows, window.timeZone);
    const summary = buildProgressRecord(studentId, rows, sessions.length, rewards);
    const allNotes = rows.flatMap((r) => r.educatorNotes);
    const independence = computeAssistanceDistribution(rows, allNotes);
    const skillProgress = computeSkillProgressList(rows, thresholds, window.timeZone);
    const historicalComparisons = computeComparableHistoryGroups(rows);

    return {
      student,
      assignedEducatorName: opts.assignedEducatorName,
      range: window.range,
      week: window.week,
      startDate: window.startDate,
      endDate: window.endDate,
      timeZone: window.timeZone,
      periodLabel: window.label,
      periodStartDate: window.periodStartDate,
      periodEndDate: window.periodEndDate,
      generatedAt: now.toISOString(),
      thresholds,
      summary,
      rewards,
      categories: summariseByCategory(rows),
      skillProgress,
      independence,
      historicalComparisons,
      activities: summariseByActivity(rows),
      sessions,
      recentAttempts: rows.map(toComparisonEntry),
      teacherComments,
    };
  }

  async getSessionComparison(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    activityId: string,
    difficulty: DifficultyLevel,
  ): Promise<SessionComparisonReport> {
    await this.assertStudentAccess(actorId, actorRole, studentId);
    const rows = (await this.progressRepo.listReportAttempts(studentId))
      .filter((r) => r.activityId === activityId && r.difficulty === difficulty)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

    if (rows.length === 0) {
      throw new NotFoundError('No attempts recorded for this activity and difficulty.');
    }

    return {
      studentId,
      activityId,
      activityTitle: rows[0].activityTitle,
      difficulty,
      sessions: rows.map(toComparisonEntry),
      accuracyTrendDelta: accuracyTrend(rows),
    };
  }

  async addNote(
    actorId: string,
    actorRole: UserRole,
    attemptId: string,
    input: AddNoteInput,
  ): Promise<{ note: EducatorNote; duplicate: boolean }> {
    const attempt = await this.progressRepo.findAttemptOwner(attemptId);
    if (!attempt) {
      throw new NotFoundError('Attempt not found.');
    }
    const student = await this.assertStudentAccess(actorId, actorRole, attempt.studentId);

    const text = input.text.trim();
    if (text.length > EDUCATOR_NOTE_MAX_LENGTH) {
      throw new ValidationError(
        `Observation must be ${EDUCATOR_NOTE_MAX_LENGTH} characters or fewer.`,
      );
    }

    if (input.clientId) {
      const existing = await this.progressRepo.findNoteByClientId(input.clientId.trim());
      if (existing) {
        if (
          existing.attemptId !== attemptId ||
          existing.studentId !== attempt.studentId ||
          existing.educatorId !== actorId
        ) {
          throw new ForbiddenError(
            'Observation clientId belongs to a different attempt or educator.',
          );
        }
        // Idempotent retry: ensure observation notification exists (deduped via obs:${userId}:${note.id})
        await notificationService.notifyObservationAdded({
          studentId: student.id,
          studentName: student.displayName,
          attemptId,
          noteId: existing.id,
          assistanceLevel: existing.assistanceLevel,
          educatorName: existing.educatorName,
          actorUserId: actorId,
        });
        return { note: existing, duplicate: true };
      }
    }

    const auditEntry = {
      userId: actorId,
      action: 'ADD_EDUCATOR_NOTE',
      resource: `attempt:${attemptId}`,
      details: `Observation (${input.assistanceLevel}) added for ${student.displayName}`,
    };

    const { note, duplicate } = await this.progressRepo.addEducatorNote(
      attempt.studentId,
      actorId,
      {
        attemptId,
        clientId: input.clientId,
        assistanceLevel: input.assistanceLevel,
        category: input.category,
        text,
      },
      auditEntry,
    );

    // Ensure persistent in-app notification is delivered on initial insert AND recoverable on retry
    // (NotificationService uses database-enforced dedupeKey `obs:${userId}:${note.id}` so replays never duplicate).
    await notificationService.notifyObservationAdded({
      studentId: student.id,
      studentName: student.displayName,
      attemptId,
      noteId: note.id,
      assistanceLevel: note.assistanceLevel,
      educatorName: note.educatorName,
      actorUserId: actorId,
    });

    return { note, duplicate };
  }

  async updateNote(
    actorId: string,
    actorRole: UserRole,
    noteId: string,
    input: { assistanceLevel?: AssistanceLevel; category?: ObservationCategory; text?: string },
  ): Promise<EducatorNote> {
    const note = await this.progressRepo.findNoteById(noteId);
    if (!note) {
      throw new NotFoundError('Observation not found.');
    }
    await this.assertStudentAccess(actorId, actorRole, note.studentId);
    if (actorRole !== 'ADMIN' && note.educatorId !== actorId) {
      throw new ForbiddenError('You can only edit observations you wrote.');
    }
    const cleanText = input.text !== undefined ? input.text.trim() : undefined;
    if (cleanText !== undefined && cleanText.length > EDUCATOR_NOTE_MAX_LENGTH) {
      throw new ValidationError(
        `Observation must be ${EDUCATOR_NOTE_MAX_LENGTH} characters or fewer.`,
      );
    }
    if (!this.progressRepo.updateEducatorNote) {
      throw new ValidationError('Observation editing is not supported by this repository.');
    }
    const updated = await this.progressRepo.updateEducatorNote(noteId, {
      assistanceLevel: input.assistanceLevel,
      category: input.category,
      text: cleanText,
    });
    await recordAudit({
      userId: actorId,
      action: 'UPDATE_EDUCATOR_NOTE',
      resource: `attempt:${note.attemptId}`,
      details: `Observation ${noteId} updated`,
    });
    return updated;
  }

  private async upsertSentinelGoal(
    studentId: string,
    actorId: string,
    sentinelTitle: string,
    description: string,
    targetMasteryPct = 85,
  ): Promise<void> {
    if (!this.curriculumRepo) {
      throw new ValidationError('Curriculum repository unavailable.');
    }
    const allGoals = await this.curriculumRepo.listIepGoalsByStudent(studentId);
    const existing = allGoals.find((g) => g.title === sentinelTitle);
    if (existing) {
      await this.curriculumRepo.updateIepGoal(existing.id, {
        description,
        status: 'ARCHIVED',
      });
    } else {
      const created = await this.curriculumRepo.createIepGoal({
        studentId,
        title: sentinelTitle,
        description,
        targetMasteryPct,
        createdById: actorId,
      });
      await this.curriculumRepo.updateIepGoal(created.id, { status: 'ARCHIVED' });
    }
  }

  async updateTeacherComments(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    actorName: string,
    input: { comments: string; nextTeachingSteps: string },
  ): Promise<TeacherReportComments> {
    await this.assertStudentAccess(actorId, actorRole, studentId);
    const payload: TeacherReportComments = {
      comments: input.comments.trim(),
      nextTeachingSteps: input.nextTeachingSteps.trim(),
      updatedBy: actorName,
      updatedAt: new Date().toISOString(),
    };
    await this.upsertSentinelGoal(
      studentId,
      actorId,
      TEACHER_COMMENT_GOAL_SENTINEL,
      serializeTeacherCommentEnvelope(payload),
    );
    await recordAudit({
      userId: actorId,
      action: 'UPDATE_TEACHER_REPORT_COMMENTS',
      resource: `student:${studentId}`,
      details: 'Updated teacher comments and next teaching steps',
    });
    return payload;
  }

  async updateThresholds(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    input: Partial<ProgressClassificationThresholds> & { applyToAll?: boolean },
  ): Promise<ProgressClassificationThresholds> {
    await this.assertStudentAccess(actorId, actorRole, studentId);
    const normalized = normalizeThresholds(input);
    const encoded = serializeThresholdsEnvelope(normalized);

    if (input.applyToAll) {
      const targetStudents = (
        actorRole === 'ADMIN'
          ? await this.studentRepo.listAll()
          : await this.studentRepo.listByEducator(actorId)
      ).filter((s) => s.isActive);
      const ids = Array.from(new Set([studentId, ...targetStudents.map((s) => s.id)]));
      for (const id of ids) {
        await this.upsertSentinelGoal(
          id,
          actorId,
          REPORT_THRESHOLDS_GOAL_SENTINEL,
          encoded,
          normalized.consistentMinPct,
        );
      }
    } else {
      await this.upsertSentinelGoal(
        studentId,
        actorId,
        REPORT_THRESHOLDS_GOAL_SENTINEL,
        encoded,
        normalized.consistentMinPct,
      );
    }

    await recordAudit({
      userId: actorId,
      action: 'UPDATE_REPORT_THRESHOLDS',
      resource: input.applyToAll ? 'cohort:assigned' : `student:${studentId}`,
      details: `Updated classification thresholds (Consistent >= ${normalized.consistentMinPct}%, Developing >= ${normalized.developingMinPct}%, Min ${normalized.minValidResponses} responses / ${normalized.minDistinctSessions} sessions)`,
    });
    return normalized;
  }

  async deleteNote(actorId: string, actorRole: UserRole, noteId: string): Promise<void> {
    const note = await this.progressRepo.findNoteById(noteId);
    if (!note) {
      throw new NotFoundError('Observation not found.');
    }
    await this.assertStudentAccess(actorId, actorRole, note.studentId);
    if (actorRole !== 'ADMIN' && note.educatorId !== actorId) {
      throw new ForbiddenError('You can only remove observations you wrote.');
    }

    await this.progressRepo.deleteNote(noteId);

    await recordAudit({
      userId: actorId,
      action: 'DELETE_EDUCATOR_NOTE',
      resource: `attempt:${note.attemptId}`,
      details: `Observation ${noteId} removed`,
    });
  }
}
