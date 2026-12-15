import type {
  Activity,
  ActivityQuestion,
  AttemptStatus,
  DifficultyLevel,
  Response,
  SubmitAttemptInput,
} from '@shared/models/index.js';
import { evaluateAnswer, type AnswerEvaluation } from './evaluator.js';
import type { PausedSessionCheckpoint } from './pausedSessions.js';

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
  status: AttemptStatus;
  responses: Response[];
  lastEvaluation: AnswerEvaluation | null;
  awaitingAdvance: boolean;
  startedAt: string;
  completedAt?: string;
  questionStartedAtMs: number;
  lastLatencyMs: number | null;
}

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
  const questions = params.activity.questionsByDifficulty[params.difficulty] ?? [];
  if (questions.length === 0) {
    return createLearningSessionState(params);
  }

  const validQuestionIds = new Set(questions.map((q) => q.id));
  const validResponses = checkpoint.responses.filter((r) => validQuestionIds.has(r.questionId));

  if (
    checkpoint.currentQuestionIndex < 0 ||
    checkpoint.currentQuestionIndex >= questions.length
  ) {
    return createLearningSessionState(params);
  }

  return {
    clientId: params.clientId ?? generateClientId(),
    sessionId: params.sessionId,
    assignmentId: params.assignmentId,
    studentId: params.studentId,
    activityId: params.activity.id,
    difficulty: params.difficulty,
    questions,
    currentQuestionIndex: checkpoint.currentQuestionIndex,
    currentRetryCount: Math.max(0, checkpoint.currentRetryCount),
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

  const evaluation = evaluateAnswer(question, selectedOptionId, state.currentRetryCount);

  if (!evaluation.shouldAdvance) {
    return {
      ...state,
      currentRetryCount: evaluation.nextRetryCount,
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
    answeredAt: new Date().toISOString(),
  };

  return {
    ...state,
    responses: [...state.responses, response],
    lastEvaluation: evaluation,
    awaitingAdvance: true,
    lastLatencyMs: evaluation.evaluationLatencyMs,
  };
}

export function advanceQuestion(state: LearningSessionState): LearningSessionState {
  if (state.status !== 'IN_PROGRESS' || !state.awaitingAdvance) {
    return state;
  }

  const nextIndex = state.currentQuestionIndex + 1;
  if (nextIndex >= state.questions.length) {
    return {
      ...state,
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
      awaitingAdvance: false,
    };
  }

  return {
    ...state,
    currentQuestionIndex: nextIndex,
    currentRetryCount: 0,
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
