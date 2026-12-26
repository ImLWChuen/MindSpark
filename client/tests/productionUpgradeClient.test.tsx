import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_SENSORY_CONFIG,
  type Activity,
  type LearningEventInput,
  type Student,
} from '@shared/models/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import {
  clearOutboxMemoryFallback,
  getDeadLetterCount,
  getPendingEventCount,
  listDeadLetterItems,
} from '@data/sync_queue/index.js';
import {
  cacheActivities,
  cacheStudentPreference,
  cacheStudentProfiles,
  getCachedActivities,
  getCachedStudentProfiles,
} from '@data/local_cache/index.js';
import { OfflineSyncManager } from '@service/sync_manager/index.js';
import {
  advanceQuestion,
  clearAllPausedSessionCheckpoints,
  clearOfflineAttemptQueue,
  createLearningSessionState,
  evaluateAnswer,
  learningEngineService,
  MAX_REQUEUES_PER_CARD,
  requeueCurrentCardToEnd,
  resumeLearningSessionState,
  submitAnswer,
} from '@service/learning_engine/index.js';
import { classroomService } from '@service/classroom_service/index.js';
import { analyticsService } from '@service/analytics_service/index.js';
import { LearningPlayer } from '@ui/learning_player/index.js';
import {
  BehavioralTelemetryView,
  CurriculumAnalyticsView,
  LiveClassroomMonitor,
} from '@ui/educator_dashboard/index.js';

function makeEvent(seq: number, studentId = 'stu-1'): LearningEventInput {
  return {
    eventId: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    studentId,
    sessionId: 'sess-offline-1',
    lessonId: 'act-1',
    cardId: `card-${(seq % 5) + 1}`,
    timestampUtc: new Date(Date.UTC(2026, 11, 26, 2, 0, 0) + seq * 1000).toISOString(),
    eventType: seq % 2 === 0 ? 'card_shown' : 'attempt_correct',
    latencyMs: 12,
    attemptNumber: 1,
    clientSeq: seq,
    activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
  };
}

const KINDER_STUDENT: Student = {
  id: 'stu-kinder',
  displayName: 'Danial',
  ageGroup: '4-6',
  developmentalTier: 'KINDERGARTEN',
  avatarColor: '#D97706',
  isActive: true,
  preferences: {
    ...DEFAULT_PREFERENCES,
    sensoryConfig: {
      schemaVersion: 1,
      audio: { narrationVol: 80, sfxVol: 30, bgmVol: 0, toneProfile: 'gentle_chime' },
      visual: {
        theme: 'protanopia',
        fontFamily: 'OpenDyslexic',
        fontScale: 1.5,
        reduceMotion: true,
        focusMode: true,
      },
      motor: { inputMode: 'tap_only', tapDebounceMs: 500 },
    },
    sensoryLocked: true,
  },
  assignedEducators: ['edu-1'],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const TEST_ACTIVITY: Activity = {
  id: 'act-upgrade-1',
  code: 'LIT-UP-1',
  title: 'Calm Letter Match',
  description: 'Supportive letter recognition',
  type: 'LITERACY',
  supportedDifficulties: ['EASY'],
  estimatedMinutes: 2,
  isActive: true,
  questionsByDifficulty: {
    EASY: [
      {
        id: 'card-a',
        promptText: 'Tap the Apple',
        promptVisual: 'A',
        options: [
          { id: 'opt-apple', label: 'Apple', visualSymbol: '🍎' },
          { id: 'opt-car', label: 'Car', visualSymbol: '🚗' },
          { id: 'opt-sun', label: 'Sun', visualSymbol: '☀️' },
        ],
        correctOptionId: 'opt-apple',
        hintText: 'Apple starts with A.',
        maxRetries: 3,
      },
      {
        id: 'card-b',
        promptText: 'Tap the Ball',
        promptVisual: 'B',
        options: [
          { id: 'opt-ball', label: 'Ball', visualSymbol: '⚽' },
          { id: 'opt-cat', label: 'Cat', visualSymbol: '🐱' },
        ],
        correctOptionId: 'opt-ball',
        hintText: 'Ball starts with B.',
        maxRetries: 2,
      },
    ],
    MEDIUM: [],
    HARD: [],
  },
};

describe('Production Upgrade — Offline Outbox, Fault Injection, Learner UX, Calm Corner & Dashboard Views', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    clearOfflineAttemptQueue();
    clearAllPausedSessionCheckpoints();
    await clearOutboxMemoryFallback();
  });

  it('handles 10,000-event offline queue capacity and 1,000-event zero-loss/zero-duplicate reconnect sync', async () => {
    const syncMgr = new OfflineSyncManager();
    const accountId = 'edu-capacity-test';

    // 1. Verify 10,000 queued events capacity without loss
    const events10k = Array.from({ length: 10_000 }, (_, i) => makeEvent(i + 1));
    await syncMgr.recordEventsBulk(events10k, accountId);
    expect(await getPendingEventCount(accountId)).toBe(10_000);

    // 2. Clear and run the 1,000-event reconnect reconciliation test
    await clearOutboxMemoryFallback();
    const receivedIds = new Set<string>();
    const batchSizes: number[] = [];

    syncMgr.setBatchSenderForTests(async (batch) => {
      batchSizes.push(batch.length);
      let accepted = 0;
      let duplicates = 0;
      for (const ev of batch) {
        if (receivedIds.has(ev.eventId)) duplicates += 1;
        else {
          receivedIds.add(ev.eventId);
          accepted += 1;
        }
      }
      return { accepted, duplicates, rejected: [] };
    });

    const events1k = Array.from({ length: 1_000 }, (_, i) => makeEvent(i + 1));
    await syncMgr.recordEventsBulk(events1k, accountId);

    const start = performance.now();
    const result = await syncMgr.flushPendingEvents(accountId, { maxBatches: 20 });
    const elapsedMs = performance.now() - start;

    expect(result.sentBatches).toBe(10);
    expect(batchSizes.every((s) => s <= 100)).toBe(true);
    expect(result.accepted).toBe(1_000);
    expect(result.duplicates).toBe(0);
    expect(result.remaining).toBe(0);
    expect(receivedIds.size).toBe(1_000);
    expect(elapsedMs).toBeLessThan(60_000);
  });

  it('classifies fault-injected 429, 500, 401, and 400 errors correctly and isolates caches on account switch', async () => {
    const syncMgr = new OfflineSyncManager();
    const accountA = 'edu-A';
    const accountB = 'edu-B';

    // Account switch cache isolation: cached views of edu-A are purged when switching to edu-B,
    // while unsynced outbox events of edu-A remain safely partitioned and unexposed to edu-B.
    await cacheStudentProfiles(accountA, [KINDER_STUDENT]);
    expect(await getCachedStudentProfiles(accountA)).toHaveLength(1);
    await syncMgr.recordEvent(makeEvent(101), accountA);
    await syncMgr.handleAccountSwitch(accountB);
    expect(await getCachedStudentProfiles(accountA)).toHaveLength(0);
    expect(await getPendingEventCount(accountA)).toBe(1);
    expect(await getPendingEventCount(accountB)).toBe(0);

    // 401 Unauthorized -> pauses sync without dropping events
    syncMgr.setBatchSenderForTests(async () => {
      throw new ApiClientError(401, { code: 'UNAUTHORIZED', message: 'Expired' });
    });
    const authRes = await syncMgr.flushPendingEvents(accountA);
    expect(authRes.pausedForAuth).toBe(true);
    expect(await getPendingEventCount(accountA)).toBe(1);

    // 429 Too Many Requests with Retry-After -> backs off without dropping
    syncMgr.setBatchSenderForTests(async () => {
      throw new ApiClientError(
        429,
        { code: 'RATE_LIMITED', message: 'Slow down' },
        { retryAfterSeconds: 5 },
      );
    });
    const rateRes = await syncMgr.flushPendingEvents(accountA, { ignoreBackoff: true });
    expect(rateRes.remaining).toBe(1);

    // 400 Permanent validation rejection -> quarantined to deadLetterQueue (zero silent drops)
    syncMgr.setBatchSenderForTests(async () => {
      throw new ApiClientError(400, { code: 'VALIDATION_ERROR', message: 'Invalid schema' });
    });
    const dlqRes = await syncMgr.flushPendingEvents(accountA, { ignoreBackoff: true });
    expect(dlqRes.quarantined).toBe(1);
    expect(await getPendingEventCount(accountA)).toBe(0);
    expect(await getDeadLetterCount(accountA)).toBe(1);
  });

  it('meets learner touch feedback latency NFR (p95 < 50 ms across 120 scripted inputs)', () => {
    const q = TEST_ACTIVITY.questionsByDifficulty.EASY[0];
    const samples: number[] = [];
    for (let i = 0; i < 120; i += 1) {
      const choice = i % 3 === 0 ? 'opt-apple' : 'opt-car';
      const ev = evaluateAnswer(q, choice, i % 3);
      samples.push(ev.evaluationLatencyMs);
    }
    const sorted = [...samples].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1];
    expect(p95).toBeLessThan(50);
  });

  it('applies sensory profile attributes, non-punitive disabled wrong choice, scaffolded hint after 2 wrong, card requeue guard, and Calm Corner', async () => {
    vi.spyOn(learningEngineService, 'startSession').mockRejectedValue(new Error('offline'));
    vi.spyOn(classroomService, 'getActiveCommandsForStudent').mockResolvedValue([]);

    // Requeue loop guard unit check
    let state = createLearningSessionState({
      activity: TEST_ACTIVITY,
      difficulty: 'EASY',
      studentId: KINDER_STUDENT.id,
    });
    for (let i = 0; i < MAX_REQUEUES_PER_CARD; i += 1) {
      state = requeueCurrentCardToEnd(state);
      expect(state.needsEducatorIntervention).toBe(false);
    }
    // Re-queueing card-a past MAX_REQUEUES_PER_CARD triggers safe educator intervention state
    state = createLearningSessionState({
      activity: {
        ...TEST_ACTIVITY,
        questionsByDifficulty: {
          EASY: [TEST_ACTIVITY.questionsByDifficulty.EASY[0]],
          MEDIUM: [],
          HARD: [],
        },
      },
      difficulty: 'EASY',
      studentId: KINDER_STUDENT.id,
    });
    state = requeueCurrentCardToEnd(state);
    state = requeueCurrentCardToEnd(state);
    state = requeueCurrentCardToEnd(state);
    expect(state.needsEducatorIntervention).toBe(true);

    // Render LearningPlayer with Kindergarten sensory profile
    render(
      <LearningPlayer
        student={KINDER_STUDENT}
        activity={TEST_ACTIVITY}
        difficulty="EASY"
        onExit={vi.fn()}
      />,
    );

    const root = screen.getByTestId('learning-player');
    expect(root.getAttribute('data-sensory-theme')).toBe('protanopia');
    expect(root.getAttribute('data-sensory-font')).toBe('OpenDyslexic');
    expect(root.getAttribute('data-reduce-motion')).toBe('true');
    expect(root.getAttribute('data-focus-mode')).toBe('true');
    expect(root.getAttribute('data-dev-tier')).toBe('KINDERGARTEN');

    // 1st wrong choice disables "Car" neutrally with "○ Tried"
    const carBtn = screen.getByRole('button', { name: /car/i });
    fireEvent.click(carBtn);
    expect((carBtn as HTMLButtonElement).disabled).toBe(true);
    expect(carBtn.className).toContain('lp-option-neutral-disabled');
    expect(screen.getByText(/○ tried/i)).toBeTruthy();

    // 2nd wrong choice surfaces scaffolded hint banner
    const sunBtn = screen.getByRole('button', { name: /sun/i });
    fireEvent.click(sunBtn);
    expect(screen.getByTestId('scaffolded-hint-banner').textContent).toContain(
      'Apple starts with A.',
    );

    // Open Calm Corner, switch to Tactile Bubbles, pop a bubble, and Resume Learning
    fireEvent.click(screen.getByRole('button', { name: /open calm corner/i }));
    expect(screen.getByTestId('calm-corner-modal')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /tactile bubbles/i }));
    const bubble1 = screen.getByRole('button', { name: /^bubble 1$/i });
    fireEvent.click(bubble1);
    expect(bubble1.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /resume learning/i }));
    expect(screen.queryByTestId('calm-corner-modal')).toBeNull();
  });

  it('renders Educator Dashboard View A (Live Monitor), View B (Curriculum Heatmap), and View C (Behavioral Telemetry)', async () => {
    vi.spyOn(classroomService, 'getLiveMonitor').mockResolvedValue({
      generatedAt: '2026-12-26T04:00:00.000Z',
      realtimeTransport: 'polling_fallback',
      learners: [
        {
          studentId: 's1',
          displayName: 'Danial',
          avatarColor: '#D97706',
          developmentalTier: 'KINDERGARTEN',
          status: 'IN_CALM_CORNER',
          statusReason: 'Taking a self-paced Calm Corner break (45s).',
          connectivity: 'ONLINE',
          currentCardRetries: 0,
          idleSeconds: 5,
          inCalmCorner: true,
          calmCornerDurationSeconds: 45,
          pausedByTeacher: false,
          activeSensoryConfig: DEFAULT_SENSORY_CONFIG,
        },
        {
          studentId: 's2',
          displayName: 'Aiman',
          avatarColor: '#0066CC',
          developmentalTier: 'PRIMARY',
          status: 'NEEDS_PROMPT',
          statusReason: '3 retries on the current card.',
          connectivity: 'ONLINE',
          currentCardRetries: 3,
          idleSeconds: 10,
          inCalmCorner: false,
          calmCornerDurationSeconds: 0,
          pausedByTeacher: false,
          activeSensoryConfig: DEFAULT_SENSORY_CONFIG,
        },
      ],
      recentCommands: [],
    });
    const pauseSpy = vi.spyOn(classroomService, 'issueCommand').mockResolvedValue({
      command: {
        id: 'cmd-pause-1234',
        issuerId: 'edu-1',
        commandType: 'GLOBAL_PAUSE',
        targetScope: 'ALL_ASSIGNED',
        payload: {},
        issuedAt: '2026-12-26T04:00:00.000Z',
        expiresAt: '2026-12-26T04:05:00.000Z',
      },
      broadcastDispatched: false,
    });

    render(<LiveClassroomMonitor />);
    await waitFor(() => {
      expect(screen.getByText(/♥ In Calm Corner/i)).toBeTruthy();
      expect(screen.getByText(/▲ Needs Prompt/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /eyes on teacher/i }));
    await waitFor(() => {
      expect(pauseSpy).toHaveBeenCalledWith(
        expect.objectContaining({ commandType: 'GLOBAL_PAUSE', targetScope: 'ALL_ASSIGNED' }),
      );
    });

    vi.spyOn(analyticsService, 'getCurriculumAnalytics').mockResolvedValue({
      periodStart: '2026-11-27',
      periodEnd: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedAt: '2026-12-26T04:00:00.000Z',
      thresholds: {
        masteredMinPct: 80,
        developingMinPct: 50,
        masteredMinSessions: 2,
        bottleneckThresholdPct: 40,
      },
      columns: [{ standardId: 'std-1', code: 'LIT-01', domain: 'Literacy', skill: 'Phonics' }],
      heatmap: [
        {
          studentId: 's1',
          displayName: 'Danial',
          avatarColor: '#D97706',
          developmentalTier: 'KINDERGARTEN',
          cells: [
            {
              standardId: 'std-1',
              domain: 'Literacy',
              skill: 'Phonics',
              sessionsAttempted: 2,
              rawAccuracyPct: 90,
              independentRatePct: 85,
              status: 'MASTERED',
              trend: 'UP',
            },
          ],
        },
      ],
      pacing: { plannedModules: 4, completedModules: 3, completionRatePct: 75, onTrack: true },
      modules: [],
      topBottlenecks: [
        {
          rank: 1,
          activityId: 'act-1',
          activityTitle: 'Phonics Match',
          cardId: 'card-2',
          domain: 'Literacy',
          affectedLearnersCount: 3,
          totalLearnersAttempted: 5,
          affectedClassPct: 60,
          avgRetries: 2.2,
          hintUsageCount: 3,
        },
      ],
    });

    render(<CurriculumAnalyticsView />);
    await waitFor(() => {
      expect(screen.getAllByText(/★ Mastered/i).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/#1 Phonics Match/i)).toBeTruthy();
    });

    vi.spyOn(analyticsService, 'getBehavioralTelemetry').mockResolvedValue({
      periodStart: '2026-11-27',
      periodEnd: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedAt: '2026-12-26T04:00:00.000Z',
      observationNotice:
        'System interaction observations only — these measurements reflect device responses and scaffolding usage, not a clinical diagnosis.',
      totals: {
        independentCorrect: 12,
        hintAssistedCorrect: 3,
        guidedRetries: 2,
        totalResolvedResponses: 17,
        promptDependencyRatioPct: 29.4,
        rapidTapEvents: 1,
        stalledSessions: 0,
        dropOffSessions: 0,
        calmCornerBreaks: 2,
        avgCalmCornerSeconds: 65,
      },
      byLearner: [],
      timeOfDay: [
        {
          slot: 'MORNING',
          label: 'Morning (07:00–11:59)',
          totalResponses: 12,
          independentCorrect: 10,
          independentRatePct: 83.3,
          rapidTapCount: 0,
          calmCornerCount: 1,
        },
      ],
      sensoryContexts: [
        {
          theme: 'soft_cream',
          fontFamily: 'Atkinson',
          reduceMotion: true,
          focusMode: false,
          eventsCount: 25,
          independentRatePct: 84,
          calmCornerEntries: 1,
        },
      ],
    });

    render(<BehavioralTelemetryView />);
    await waitFor(() => {
      expect(screen.getByText(/not a clinical diagnosis/i)).toBeTruthy();
      expect(screen.getByText(/soft_cream \/ Atkinson/i)).toBeTruthy();
    });
  });

  it('bisects 400-rejected batches so only invalid events are quarantined with full payload retained, and isolates in-flight account switches', async () => {
    const syncMgr = new OfflineSyncManager();
    const accountId = 'edu-bisect';

    const good1 = makeEvent(1);
    const bad = makeEvent(2);
    const good2 = makeEvent(3);
    await syncMgr.recordEventsBulk([good1, bad, good2], accountId);

    syncMgr.setBatchSenderForTests(async (batch) => {
      if (batch.some((e) => e.eventId === bad.eventId)) {
        throw new ApiClientError(400, { code: 'VALIDATION_ERROR', message: 'Bad event payload' });
      }
      return { accepted: batch.length, duplicates: 0, rejected: [] };
    });

    const res = await syncMgr.flushPendingEvents(accountId);
    expect(res.accepted).toBe(2);
    expect(res.quarantined).toBe(1);
    expect(await getPendingEventCount(accountId)).toBe(0);
    const dlq = await listDeadLetterItems(accountId);
    expect(dlq).toHaveLength(1);
    expect(dlq[0].itemId).toBe(bad.eventId);
    expect(dlq[0].event?.eventId).toBe(bad.eventId);

    // Account switch while a flush is in-flight must not bleed old account counts into new account
    await clearOutboxMemoryFallback();
    await syncMgr.recordEvent(makeEvent(10), 'edu-old');
    let releaseFlush!: () => void;
    let markStarted!: () => void;
    const senderStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    syncMgr.setBatchSenderForTests(
      () =>
        new Promise((resolve) => {
          markStarted();
          releaseFlush = () => resolve({ accepted: 1, duplicates: 0, rejected: [] });
        }),
    );
    const inflight = syncMgr.flushPendingEvents('edu-old');
    await senderStarted;
    await syncMgr.handleAccountSwitch('edu-new');
    releaseFlush();
    await inflight;
    expect(syncMgr.getSnapshot().pendingEventCount).toBe(0);
    expect(syncMgr.getSnapshot().status).toBe('idle');
  });

  it('preserves deferred card attempt history across requeue and checkpoint resume, and keeps local caches coherent', async () => {
    // 1. Requeue preserves prior wrong attempt & disabled option when returning to card-a
    let state = createLearningSessionState({
      activity: TEST_ACTIVITY,
      difficulty: 'EASY',
      studentId: KINDER_STUDENT.id,
    });
    state = submitAnswer(state, 'opt-car'); // 1 wrong try on card-a
    expect(state.currentRetryCount).toBe(1);
    expect(state.disabledOptionIds).toEqual(['opt-car']);

    state = requeueCurrentCardToEnd(state); // card-b is now active, card-a moved to end
    expect(state.questions.map((q) => q.id)).toEqual(['card-b', 'card-a']);
    expect(state.currentRetryCount).toBe(0);
    expect(state.disabledOptionIds).toEqual([]);

    // Answer card-b correctly and advance back to card-a
    state = submitAnswer(state, 'opt-ball');
    state = advanceQuestion(state);
    expect(state.questions[state.currentQuestionIndex].id).toBe('card-a');
    expect(state.currentRetryCount).toBe(1);
    expect(state.disabledOptionIds).toEqual(['opt-car']);

    // 2. Resume from checkpoint preserves reordered deck and per-card history
    const resumed = resumeLearningSessionState(
      { activity: TEST_ACTIVITY, difficulty: 'EASY', studentId: KINDER_STUDENT.id },
      {
        studentId: KINDER_STUDENT.id,
        activityId: TEST_ACTIVITY.id,
        difficulty: 'EASY',
        currentQuestionIndex: 1,
        currentRetryCount: state.currentRetryCount,
        disabledOptionIds: state.disabledOptionIds,
        hintUsedForCurrentCard: state.hintUsedForCurrentCard,
        questionOrderIds: state.questions.map((q) => q.id),
        requeueCounts: state.requeueCounts,
        cardHistoryByQuestionId: state.cardHistoryByQuestionId,
        responses: state.responses,
        startedAt: state.startedAt,
        pausedAt: new Date().toISOString(),
      },
    );
    expect(resumed.questions.map((q) => q.id)).toEqual(['card-b', 'card-a']);
    expect(resumed.currentRetryCount).toBe(1);
    expect(resumed.disabledOptionIds).toEqual(['opt-car']);

    // 3. Local cache coherence: preference updates sync cached profile & activity refresh purges removed activities
    await cacheStudentProfiles('edu-cache', [KINDER_STUDENT]);
    await cacheStudentPreference('edu-cache', KINDER_STUDENT.id, {
      ...KINDER_STUDENT.preferences,
      audioEnabled: false,
    });
    const profiles = await getCachedStudentProfiles('edu-cache');
    expect(profiles[0].preferences.audioEnabled).toBe(false);

    await cacheActivities([TEST_ACTIVITY]);
    expect(await getCachedActivities()).toHaveLength(1);
    await cacheActivities([]);
    expect(await getCachedActivities()).toHaveLength(0);
  });
});
