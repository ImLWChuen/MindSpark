/**
 * client/src/shared/utils/swUpdateGuard.ts
 * Protects active learner sessions (especially on iOS/iPadOS Safari PWA) from mid-session
 * forced reloads when a new Service Worker controller activates in the background.
 */

export const ACTIVE_SESSION_DATASET_KEY = 'activeLearningSession';
export const LEARNING_SESSION_ENDED_EVENT = 'mindspark:session-ended';

export function isLearningSessionActive(doc: Document | undefined = globalThis.document): boolean {
  if (!doc?.documentElement) return false;
  return doc.documentElement.dataset[ACTIVE_SESSION_DATASET_KEY] === 'true';
}

export function setLearningSessionActive(
  active: boolean,
  doc: Document | undefined = globalThis.document,
  win: Window | undefined = globalThis.window,
): void {
  if (!doc?.documentElement) return;
  if (active) {
    doc.documentElement.dataset[ACTIVE_SESSION_DATASET_KEY] = 'true';
  } else {
    const wasActive = doc.documentElement.dataset[ACTIVE_SESSION_DATASET_KEY] === 'true';
    delete doc.documentElement.dataset[ACTIVE_SESSION_DATASET_KEY];
    if (wasActive && win) {
      win.dispatchEvent(new CustomEvent(LEARNING_SESSION_ENDED_EVENT));
    }
  }
}

export interface SwReloadGuardOptions {
  hadController: boolean;
  onReload: () => void;
  isSessionActive?: () => boolean;
  targetWindow?: Window;
}

export interface SwReloadGuardController {
  handleControllerChange: () => void;
  hasPendingReload: () => boolean;
  dispose: () => void;
}

/**
 * Coordinates safe Service Worker reloads:
 * - Never reloads on initial first-time SW claim (`hadController === false`).
 * - If a learner session is actively in progress, defers reload until the session ends.
 * - Reloads at most once per page lifetime.
 */
export function createSwReloadGuard(options: SwReloadGuardOptions): SwReloadGuardController {
  let hasReloaded = false;
  let pendingReload = false;
  const checkActive = options.isSessionActive ?? (() => isLearningSessionActive());
  const win = options.targetWindow ?? (typeof window !== 'undefined' ? window : undefined);

  const flushReload = () => {
    if (hasReloaded) return;
    hasReloaded = true;
    pendingReload = false;
    options.onReload();
  };

  const handleSessionEnded = () => {
    if (!pendingReload || hasReloaded || checkActive()) return;
    flushReload();
  };

  win?.addEventListener(LEARNING_SESSION_ENDED_EVENT, handleSessionEnded);

  return {
    handleControllerChange: () => {
      if (!options.hadController || hasReloaded) return;
      if (checkActive()) {
        pendingReload = true;
        return;
      }
      flushReload();
    },
    hasPendingReload: () => pendingReload,
    dispose: () => {
      win?.removeEventListener(LEARNING_SESSION_ENDED_EVENT, handleSessionEnded);
    },
  };
}
