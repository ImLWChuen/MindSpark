import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Activity, type Student } from '@shared/models/index.js';
import {
  clearAllPausedSessionCheckpoints,
  clearOfflineAttemptQueue,
  evaluateAnswer,
  getOfflineAttemptQueue,
  getPausedSessionCheckpoint,
  learningEngineService,
  LOCAL_FEEDBACK_LATENCY_BUDGET_MS,
} from '@service/learning_engine/index.js';
import { LearningPlayer } from '@ui/learning_player/index.js';

const MOCK_STUDENT: Student = {
  id: 'stu-1',
  displayName: 'Aiman',
  ageGroup: '7-9',
  avatarColor: '#2563EB',
  isActive: true,
  preferences: { ...DEFAULT_PREFERENCES, audioEnabled: true },
  assignedEducators: ['edu-1'],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const MOCK_LITERACY_ACTIVITY: Activity = {
  id: 'act-lit-1',
  code: 'LIT-01',
  title: 'Letter & Picture Match',
  description: 'Match pictures to starting letters.',
  type: 'LITERACY',
  supportedDifficulties: ['EASY'],
  estimatedMinutes: 5,
  isActive: true,
  questionsByDifficulty: {
    EASY: [
      {
        id: 'q-1',
        promptText: 'Which picture starts with A?',
        promptVisual: 'A',
        options: [
          { id: 'opt-apple', label: 'Apple', visualSymbol: '🍎' },
          { id: 'opt-ball', label: 'Ball', visualSymbol: '⚽' },
        ],
        correctOptionId: 'opt-apple',
        hintText: 'A is for Apple.',
        maxRetries: 2,
      },
      {
        id: 'q-2',
        promptText: 'Which picture starts with B?',
        promptVisual: 'B',
        options: [
          { id: 'opt-cat', label: 'Cat', visualSymbol: '🐱' },
          { id: 'opt-ball2', label: 'Ball', visualSymbol: '⚽' },
        ],
        correctOptionId: 'opt-ball2',
        hintText: 'B is for Ball.',
        maxRetries: 1,
      },
    ],
    MEDIUM: [],
    HARD: [],
  },
};

describe('Module 3 — Client Learning Engine & LearningPlayer', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearOfflineAttemptQueue();
    clearAllPausedSessionCheckpoints();
  });

  it('evaluates answers locally within the <100 ms budget across all 3 feedback outcomes', () => {
    const question = MOCK_LITERACY_ACTIVITY.questionsByDifficulty.EASY[0];

    const correct = evaluateAnswer(question, 'opt-apple', 0);
    expect(correct.outcome).toBe('POSITIVE');
    expect(correct.shouldAdvance).toBe(true);
    expect(correct.evaluationLatencyMs).toBeLessThan(LOCAL_FEEDBACK_LATENCY_BUDGET_MS);
    expect(correct.withinLatencyBudget).toBe(true);

    const retry = evaluateAnswer(question, 'opt-ball', 0);
    expect(retry.outcome).toBe('CORRECTIVE_RETRY');
    expect(retry.shouldAdvance).toBe(false);
    expect(retry.feedbackMessage).toContain('A is for Apple.');
    expect(retry.nextRetryCount).toBe(1);

    const supportive = evaluateAnswer(question, 'opt-ball', question.maxRetries);
    expect(supportive.outcome).toBe('SUPPORTIVE_ADVANCE');
    expect(supportive.shouldAdvance).toBe(true);
    expect(supportive.feedbackMessage).toContain('Apple');
  });

  it('guides learner through retry -> positive feedback -> completion and emits onComplete', async () => {
    vi.spyOn(learningEngineService, 'startSession').mockResolvedValue({
      id: 'sess-1',
      studentId: MOCK_STUDENT.id,
      educatorId: 'edu-1',
      deviceId: 'test-device',
      startedAt: new Date().toISOString(),
    });
    vi.spyOn(learningEngineService, 'endSession').mockResolvedValue({
      id: 'sess-1',
      studentId: MOCK_STUDENT.id,
      educatorId: 'edu-1',
      deviceId: 'test-device',
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
    });
    const submitSpy = vi.spyOn(learningEngineService, 'submitAttempt').mockResolvedValue({
      queuedOffline: false,
      attempt: {
        id: 'att-1',
        clientId: 'client-1',
        studentId: MOCK_STUDENT.id,
        activityId: MOCK_LITERACY_ACTIVITY.id,
        difficulty: 'EASY',
        status: 'COMPLETED',
        totalQuestions: 2,
        correctCount: 2,
        accuracy: 100,
        retries: 1,
        responses: [],
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        syncState: 'SYNCED',
      },
    });

    const onComplete = vi.fn();
    const onExit = vi.fn();

    render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        assignmentId="asgn-1"
        defaultShowLatencyBadge={true}
        onComplete={onComplete}
        onExit={onExit}
      />,
    );

    // Question 1: wrong answer disables clicked wrong choice, shows hint, and hides tries-left countdown
    const wrongBallBtn = screen.getByRole('button', { name: /ball/i }) as HTMLButtonElement;
    fireEvent.click(wrongBallBtn);
    expect(wrongBallBtn.disabled).toBe(true);
    expect(screen.getByText(/A is for Apple\./i)).toBeTruthy();
    expect(screen.queryByText(/tr(?:y|ies) left on this question/i)).toBeNull();
    expect(screen.getByTestId('latency-badge').textContent).toContain('Local feedback:');

    // Retry Question 1 with correct answer
    fireEvent.click(screen.getByRole('button', { name: /apple/i }));
    expect(screen.getByText(/great job/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /next question/i }));

    // Question 2: correct answer -> Finish Activity opens completion review and waits for teacher input
    fireEvent.click(screen.getByRole('button', { name: /ball/i }));
    fireEvent.click(screen.getByRole('button', { name: /finish activity/i }));

    expect(screen.getByTestId('completion-summary-card')).toBeTruthy();
    expect(screen.queryByText(/saving session results/i)).toBeNull();
    expect(submitSpy).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /finalize & continue/i }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });

    const submittedPayload = submitSpy.mock.calls[0][0];
    expect(submittedPayload.status).toBe('COMPLETED');
    expect(submittedPayload.responses).toHaveLength(2);
    expect(submittedPayload.responses[0].retryCount).toBe(1);

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          queuedOffline: false,
          summary: expect.objectContaining({
            totalQuestions: 2,
            correctCount: 2,
            accuracy: 100,
            retries: 1,
            status: 'COMPLETED',
          }),
        }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /back to dashboard/i }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('hides audio replay button when student audioEnabled is false and toggles dynamically', () => {
    vi.spyOn(learningEngineService, 'startSession').mockRejectedValue(new Error('offline'));

    const mutedStudent: Student = {
      ...MOCK_STUDENT,
      preferences: { ...MOCK_STUDENT.preferences, audioEnabled: false },
    };

    render(
      <LearningPlayer
        student={mutedStudent}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        onExit={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /replay question audio/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /audio: off/i }));
    expect(screen.getByRole('button', { name: /replay question audio/i })).toBeTruthy();
  });

  it('saves partial progress as INCOMPLETE on early exit without losing answered responses', async () => {
    vi.spyOn(learningEngineService, 'startSession').mockRejectedValue(new Error('offline'));
    const submitSpy = vi.spyOn(learningEngineService, 'submitAttempt').mockResolvedValue({
      queuedOffline: false,
    });

    render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        onExit={vi.fn()}
      />,
    );

    // Answer Question 1 and advance to Question 2
    fireEvent.click(screen.getByRole('button', { name: /apple/i }));
    fireEvent.click(screen.getByRole('button', { name: /next question/i }));

    // Two-tap early exit
    fireEvent.click(screen.getByRole('button', { name: /pause & exit/i }));
    fireEvent.click(screen.getByRole('button', { name: /save & exit/i }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });

    const submitted = submitSpy.mock.calls[0][0];
    expect(submitted.status).toBe('INCOMPLETE');
    expect(submitted.responses).toHaveLength(1);
    expect(screen.getByText(/progress saved for aiman/i)).toBeTruthy();
  });

  it('queues attempts locally when offline instead of crashing', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    const res = await learningEngineService.submitAttempt({
      clientId: 'offline-client-1',
      studentId: MOCK_STUDENT.id,
      activityId: MOCK_LITERACY_ACTIVITY.id,
      difficulty: 'EASY',
      status: 'COMPLETED',
      responses: [],
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    });

    expect(res.queuedOffline).toBe(true);
    const queued = getOfflineAttemptQueue();
    expect(queued).toHaveLength(1);
    expect(queued[0].clientId).toBe('offline-client-1');
  });

  it('falls back to in-memory queue when localStorage.setItem throws quota error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);

    const res = await learningEngineService.submitAttempt({
      clientId: 'quota-fallback-1',
      studentId: MOCK_STUDENT.id,
      activityId: MOCK_LITERACY_ACTIVITY.id,
      difficulty: 'EASY',
      status: 'INCOMPLETE',
      responses: [],
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    });

    expect(res.queuedOffline).toBe(true);
    expect(getOfflineAttemptQueue().some((item) => item.clientId === 'quota-fallback-1')).toBe(
      true,
    );
  });

  it('shows retry state on non-transient submission failure and handles empty question banks', async () => {
    const emptyActivity = {
      ...MOCK_LITERACY_ACTIVITY,
      questionsByDifficulty: {
        ...MOCK_LITERACY_ACTIVITY.questionsByDifficulty,
        HARD: [],
      },
    };
    const startSpy = vi.spyOn(learningEngineService, 'startSession');

    const { unmount } = render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={emptyActivity}
        difficulty="HARD"
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByText(/no questions available/i)).toBeTruthy();
    expect(startSpy).not.toHaveBeenCalled();
    unmount();

    startSpy.mockRejectedValue(new Error('offline'));
    const submitSpy = vi
      .spyOn(learningEngineService, 'submitAttempt')
      .mockRejectedValueOnce(new Error('Validation failed'))
      .mockResolvedValueOnce({ queuedOffline: false });

    render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        onExit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /apple/i }));
    fireEvent.click(screen.getByRole('button', { name: /next question/i }));
    fireEvent.click(screen.getByRole('button', { name: /ball/i }));
    fireEvent.click(screen.getByRole('button', { name: /finish activity/i }));
    fireEvent.click(screen.getByRole('button', { name: /finalize & continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/validation failed/i)).toBeTruthy();
    });
    expect(screen.queryByText(/queued for sync/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /retry saving/i }));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('button', { name: /back to dashboard/i })).toBeTruthy();
    });
  });

  it('asks educator to Continue from Question 2 or Restart when reopening after finishing Question 1', async () => {
    const startSpy = vi
      .spyOn(learningEngineService, 'startSession')
      .mockRejectedValue(new Error('offline'));
    const submitSpy = vi.spyOn(learningEngineService, 'submitAttempt').mockResolvedValue({
      queuedOffline: false,
    });

    // 1. Finish Q1 and leave without finishing Q2 (via Pause & Exit)
    const { unmount } = render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        assignmentId="asgn-continue-1"
        onExit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /apple/i }));
    fireEvent.click(screen.getByRole('button', { name: /pause & exit/i }));
    fireEvent.click(screen.getByRole('button', { name: /save & exit/i }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });
    const incompleteClientId = submitSpy.mock.calls[0][0].clientId;
    unmount();

    startSpy.mockClear();

    // 2. Click Start again -> Educator Decision card appears before session starts
    render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        assignmentId="asgn-continue-1"
        onExit={vi.fn()}
      />,
    );

    expect(screen.getByText(/paused session found for aiman/i)).toBeTruthy();
    expect(startSpy).not.toHaveBeenCalled();

    // Educator chooses Continue from Question 2
    fireEvent.click(screen.getByRole('button', { name: /continue from question 2/i }));
    expect(screen.getByText(/which picture starts with b\?/i)).toBeTruthy();
    expect(startSpy).toHaveBeenCalledTimes(1);

    // Finish Question 2 -> awaits teacher finalization before submitting COMPLETED attempt
    fireEvent.click(screen.getByRole('button', { name: /ball/i }));
    fireEvent.click(screen.getByRole('button', { name: /finish activity/i }));
    fireEvent.click(screen.getByRole('button', { name: /finalize & continue/i }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
    });

    const completedPayload = submitSpy.mock.calls[1][0];
    expect(completedPayload.status).toBe('COMPLETED');
    expect(completedPayload.clientId).not.toBe(incompleteClientId);
    expect(completedPayload.responses).toHaveLength(2);
    expect(completedPayload.responses.map((r) => r.questionId)).toEqual(['q-1', 'q-2']);

    expect(
      getPausedSessionCheckpoint({
        studentId: MOCK_STUDENT.id,
        activityId: MOCK_LITERACY_ACTIVITY.id,
        difficulty: 'EASY',
        assignmentId: 'asgn-continue-1',
      }),
    ).toBeNull();
  });

  it('auto-saves checkpoint after Q1 even if leaving abruptly, and supports Restart from Question 1', () => {
    vi.spyOn(learningEngineService, 'startSession').mockRejectedValue(new Error('offline'));

    // Answer Q1 then leave abruptly (unmount without clicking Pause & Exit)
    const { unmount } = render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        assignmentId="asgn-restart-1"
        onExit={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /apple/i }));
    unmount();

    // Reopen -> Educator chooses Restart from Question 1
    render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        assignmentId="asgn-restart-1"
        onExit={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /continue from question 2/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /restart from question 1/i }));
    expect(screen.getByText(/which picture starts with a\?/i)).toBeTruthy();
    expect(
      getPausedSessionCheckpoint({
        studentId: MOCK_STUDENT.id,
        activityId: MOCK_LITERACY_ACTIVITY.id,
        difficulty: 'EASY',
        assignmentId: 'asgn-restart-1',
      }),
    ).toBeNull();
  });

  it('recovers INCOMPLETE assignment progress from backend when local checkpoint is absent', async () => {
    vi.spyOn(learningEngineService, 'startSession').mockRejectedValue(new Error('offline'));
    vi.spyOn(learningEngineService, 'getLatestIncompleteCheckpoint').mockResolvedValue({
      studentId: MOCK_STUDENT.id,
      activityId: MOCK_LITERACY_ACTIVITY.id,
      difficulty: 'EASY',
      assignmentId: 'asgn-db-1',
      currentQuestionIndex: 1,
      currentRetryCount: 0,
      responses: [
        {
          questionId: 'q-1',
          selectedOptionId: 'opt-apple',
          isCorrect: true,
          retryCount: 0,
          responseTimeMs: 1200,
          answeredAt: new Date().toISOString(),
        },
      ],
      startedAt: new Date().toISOString(),
      pausedAt: new Date().toISOString(),
    });

    render(
      <LearningPlayer
        student={MOCK_STUDENT}
        activity={MOCK_LITERACY_ACTIVITY}
        difficulty="EASY"
        assignmentId="asgn-db-1"
        initialAssignmentStatus="INCOMPLETE"
        onExit={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /continue from question 2/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /continue from question 2/i }));
    expect(screen.getByText(/which picture starts with b\?/i)).toBeTruthy();
  });
});
