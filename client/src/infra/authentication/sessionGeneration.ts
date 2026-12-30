/**
 * Shared monotonic session generation counter across staff (`tokenStorage`) and
 * learner (`learnerTokenStorage`) sessions so stale in-flight refresh responses
 * from a previous session can never overwrite or clear a newer session.
 */
let sessionGeneration = 0;

export function getSessionGeneration(): number {
  return sessionGeneration;
}

export function bumpSessionGeneration(): number {
  sessionGeneration += 1;
  return sessionGeneration;
}
