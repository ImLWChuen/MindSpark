import type { Attempt, RewardSummary, SubmitAttemptInput } from '@shared/models/index.js';
import { getUnlockedStickers } from '@shared/models/stickerCatalog.js';
import { apiFetch } from '@infra/authentication/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

export const CLIENT_FEEDBACK_SERVICE_PACKAGE = 'service.feedback_service';

const SUMMARY_CACHE_PREFIX = 'ppdk_reward_summary_';
const PENDING_REWARDS_KEY = 'ppdk_offline_reward_queue';

export interface CompletedAttemptPayload {
    attemptInput: SubmitAttemptInput;
    summary: {
        accuracy: number;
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

export interface InstantCelebrationData {
    studentId: string;
    starsEarned: number;
    pointsEarned: number;
    newlyUnlockedStickers: string[];
    summary: RewardSummary;
    isProvisional: boolean;
}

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

export const feedbackService = {
    getCachedSummary(studentId: string): RewardSummary {
        return readCachedSummary(studentId);
    },

    async fetchStudentSummary(studentId: string): Promise<RewardSummary> {
        try {
            const data = await apiFetch<{ summary: RewardSummary }>(
                `/rewards/students/${encodeURIComponent(studentId)}/summary`,
            );
            writeCachedSummary(data.summary);
            return data.summary;
        } catch {
            // Gracefully fall back to the local cache when offline (Fault Tolerance)
            return readCachedSummary(studentId);
        }
    },

    /**
     * 1. Optimistic local calculation (returns synchronously in <10ms) so students immediately see
     *    the star and sticker celebration right after clicking "Finish Activity".
     * 2. Asynchronously confirm with the backend in the background or queue for offline sync.
     */
    processCompletionOptimistically(
        studentId: string,
        payload: CompletedAttemptPayload,
    ): InstantCelebrationData | null {
        if (payload.attemptInput.status !== 'COMPLETED') {
            return null;
        }

        const current = readCachedSummary(studentId);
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
            hasProvisionalRewards: payload.queuedOffline || !payload.savedAttempt?.id,
        };

        writeCachedSummary(optimisticSummary);

        // Asynchronously persist to the backend or enqueue for offline sync
        if (payload.savedAttempt?.id && !payload.queuedOffline) {
            void this.syncAwardToServer({
                studentId,
                attemptId: payload.savedAttempt.id,
                clientId: payload.attemptInput.clientId,
            });
        } else {
            this.enqueueOfflineReward({
                studentId,
                attemptId: payload.savedAttempt?.id,
                clientId: payload.attemptInput.clientId,
                starsEarned,
                pointsEarned,
                createdAt: new Date().toISOString(),
            });
        }

        return {
            studentId,
            starsEarned,
            pointsEarned,
            newlyUnlockedStickers,
            summary: optimisticSummary,
            isProvisional: optimisticSummary.hasProvisionalRewards,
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
            writeCachedSummary(data.summary);
            return data.summary;
        } catch (err) {
            if (isOfflineOrTransientError(err)) {
                clientLogger.warn('feedback_service.sync_deferred', { clientId: input.clientId });
            }
            return null;
        }
    },

    enqueueOfflineReward(item: PendingRewardItem): void {
        try {
            const raw = globalThis.localStorage?.getItem(PENDING_REWARDS_KEY);
            const list: PendingRewardItem[] = raw ? JSON.parse(raw) : [];
            if (!list.some((x) => x.clientId === item.clientId)) {
                list.push(item);
                globalThis.localStorage?.setItem(PENDING_REWARDS_KEY, JSON.stringify(list));
            }
        } catch (err) {
            clientLogger.warn('feedback_service.queue_write_failed', {
                message: err instanceof Error ? err.message : 'Queue write failed',
            });
        }
    },

    async flushOfflineRewards(): Promise<void> {
        try {
            const raw = globalThis.localStorage?.getItem(PENDING_REWARDS_KEY);
            if (!raw) return;
            const list: PendingRewardItem[] = JSON.parse(raw);
            if (list.length === 0) return;

            const remaining: PendingRewardItem[] = [];
            for (const item of list) {
                const synced = await this.syncAwardToServer({
                    studentId: item.studentId,
                    attemptId: item.attemptId,
                    clientId: item.clientId,
                });
                if (!synced) {
                    remaining.push(item);
                }
            }
            globalThis.localStorage?.setItem(PENDING_REWARDS_KEY, JSON.stringify(remaining));
        } catch (err) {
            clientLogger.warn('feedback_service.queue_flush_failed', {
                message: err instanceof Error ? err.message : 'Queue flush failed',
            });
        }
    },
};