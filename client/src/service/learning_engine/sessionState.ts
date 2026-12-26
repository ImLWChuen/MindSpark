import type {
  Activity,
  ActivityQuestion,
  AttemptStatus,
  DifficultyLevel,
  Response,
  SubmitAttemptInput,
} from '@shared/models/index.js';
import { evaluateAnswer, type AnswerEvaluation } from './evaluator.js';
import type { CardAttemptHistory, PausedSessionCheckpoint } from './pausedSessions.js';

export interface StartLearningSessionParams {
  activity: Activity;
  difficulty: DifficultyLevel;
  studentId: string;
  sessionId?: string;
  assignmentId?: string;
  clientId?: string;
}

export interface LearningSessionState {
  clientId: string;
  sessionId?: string;
  assignmentId?: string;
  studentId: string;
  activityId: string;
  difficulty: DifficultyLevel;
  questions: ActivityQuestion[];
  currentQuestionIndex: number;
  currentRetryCount: number;
  /** Non-punitive: wrong options disabled for the current card (0.4 opacity + neutral symbol). */
  disabledOptionIds: string[];
  /** True if a hint was surfaced (either after 2 wrong attempts or educator-sent live hint). */
  hintUsedForCurrentCard: boolean;
  /** Safe loop guard count of how many times each questionId has been re-queued to end of deck. */
  requeueCounts: Record<string, number>;
  /** Preserves per-card retry/disabled/hint history when a card is deferred and revisited later. */
  cardHistoryByQuestionId: Record<string, CardAttemptHistory>;
  /** Set when a card hits the safe re-queue guard and needs supportive educator handling. */
  needsEducatorIntervention: boolean;
  status: AttemptStatus;
  responses: Response[];
  lastEvaluation: AnswerEvaluation | null;
  awaitingAdvance: boolean;
  startedAt: string;
  completedAt?: string;
  questionStartedAtMs: number;
  lastLatencyMs: number | null;
}

export const MAX_REQUEUES_PER_CARD = 2;

export interface AttemptSummary {
  totalQuestions: number;
  answeredQuestions: number;
  correctCount: number;
  accuracy: number;
  retries: number;
  status: AttemptStatus;
}

function generateClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `attempt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createLearningSessionState(
  params: StartLearningSessionParams,
): LearningSessionState {
  const questions = params.activity.questionsByDifficulty[params.difficulty] ?? [];
  const nowIso = new Date().toISOString();
  const isEmpty = questions.length === 0;

  return {
    clientId: params.clientId ?? generateClientId(),
    sessionId: params.sessionId,
    assignmentId: params.assignmentId,
    studentId: params.studentId,
    activityId: params.activity.id,
    difficulty: params.difficulty,
    questions,
    currentQuestionIndex: 0,
    currentRetryCount: 0,
    disabledOptionIds: [],
    hintUsedForCurrentCard: false,
    requeueCounts: {},
    cardHistoryByQuestionId: {},
    needsEducatorIntervention: false,
    status: isEmpty ? 'COMPLETED' : 'IN_PROGRESS',
    responses: [],
    lastEvaluation: null,
    awaitingAdvance: false,
    startedAt: nowIso,
    completedAt: isEmpty ? nowIso : undefined,
    questionStartedAtMs: performance.now(),
    lastLatencyMs: null,
  };
}

export function resumeLearningSessionState(
  params: StartLearningSessionParams,
  checkpoint: PausedSessionCheckpoint,
): LearningSessionState {
  const baseQuestions = params.activity.questionsByDifficulty[params.difficulty] ?? [];
  if (baseQuestions.length === 0) {
    return createLearningSessionState(params);
  }

  const questionById = new Map(baseQuestions.map((q) => [q.id, q]));
  const validResponses: Response[] = [];
  const seenResponseIds = new Set<string>();
  for (const r of checkpoint.responses) {
    if (questionById.has(r.questionId) && !seenResponseIds.has(r.questionId)) {
      seenResponseIds.add(r.questionId);
      validResponses.push(r);
    }
  }

  // Restore exact deck order when saved, or place answered cards ahead of unanswered cards for remote checkpoints
  let orderedQuestions: ActivityQuestion[] = baseQuestions;
  let resumeIndex = checkpoint.currentQuestionIndex;
  if (
    Array.isArray(checkpoint.questionOrderIds) &&
    checkpoint.questionOrderIds.length === baseQuestions.length &&
    new Set(checkpoint.questionOrderIds).size === baseQuestions.length &&
    checkpoint.questionOrderIds.every((id) => questionById.has(id))
  ) {
    orderedQuestions = checkpoint.questionOrderIds.map((id) => questionById.get(id)!);
  } else if (validResponses.length > 0) {
    const answeredQuestions = validResponses
      .map((r) => questionById.get(r.questionId))
      .filter((q): q is ActivityQuestion => Boolean(q));
    const unansweredQuestions = baseQuestions.filter((q) => !seenResponseIds.has(q.id));
    orderedQuestions = [...answeredQuestions, ...unansweredQuestions];
    resumeIndex = answeredQuestions.length;
  }

  if (resumeIndex < 0 || resumeIndex >= orderedQuestions.length) {
    return createLearningSessionState(params);
  }

  const activeQuestion = orderedQuestions[resumeIndex];
  const validOptionIds = new Set(activeQuestion.options.map((o) => o.id));
  const restoredDisabled = (checkpoint.disabledOptionIds ?? []).filter((id) =>
    validOptionIds.has(id),
  );
  const restoredHistory: Record<string, CardAttemptHistory> = {};
  if (checkpoint.cardHistoryByQuestionId) {
    for (const [qId, hist] of Object.entries(checkpoint.cardHistoryByQuestionId)) {
      const q = questionById.get(qId);
      if (!q) continue;
      const optSet = new Set(q.options.map((o) => o.id));
      restoredHistory[qId] = {
        retryCount: Math.max(0, hist.retryCount),
        disabledOptionIds: (hist.disabledOptionIds ?? []).filter((id) => optSet.has(id)),
        hintUsed: Boolean(hist.hintUsed),
      };
    }
  }

  return {
    clientId: params.clientId ?? generateClientId(),
    sessionId: params.sessionId,
    assignmentId: params.assignmentId,
    studentId: params.studentId,
    activityId: params.activity.id,
    difficulty: params.difficulty,
    questions: orderedQuestions,
    currentQuestionIndex: resumeIndex,
    currentRetryCount: Math.max(0, checkpoint.currentRetryCount),
    disabledOptionIds: restoredDisabled,
    hintUsedForCurrentCard: Boolean(checkpoint.hintUsedForCurrentCard),
    requeueCounts: { ...(checkpoint.requeueCounts ?? {}) },
    cardHistoryByQuestionId: restoredHistory,
    needsEducatorIntervention: false,
    status: 'IN_PROGRESS',
    responses: validResponses,
    lastEvaluation: null,
    awaitingAdvance: false,
    startedAt: checkpoint.startedAt || new Date().toISOString(),
    completedAt: undefined,
    questionStartedAtMs: performance.now(),
    lastLatencyMs: null,
  };
}

export function getCurrentQuestion(state: LearningSessionState): ActivityQuestion | null {
  if (state.status !== 'IN_PROGRESS') {
    return null;
  }
  return state.questions[state.currentQuestionIndex] ?? null;
}

export function submitAnswer(
  state: LearningSessionState,
  selectedOptionId: string,
): LearningSessionState {
  if (state.status !== 'IN_PROGRESS' || state.awaitingAdvance) {
    return state;
  }

  const question = getCurrentQuestion(state);
  if (!question) {
    return state;
  }

  // Ignore clicks on already-disabled wrong choices for the current card
  if (state.disabledOptionIds.includes(selectedOptionId)) {
    return state;
  }

  const evaluation = evaluateAnswer(
    question,
    selectedOptionId,
    state.currentRetryCount,
    state.hintUsedForCurrentCard,
  );
  const nextHintUsed = state.hintUsedForCurrentCard || evaluation.showScaffoldedHint;

  if (!evaluation.shouldAdvance) {
    return {
      ...state,
      currentRetryCount: evaluation.nextRetryCount,
      disabledOptionIds: [...state.disabledOptionIds, selectedOptionId],
      hintUsedForCurrentCard: nextHintUsed,
      lastEvaluation: evaluation,
      lastLatencyMs: evaluation.evaluationLatencyMs,
    };
  }

  const response: Response = {
    questionId: question.id,
    selectedOptionId,
    isCorrect: evaluation.isCorrect,
    retryCount: evaluation.retryCount,
    responseTimeMs: Math.max(0, Math.round(performance.now() - state.questionStartedAtMs)),
    assistanceType: evaluation.assistanceType,
    hintUsed: nextHintUsed,
    answeredAt: new Date().toISOString(),
  };

  // Replace prior response if this card was re-queued earlier so server receives unique questionIds
  const dedupedResponses = [
    ...state.responses.filter((r) => r.questionId !== question.id),
    response,
  ];

  return {
    ...state,
    disabledOptionIds: evaluation.isCorrect
      ? state.disabledOptionIds
      : [...state.disabledOptionIds, selectedOptionId],
    hintUsedForCurrentCard: nextHintUsed,
    responses: dedupedResponses,
    lastEvaluation: evaluation,
    awaitingAdvance: true,
    lastLatencyMs: evaluation.evaluationLatencyMs,
  };
}

/**
 * Non-punitive deck re-queue: moves the current unanswered card to the end of the active
 * micro-lesson deck so the learner can succeed on other cards first and revisit it calmly.
 * Enforces MAX_REQUEUES_PER_CARD to prevent infinite retry loops while preserving data.
 */
export function requeueCurrentCardToEnd(state: LearningSessionState): LearningSessionState {
  if (state.status !== 'IN_PROGRESS') return state;
  const current = getCurrentQuestion(state);
  if (!current) return state;

  const priorCount = state.requeueCounts[current.id] ?? 0;
  if (priorCount >= MAX_REQUEUES_PER_CARD) {
    return {
      ...state,
      needsEducatorIntervention: true,
    };
  }

  const remaining = [
    ...state.questions.slice(0, state.currentQuestionIndex),
    ...state.questions.slice(state.currentQuestionIndex + 1),
    current,
  ];

  // Preserve retry/disabled/hint history for the deferred card so revisiting it never resets attempts
  const nextHistory: Record<string, CardAttemptHistory> = {
    ...state.cardHistoryByQuestionId,
    [current.id]: {
      retryCount: state.currentRetryCount,
      disabledOptionIds: [...state.disabledOptionIds],
      hintUsed: state.hintUsedForCurrentCard,
    },
  };
  const nextCard = remaining[state.currentQuestionIndex];
  const nextCardHistory = nextCard ? nextHistory[nextCard.id] : undefined;

  return {
    ...state,
    questions: remaining,
    currentRetryCount: nextCardHistory?.retryCount ?? 0,
    disabledOptionIds: nextCardHistory ? [...nextCardHistory.disabledOptionIds] : [],
    hintUsedForCurrentCard: nextCardHistory?.hintUsed ?? false,
    requeueCounts: { ...state.requeueCounts, [current.id]: priorCount + 1 },
    cardHistoryByQuestionId: nextHistory,
    needsEducatorIntervention: false,
    lastEvaluation: null,
    awaitingAdvance: false,
    questionStartedAtMs: performance.now(),
  };
}

export function advanceQuestion(state: LearningSessionState): LearningSessionState {
  if (state.status !== 'IN_PROGRESS' || !state.awaitingAdvance) {
    return state;
  }

  const finishedCard = getCurrentQuestion(state);
  const nextHistory = { ...state.cardHistoryByQuestionId };
  if (finishedCard) {
    delete nextHistory[finishedCard.id];
  }

  const nextIndex = state.currentQuestionIndex + 1;
  if (nextIndex >= state.questions.length) {
    return {
      ...state,
      cardHistoryByQuestionId: nextHistory,
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
      awaitingAdvance: false,
    };
  }

  const nextCard = state.questions[nextIndex];
  const restored = nextCard ? nextHistory[nextCard.id] : undefined;

  return {
    ...state,
    currentQuestionIndex: nextIndex,
    currentRetryCount: restored?.retryCount ?? 0,
    disabledOptionIds: restored ? [...restored.disabledOptionIds] : [],
    hintUsedForCurrentCard: restored?.hintUsed ?? false,
    cardHistoryByQuestionId: nextHistory,
    needsEducatorIntervention: false,
    lastEvaluation: null,
    awaitingAdvance: false,
    questionStartedAtMs: performance.now(),
  };
}

export function exitSessionEarly(state: LearningSessionState): LearningSessionState {
  if (state.status !== 'IN_PROGRESS') {
    return state;
  }

  return {
    ...state,
    status: 'INCOMPLETE',
    completedAt: new Date().toISOString(),
    awaitingAdvance: false,
  };
}

export function computeAttemptSummary(state: LearningSessionState): AttemptSummary {
  const totalQuestions = state.questions.length;
  const answeredQuestions = state.responses.length;
  const correctCount = state.responses.filter((r) => r.isCorrect).length;
  const retries = state.responses.reduce((sum, r) => sum + r.retryCount, 0);
  const accuracy =
    totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(1)) : 0;

  return {
    totalQuestions,
    answeredQuestions,
    correctCount,
    accuracy,
    retries,
    status: state.status,
  };
}

export function buildSubmitAttemptInput(state: LearningSessionState): SubmitAttemptInput {
  return {
    clientId: state.clientId,
    sessionId: state.sessionId,
    assignmentId: state.assignmentId,
    studentId: state.studentId,
    activityId: state.activityId,
    difficulty: state.difficulty,
    status: state.status === 'COMPLETED' ? 'COMPLETED' : 'INCOMPLETE',
    responses: state.responses,
    startedAt: state.startedAt,
    completedAt: state.completedAt ?? new Date().toISOString(),
  };
}
