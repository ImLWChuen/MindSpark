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

        // Fallback to ensure any stickers whose star thresholds have been reached are included in the list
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

        const beforeSummary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);

        // Base completion reward: 1 star + points; 1 bonus star for a perfect score (100%)
        const starsEarned = attempt.accuracy >= 100 ? 2 : 1;
        const pointsEarned = Math.max(10, Math.round(attempt.accuracy / 5));
        const newTotalStars = beforeSummary.totalStars + starsEarned;

        // Check if crossing a 3-star threshold unlocks any new stickers
        const allUnlocked = getUnlockedStickers(newTotalStars);
        const newlyUnlockedStickers = allUnlocked
            .map((s) => s.code)
            .filter((code) => !beforeSummary.badges.includes(code));

        const now = new Date();
        await prisma.$transaction([
            prisma.rewardTransaction.create({
                data: {
                    studentId: input.studentId,
                    attemptId: attempt.id,
                    rewardType: 'STAR',
                    amount: starsEarned,
                    status: 'CONFIRMED',
                    validatedAt: now,
                },
            }),
            prisma.rewardTransaction.create({
                data: {
                    studentId: input.studentId,
                    attemptId: attempt.id,
                    rewardType: 'POINT',
                    amount: pointsEarned,
                    status: 'CONFIRMED',
                    validatedAt: now,
                },
            }),
            ...newlyUnlockedStickers.map((badgeCode) =>
                prisma.rewardTransaction.create({
                    data: {
                        studentId: input.studentId,
                        attemptId: attempt.id,
                        rewardType: 'BADGE',
                        amount: 1,
                        badgeCode,
                        status: 'CONFIRMED',
                        validatedAt: now,
                    },
                }),
            ),
        ]);

        await recordAudit({
            userId: actorId,
            action: 'AWARD_COMPLETION_REWARD',
            resource: `student:${student.id}`,
            details: `Awarded ${starsEarned} star(s) and ${newlyUnlockedStickers.length} sticker(s) for attempt ${attempt.id}`,
        });

        const summary = await this.getStudentRewardSummary(actorId, actorRole, input.studentId);
        return {
            starsEarned,
            pointsEarned,
            newlyUnlockedStickers,
            summary,
            alreadyAwarded: false,
        };
    }
}

export const feedbackService = new FeedbackService();