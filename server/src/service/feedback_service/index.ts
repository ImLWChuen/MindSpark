import { prisma } from '@data/database_adapter/index.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import type { RewardSummary, UserRole } from '@shared/models/index.js';
import { getUnlockedStickers } from '@shared/models/stickerCatalog.js';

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

// Coalesces concurrent award requests for the same attempt/client key to prevent race double-awards
const inFlightAwards = new Map<string, Promise<AwardAttemptOutcome>>();

export class FeedbackService {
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

  async getStudentRewardSummary(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
  ): Promise<RewardSummary> {
    await this.assertStudentAccess(actorId, actorRole, studentId);

    const transactions = await prisma.rewardTransaction.findMany({
      where: { studentId },
      orderBy: { createdAt: 'asc' },
    });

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

    for (const sticker of getUnlockedStickers(totalStars)) {
      badgeSet.add(sticker.code);
    }

    return {
      studentId,
      totalStars,
      totalPoints,
      badges: Array.from(badgeSet),
      hasProvisionalRewards,
    };
  }

  async awardForCompletedAttempt(
    actorId: string,
    actorRole: UserRole,
    input: AwardAttemptInput,
  ): Promise<AwardAttemptOutcome> {
    if (!input.attemptId && !input.clientId) {
      throw new ValidationError('Either attemptId or clientId must be provided.');
    }

    const lockKey = `${input.studentId}:${input.attemptId ?? input.clientId}`;
    const existingFlight = inFlightAwards.get(lockKey);
    if (existingFlight) {
      return existingFlight;
    }

    const work = this.executeAwardTransaction(actorId, actorRole, input).finally(() => {
      inFlightAwards.delete(lockKey);
    });
    inFlightAwards.set(lockKey, work);
    return work;
  }

  private async executeAwardTransaction(
    actorId: string,
    actorRole: UserRole,
    input: AwardAttemptInput,
  ): Promise<AwardAttemptOutcome> {
    const student = await this.assertStudentAccess(actorId, actorRole, input.studentId);

    const attempt = input.attemptId
      ? await prisma.attempt.findUnique({ where: { id: input.attemptId } })
      : await prisma.attempt.findUnique({ where: { clientId: input.clientId! } });

    if (!attempt || attempt.studentId !== input.studentId) {
      throw new NotFoundError('Completed learning attempt not found.');
    }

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

    // Atomic database transaction enforcing idempotency across attemptId + studentId
    const txOutcome = await prisma.$transaction(async (tx) => {
      const existingRewards = await tx.rewardTransaction.findMany({
        where: { attemptId: attempt.id, studentId: input.studentId },
      });

      if (existingRewards.length > 0) {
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
          alreadyAwarded: true,
        };
      }

      const priorRewards = await tx.rewardTransaction.findMany({
        where: { studentId: input.studentId },
      });
      const priorStars = priorRewards
        .filter((r) => r.rewardType === 'STAR')
        .reduce((acc, r) => acc + r.amount, 0);
      const priorBadges = new Set(
        priorRewards
          .filter((r) => r.rewardType === 'BADGE' && r.badgeCode)
          .map((r) => r.badgeCode!),
      );
      for (const s of getUnlockedStickers(priorStars)) {
        priorBadges.add(s.code);
      }

      const starsEarned = attempt.accuracy >= 100 ? 2 : 1;
      const pointsEarned = Math.max(10, Math.round(attempt.accuracy / 5));
      const newTotalStars = priorStars + starsEarned;

      const newlyUnlockedStickers = getUnlockedStickers(newTotalStars)
        .map((s) => s.code)
        .filter((code) => !priorBadges.has(code));

      const now = new Date();
      await tx.rewardTransaction.create({
        data: {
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
      for (const badgeCode of newlyUnlockedStickers) {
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

      return {
        starsEarned,
        pointsEarned,
        newlyUnlockedStickers,
        alreadyAwarded: false,
      };
    });

    if (!txOutcome.alreadyAwarded) {
      await recordAudit({
        userId: actorId,
        action: 'AWARD_COMPLETION_REWARD',
        resource: `student:${student.id}`,
        details: `Awarded ${txOutcome.starsEarned} star(s) and ${txOutcome.newlyUnlockedStickers.length} sticker(s) for attempt ${attempt.id}`,
      });
    }

    const summary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);
    return {
      ...txOutcome,
      summary,
    };
  }
}

export const feedbackService = new FeedbackService();
