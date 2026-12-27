/**
 * server/src/service/progress_service
 * Responsibility: Progress report calculation, session comparison, educator observation notes,
 * and educator dashboard summary aggregation (UC-12..UC-14).
 */
import type {
  AssistanceLevel,
  DifficultyLevel,
  EducatorNote,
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
  ProgressOverviewResponse,
  ReportRange,
  SessionComparisonReport,
  SessionProgressSummary,
  StudentProgressReport,
} from '@shared/types/index.js';
import {
  DEFAULT_REPORT_TIMEZONE,
  formatIsoWeek,
  getLocalDateKeyInTimeZone,
  resolveReportWindow,
} from '@shared/utils/reportWindow.js';
import { notificationService } from '@service/notification_service/index.js';
import {
  REPORT_SHARING_GOAL_SENTINEL,
  buildDeterministicNarrativeSummary,
  buildHomePracticeRecommendations,
  computeAssistanceBreakdown,
  countDistinctSessions,
  evaluateLearningGoals,
  parseReportSharingEnvelope,
  serializeReportSharingEnvelope,
  summarizeSkillDomains,
  summarizeStudentAccommodations,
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
  ): Promise<DashboardSummaryResponse> {
    const students =
      actorRole === 'ADMIN'
        ? await this.studentRepo.listAll()
        : await this.studentRepo.listByEducator(actorId);
    const activeStudents = students.filter((s) => s.isActive);
    const studentIds = activeStudents.map((s) => s.id);

    const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startDay = new Date(endDay);
    startDay.setDate(endDay.getDate() - 6);

    const appTz = config.APP_TIMEZONE || DEFAULT_REPORT_TIMEZONE;
    const currentIsoWeek = formatIsoWeek(now, appTz);
    const isoWeekWindow = resolveReportWindow({ week: currentIsoWeek, timeZone: appTz, now });

    const [activities, assignments, recentAttempts, windowAttempts, isoWeekAttempts] =
      await Promise.all([
        this.activityRepo.list(),
        this.dashboardRepo.listAssignmentsForStudents(studentIds),
        this.dashboardRepo.listAttemptsForStudents(studentIds, { limit: 6 }),
        this.dashboardRepo.listAttemptsForStudents(studentIds, { since: startDay }),
        this.dashboardRepo.listAttemptsForStudents(studentIds, {
          since: isoWeekWindow.start,
          until: isoWeekWindow.end,
        }),
      ]);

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
    if (completedIsoWeekAttempts.length > 0) {
      await notificationService.ensureWeeklyReportReady({
        userId: actorId,
        week: currentIsoWeek,
        completedCount: completedIsoWeekAttempts.length,
        activeLearnersCount: isoWeekActiveLearners.size,
      });
    }

    return {
      students: activeStudents,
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
  const assistance = computeAssistanceBreakdown(rows);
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
    notesCount: rows.reduce((sum, r) => sum + r.educatorNotes.length, 0),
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
    'id' | 'displayName' | 'avatarColor' | 'ageGroup' | 'developmentalTier' | 'schoolLevel'
  >,
  rows: OverviewAttemptRow[],
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
  goalsSummary?: { activeCount: number; achievedCount: number; label?: string },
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
    activeGoalsCount: goalsSummary?.activeCount,
    achievedGoalsCount: goalsSummary?.achievedCount,
    goalProgressLabel: goalsSummary?.label,
  };
}

export interface AddNoteInput {
  clientId?: string;
  assistanceLevel: AssistanceLevel;
  text: string;
}

export interface ReportQueryOptions {
  week?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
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

    const goalCountsByStudent = new Map<
      string,
      { activeCount: number; achievedCount: number; label?: string }
    >();
    if (this.curriculumRepo) {
      const allGoals = await Promise.all(
        students.map(async (s) => ({
          studentId: s.id,
          goals: (await this.curriculumRepo!.listIepGoalsByStudent(s.id)).filter(
            (g) => g.title !== REPORT_SHARING_GOAL_SENTINEL && g.status !== 'ARCHIVED',
          ),
        })),
      );
      for (const item of allGoals) {
        if (item.goals.length > 0) {
          const achievedCount = item.goals.filter((g) => g.status === 'ACHIEVED').length;
          goalCountsByStudent.set(item.studentId, {
            activeCount: item.goals.length,
            achievedCount,
            label: `${achievedCount}/${item.goals.length} goals achieved`,
          });
        }
      }
    }

    const learners = students
      .map((s) =>
        summariseLearner(
          s,
          byStudent.get(s.id) ?? [],
          window.timeZone,
          goalCountsByStudent.get(s.id),
        ),
      )
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

    const totals = {
      activeLearnersCount: learners.filter((l) => l.attemptsCount > 0).length,
      totalLearnersCount: learners.length,
      sessionsCount: learners.reduce((s, l) => s + (l.sessionsCount ?? 0), 0),
      completedAttempts: learners.reduce((s, l) => s + l.completedCount, 0),
      totalAttempts: learners.reduce((s, l) => s + l.attemptsCount, 0),
      observationsCount: learners.reduce((s, l) => s + (l.notesCount ?? 0), 0),
    };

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
      totals,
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
    const [rows, rewards, rawGoals, catalog] = await Promise.all([
      this.progressRepo.listReportAttempts(studentId, dateWindow),
      this.progressRepo.getRewardSummary(studentId, dateWindow),
      this.curriculumRepo
        ? this.curriculumRepo.listIepGoalsByStudent(studentId).catch(() => [])
        : Promise.resolve([]),
      this.catalogRepo
        ? this.catalogRepo.listHomePracticeActivities(student.developmentalTier).catch(() => [])
        : Promise.resolve([]),
    ]);

    const sharingRow = rawGoals.find((g) => g.title === REPORT_SHARING_GOAL_SENTINEL);
    const sharingPrefs = parseReportSharingEnvelope(sharingRow?.description);

    const sessions = summariseBySession(rows, window.timeZone);
    const summary = buildProgressRecord(studentId, rows, sessions.length, rewards);
    const assistanceBreakdown = computeAssistanceBreakdown(rows);
    const learningGoals = evaluateLearningGoals(rawGoals, rows, window.timeZone);
    const skillDomains = summarizeSkillDomains(rows, learningGoals, window.timeZone);
    const accommodationsSummary = summarizeStudentAccommodations(student);
    const baseNarrative = buildDeterministicNarrativeSummary({
      displayName: student.displayName,
      sessionsCount: sessions.length,
      completedAttempts: summary.completedAttempts,
      totalAttempts: summary.totalAttempts,
      totalCorrect: summary.totalCorrect,
      totalQuestions: summary.totalQuestions,
      assistance: assistanceBreakdown,
      domains: skillDomains,
      goals: learningGoals,
    });
    const narrativeSummary = sharingPrefs.customNarrative
      ? {
          strengths: sharingPrefs.customNarrative.strengths || baseNarrative.strengths,
          emergingSkills:
            sharingPrefs.customNarrative.emergingSkills || baseNarrative.emergingSkills,
          continuedPractice:
            sharingPrefs.customNarrative.continuedPractice || baseNarrative.continuedPractice,
          nextTeachingFocus:
            sharingPrefs.customNarrative.nextTeachingFocus || baseNarrative.nextTeachingFocus,
          editedByTeacher: true,
          updatedAt: sharingPrefs.customNarrative.updatedAt,
        }
      : baseNarrative;

    const fullCatalog =
      catalog.length > 0
        ? catalog
        : this.catalogRepo
          ? await this.catalogRepo.listHomePracticeActivities().catch(() => [])
          : [];
    const homePracticeRecommendations = buildHomePracticeRecommendations(
      fullCatalog.slice(0, 6),
      sharingPrefs.approvedHomePracticeCodes,
      sharingPrefs.homePracticeApprovedForParents,
    );

    const dataQualityNotices: string[] = [];
    if (assistanceBreakdown.missingAssistanceResponses > 0) {
      dataQualityNotices.push(
        `${assistanceBreakdown.missingAssistanceResponses} response(s) had unrecorded assistance metadata and were excluded from the independence rate rather than marked independent.`,
      );
    }
    if (summary.sessionsCount > 0 && summary.sessionsCount < 3) {
      dataQualityNotices.push(
        `Only ${summary.sessionsCount} session(s) recorded in this period. Collect at least 3 repeated observations before finalizing skill trends.`,
      );
    }

    return {
      student,
      range: window.range,
      week: window.week,
      startDate: window.startDate,
      endDate: window.endDate,
      timeZone: window.timeZone,
      periodLabel: window.label,
      periodStartDate: window.periodStartDate,
      periodEndDate: window.periodEndDate,
      generatedAt: now.toISOString(),
      summary,
      rewards,
      categories: summariseByCategory(rows),
      activities: summariseByActivity(rows),
      sessions,
      recentAttempts: rows.map(toComparisonEntry),
      assistanceBreakdown,
      skillDomains,
      learningGoals,
      accommodationsSummary,
      narrativeSummary,
      homePracticeRecommendations,
      homePracticeApprovedForParents: sharingPrefs.homePracticeApprovedForParents,
      homePracticeApprovedBy: sharingPrefs.approvedBy,
      homePracticeApprovedAt: sharingPrefs.approvedAt,
      dataQualityNotices,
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
    input: { assistanceLevel?: AssistanceLevel; text?: string },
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

  async updateReportSharingPreferences(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    actorName: string,
    input: {
      approvedHomePracticeCodes?: string[];
      homePracticeApprovedForParents?: boolean;
      customNarrative?: Partial<import('@shared/types/index.js').ReportNarrativeSummary> | null;
    },
  ): Promise<void> {
    await this.assertStudentAccess(actorId, actorRole, studentId);
    if (!this.curriculumRepo) {
      throw new ValidationError('Curriculum repository unavailable for saving report preferences.');
    }
    const allGoals = await this.curriculumRepo.listIepGoalsByStudent(studentId);
    const existing = allGoals.find((g) => g.title === REPORT_SHARING_GOAL_SENTINEL);
    const prev = parseReportSharingEnvelope(existing?.description);
    const nowIso = new Date().toISOString();

    const nextEncoded = serializeReportSharingEnvelope({
      approvedHomePracticeCodes: input.approvedHomePracticeCodes ?? prev.approvedHomePracticeCodes,
      homePracticeApprovedForParents:
        input.homePracticeApprovedForParents ?? prev.homePracticeApprovedForParents,
      approvedBy: input.homePracticeApprovedForParents !== undefined ? actorName : prev.approvedBy,
      approvedAt: input.homePracticeApprovedForParents !== undefined ? nowIso : prev.approvedAt,
      customNarrative:
        input.customNarrative === null
          ? undefined
          : input.customNarrative
            ? {
                ...prev.customNarrative,
                ...input.customNarrative,
                editedByTeacher: true,
                updatedAt: nowIso,
              }
            : prev.customNarrative,
    });

    if (existing) {
      await this.curriculumRepo.updateIepGoal(existing.id, {
        description: nextEncoded,
        status: 'ARCHIVED',
      });
    } else {
      const created = await this.curriculumRepo.createIepGoal({
        studentId,
        title: REPORT_SHARING_GOAL_SENTINEL,
        description: nextEncoded,
        targetMasteryPct: 80,
        createdById: actorId,
      });
      await this.curriculumRepo.updateIepGoal(created.id, { status: 'ARCHIVED' });
    }

    await recordAudit({
      userId: actorId,
      action: 'UPDATE_REPORT_SHARING',
      resource: `student:${studentId}`,
      details: 'Updated teacher report summary and parent home-practice approvals',
    });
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
