import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@data/database_adapter/index.js';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { feedbackService } from '@service/feedback_service/index.js';
import { setServerTiming } from '@infra/monitoring/serverTiming.js';

const updateTokenBoardSchema = z
  .object({
    goalLabel: z.string().trim().min(1).max(120).optional(),
    tokensEarned: z.number().int().min(0).max(20).optional(),
    targetTokens: z.number().int().min(1).max(20).optional(),
    resetTokens: z.boolean().optional(),
    claim: z.boolean().optional(),
  })
  .strict();

const createPraiseSchema = z
  .object({
    message: z.string().trim().min(1).max(280),
  })
  .strict();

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

rewardsRouter.get('/students/summaries', async (req, res, next) => {
  const started = performance.now();
  try {
    const ids = z
      .array(z.string().trim().min(1).max(128))
      .min(1)
      .max(100)
      .parse(
        String(req.query.ids ?? '')
          .split(',')
          .filter(Boolean),
      );
    const uniqueIds = [...new Set(ids)];
    const summaries = await feedbackService.getStudentRewardSummaries(
      req.user!.sub,
      req.user!.role,
      uniqueIds,
    );
    const queryDone = performance.now();
    setServerTiming(res, {
      authMs: 0,
      queryMs: queryDone - started,
      serializeMs: performance.now() - queryDone,
      details: { reward_summary: queryDone - started },
    });
    res.json({ summaries });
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
    const started = performance.now();
    try {
      const summary = await feedbackService.getStudentRewardSummary(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
      );
      const queryDone = performance.now();
      setServerTiming(res, {
        authMs: 0,
        queryMs: queryDone - started,
        serializeMs: performance.now() - queryDone,
        details: { reward_summary: queryDone - started },
      });
      res.json({ summary });
    } catch (err) {
      next(err);
    }
  },
);

rewardsRouter.get(
  '/students/:studentId/leaderboard',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const leaderboard = await feedbackService.getRadiantLeaderboard(String(req.params.studentId));
      res.json({ leaderboard });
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

// --- Educator SQL-backed Token Board, Praise & Mood endpoints ---

rewardsRouter.get(
  '/students/:studentId/token-board',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const board = await prisma.studentTokenBoard.findUnique({ where: { studentId } });
      res.json({
        tokenBoard: board ?? {
          studentId,
          goalLabel: '5 minutes free play',
          tokensEarned: 0,
          targetTokens: 5,
          goalsCompletedCount: 0,
          updatedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

rewardsRouter.put(
  '/students/:studentId/token-board',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const input = updateTokenBoardSchema.parse(req.body);

      const MAX_RETRIES = 3;
      let tokenBoard = null;

      for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
        const existing = await prisma.studentTokenBoard.findUnique({ where: { studentId } });

        if (!existing) {
          const nextGoal = input.goalLabel ?? '5 minutes free play';
          const nextTarget = input.targetTokens ?? 5;
          let nextTokens = input.resetTokens ? 0 : (input.tokensEarned ?? 0);
          let nextCompleted = 0;
          if (input.claim && nextTokens >= nextTarget) {
            nextTokens = 0;
            nextCompleted += 1;
          }
          try {
            tokenBoard = await prisma.studentTokenBoard.create({
              data: {
                studentId,
                goalLabel: nextGoal,
                tokensEarned: Math.min(nextTokens, nextTarget),
                targetTokens: nextTarget,
                goalsCompletedCount: nextCompleted,
              },
            });
            break;
          } catch {
            // Concurrent create — retry on next iteration
            continue;
          }
        }

        const nextTarget = input.targetTokens ?? existing.targetTokens;
        const updateData: {
          goalLabel?: string;
          targetTokens?: number;
          tokensEarned?: number;
          goalsCompletedCount?: number;
        } = {};

        if (input.goalLabel !== undefined) {
          updateData.goalLabel = input.goalLabel;
        }
        if (input.targetTokens !== undefined) {
          updateData.targetTokens = nextTarget;
        }

        const modifiesProgress =
          Boolean(input.resetTokens) ||
          input.tokensEarned !== undefined ||
          Boolean(input.claim) ||
          (input.targetTokens !== undefined && existing.tokensEarned > nextTarget);

        if (modifiesProgress) {
          let nextTokens = input.resetTokens ? 0 : (input.tokensEarned ?? existing.tokensEarned);
          let nextCompleted = existing.goalsCompletedCount;
          if (input.claim && nextTokens >= nextTarget) {
            nextTokens = 0;
            nextCompleted += 1;
          }
          updateData.tokensEarned = Math.min(nextTokens, nextTarget);
          if (nextCompleted !== existing.goalsCompletedCount) {
            updateData.goalsCompletedCount = nextCompleted;
          }
        }

        if (Object.keys(updateData).length === 0) {
          tokenBoard = existing;
          break;
        }

        const updated = await prisma.studentTokenBoard.updateMany({
          where: {
            studentId,
            ...(modifiesProgress
              ? {
                  tokensEarned: existing.tokensEarned,
                  goalsCompletedCount: existing.goalsCompletedCount,
                }
              : {}),
          },
          data: updateData,
        });

        if (updated.count === 1) {
          tokenBoard = await prisma.studentTokenBoard.findUniqueOrThrow({ where: { studentId } });
          break;
        }
      }

      if (!tokenBoard) {
        tokenBoard = await prisma.studentTokenBoard.findUniqueOrThrow({ where: { studentId } });
      }
      res.json({ tokenBoard });
    } catch (err) {
      next(err);
    }
  },
);

rewardsRouter.get(
  '/students/:studentId/praise',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const latest = await prisma.educatorPraise.findFirst({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        include: { educator: { select: { fullName: true } } },
      });
      res.json({
        praise: latest
          ? {
              id: latest.id,
              studentId: latest.studentId,
              educatorId: latest.educatorId,
              educatorName: latest.educator.fullName,
              message: latest.message,
              updatedAt: latest.createdAt.toISOString(),
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  },
);

rewardsRouter.post(
  '/students/:studentId/praise',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const { message } = createPraiseSchema.parse(req.body);
      const created = await prisma.educatorPraise.create({
        data: {
          studentId,
          educatorId: req.user!.sub,
          message,
        },
        include: { educator: { select: { fullName: true } } },
      });
      res.status(201).json({
        praise: {
          id: created.id,
          studentId: created.studentId,
          educatorId: created.educatorId,
          educatorName: created.educator.fullName,
          message: created.message,
          updatedAt: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

rewardsRouter.get(
  '/students/:studentId/moods',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const rows = await prisma.learnerMoodCheckIn.findMany({
        where: { studentId },
        orderBy: { recordedAt: 'desc' },
        take: 30,
      });
      res.json({
        moods: rows.map((row) => ({
          id: row.id,
          studentId: row.studentId,
          mood: row.mood,
          source: row.source,
          recordedAt: row.recordedAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);
