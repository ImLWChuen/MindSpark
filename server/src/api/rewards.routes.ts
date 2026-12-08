import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { feedbackService } from '@service/feedback_service/index.js';

const awardRewardSchema = z
    .object({
        studentId: z.string().min(1, 'studentId is required.'),
        attemptId: z.string().min(1).optional(),
        clientId: z.string().min(1).optional(),
    })
    .strict()
    .refine((data) => Boolean(data.attemptId || data.clientId), {
        message: 'Either attemptId or clientId must be provided.',
    });

export const rewardsRouter = Router();

rewardsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

rewardsRouter.get(
    '/students/:studentId/summary',
    requireAssignedStudent('studentId'),
    async (req, res, next) => {
        try {
            const summary = await feedbackService.getStudentRewardSummary(
                req.user!.sub,
                req.user!.role,
                String(req.params.studentId),
            );
            res.json({ summary });
        } catch (err) {
            next(err);
        }
    },
);

rewardsRouter.post('/award', async (req, res, next) => {
    try {
        const input = awardRewardSchema.parse(req.body);
        const outcome = await feedbackService.awardForCompletedAttempt(
            req.user!.sub,
            req.user!.role,
            input,
        );
        res.status(outcome.alreadyAwarded ? 200 : 201).json(outcome);
    } catch (err) {
        next(err);
    }
});