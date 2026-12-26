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

const selectTargetSchema = z
  .object({
    catalogItemId: z.string().min(1, 'catalogItemId is required.'),
  })
  .strict();

export const rewardsRouter = Router();

rewardsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

rewardsRouter.get('/catalog', async (req, res, next) => {
  try {
    const tier =
      req.query.tier === 'KINDERGARTEN' || req.query.tier === 'PRIMARY' || req.query.tier === 'TEEN'
        ? req.query.tier
        : undefined;
    const items = await feedbackService.listRewardCatalog(tier);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

rewardsRouter.put(
  '/students/:studentId/target',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { catalogItemId } = selectTargetSchema.parse(req.body);
      const goal = await feedbackService.selectActiveRewardTarget(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        catalogItemId,
      );
      res.json({ goal });
    } catch (err) {
      next(err);
    }
  },
);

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
