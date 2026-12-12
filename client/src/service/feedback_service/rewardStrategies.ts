export interface AttemptHistoryEntry {
  accuracy: number;
  retries: number;
  completed: boolean;
  timestamp: string;
}

export interface StrategyEvaluationContext {
  accuracy: number;
  retries: number;
  status: 'COMPLETED' | 'INCOMPLETE';
  history: AttemptHistoryEntry[];
}

export interface EffortBadge {
  icon: string;
  label: string;
}

export interface StrategyRewardOutcome {
  strategyName: string;
  tier:
    | 'FIRST_TRY_STAR'
    | 'PERSONAL_BREAKTHROUGH'
    | 'PERSISTENT_LEARNER'
    | 'STEADY_EFFORT'
    | 'GENTLE_PAUSE';
  starsEarned: number;
  bonusStarReason?: string;
  icon: string;
  title: string;
  message: string;
  spokenMessage: string;
  effortBadges: EffortBadge[];
}

export interface RewardEvaluationStrategy {
  readonly name: string;
  matches(ctx: StrategyEvaluationContext): boolean;
  evaluate(ctx: StrategyEvaluationContext): StrategyRewardOutcome;
}

export interface LearnerResilienceMetrics {
  completedSessions: number;
  averageAccuracy: number;
  firstTryFocusRate: number;
  persistenceRate: number;
  suggestCalmMode: boolean;
}

function computeHistoricalBaseline(history: AttemptHistoryEntry[]): number | null {
  const completed = history.filter((item) => item.completed);
  if (completed.length < 2) return null;
  const recent = completed.slice(-5);
  const sum = recent.reduce((acc, item) => acc + item.accuracy, 0);
  return Math.round(sum / recent.length);
}

class GentlePauseStrategy implements RewardEvaluationStrategy {
  readonly name = 'GentlePauseStrategy';

  matches(ctx: StrategyEvaluationContext): boolean {
    return ctx.status !== 'COMPLETED';
  }

  evaluate(): StrategyRewardOutcome {
    return {
      strategyName: this.name,
      tier: 'GENTLE_PAUSE',
      starsEarned: 0,
      icon: '🌱',
      title: 'Good Rest & Effort!',
      message: 'Taking a break is okay. Your progress is saved safely for next time.',
      spokenMessage:
        'Good effort! Taking a break is okay. We will continue whenever you are ready.',
      effortBadges: [{ icon: '💛', label: 'Safe Pause' }],
    };
  }
}

class FirstTryMasteryStrategy implements RewardEvaluationStrategy {
  readonly name = 'FirstTryMasteryStrategy';

  matches(ctx: StrategyEvaluationContext): boolean {
    return ctx.status === 'COMPLETED' && ctx.accuracy === 100 && ctx.retries === 0;
  }

  evaluate(): StrategyRewardOutcome {
    return {
      strategyName: this.name,
      tier: 'FIRST_TRY_STAR',
      starsEarned: 2,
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
}

class PersonalBreakthroughStrategy implements RewardEvaluationStrategy {
  readonly name = 'PersonalBreakthroughStrategy';

  matches(ctx: StrategyEvaluationContext): boolean {
    if (ctx.status !== 'COMPLETED') return false;
    const baseline = computeHistoricalBaseline(ctx.history);
    return baseline !== null && ctx.accuracy - baseline >= 15;
  }

  evaluate(ctx: StrategyEvaluationContext): StrategyRewardOutcome {
    const baseline = computeHistoricalBaseline(ctx.history) ?? 0;
    const gain = Math.max(15, ctx.accuracy - baseline);
    const starsEarned = ctx.accuracy >= 100 ? 3 : 2;
    return {
      strategyName: this.name,
      tier: 'PERSONAL_BREAKTHROUGH',
      starsEarned,
      bonusStarReason: `+1 Growth Star (+${gain}% above personal average)`,
      icon: '🚀',
      title: 'Personal Breakthrough!',
      message: `You scored ${ctx.accuracy}% — that is ${gain}% higher than your usual average!`,
      spokenMessage: `Personal breakthrough! You beat your personal average by ${gain} percent!`,
      effortBadges: [
        { icon: '🚀', label: `+${gain}% Personal Best` },
        { icon: '⭐', label: 'Growth Star Bonus' },
      ],
    };
  }
}

class ResiliencePersistenceStrategy implements RewardEvaluationStrategy {
  readonly name = 'ResiliencePersistenceStrategy';

  matches(ctx: StrategyEvaluationContext): boolean {
    return ctx.status === 'COMPLETED' && ctx.retries > 0 && ctx.accuracy >= 70;
  }

  evaluate(ctx: StrategyEvaluationContext): StrategyRewardOutcome {
    return {
      strategyName: this.name,
      tier: 'PERSISTENT_LEARNER',
      starsEarned: 1,
      icon: '💪',
      title: 'Great Persistence!',
      message: 'You kept trying calmly until you found the right answers!',
      spokenMessage: 'Great persistence! You kept trying until you got it!',
      effortBadges: [
        { icon: '🎯', label: `${ctx.accuracy}% Accuracy` },
        { icon: '🔄', label: `${ctx.retries} Brave ${ctx.retries === 1 ? 'Try' : 'Tries'}` },
      ],
    };
  }
}

class SteadyEffortStrategy implements RewardEvaluationStrategy {
  readonly name = 'SteadyEffortStrategy';

  matches(): boolean {
    return true;
  }

  evaluate(ctx: StrategyEvaluationContext): StrategyRewardOutcome {
    return {
      strategyName: this.name,
      tier: 'STEADY_EFFORT',
      starsEarned: ctx.accuracy >= 100 ? 2 : 1,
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
}

const ORDERED_STRATEGIES: RewardEvaluationStrategy[] = [
  new GentlePauseStrategy(),
  new FirstTryMasteryStrategy(),
  new PersonalBreakthroughStrategy(),
  new ResiliencePersistenceStrategy(),
  new SteadyEffortStrategy(),
];

export function evaluateAdaptiveReward(ctx: StrategyEvaluationContext): StrategyRewardOutcome {
  const normalized: StrategyEvaluationContext = {
    ...ctx,
    accuracy: Math.max(0, Math.min(100, Math.round(ctx.accuracy))),
    retries: Math.max(0, ctx.retries),
  };
  const strategy =
    ORDERED_STRATEGIES.find((s) => s.matches(normalized)) ?? new SteadyEffortStrategy();
  return strategy.evaluate(normalized);
}

export function calculateResilienceMetrics(
  history: AttemptHistoryEntry[],
): LearnerResilienceMetrics {
  if (history.length === 0) {
    return {
      completedSessions: 0,
      averageAccuracy: 0,
      firstTryFocusRate: 0,
      persistenceRate: 0,
      suggestCalmMode: false,
    };
  }

  const completed = history.filter((h) => h.completed);
  const completedSessions = completed.length;

  const averageAccuracy =
    completedSessions > 0
      ? Math.round(completed.reduce((sum, h) => sum + h.accuracy, 0) / completedSessions)
      : 0;

  const firstTryWins = completed.filter((h) => h.retries === 0 && h.accuracy >= 80).length;
  const firstTryFocusRate =
    completedSessions > 0 ? Math.round((firstTryWins / completedSessions) * 100) : 0;

  const retriedAttempts = history.filter((h) => h.retries > 0);
  const persistedCompletions = retriedAttempts.filter((h) => h.completed).length;
  const persistenceRate =
    retriedAttempts.length > 0
      ? Math.round((persistedCompletions / retriedAttempts.length) * 100)
      : 100;

  // Suggest Calm Mode if recent 3 attempts have >=2 incomplete exits or very high retry friction
  const recentThree = history.slice(-3);
  const recentIncomplete = recentThree.filter((h) => !h.completed).length;
  const highRetryFriction = recentThree.length >= 2 && recentThree.every((h) => h.retries >= 3);

  return {
    completedSessions,
    averageAccuracy,
    firstTryFocusRate,
    persistenceRate,
    suggestCalmMode: recentIncomplete >= 2 || highRetryFriction,
  };
}
