/**
 * server/src/service/progress_service
 * Responsibility: Progress report calculation, session comparison, educator observation notes,
 * and educator dashboard summary aggregation (UC-12..UC-14).
 */
import type { UserRole } from '@shared/models/index.js';
import type {
  DashboardDailySession,
  DashboardRecentActivityItem,
  DashboardSummaryResponse,
} from '@shared/types/index.js';
import type { IActivityRepository, IStudentRepository } from '@data/repositories/index.js';
import type { PrismaDashboardRepository } from '@data/repositories/prisma.repositories.js';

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

    const [activities, assignments, recentAttempts, windowAttempts] = await Promise.all([
      this.activityRepo.list(),
      this.dashboardRepo.listAssignmentsForStudents(studentIds),
      this.dashboardRepo.listAttemptsForStudents(studentIds, { limit: 6 }),
      this.dashboardRepo.listAttemptsForStudents(studentIds, { since: startDay }),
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
