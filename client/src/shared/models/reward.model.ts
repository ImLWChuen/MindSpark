export type RewardType = 'STAR' | 'POINT' | 'BADGE';
export type RewardStatus = 'PROVISIONAL' | 'CONFIRMED';

export interface Reward {
  id: string;
  studentId: string;
  attemptId: string;
  rewardType: RewardType;
  amount: number;
  badgeCode?: string;
  status: RewardStatus;
  validatedAt?: string;
  createdAt: string;
}

export type RewardTransaction = Reward;

export interface ActiveRewardTargetProgress {
  goalId: string;
  catalogItemId: string;
  code: string;
  name: string;
  iconKey: string;
  starsRequired: number;
  currentStars: number;
  progressPct: number;
  achieved: boolean;
}

export interface RewardSummary {
  studentId: string;
  totalStars: number;
  totalPoints: number;
  badges: string[];
  hasProvisionalRewards: boolean;
  cumulativePracticeDays?: number;
  activeTarget?: ActiveRewardTargetProgress | null;
}
