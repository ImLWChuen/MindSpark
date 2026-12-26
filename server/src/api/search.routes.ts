import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, searchRateLimiter } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import { APP_LIMITS } from '@infra/configuration/index.js';
import { searchService } from '@service/search_service/index.js';

const searchQuerySchema = z.object({
  q: z.string().trim().max(APP_LIMITS.MAX_SEARCH_QUERY_LENGTH).optional().default(''),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(APP_LIMITS.MAX_SEARCH_LIMIT)
    .optional()
    .default(APP_LIMITS.DEFAULT_SEARCH_LIMIT),
});

export const searchRouter = Router();

searchRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'), searchRateLimiter());

searchRouter.get('/', async (req, res, next) => {
  try {
    const { q, limit } = searchQuerySchema.parse(req.query);
    const result = await searchService.search(req.user!.sub, req.user!.role, q, limit);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
