import type { Attempt, RewardSummary, SubmitAttemptInput } from '@shared/models/index.js';
import { getUnlockedStickers } from '@shared/models/stickerCatalog.js';
import { apiFetch } from '@infra/authentication/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

export const CLIENT_FEEDBACK_SERVICE_PACKAGE = 'service.feedback_service';

const SUMMARY_CACHE_PREFIX = 'ppdk_reward_summary_';
const PENDING_REWARDS_KEY = 'ppdk_offline_reward_queue';
const PRAISE_NOTE_PREFIX = 'ppdk_educator_praise_';

type SummaryListener = (summary: RewardSummary) => void;

let memoryPendingQueue: PendingRewardItem[] = [];
let pendingQueueStorageFailed = false;
const summaryRevisionByStudent = new Map<string, number>();
const summaryListenersByStudent = new Map<string, Set<SummaryListener>>();
let activeFlushPromise: Promise<void> | null = null;
let flushAgainRequested = false;

function bumpSummaryRevision(studentId: string): number {
  const next = (summaryRevisionByStudent.get(studentId) ?? 0) + 1;
  summaryRevisionByStudent.set(studentId, next);
  return next;
}

function notifySummaryListeners(summary: RewardSummary): void {
  const listeners = summaryListenersByStudent.get(summary.studentId);
  if (!listeners) return;
  for (const listener of listeners) {
    listener(summary);
  }
}

function readPendingQueue(): PendingRewardItem[] {
  if (pendingQueueStorageFailed || typeof globalThis.localStorage?.getItem !== 'function') {
    return [...memoryPendingQueue];
  }
  try {
    const raw = globalThis.localStorage.getItem(PENDING_REWARDS_KEY);
    if (!raw) {
      memoryPendingQueue = [];
      return [];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryPendingQueue = parsed as PendingRewardItem[];
      return [...memoryPendingQueue];
    }
  } catch (err) {
    clientLogger.warn('feedback_service.queue_read_failed', {
      message: err instanceof Error ? err.message : 'Queue read failed',
    });
  }
  return [...memoryPendingQueue];
}

function writePendingQueue(items: PendingRewardItem[]): void {
  memoryPendingQueue = [...items];
  if (typeof globalThis.localStorage?.setItem !== 'function') {
    return;
  }
  try {
    globalThis.localStorage.setItem(PENDING_REWARDS_KEY, JSON.stringify(items));
    pendingQueueStorageFailed = false;
  } catch (err) {
    pendingQueueStorageFailed = true;
    clientLogger.warn('feedback_service.queue_write_failed', {
      message: err instanceof Error ? err.message : 'Queue write failed',
    });
  }
}

function removePendingReward(clientId: string): void {
  const current = readPendingQueue();
  const next = current.filter((item) => item.clientId !== clientId);
  if (next.length !== current.length) {
    writePendingQueue(next);
  }
}

function reconcileSummaryWithPending(
  confirmed: RewardSummary,
  excludeClientId?: string,
): RewardSummary {
  const pendingForStudent = readPendingQueue().filter(
    (item) => item.studentId === confirmed.studentId && item.clientId !== excludeClientId,
  );
  if (pendingForStudent.length === 0) {
    return confirmed;
  }
  const extraStars = pendingForStudent.reduce((sum, item) => sum + item.starsEarned, 0);
  const extraPoints = pendingForStudent.reduce((sum, item) => sum + item.pointsEarned, 0);
  const totalStars = confirmed.totalStars + extraStars;
  const totalPoints = confirmed.totalPoints + extraPoints;
  const unlockedCodes = getUnlockedStickers(totalStars).map((s) => s.code);

  return {
    studentId: confirmed.studentId,
    totalStars,
    totalPoints,
    badges: Array.from(new Set([...confirmed.badges, ...unlockedCodes])),
    hasProvisionalRewards: true,
  };
}

export interface CompletedAttemptPayload {
  attemptInput: SubmitAttemptInput;
  summary: {
    accuracy: number;
    retries?: number;
  };
  savedAttempt?: Attempt;
  queuedOffline: boolean;
}

export interface PendingRewardItem {
  studentId: string;
  attemptId?: string;
  clientId: string;
  starsEarned: number;
  pointsEarned: number;
  createdAt: string;
}

export interface EffortBadge {
  icon: string;
  label: string;
}

export interface CompletionFeedback {
  tier: 'FIRST_TRY_STAR' | 'PERSISTENT_LEARNER' | 'STEADY_EFFORT' | 'GENTLE_PAUSE';
  icon: string;
  title: string;
  message: string;
  spokenMessage: string;
  effortBadges: EffortBadge[];
}

export interface EducatorPraiseNote {
  studentId: string;
  message: string;
  educatorName: string;
  updatedAt: string;
}

export interface InstantCelebrationData {
  studentId: string;
  starsEarned: number;
  pointsEarned: number;
  newlyUnlockedStickers: string[];
  summary: RewardSummary;
  isProvisional: boolean;
  feedback: CompletionFeedback;
}

export const PRESET_EDUCATOR_PRAISES = [
  '🌟 Proud of your calm focus today!',
  '💪 Great job trying every question step by step!',
  '🎧 Wonderful listening and careful thinking!',
  '🌈 You are growing stronger every single day!',
];

function isOfflineOrTransientError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof ApiClientError) {
    return err.status >= 500;
  }
  return true;
}

function readCachedSummary(studentId: string): RewardSummary {
  try {
    const raw = globalThis.localStorage?.getItem(`${SUMMARY_CACHE_PREFIX}${studentId}`);
    if (raw) return JSON.parse(raw) as RewardSummary;
  } catch (err) {
    clientLogger.warn('feedback_service.cache_read_failed', {
      message: err instanceof Error ? err.message : 'Storage read failed',
    });
  }
  return {
    studentId,
    totalStars: 0,
    totalPoints: 0,
    badges: [],
    hasProvisionalRewards: false,
  };
}

function writeCachedSummary(summary: RewardSummary): void {
  try {
    globalThis.localStorage?.setItem(
      `${SUMMARY_CACHE_PREFIX}${summary.studentId}`,
      JSON.stringify(summary),
    );
  } catch (err) {
    clientLogger.warn('feedback_service.cache_write_failed', {
      message: err instanceof Error ? err.message : 'Storage write failed',
    });
  }
}

export function buildCompletionFeedback(payload: CompletedAttemptPayload): CompletionFeedback {
  const accuracy = Math.max(0, Math.min(100, Math.round(payload.summary.accuracy)));
  const retries = Math.max(0, payload.summary.retries ?? 0);

  if (payload.attemptInput.status !== 'COMPLETED') {
    return {
      tier: 'GENTLE_PAUSE',
      icon: '🌱',
      title: 'Good Rest & Effort!',
      message: 'Taking a break is okay. Your progress is saved safely for next time.',
      spokenMessage:
        'Good effort! Taking a break is okay. We will continue whenever you are ready.',
      effortBadges: [{ icon: '💛', label: 'Safe Pause' }],
    };
  }

  if (accuracy === 100 && retries === 0) {
    return {
      tier: 'FIRST_TRY_STAR',
      icon: '🌟',
      title: 'Super Focus!',
      message: 'Every single answer was right on the very first try!',
      spokenMessage: 'Super focus! Every single answer was right on the first try!',
      effortBadges: [
        { icon: '🎯', label: '100% Accuracy' },
        { icon: '⚡', label: 'First-Try Ace' },
      ],
    };
  }

  if (retries > 0 && accuracy >= 70) {
    return {
      tier: 'PERSISTENT_LEARNER',
      icon: '💪',
      title: 'Great Persistence!',
      message: 'You kept trying calmly until you found the right answers!',
      spokenMessage: 'Great persistence! You kept trying until you got it!',
      effortBadges: [
        { icon: '🎯', label: `${accuracy}% Accuracy` },
        { icon: '🔄', label: `${retries} Brave ${retries === 1 ? 'Try' : 'Tries'}` },
      ],
    };
  }

  return {
    tier: 'STEADY_EFFORT',
    icon: '🌈',
    title: 'Wonderful Effort!',
    message: 'Every practice step helps your brain grow stronger and brighter!',
    spokenMessage: 'Wonderful effort! Every practice step helps you grow!',
    effortBadges: [
      { icon: '✨', label: 'Activity Finished' },
      { icon: '🧠', label: 'Step-by-Step Learner' },
    ],
  };
}

export const feedbackService = {
  getCachedSummary(studentId: string): RewardSummary {
    return readCachedSummary(studentId);
  },

  getEducatorPraise(studentId: string): EducatorPraiseNote | null {
    try {
      const raw = globalThis.localStorage?.getItem(`${PRAISE_NOTE_PREFIX}${studentId}`);
      if (raw) return JSON.parse(raw) as EducatorPraiseNote;
    } catch {
      // ignore storage errors
    }
    return null;
  },

  saveEducatorPraise(
    studentId: string,
    message: string,
    educatorName = 'Your Educator',
  ): EducatorPraiseNote | null {
    const trimmed = message.trim();
    if (!trimmed) return null;
    const note: EducatorPraiseNote = {
      studentId,
      message: trimmed,
      educatorName,
      updatedAt: new Date().toISOString(),
    };
    try {
      globalThis.localStorage?.setItem(`${PRAISE_NOTE_PREFIX}${studentId}`, JSON.stringify(note));
    } catch (err) {
      clientLogger.warn('feedback_service.praise_write_failed', {
        message: err instanceof Error ? err.message : 'Praise write failed',
      });
    }
    return note;
  },

  subscribeSummaryUpdates(studentId: string, listener: SummaryListener): () => void {
    let set = summaryListenersByStudent.get(studentId);
    if (!set) {
      set = new Set();
      summaryListenersByStudent.set(studentId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        summaryListenersByStudent.delete(studentId);
      }
    };
  },

  async fetchStudentSummary(studentId: string): Promise<RewardSummary> {
    const startRev = summaryRevisionByStudent.get(studentId) ?? 0;
    try {
      const data = await apiFetch<{ summary: RewardSummary }>(
        `/rewards/students/${encodeURIComponent(studentId)}/summary`,
      );
      if ((summaryRevisionByStudent.get(studentId) ?? 0) !== startRev) {
        return readCachedSummary(studentId);
      }
      const reconciled = reconcileSummaryWithPending(data.summary);
      writeCachedSummary(reconciled);
      return reconciled;
    } catch {
      return readCachedSummary(studentId);
    }
  },

  processCompletionOptimistically(
    studentId: string,
    payload: CompletedAttemptPayload,
  ): InstantCelebrationData | null {
    const current = readCachedSummary(studentId);
    const feedback = buildCompletionFeedback(payload);

    if (payload.attemptInput.status !== 'COMPLETED') {
      return {
        studentId,
        starsEarned: 0,
        pointsEarned: 0,
        newlyUnlockedStickers: [],
        summary: current,
        isProvisional: false,
        feedback,
      };
    }

    const starsEarned = payload.summary.accuracy >= 100 ? 2 : 1;
    const pointsEarned = Math.max(10, Math.round(payload.summary.accuracy / 5));
    const nextStars = current.totalStars + starsEarned;

    const allUnlocked = getUnlockedStickers(nextStars).map((s) => s.code);
    const newlyUnlockedStickers = allUnlocked.filter((code) => !current.badges.includes(code));

    const optimisticSummary: RewardSummary = {
      studentId,
      totalStars: nextStars,
      totalPoints: current.totalPoints + pointsEarned,
      badges: Array.from(new Set([...current.badges, ...allUnlocked])),
      hasProvisionalRewards: true,
    };

    // Always persist the pending reward before network submission so transient failures can be retried.
    this.enqueueOfflineReward({
      studentId,
      attemptId: payload.savedAttempt?.id,
      clientId: payload.attemptInput.clientId,
      starsEarned,
      pointsEarned,
      createdAt: new Date().toISOString(),
    });

    bumpSummaryRevision(studentId);
    writeCachedSummary(optimisticSummary);
    notifySummaryListeners(optimisticSummary);

    if (payload.savedAttempt?.id && !payload.queuedOffline) {
      void this.syncAwardToServer({
        studentId,
        attemptId: payload.savedAttempt.id,
        clientId: payload.attemptInput.clientId,
      });
    }

    return {
      studentId,
      starsEarned,
      pointsEarned,
      newlyUnlockedStickers,
      summary: optimisticSummary,
      isProvisional: true,
      feedback,
    };
  },

  async syncAwardToServer(input: {
    studentId: string;
    attemptId?: string;
    clientId: string;
  }): Promise<RewardSummary | null> {
    try {
      const data = await apiFetch<{ summary: RewardSummary }>('/rewards/award', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      removePendingReward(input.clientId);
      const reconciled = reconcileSummaryWithPending(data.summary, input.clientId);
      bumpSummaryRevision(input.studentId);
      writeCachedSummary(reconciled);
      notifySummaryListeners(reconciled);
      return reconciled;
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        clientLogger.warn('feedback_service.sync_deferred', { clientId: input.clientId });
      }
      return null;
    }
  },

  enqueueOfflineReward(item: PendingRewardItem): void {
    const list = readPendingQueue();
    if (!list.some((x) => x.clientId === item.clientId)) {
      writePendingQueue([...list, item]);
    }
  },

  async flushOfflineRewards(): Promise<void> {
    if (activeFlushPromise) {
      flushAgainRequested = true;
      return activeFlushPromise;
    }

    const run = async () => {
      try {
        do {
          flushAgainRequested = false;
          const snapshot = readPendingQueue();
          if (snapshot.length === 0) break;

          for (const item of snapshot) {
            await this.syncAwardToServer({
              studentId: item.studentId,
              attemptId: item.attemptId,
              clientId: item.clientId,
            });
          }
        } while (flushAgainRequested);
      } catch (err) {
        clientLogger.warn('feedback_service.queue_flush_failed', {
          message: err instanceof Error ? err.message : 'Queue flush failed',
        });
      } finally {
        activeFlushPromise = null;
      }
    };

    activeFlushPromise = run();
    return activeFlushPromise;
  },
};
