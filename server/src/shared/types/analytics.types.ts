import type { DevelopmentalTier, SensoryConfig } from '../models/sensory.model.js';
import type {
  InterventionGroupCode,
  InterventionThresholds,
  MasteryStatus,
} from '../models/telemetry.model.js';
import type { HomePracticeActivityRecord, SkillMasteryCell } from '../models/classroom.model.js';

export interface MasteryHeatmapRow {
  studentId: string;
  displayName: string;
  avatarColor: string;
  developmentalTier: DevelopmentalTier;
  cells: SkillMasteryCell[];
}

export interface CurriculumPacingSummary {
  plannedModules: number;
  completedModules: number;
  completionRatePct: number;
  onTrack: boolean;
}

export interface ModulePerformanceItem {
  activityId: string;
  activityCode: string;
  activityTitle: string;
  domain: string;
  attemptsCount: number;
  completedCount: number;
  averageAccuracyPct: number;
  independentRatePct: number;
  completionPct: number;
  hintOrRetryLearnerPct: number;
}

export interface LearningBottleneckItem {
  rank: number;
  activityId: string;
  activityTitle: string;
  cardId: string;
  domain: string;
  affectedLearnersCount: number;
  totalLearnersAttempted: number;
  affectedClassPct: number;
  avgRetries: number;
  hintUsageCount: number;
}

export interface AnalyticsThresholdsSummary {
  masteredMinPct: number;
  developingMinPct: number;
  masteredMinSessions: number;
  bottleneckThresholdPct: number;
}

export interface CurriculumAnalyticsResponse {
  periodStart: string;
  periodEnd: string;
  timeZone: string;
  generatedAt: string;
  thresholds: AnalyticsThresholdsSummary;
  columns: Array<{ standardId: string; code: string; domain: string; skill: string }>;
  heatmap: MasteryHeatmapRow[];
  pacing: CurriculumPacingSummary;
  modules: ModulePerformanceItem[];
  topBottlenecks: LearningBottleneckItem[];
}

export interface TimeOfDayBucket {
  slot: 'MORNING' | 'MIDDAY' | 'AFTERNOON';
  label: string;
  totalResponses: number;
  independentCorrect: number;
  independentRatePct: number | null;
  rapidTapCount: number;
  calmCornerCount: number;
}

export interface SensoryContextSummaryItem {
  theme: string;
  fontFamily: string;
  reduceMotion: boolean;
  focusMode: boolean;
  eventsCount: number;
  independentRatePct: number | null;
  calmCornerEntries: number;
}

export interface BehavioralTelemetryResponse {
  periodStart: string;
  periodEnd: string;
  timeZone: string;
  generatedAt: string;
  observationNotice: string;
  totals: {
    independentCorrect: number;
    hintAssistedCorrect: number;
    guidedRetries: number;
    totalResolvedResponses: number;
    promptDependencyRatioPct: number;
    rapidTapEvents: number;
    stalledSessions: number;
    dropOffSessions: number;
    calmCornerBreaks: number;
    avgCalmCornerSeconds: number;
  };
  byLearner: Array<{
    studentId: string;
    displayName: string;
    developmentalTier: DevelopmentalTier;
    independentCorrect: number;
    hintAssistedCorrect: number;
    guidedRetries: number;
    promptDependencyRatioPct: number;
    rapidTapEvents: number;
    stalledSessions: number;
    calmCornerBreaks: number;
    avgCalmCornerSeconds: number;
  }>;
  timeOfDay: TimeOfDayBucket[];
  sensoryContexts: SensoryContextSummaryItem[];
}

export interface IndividualTwoPageReportData {
  schoolName: string;
  programmeName: string;
  studentId: string;
  displayName: string;
  developmentalTier: DevelopmentalTier;
  reportingPeriodLabel: string;
  periodStartDate: string;
  periodEndDate: string;
  timeZone: string;
  generatedByEducator: string;
  generatedAt: string;
  activeSensoryAccommodations: SensoryConfig;
  thresholds?: AnalyticsThresholdsSummary;
  strengthsInsights: [string, string, string];
  skillMasteryTable: SkillMasteryCell[];
  scaffoldingBreakdown: {
    independentCorrect: number;
    hintAssistedCorrect: number;
    guidedRetries: number;
    promptDependencyPct: number;
  };
  optimalLearningWindow: {
    sufficientData: boolean;
    label: string;
    sampleCount: number;
    independentRatePct: number | null;
  };
  calmCornerSummary: {
    selfInitiatedBreaks: number;
    totalBreaks: number;
    avgRecoverySeconds: number;
  };
  interactionComparison: {
    currentRapidTapCount: number;
    previousRapidTapCount: number;
    currentStalledCount: number;
    previousStalledCount: number;
  };
  educatorObservations: Array<{
    createdAt: string;
    assistanceLevel: string;
    text: string;
    educatorName?: string;
  }>;
  homePracticeActivities: HomePracticeActivityRecord[];
}

export interface CohortInterventionLearner {
  studentId: string;
  displayName: string;
  developmentalTier: DevelopmentalTier;
  independentRatePct: number | null;
  promptDependencyPct: number;
  rapidTapEvents: number;
  group: InterventionGroupCode;
  placementReason: string;
}

export interface CohortTeachingReportData {
  schoolName: string;
  programmeName: string;
  reportingPeriodLabel: string;
  periodStartDate: string;
  periodEndDate: string;
  timeZone: string;
  generatedByEducator: string;
  generatedAt: string;
  totalEnrolledLearners: number;
  weeklyEngagementRatePct: number;
  avgSessionDurationMinutes: number;
  lessonsCompleted: number;
  tierDistribution: Record<DevelopmentalTier, number>;
  sensoryAccommodationDistribution: Array<{ label: string; count: number }>;
  curriculumCoverage: ModulePerformanceItem[];
  averageAccuracyPct: number;
  independenceRatePct: number;
  completionPct: number;
  interventionThresholds: InterventionThresholds;
  thresholds?: AnalyticsThresholdsSummary;
  interventionGroups: {
    GROUP_A: CohortInterventionLearner[];
    GROUP_B: CohortInterventionLearner[];
    GROUP_C: CohortInterventionLearner[];
  };
  topBottlenecks: LearningBottleneckItem[];
  educatorReflectionNotes: string[];
}

export interface TelemetryBatchIngestResponse {
  accepted: number;
  duplicates: number;
  rejected: Array<{ eventId?: string; index: number; reason: string }>;
}

export interface MasteryStatusLegendItem {
  status: MasteryStatus;
  symbol: string;
  label: string;
}
