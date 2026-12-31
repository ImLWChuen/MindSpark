import type { DevelopmentalTier, SensoryConfig } from './sensory.model.js';
import type { MasteryStatus } from './telemetry.model.js';

export type ClassroomCommandType = 'GLOBAL_PAUSE' | 'RESUME' | 'SEND_HINT' | 'UNLOCK_MODULE';

export type ClassroomTargetScope = 'STUDENT' | 'CLASSROOM' | 'ALL_ASSIGNED';

export interface ClassroomCommandRecord {
  id: string;
  issuerId: string;
  issuerName?: string;
  commandType: ClassroomCommandType;
  targetScope: ClassroomTargetScope;
  targetStudentId?: string;
  classroomGroup?: string;
  payload: Record<string, unknown>;
  issuedAt: string;
  expiresAt: string;
  acknowledgedByStudentIds?: string[];
}

export interface ClassroomCommandAckRecord {
  id: string;
  commandId: string;
  studentId: string;
  deviceId: string;
  acknowledgedAt: string;
  latencyMs?: number;
}

export type LiveLearnerStatus =
  'ACTIVE' | 'IDLE' | 'NEEDS_PROMPT' | 'IN_CALM_CORNER' | 'LESSON_COMPLETE';

export interface LiveLearnerMonitorItem {
  studentId: string;
  displayName: string;
  avatarColor: string;
  avatarEmoji?: string;
  developmentalTier: DevelopmentalTier;
  classroomGroup?: string;
  status: LiveLearnerStatus;
  statusReason: string;
  connectivity: 'ONLINE' | 'STALE' | 'OFFLINE';
  sessionId?: string;
  currentActivityId?: string;
  currentActivityTitle?: string;
  currentCardId?: string;
  currentCardIndex?: number;
  currentCardRetries: number;
  idleSeconds: number;
  inCalmCorner: boolean;
  calmCornerDurationSeconds: number;
  pausedByTeacher: boolean;
  lastEventAt?: string;
  activeSensoryConfig: SensoryConfig;
}

export interface CurriculumFramework {
  id: string;
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export interface CurriculumStandard {
  id: string;
  frameworkId: string;
  code: string;
  domain: string;
  skill: string;
  description: string;
  recommendedTier?: DevelopmentalTier;
  isActive: boolean;
}

export interface IepGoal {
  id: string;
  studentId: string;
  standardId?: string;
  title: string;
  description: string;
  targetMasteryPct: number;
  targetDate?: string;
  status: 'ACTIVE' | 'ACHIEVED' | 'PAUSED' | 'ARCHIVED';
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityCurriculumMapRecord {
  id: string;
  activityId: string;
  standardId: string;
  standardCode?: string;
  domain?: string;
  skill?: string;
  iepGoalId?: string;
}

export type LessonAssetType = 'PHOTO' | 'VOICEOVER' | 'AAC_SYMBOL';

export interface LessonAssetRecord {
  id: string;
  activityId?: string;
  studentId?: string;
  assetType: LessonAssetType;
  title: string;
  altText: string;
  aacSymbolCode?: string;
  language: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedById: string;
  createdAt: string;
  signedUrl?: string;
  signedUrlExpiresAt?: string;
}

export interface VisualScheduleItemRecord {
  id: string;
  scheduleId: string;
  activityId: string;
  activityTitle?: string;
  activityType?: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  sortOrder: number;
  status: 'UPCOMING' | 'CURRENT' | 'COMPLETED';
  completedAt?: string;
}

export interface VisualScheduleRecord {
  id: string;
  title: string;
  studentId?: string;
  classroomGroup?: string;
  scheduledDate: string; // YYYY-MM-DD in Asia/Kuala_Lumpur
  createdById: string;
  isActive: boolean;
  items: VisualScheduleItemRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface RewardCatalogItemRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  iconKey: string;
  starsRequired: number;
  tierScope?: DevelopmentalTier;
  isActive: boolean;
}

export interface StudentRewardGoalRecord {
  id: string;
  studentId: string;
  catalogItemId: string;
  catalogItem?: RewardCatalogItemRecord;
  isActive: boolean;
  selectedAt: string;
  achievedAt?: string;
}

export interface HomePracticeActivityRecord {
  id: string;
  code: string;
  title: string;
  description: string;
  domain: string;
  tierScope?: DevelopmentalTier;
  estimatedMinutes: number;
  isActive: boolean;
}

export interface SchoolSettingRecord {
  id: string;
  schoolName: string;
  programmeName: string;
  defaultTimezone: string;
  masteredMinPct: number;
  developingMinPct: number;
  masteredMinSessions: number;
  bottleneckThresholdPct: number;
  groupAMinIndependentPct: number;
  groupBMinIndependentPct: number;
  updatedAt: string;
}

export interface SkillMasteryCell {
  standardId: string;
  domain: string;
  skill: string;
  sessionsAttempted: number;
  rawAccuracyPct: number | null;
  independentRatePct: number | null;
  status: MasteryStatus;
  trend: 'UP' | 'FLAT' | 'DOWN';
}
