import { Prisma } from '@prisma/client';
import { prisma } from '@data/database_adapter/index.js';
import { PrismaCatalogRepository } from '@data/repositories/classroom.repositories.js';
import { config } from '@infra/configuration/index.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { notificationService } from '@service/notification_service/index.js';
import type {
  ActiveRewardTargetProgress,
  DevelopmentalTier,
  RewardCatalogItemRecord,
  RewardSummary,
  StudentRewardGoalRecord,
  UserRole,
} from '@shared/models/index.js';
import {
  getUnlockedStickers,
  RADIANT_COMPLETION_STARS,
  type RadiantLeaderboardEntry,
  type RadiantLeaderboardResponse,
} from '@shared/models/stickerCatalog.js';
import { DEFAULT_REPORT_TIMEZONE, getLocalDateKeyInTimeZone } from '@shared/utils/reportWindow.js';

export const FEEDBACK_SERVICE_PACKAGE = 'service.feedback_service';

export interface AwardAttemptInput {
  studentId: string;
  attemptId?: string;
  clientId?: string;
}

export interface AwardAttemptOutcome {
  starsEarned: number;
  pointsEarned: number;
  newlyUnlockedStickers: string[];
  summary: RewardSummary;
  alreadyAwarded: boolean;
}

type RewardSummaryTransaction = {
  status: string;
  rewardType: string;
  amount: number;
  badgeCode: string | null;
};

type RewardSummaryAttempt = { completedAt: Date | null; startedAt: Date };
type RewardSummaryGoal = {
  id: string;
  catalogItemId: string;
  catalogItem?: { starsRequired: number; code: string; name: string; iconKey: string };
};

export class FeedbackService {
  private readonly inFlightAwards = new Map<string, Promise<AwardAttemptOutcome>>();
  private readonly catalogRepo = new PrismaCatalogRepository();

  private async assertStudentAccess(actorId: string, actorRole: UserRole, studentId: string) {
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: { preferences: true },
    });
    if (!student || !student.isActive) {
      throw new NotFoundError('Learner not found or inactive.');
    }
    if (actorRole !== 'ADMIN') {
      const access = await prisma.educatorStudentAccess.findUnique({
        where: { educatorId_studentId: { educatorId: actorId, studentId } },
      });
      if (!access) {
        throw new ForbiddenError('You are not assigned to this learner.');
      }
    }
    return student;
  }

  private buildStudentRewardSummary(
    studentId: string,
    transactions: RewardSummaryTransaction[],
    completedAttempts: RewardSummaryAttempt[],
    activeGoal: RewardSummaryGoal | null,
  ): RewardSummary {
    let totalStars = 0;
    let totalPoints = 0;
    const badgeSet = new Set<string>();
    let hasProvisionalRewards = false;

    for (const tx of transactions) {
      if (tx.status === 'PROVISIONAL') hasProvisionalRewards = true;
      if (tx.rewardType === 'STAR') totalStars += tx.amount;
      if (tx.rewardType === 'POINT') totalPoints += tx.amount;
      if (tx.rewardType === 'BADGE' && tx.badgeCode) badgeSet.add(tx.badgeCode);
    }
    for (const sticker of getUnlockedStickers(totalStars)) badgeSet.add(sticker.code);

    const tz = config.APP_TIMEZONE || DEFAULT_REPORT_TIMEZONE;
    const distinctPracticeDays = new Set(
      completedAttempts.map((attempt) =>
        getLocalDateKeyInTimeZone(attempt.completedAt ?? attempt.startedAt, tz),
      ),
    );

    let activeTarget: ActiveRewardTargetProgress | null = null;
    if (activeGoal?.catalogItem) {
      const reqStars = Math.max(1, activeGoal.catalogItem.starsRequired);
      activeTarget = {
        goalId: activeGoal.id,
        catalogItemId: activeGoal.catalogItemId,
        code: activeGoal.catalogItem.code,
        name: activeGoal.catalogItem.name,
        iconKey: activeGoal.catalogItem.iconKey,
        starsRequired: reqStars,
        currentStars: totalStars,
        progressPct: Math.min(100, Math.round((totalStars / reqStars) * 100)),
        achieved: totalStars >= reqStars,
      };
    }

    return {
      studentId,
      totalStars,
      totalPoints,
      badges: Array.from(badgeSet),
      hasProvisionalRewards,
      cumulativePracticeDays: distinctPracticeDays.size,
      activeTarget,
    };
  }

  async getStudentRewardSummary(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
  ): Promise<RewardSummary> {
    await this.assertStudentAccess(actorId, actorRole, studentId);
    return this.loadStudentRewardSummary(studentId);
  }

  async getOwnLearnerRewardSummary(studentId: string): Promise<RewardSummary> {
    return this.loadStudentRewardSummary(studentId);
  }

  async getRadiantLeaderboard(studentId: string): Promise<RadiantLeaderboardResponse> {
    const [students, transactions] = await Promise.all([
      prisma.student.findMany({
        where: { isActive: true },
        select: {
          id: true,
          displayName: true,
          avatarColor: true,
          avatarEmoji: true,
        },
      }),
      prisma.rewardTransaction.findMany({
        where: { rewardType: { in: ['STAR', 'POINT'] } },
        select: { studentId: true, rewardType: true, amount: true },
      }),
    ]);

    const totals = new Map<string, { stars: number; points: number }>();
    for (const tx of transactions) {
      const entry = totals.get(tx.studentId) ?? { stars: 0, points: 0 };
      if (tx.rewardType === 'STAR') entry.stars += tx.amount;
      if (tx.rewardType === 'POINT') entry.points += tx.amount;
      totals.set(tx.studentId, entry);
    }

    const meTotals = totals.get(studentId) ?? { stars: 0, points: 0 };
    const unlocked = meTotals.stars >= RADIANT_COMPLETION_STARS;

    if (!unlocked) {
      return {
        unlocked: false,
        radiantRequiredStars: RADIANT_COMPLETION_STARS,
        currentLearnerRank: null,
        currentLearnerPoints: meTotals.points,
        currentLearnerStars: meTotals.stars,
        entries: [],
      };
    }

    const radiantLearners = students
      .map((stu) => {
        const t = totals.get(stu.id) ?? { stars: 0, points: 0 };
        return {
          studentId: stu.id,
          displayName: stu.displayName,
          avatarColor: stu.avatarColor,
          avatarEmoji: stu.avatarEmoji ?? undefined,
          totalStars: t.stars,
          totalPoints: t.points,
        };
      })
      .filter((row) => row.totalStars >= RADIANT_COMPLETION_STARS)
      .sort(
        (a, b) =>
          b.totalPoints - a.totalPoints ||
          b.totalStars - a.totalStars ||
          a.displayName.localeCompare(b.displayName),
      );

    const top25: RadiantLeaderboardEntry[] = radiantLearners.slice(0, 25).map((row, idx) => ({
      ...row,
      rank: idx + 1,
      isCurrentLearner: row.studentId === studentId,
    }));

    const myEntry = top25.find((entry) => entry.isCurrentLearner);
    return {
      unlocked: true,
      radiantRequiredStars: RADIANT_COMPLETION_STARS,
      currentLearnerRank: myEntry?.rank ?? null,
      currentLearnerPoints: meTotals.points,
      currentLearnerStars: meTotals.stars,
      entries: top25,
    };
  }

  private async loadStudentRewardSummary(studentId: string): Promise<RewardSummary> {
    const [transactions, completedAttempts, activeGoal] = await Promise.all([
      prisma.rewardTransaction.findMany({
        where: { studentId },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.attempt.findMany({
        where: { studentId, status: 'COMPLETED' },
        select: { completedAt: true, startedAt: true },
      }),
      this.catalogRepo.getActiveRewardGoal(studentId),
    ]);

    return this.buildStudentRewardSummary(studentId, transactions, completedAttempts, activeGoal);
  }

  async getStudentRewardSummaries(
    actorId: string,
    actorRole: UserRole,
    studentIds: string[],
  ): Promise<Record<string, RewardSummary>> {
    const uniqueIds = [...new Set(studentIds)];
    if (uniqueIds.length === 0) return {};

    const [students, accessRows, transactions, completedAttempts, goals] = await Promise.all([
      prisma.student.findMany({
        where: { id: { in: uniqueIds }, isActive: true },
        select: { id: true },
      }),
      actorRole === 'ADMIN'
        ? Promise.resolve([])
        : prisma.educatorStudentAccess.findMany({
            where: { educatorId: actorId, studentId: { in: uniqueIds } },
            select: { studentId: true },
          }),
      prisma.rewardTransaction.findMany({
        where: { studentId: { in: uniqueIds } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.attempt.findMany({
        where: { studentId: { in: uniqueIds }, status: 'COMPLETED' },
        select: { studentId: true, completedAt: true, startedAt: true },
      }),
      prisma.studentRewardGoal.findMany({
        where: { studentId: { in: uniqueIds }, isActive: true },
        include: { catalogItem: true },
        orderBy: { selectedAt: 'desc' },
      }),
    ]);

    const foundIds = new Set(students.map((student) => student.id));
    if (uniqueIds.some((studentId) => !foundIds.has(studentId))) {
      throw new NotFoundError('Learner not found or inactive.');
    }
    if (actorRole !== 'ADMIN') {
      const assignedIds = new Set(accessRows.map((access) => access.studentId));
      if (uniqueIds.some((studentId) => !assignedIds.has(studentId))) {
        throw new ForbiddenError('You are not assigned to this learner.');
      }
    }

    const transactionsByStudent = new Map<string, RewardSummaryTransaction[]>();
    for (const transaction of transactions) {
      const rows = transactionsByStudent.get(transaction.studentId) ?? [];
      rows.push(transaction);
      transactionsByStudent.set(transaction.studentId, rows);
    }
    const attemptsByStudent = new Map<string, RewardSummaryAttempt[]>();
    for (const attempt of completedAttempts) {
      const rows = attemptsByStudent.get(attempt.studentId) ?? [];
      rows.push(attempt);
      attemptsByStudent.set(attempt.studentId, rows);
    }
    const goalsByStudent = new Map<string, RewardSummaryGoal>();
    for (const goal of goals) {
      if (!goalsByStudent.has(goal.studentId)) goalsByStudent.set(goal.studentId, goal);
    }

    return Object.fromEntries(
      uniqueIds.map((studentId) => [
        studentId,
        this.buildStudentRewardSummary(
          studentId,
          transactionsByStudent.get(studentId) ?? [],
          attemptsByStudent.get(studentId) ?? [],
          goalsByStudent.get(studentId) ?? null,
        ),
      ]),
    );
  }

  async listRewardCatalog(tier?: DevelopmentalTier): Promise<RewardCatalogItemRecord[]> {
    return this.catalogRepo.listRewardCatalog(tier);
  }

  async selectActiveRewardTarget(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    catalogItemId: string,
  ): Promise<StudentRewardGoalRecord> {
    await this.assertStudentAccess(actorId, actorRole, studentId);
    const catalog = await this.catalogRepo.listRewardCatalog();
    const item = catalog.find((c) => c.id === catalogItemId);
    if (!item) {
      throw new NotFoundError('Reward catalog item not found.');
    }
    const goal = await this.catalogRepo.setActiveRewardGoal(studentId, catalogItemId);
    await recordAudit({
      userId: actorId,
      action: 'SELECT_REWARD_TARGET',
      resource: `student:${studentId}`,
      details: `Selected active reward target "${item.name}" (${item.starsRequired} stars)`,
    });
    return goal;
  }

  async awardForCompletedAttempt(
    actorId: string,
    actorRole: UserRole,
    input: AwardAttemptInput,
  ): Promise<AwardAttemptOutcome> {
    if (!input.attemptId && !input.clientId) {
      throw new ValidationError('Either attemptId or clientId must be provided.');
    }

    const student = await this.assertStudentAccess(actorId, actorRole, input.studentId);

    // Support lookup by server attemptId or offline-generated clientId
    const attempt = input.attemptId
      ? await prisma.attempt.findUnique({ where: { id: input.attemptId } })
      : await prisma.attempt.findUnique({ where: { clientId: input.clientId! } });

    if (!attempt || attempt.studentId !== input.studentId) {
      throw new NotFoundError('Completed learning attempt not found.');
    }

    // Idempotency check: if rewards have already been issued for this attempt, return the summary directly
    const existingRewards = await prisma.rewardTransaction.findMany({
      where: { attemptId: attempt.id, studentId: input.studentId },
    });
    if (existingRewards.length > 0) {
      const summary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);
      return {
        starsEarned: existingRewards
          .filter((r) => r.rewardType === 'STAR')
          .reduce((acc, r) => acc + r.amount, 0),
        pointsEarned: existingRewards
          .filter((r) => r.rewardType === 'POINT')
          .reduce((acc, r) => acc + r.amount, 0),
        newlyUnlockedStickers: existingRewards
          .filter((r) => r.rewardType === 'BADGE' && r.badgeCode)
          .map((r) => r.badgeCode!),
        summary,
        alreadyAwarded: true,
      };
    }

    // Award completion stars only for COMPLETED status (exiting early neither penalizes nor farms stars)
    if (attempt.status !== 'COMPLETED') {
      const summary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);
      return {
        starsEarned: 0,
        pointsEarned: 0,
        newlyUnlockedStickers: [],
        summary,
        alreadyAwarded: false,
      };
    }

    // Serialize concurrent requests for the same attempt on this instance while the
    // deterministic primary key `star-claim:${attempt.id}` enforces uniqueness in the DB.
    const existingInFlight = this.inFlightAwards.get(attempt.id);
    if (existingInFlight) {
      await existingInFlight.catch(() => {});
      const claimedRewards = await prisma.rewardTransaction.findMany({
        where: { attemptId: attempt.id, studentId: input.studentId },
      });
      if (claimedRewards.length > 0) {
        const summary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);
        return {
          starsEarned: claimedRewards
            .filter((r) => r.rewardType === 'STAR')
            .reduce((acc, r) => acc + r.amount, 0),
          pointsEarned: claimedRewards
            .filter((r) => r.rewardType === 'POINT')
            .reduce((acc, r) => acc + r.amount, 0),
          newlyUnlockedStickers: claimedRewards
            .filter((r) => r.rewardType === 'BADGE' && r.badgeCode)
            .map((r) => r.badgeCode!),
          summary,
          alreadyAwarded: true,
        };
      }
    }

    const executeAward = async (): Promise<AwardAttemptOutcome> => {
      const starsEarned = attempt.accuracy >= 100 ? 2 : 1;
      const pointsEarned = Math.max(10, Math.round(attempt.accuracy / 5));
      const now = new Date();

      let newlyUnlockedStickers: string[] = [];
      try {
        newlyUnlockedStickers = await prisma.$transaction(async (tx) => {
          const priorTransactions = await tx.rewardTransaction.findMany({
            where: { studentId: input.studentId },
            orderBy: { createdAt: 'asc' },
          });

          let priorStars = 0;
          const priorBadges = new Set<string>();
          for (const row of priorTransactions) {
            if (row.rewardType === 'STAR') priorStars += row.amount;
            if (row.rewardType === 'BADGE' && row.badgeCode) priorBadges.add(row.badgeCode);
          }
          for (const sticker of getUnlockedStickers(priorStars)) {
            priorBadges.add(sticker.code);
          }

          const newTotalStars = priorStars + starsEarned;
          const unlockedNow = getUnlockedStickers(newTotalStars)
            .map((s) => s.code)
            .filter((code) => !priorBadges.has(code));

          // Deterministic primary key on the STAR row enforces atomic per-attempt idempotency in DB.
          await tx.rewardTransaction.create({
            data: {
              id: `star-claim:${attempt.id}`,
              studentId: input.studentId,
              attemptId: attempt.id,
              rewardType: 'STAR',
              amount: starsEarned,
              status: 'CONFIRMED',
              validatedAt: now,
            },
          });

          await tx.rewardTransaction.create({
            data: {
              studentId: input.studentId,
              attemptId: attempt.id,
              rewardType: 'POINT',
              amount: pointsEarned,
              status: 'CONFIRMED',
              validatedAt: now,
            },
          });

          for (const badgeCode of unlockedNow) {
            await tx.rewardTransaction.create({
              data: {
                studentId: input.studentId,
                attemptId: attempt.id,
                rewardType: 'BADGE',
                amount: 1,
                badgeCode,
                status: 'CONFIRMED',
                validatedAt: now,
              },
            });
          }

          return unlockedNow;
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          const claimedRewards = await prisma.rewardTransaction.findMany({
            where: { attemptId: attempt.id, studentId: input.studentId },
          });
          const summary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);
          return {
            starsEarned: claimedRewards
              .filter((r) => r.rewardType === 'STAR')
              .reduce((acc, r) => acc + r.amount, 0),
            pointsEarned: claimedRewards
              .filter((r) => r.rewardType === 'POINT')
              .reduce((acc, r) => acc + r.amount, 0),
            newlyUnlockedStickers: claimedRewards
              .filter((r) => r.rewardType === 'BADGE' && r.badgeCode)
              .map((r) => r.badgeCode!),
            summary,
            alreadyAwarded: true,
          };
        }
        throw err;
      }

      await recordAudit({
        userId: actorId,
        action: 'AWARD_COMPLETION_REWARD',
        resource: `student:${student.id}`,
        details: `Awarded ${starsEarned} star(s) and ${newlyUnlockedStickers.length} sticker(s) for attempt ${attempt.id}`,
      });

      await notificationService.notifyRewardUnlocked({
        studentId: student.id,
        studentName: student.displayName,
        starsEarned,
        newlyUnlockedStickers,
        attemptId: attempt.id,
        actorUserId: actorId,
      });

      const summary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);
      return {
        starsEarned,
        pointsEarned,
        newlyUnlockedStickers,
        summary,
        alreadyAwarded: false,
      };
    };

    const claimPromise = executeAward();
    this.inFlightAwards.set(attempt.id, claimPromise);
    try {
      return await claimPromise;
    } finally {
      if (this.inFlightAwards.get(attempt.id) === claimPromise) {
        this.inFlightAwards.delete(attempt.id);
      }
    }
  }
}

export const feedbackService = new FeedbackService();
