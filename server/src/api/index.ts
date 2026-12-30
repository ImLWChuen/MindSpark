/**
 * server/src/api
 * Responsibility: Thin Express REST/JSON transport layer that validates HTTP payloads
 * with Zod and delegates to service.* and infra.*.
 */
export const API_TRANSPORT_PACKAGE = 'api';
export { sessionsRouter } from './sessions.routes.js';
export { attemptsRouter } from './attempts.routes.js';
export { rewardsRouter } from './rewards.routes.js';
export { progressRouter } from './progress.routes.js';
export { learnerAuthRouter } from './learnerAuth.routes.js';
