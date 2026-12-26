import type { CSSProperties } from 'react';

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void | Promise<void>) => {
    finished: Promise<void>;
  };
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Triggers a smooth native View Transition when available and motion is allowed;
 * falls back cleanly to a direct synchronous state update otherwise.
 */
export function startMindSparkViewTransition(update: () => void): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    update();
    return;
  }

  const doc = document as DocumentWithViewTransition;
  if (typeof doc.startViewTransition === 'function') {
    try {
      doc.startViewTransition(() => {
        update();
      });
      return;
    } catch {
      // Fallback safely if browser rejects concurrent view transition
    }
  }

  update();
}

export function viewTransitionStyle(name?: string): CSSProperties | undefined {
  if (!name) return undefined;
  return { viewTransitionName: name } as CSSProperties;
}
