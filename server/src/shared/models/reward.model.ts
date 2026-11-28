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

export interface RewardSummary {
  studentId: string;
  totalStars: number;
  totalPoints: number;
  badges: string[];
  hasProvisionalRewards: boolean;
}
