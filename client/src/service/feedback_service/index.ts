import type { Attempt, RewardSummary, SubmitAttemptInput } from '@shared/models/index.js';
import {
  getUnlockedStickers,
  hasCompletedRadiant,
  RADIANT_COMPLETION_STARS,
  STICKER_CATALOG,
  type ProfileFrameId,
  type RadiantLeaderboardResponse,
} from '@shared/models/stickerCatalog.js';
import { apiFetch, isLearnerSessionActive, learnerApiFetch } from '@infra/authentication/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import {
  calculateResilienceMetrics,
  evaluateAdaptiveReward,
  type AttemptHistoryEntry,
  type EffortBadge,
  type LearnerResilienceMetrics,
  type StrategyRewardOutcome,
} from './rewardStrategies.js';

export type { AttemptHistoryEntry, EffortBadge, LearnerResilienceMetrics, StrategyRewardOutcome };
export { calculateResilienceMetrics, evaluateAdaptiveReward };

export const CLIENT_FEEDBACK_SERVICE_PACKAGE = 'service.feedback_service';

export const DEFAULT_EDUCATOR_PRAISE = 'Keep going at your own pace. You are doing great!';

const SUMMARY_CACHE_PREFIX = 'ppdk_reward_summary_';
const PENDING_REWARDS_KEY = 'ppdk_offline_reward_queue';
const PRAISE_NOTE_PREFIX = 'ppdk_educator_praise_';
const TOKEN_BOARD_PREFIX = 'ppdk_token_board_';
const ATTEMPT_HISTORY_PREFIX = 'ppdk_attempt_history_';
const MOOD_LOG_PREFIX = 'ppdk_mood_checkin_';
const MOOD_HISTORY_PREFIX = 'ppdk_mood_history_';
const PRACTICE_DAYS_PREFIX = 'ppdk_brave_days_';
const FAVORITE_BUDDY_PREFIX = 'ppdk_favorite_buddy_';
const PROFILE_FRAME_PREFIX = 'ppdk_profile_frame_';

type ProfileFrameListener = (studentId: string, frameId: ProfileFrameId) => void;
const profileFrameListeners = new Set<ProfileFrameListener>();

function notifyProfileFrameListeners(studentId: string, frameId: ProfileFrameId): void {
  for (const listener of profileFrameListeners) {
    try {
      listener(studentId, frameId);
    } catch {
      // ignore listener errors
    }
  }
}

const processedCelebrations = new Map<string, InstantCelebrationData>();

const summaryEpochByStudent = new Map<string, number>();
let inMemoryPendingQueue: PendingRewardItem[] = [];

type SummaryListener = (summary: RewardSummary) => void;
const summaryListeners = new Set<SummaryListener>();

function notifySummaryListeners(summary: RewardSummary): void {
  for (const listener of summaryListeners) {
    try {
      listener(summary);
    } catch {
      // ignore listener errors
    }
  }
}

function bumpStudentEpoch(studentId: string): number {
  const next = (summaryEpochByStudent.get(studentId) ?? 0) + 1;
  summaryEpochByStudent.set(studentId, next);
  return next;
}

function getStudentEpoch(studentId: string): number {
  return summaryEpochByStudent.get(studentId) ?? 0;
}

export type LearnerMood = 'HAPPY' | 'CALM' | 'TIRED' | 'FRUSTRATED' | 'NEED_A_BREAK';

export interface MoodCheckInEntry {
  studentId: string;
  mood: LearnerMood;
  recordedAt: string;
}

export interface MoodWellbeingInsight {
  totalCheckIns: number;
  happyCount: number;
  calmCount: number;
  tiredCount: number;
  frustratedCount: number;
  needBreakCount: number;
  recentFatigueAlert: boolean;
  pacingTip: string | null;
}

export interface BravePracticeStreak {
  totalDays: number;
  practicedToday: boolean;
  lastPracticeDate: string | null;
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

export interface EducatorPraiseNote {
  studentId: string;
  message: string;
  educatorName: string;
  updatedAt: string;
}

export interface TokenBoardState {
  studentId: string;
  goalLabel: string;
  tokensEarned: number;
  targetTokens: number;
  goalsCompletedCount: number;
  updatedAt: string;
}

export interface InstantCelebrationData {
  studentId: string;
  starsEarned: number;
  pointsEarned: number;
  newlyUnlockedStickers: string[];
  summary: RewardSummary;
  isProvisional: boolean;
  feedback: StrategyRewardOutcome;
  tokenBoard: TokenBoardState;
  practiceStreak: BravePracticeStreak;
  favoriteBuddyCode: string | null;
}

export const PRESET_EDUCATOR_PRAISES = [
  '🌟 Proud of your calm focus today!',
  '💪 Great job trying every question step by step!',
  '🎧 Wonderful listening and careful thinking!',
  '🌈 You are growing stronger every single day!',
];

export const PRESET_TOKEN_GOALS = [
  '🧩 5 mins Sensory Play Time',
  '🎵 Listen to Favorite Calming Song',
  '🖍️ Free Drawing & Coloring Break',
  '🧸 Choose a Classroom Toy',
];

function getLocalDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function isOfflineOrTransientError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof ApiClientError) {
    return err.status === 0 || err.status === 408 || err.status >= 500 || err.retryable;
  }
  return true;
}

function safeStorageGet(key: string): string | null {
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function safeStorageSet(key: string, value: string): boolean {
  try {
    if (typeof globalThis.localStorage?.setItem === 'function') {
      globalThis.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // ignore storage quota/security errors
  }
  return false;
}

function safeStorageRemove(key: string): void {
  try {
    if (typeof globalThis.localStorage?.removeItem === 'function') {
      globalThis.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

function readPendingQueue(): PendingRewardItem[] {
  try {
    const raw = safeStorageGet(PENDING_REWARDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PendingRewardItem[];
      const merged = [...parsed];
      for (const memItem of inMemoryPendingQueue) {
        if (!merged.some((x) => x.clientId === memItem.clientId)) {
          merged.push(memItem);
        }
      }
      return merged;
    }
  } catch {
    // fall back to in-memory queue when storage reads fail
  }
  return [...inMemoryPendingQueue];
}

function writePendingQueue(items: PendingRewardItem[]): void {
  inMemoryPendingQueue = [...items];
  safeStorageSet(PENDING_REWARDS_KEY, JSON.stringify(items));
}

function readCachedSummary(studentId: string): RewardSummary {
  try {
    const raw = safeStorageGet(`${SUMMARY_CACHE_PREFIX}${studentId}`);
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
  safeStorageSet(`${SUMMARY_CACHE_PREFIX}${summary.studentId}`, JSON.stringify(summary));
  notifySummaryListeners(summary);
}

function readAttemptHistory(studentId: string): AttemptHistoryEntry[] {
  try {
    const raw = safeStorageGet(`${ATTEMPT_HISTORY_PREFIX}${studentId}`);
    return raw ? (JSON.parse(raw) as AttemptHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function appendAttemptHistory(
  studentId: string,
  entry: AttemptHistoryEntry,
): AttemptHistoryEntry[] {
  const existing = readAttemptHistory(studentId);
  const updated = [...existing.slice(-19), entry];
  safeStorageSet(`${ATTEMPT_HISTORY_PREFIX}${studentId}`, JSON.stringify(updated));
  return updated;
}

function readMoodHistory(studentId: string): MoodCheckInEntry[] {
  try {
    const raw = safeStorageGet(`${MOOD_HISTORY_PREFIX}${studentId}`);
    return raw ? (JSON.parse(raw) as MoodCheckInEntry[]) : [];
  } catch {
    return [];
  }
}

function reconcileWithPending(serverSummary: RewardSummary): RewardSummary {
  const pendingForStudent = readPendingQueue().filter(
    (item) => item.studentId === serverSummary.studentId,
  );
  if (pendingForStudent.length === 0) {
    return {
      ...serverSummary,
      hasProvisionalRewards: false,
    };
  }

  const extraStars = pendingForStudent.reduce((sum, item) => sum + item.starsEarned, 0);
  const extraPoints = pendingForStudent.reduce((sum, item) => sum + item.pointsEarned, 0);
  const totalStars = serverSummary.totalStars + extraStars;
  const unlockedCodes = getUnlockedStickers(totalStars).map((s) => s.code);

  return {
    ...serverSummary,
    totalStars,
    totalPoints: serverSummary.totalPoints + extraPoints,
    badges: Array.from(new Set([...serverSummary.badges, ...unlockedCodes])),
    hasProvisionalRewards: true,
  };
}

export const feedbackService = {
  subscribeSummaryChanges(listener: SummaryListener): () => void {
    summaryListeners.add(listener);
    return () => {
      summaryListeners.delete(listener);
    };
  },

  clearOfflineRewards(): void {
    inMemoryPendingQueue = [];
    processedCelebrations.clear();
    safeStorageRemove(PENDING_REWARDS_KEY);
  },

  getCachedSummary(studentId: string): RewardSummary {
    return readCachedSummary(studentId);
  },

  getResilienceMetrics(studentId: string): LearnerResilienceMetrics {
    return calculateResilienceMetrics(readAttemptHistory(studentId));
  },

  getFavoriteBuddy(studentId: string): string | null {
    const code = safeStorageGet(`${FAVORITE_BUDDY_PREFIX}${studentId}`);
    if (!code) return null;
    const summary = readCachedSummary(studentId);
    // A missing/empty summary is common before the first server fetch. Preserve a buddy
    // explicitly selected by the sticker book in that state; enforce revocation once
    // the cache contains meaningful reward data.
    if (summary.totalStars === 0 && summary.badges.length === 0) return code;
    return summary.badges.includes(code) ||
      getUnlockedStickers(summary.totalStars).some((sticker) => sticker.code === code)
      ? code
      : null;
  },

  setFavoriteBuddy(studentId: string, stickerCode: string): string {
    safeStorageSet(`${FAVORITE_BUDDY_PREFIX}${studentId}`, stickerCode);
    return stickerCode;
  },

  getPracticeStreak(studentId: string): BravePracticeStreak {
    try {
      const raw = safeStorageGet(`${PRACTICE_DAYS_PREFIX}${studentId}`);
      const dates = raw ? (JSON.parse(raw) as string[]) : [];
      const today = getLocalDateKey();
      return {
        totalDays: dates.length,
        practicedToday: dates.includes(today),
        lastPracticeDate: dates.length > 0 ? dates[dates.length - 1] : null,
      };
    } catch {
      return { totalDays: 0, practicedToday: false, lastPracticeDate: null };
    }
  },

  recordBravePracticeDay(studentId: string): BravePracticeStreak {
    const today = getLocalDateKey();
    try {
      const raw = safeStorageGet(`${PRACTICE_DAYS_PREFIX}${studentId}`);
      const dates = raw ? (JSON.parse(raw) as string[]) : [];
      if (!dates.includes(today)) {
        dates.push(today);
        safeStorageSet(`${PRACTICE_DAYS_PREFIX}${studentId}`, JSON.stringify(dates));
      }
      return {
        totalDays: dates.length,
        practicedToday: true,
        lastPracticeDate: today,
      };
    } catch {
      return { totalDays: 1, practicedToday: true, lastPracticeDate: today };
    }
  },

  getLatestMood(studentId: string): MoodCheckInEntry | null {
    try {
      const raw = safeStorageGet(`${MOOD_LOG_PREFIX}${studentId}`);
      return raw ? (JSON.parse(raw) as MoodCheckInEntry) : null;
    } catch {
      return null;
    }
  },

  recordLearnerMood(studentId: string, mood: LearnerMood): MoodCheckInEntry {
    const entry: MoodCheckInEntry = {
      studentId,
      mood,
      recordedAt: new Date().toISOString(),
    };
    safeStorageSet(`${MOOD_LOG_PREFIX}${studentId}`, JSON.stringify(entry));
    const history = readMoodHistory(studentId);
    const updated = [...history.slice(-11), entry];
    safeStorageSet(`${MOOD_HISTORY_PREFIX}${studentId}`, JSON.stringify(updated));
    return entry;
  },

  getMoodInsights(studentId: string): MoodWellbeingInsight {
    const history = readMoodHistory(studentId);
    const happyCount = history.filter((m) => m.mood === 'HAPPY').length;
    const calmCount = history.filter((m) => m.mood === 'CALM').length;
    const tiredCount = history.filter((m) => m.mood === 'TIRED').length;
    const frustratedCount = history.filter((m) => m.mood === 'FRUSTRATED').length;
    const needBreakCount = history.filter((m) => m.mood === 'NEED_A_BREAK').length;

    const recentThree = history.slice(-3);
    const recentNeedsSupport = recentThree.filter(
      (m) => m.mood === 'TIRED' || m.mood === 'FRUSTRATED' || m.mood === 'NEED_A_BREAK',
    ).length;
    const recentFatigueAlert = recentThree.length >= 2 && recentNeedsSupport >= 2;

    return {
      totalCheckIns: history.length,
      happyCount,
      calmCount,
      tiredCount,
      frustratedCount,
      needBreakCount,
      recentFatigueAlert,
      pacingTip: recentFatigueAlert
        ? 'Learner reported feeling tired or needing a break in recent sessions. Consider shorter activities or a sensory break.'
        : null,
    };
  },

  buildParentTakeHomeNote(studentId: string, studentName: string): string {
    const summary = readCachedSummary(studentId);
    const streak = this.getPracticeStreak(studentId);
    const tokenBoard = this.getTokenBoard(studentId);
    const moodEntry = this.getLatestMood(studentId);
    const praise = this.getEducatorPraise(studentId);
    const metrics = this.getResilienceMetrics(studentId);

    const unlockedNames = STICKER_CATALOG.filter(
      (s) =>
        summary.badges.includes(s.code) ||
        getUnlockedStickers(summary.totalStars).some((u) => u.code === s.code),
    ).map((s) => `${s.emoji} ${s.name}`);

    const moodLabel =
      moodEntry?.mood === 'HAPPY'
        ? '😊 Happy'
        : moodEntry?.mood === 'CALM'
          ? '😌 Calm'
          : moodEntry?.mood === 'TIRED'
            ? '😴 Tired'
            : moodEntry?.mood === 'FRUSTRATED'
              ? '😣 Frustrated'
              : moodEntry?.mood === 'NEED_A_BREAK'
                ? '⏸️ Need a break'
                : '🌟 Engaged';

    const lines = [
      `🌟 MindSpark PPDK Home-School Update for ${studentName}`,
      `• Personal Stars Earned: ${summary.totalStars} ⭐ (${streak.totalDays} Brave Practice ${streak.totalDays === 1 ? 'Day' : 'Days'})`,
      `• Post-Activity Check-In: ${moodLabel}`,
      `• Persistence & Focus: ${metrics.persistenceRate}% persistence rate`,
      unlockedNames.length > 0
        ? `• Stickers Unlocked: ${unlockedNames.join(', ')}`
        : '• Stickers Progress: Working toward first sticker!',
      `• Token Board (${tokenBoard.tokensEarned}/${tokenBoard.targetTokens} • ${tokenBoard.goalsCompletedCount} Goals Redeemed): ${tokenBoard.goalLabel}`,
      praise
        ? `• Educator Note: "${praise.message}"`
        : '• Home Tip: Celebrate small efforts with calm verbal praise today!',
    ];

    return lines.join('\n');
  },

  getTokenBoard(studentId: string): TokenBoardState {
    try {
      const raw = safeStorageGet(`${TOKEN_BOARD_PREFIX}${studentId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TokenBoardState>;
        return {
          studentId,
          goalLabel: parsed.goalLabel || PRESET_TOKEN_GOALS[0],
          tokensEarned: typeof parsed.tokensEarned === 'number' ? parsed.tokensEarned : 0,
          targetTokens: typeof parsed.targetTokens === 'number' ? parsed.targetTokens : 5,
          goalsCompletedCount:
            typeof parsed.goalsCompletedCount === 'number' ? parsed.goalsCompletedCount : 0,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      studentId,
      goalLabel: PRESET_TOKEN_GOALS[0],
      tokensEarned: 0,
      targetTokens: 5,
      goalsCompletedCount: 0,
      updatedAt: new Date().toISOString(),
    };
  },

  updateTokenBoardGoal(studentId: string, goalLabel: string, resetTokens = false): TokenBoardState {
    const current = this.getTokenBoard(studentId);
    const next: TokenBoardState = {
      ...current,
      goalLabel: goalLabel.trim() || PRESET_TOKEN_GOALS[0],
      tokensEarned: resetTokens ? 0 : current.tokensEarned,
      updatedAt: new Date().toISOString(),
    };
    safeStorageSet(`${TOKEN_BOARD_PREFIX}${studentId}`, JSON.stringify(next));
    if (!isLearnerSessionActive()) {
      void apiFetch(`/rewards/students/${encodeURIComponent(studentId)}/token-board`, {
        method: 'PUT',
        body: JSON.stringify({ goalLabel: next.goalLabel, resetTokens }),
      }).catch(() => {});
    }
    return next;
  },

  advanceTokenBoard(studentId: string): TokenBoardState {
    const current = this.getTokenBoard(studentId);
    const nextCount = Math.min(current.targetTokens, current.tokensEarned + 1);
    const next: TokenBoardState = {
      ...current,
      tokensEarned: nextCount,
      updatedAt: new Date().toISOString(),
    };
    safeStorageSet(`${TOKEN_BOARD_PREFIX}${studentId}`, JSON.stringify(next));
    safeStorageSet(`${TOKEN_BOARD_PREFIX}dirty:${studentId}`, '1');
    if (!isLearnerSessionActive()) {
      void apiFetch(`/rewards/students/${encodeURIComponent(studentId)}/token-board`, {
        method: 'PUT',
        body: JSON.stringify({ tokensEarned: nextCount }),
      })
        .then(() => {
          safeStorageSet(`${TOKEN_BOARD_PREFIX}dirty:${studentId}`, '0');
        })
        .catch(() => {});
    }
    return next;
  },

  /** Redeems a completed 5/5 token board, increments goalsCompletedCount, and selects the next goal */
  claimTokenBoardReward(studentId: string, nextGoalLabel?: string): TokenBoardState {
    const current = this.getTokenBoard(studentId);
    if (current.tokensEarned < current.targetTokens) {
      return current;
    }
    const next: TokenBoardState = {
      ...current,
      goalLabel: nextGoalLabel?.trim() || current.goalLabel,
      tokensEarned: 0,
      goalsCompletedCount: current.goalsCompletedCount + 1,
      updatedAt: new Date().toISOString(),
    };
    safeStorageSet(`${TOKEN_BOARD_PREFIX}${studentId}`, JSON.stringify(next));
    safeStorageSet(`${TOKEN_BOARD_PREFIX}dirty:${studentId}`, '1');
    const persistPromise = isLearnerSessionActive()
      ? learnerApiFetch('/learner-auth/me/token-board/claim', { method: 'POST' })
      : apiFetch(`/rewards/students/${encodeURIComponent(studentId)}/token-board`, {
          method: 'PUT',
          body: JSON.stringify({ claim: true, goalLabel: next.goalLabel }),
        });
    void persistPromise
      .then(() => {
        safeStorageSet(`${TOKEN_BOARD_PREFIX}dirty:${studentId}`, '0');
      })
      .catch(() => {});
    return next;
  },

  getEducatorPraise(studentId: string): EducatorPraiseNote | null {
    try {
      const raw = safeStorageGet(`${PRAISE_NOTE_PREFIX}${studentId}`);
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
    safeStorageSet(`${PRAISE_NOTE_PREFIX}${studentId}`, JSON.stringify(note));
    return note;
  },

  async fetchTokenBoardFromServer(
    studentId: string,
    signal?: AbortSignal,
  ): Promise<TokenBoardState> {
    const localBoard = this.getTokenBoard(studentId);
    const hasUnsyncedLocal = safeStorageGet(`${TOKEN_BOARD_PREFIX}dirty:${studentId}`) === '1';
    try {
      const data = isLearnerSessionActive()
        ? await learnerApiFetch<{ tokenBoard: TokenBoardState }>('/learner-auth/me/token-board', {
            signal,
          })
        : await apiFetch<{ tokenBoard: TokenBoardState }>(
            `/rewards/students/${encodeURIComponent(studentId)}/token-board`,
            { signal },
          );
      if (data.tokenBoard) {
        const serverBoard = data.tokenBoard;
        const localAhead =
          hasUnsyncedLocal &&
          (localBoard.goalsCompletedCount > serverBoard.goalsCompletedCount ||
            (localBoard.goalsCompletedCount === serverBoard.goalsCompletedCount &&
              localBoard.tokensEarned > serverBoard.tokensEarned));

        const reconciled: TokenBoardState = localAhead
          ? {
              ...serverBoard,
              tokensEarned: Math.min(serverBoard.targetTokens, localBoard.tokensEarned),
              goalsCompletedCount: Math.max(
                serverBoard.goalsCompletedCount,
                localBoard.goalsCompletedCount,
              ),
              updatedAt: localBoard.updatedAt,
            }
          : serverBoard;

        if (!localAhead && hasUnsyncedLocal) {
          safeStorageSet(`${TOKEN_BOARD_PREFIX}dirty:${studentId}`, '0');
        }
        safeStorageSet(`${TOKEN_BOARD_PREFIX}${studentId}`, JSON.stringify(reconciled));
        return reconciled;
      }
    } catch {
      // Fallback to cached local state when offline
    }
    return localBoard;
  },

  async fetchPraiseFromServer(
    studentId: string,
    signal?: AbortSignal,
  ): Promise<EducatorPraiseNote | null> {
    try {
      const data = isLearnerSessionActive()
        ? await learnerApiFetch<{ praise: EducatorPraiseNote | null }>('/learner-auth/me/praise', {
            signal,
          })
        : await apiFetch<{ praise: EducatorPraiseNote | null }>(
            `/rewards/students/${encodeURIComponent(studentId)}/praise`,
            { signal },
          );
      if (data.praise) {
        safeStorageSet(`${PRAISE_NOTE_PREFIX}${studentId}`, JSON.stringify(data.praise));
      }
      return data.praise;
    } catch {
      return this.getEducatorPraise(studentId);
    }
  },

  async submitMoodCheckIn(studentId: string, mood: LearnerMood): Promise<MoodCheckInEntry> {
    const localEntry = this.recordLearnerMood(studentId, mood);
    if (isLearnerSessionActive()) {
      try {
        await learnerApiFetch('/learner-auth/me/moods', {
          method: 'POST',
          body: JSON.stringify({ mood }),
        });
      } catch {
        // Retain local optimistic entry when offline
      }
    }
    return localEntry;
  },

  async fetchStudentSummary(studentId: string, signal?: AbortSignal): Promise<RewardSummary> {
    const requestEpoch = getStudentEpoch(studentId);
    try {
      const data = isLearnerSessionActive()
        ? await learnerApiFetch<{ summary: RewardSummary }>('/learner-auth/me/rewards/summary', {
            signal,
          })
        : await apiFetch<{ summary: RewardSummary }>(
            `/rewards/students/${encodeURIComponent(studentId)}/summary`,
            { signal },
          );
      if (getStudentEpoch(studentId) !== requestEpoch) {
        return readCachedSummary(studentId);
      }
      const reconciled = reconcileWithPending(data.summary);
      writeCachedSummary(reconciled);
      return reconciled;
    } catch {
      return readCachedSummary(studentId);
    }
  },

  async fetchStudentSummaries(studentIds: string[]): Promise<Record<string, RewardSummary>> {
    const uniqueIds = [...new Set(studentIds)];
    if (uniqueIds.length === 0) return {};
    if (isLearnerSessionActive()) {
      const results = await Promise.all(
        uniqueIds.map(
          async (studentId) => [studentId, await this.fetchStudentSummary(studentId)] as const,
        ),
      );
      return Object.fromEntries(results);
    }

    const epochs = new Map(uniqueIds.map((id) => [id, getStudentEpoch(id)]));
    try {
      const data = await apiFetch<{ summaries: Record<string, RewardSummary> }>(
        `/rewards/students/summaries?ids=${encodeURIComponent(uniqueIds.join(','))}`,
      );
      const results = Object.fromEntries(
        uniqueIds.map((studentId) => {
          const summary = data.summaries[studentId];
          if (!summary || getStudentEpoch(studentId) !== epochs.get(studentId)) {
            return [studentId, readCachedSummary(studentId)];
          }
          const reconciled = reconcileWithPending(summary);
          writeCachedSummary(reconciled);
          return [studentId, reconciled];
        }),
      );
      return results;
    } catch {
      return Object.fromEntries(uniqueIds.map((id) => [id, readCachedSummary(id)]));
    }
  },

  processCompletionOptimistically(
    studentId: string,
    payload: CompletedAttemptPayload,
  ): InstantCelebrationData | null {
    const attemptKey = `${studentId}:${payload.attemptInput.clientId}`;
    const alreadyProcessed = processedCelebrations.get(attemptKey);
    if (alreadyProcessed) {
      return alreadyProcessed;
    }

    const current = readCachedSummary(studentId);
    const priorHistory = readAttemptHistory(studentId);
    const isCompleted = payload.attemptInput.status === 'COMPLETED';

    const rawFeedback = evaluateAdaptiveReward({
      accuracy: payload.summary.accuracy,
      retries: payload.summary.retries ?? 0,
      status: isCompleted ? 'COMPLETED' : 'INCOMPLETE',
      history: priorHistory,
    });

    // Align optimistic stars with authoritative server rule (completed 100% => 2 stars, else 1 star)
    const starsEarned = isCompleted ? (payload.summary.accuracy >= 100 ? 2 : 1) : 0;
    const feedback: StrategyRewardOutcome = {
      ...rawFeedback,
      starsEarned,
    };

    appendAttemptHistory(studentId, {
      accuracy: Math.max(0, Math.min(100, Math.round(payload.summary.accuracy))),
      retries: Math.max(0, payload.summary.retries ?? 0),
      completed: isCompleted,
      timestamp: new Date().toISOString(),
    });

    const practiceStreak = this.recordBravePracticeDay(studentId);
    const favoriteBuddyCode = this.getFavoriteBuddy(studentId);

    if (!isCompleted) {
      return {
        studentId,
        starsEarned: 0,
        pointsEarned: 0,
        newlyUnlockedStickers: [],
        summary: current,
        isProvisional: false,
        feedback,
        tokenBoard: this.getTokenBoard(studentId),
        practiceStreak,
        favoriteBuddyCode,
      };
    }

    bumpStudentEpoch(studentId);

    const pointsEarned = Math.max(10, Math.round(payload.summary.accuracy / 5));
    const nextStars = current.totalStars + starsEarned;
    const tokenBoard = this.advanceTokenBoard(studentId);

    const allUnlocked = getUnlockedStickers(nextStars).map((s) => s.code);
    const newlyUnlockedStickers = allUnlocked.filter((code) => !current.badges.includes(code));

    this.enqueueOfflineReward({
      studentId,
      attemptId: payload.savedAttempt?.id,
      clientId: payload.attemptInput.clientId,
      starsEarned,
      pointsEarned,
      createdAt: new Date().toISOString(),
    });

    const optimisticSummary: RewardSummary = {
      studentId,
      totalStars: nextStars,
      totalPoints: current.totalPoints + pointsEarned,
      badges: Array.from(new Set([...current.badges, ...allUnlocked])),
      hasProvisionalRewards: true,
    };

    writeCachedSummary(optimisticSummary);

    if (payload.savedAttempt?.id && !payload.queuedOffline) {
      void this.syncAwardToServer({
        studentId,
        attemptId: payload.savedAttempt.id,
        clientId: payload.attemptInput.clientId,
      });
    }

    const celebrationResult: InstantCelebrationData = {
      studentId,
      starsEarned,
      pointsEarned,
      newlyUnlockedStickers,
      summary: optimisticSummary,
      isProvisional: true,
      feedback,
      tokenBoard,
      practiceStreak,
      favoriteBuddyCode,
    };
    processedCelebrations.set(attemptKey, celebrationResult);
    return celebrationResult;
  },

  async syncAwardToServer(input: {
    studentId: string;
    attemptId?: string;
    clientId: string;
  }): Promise<RewardSummary | null> {
    try {
      const data = isLearnerSessionActive()
        ? await learnerApiFetch<{ summary: RewardSummary }>('/learner-auth/me/rewards/award', {
            method: 'POST',
            body: JSON.stringify(input),
          })
        : await apiFetch<{ summary: RewardSummary }>('/rewards/award', {
            method: 'POST',
            body: JSON.stringify(input),
          });

      bumpStudentEpoch(input.studentId);

      const latestQueue = readPendingQueue().filter((item) => item.clientId !== input.clientId);
      writePendingQueue(latestQueue);

      const reconciled = reconcileWithPending(data.summary);
      writeCachedSummary(reconciled);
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
      list.push(item);
      writePendingQueue(list);
    }
  },

  async flushOfflineRewards(): Promise<void> {
    const snapshot = readPendingQueue();
    if (snapshot.length === 0) return;

    for (const item of snapshot) {
      await this.syncAwardToServer({
        studentId: item.studentId,
        attemptId: item.attemptId,
        clientId: item.clientId,
      });
    }
  },

  getProfileFrame(studentId: string): ProfileFrameId {
    const stored = safeStorageGet(`${PROFILE_FRAME_PREFIX}${studentId}`);
    if (
      stored === 'classic' ||
      stored === 'bronze' ||
      stored === 'silver' ||
      stored === 'gold' ||
      stored === 'platinum' ||
      stored === 'diamond' ||
      stored === 'crimson' ||
      stored === 'iridescent' ||
      stored === 'ascendant' ||
      stored === 'radiant' ||
      stored === 'top25'
    ) {
      return stored;
    }
    return 'classic';
  },

  setProfileFrame(studentId: string, frameId: ProfileFrameId): ProfileFrameId {
    safeStorageSet(`${PROFILE_FRAME_PREFIX}${studentId}`, frameId);
    notifyProfileFrameListeners(studentId, frameId);
    return frameId;
  },

  subscribeProfileFrameChanges(listener: ProfileFrameListener): () => void {
    profileFrameListeners.add(listener);
    return () => {
      profileFrameListeners.delete(listener);
    };
  },

  async fetchRadiantLeaderboard(
    studentId: string,
    signal?: AbortSignal,
  ): Promise<RadiantLeaderboardResponse> {
    try {
      const data = isLearnerSessionActive()
        ? await learnerApiFetch<{ leaderboard: RadiantLeaderboardResponse }>(
            '/learner-auth/me/leaderboard',
            { signal },
          )
        : await apiFetch<{ leaderboard: RadiantLeaderboardResponse }>(
            `/rewards/students/${encodeURIComponent(studentId)}/leaderboard`,
            { signal },
          );
      return data.leaderboard;
    } catch {
      const cached = readCachedSummary(studentId);
      const unlocked = hasCompletedRadiant(cached.totalStars, cached.badges);
      return {
        unlocked,
        radiantRequiredStars: RADIANT_COMPLETION_STARS,
        currentLearnerRank: null,
        currentLearnerPoints: cached.totalPoints,
        currentLearnerStars: cached.totalStars,
        entries: [],
      };
    }
  },
};
