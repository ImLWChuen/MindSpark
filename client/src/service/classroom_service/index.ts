/**
 * client/src/service/classroom_service
 * Responsibility: Client service for Classroom Live Controls (Global Pause, Send Hint,
 * Unlock Module, Live Classroom Monitor), Visual Schedules, Curriculum/IEP Mappings,
 * and Private AAC/Media Asset uploads.
 */
import type {
  ActivityCurriculumMapRecord,
  AssistanceLevel,
  ClassroomCommandAckRecord,
  ClassroomCommandRecord,
  ClassroomCommandType,
  ClassroomTargetScope,
  CurriculumFramework,
  CurriculumStandard,
  IepGoal,
  LessonAssetRecord,
  LessonAssetType,
  LiveLearnerMonitorItem,
  SchoolSettingRecord,
  VisualScheduleRecord,
} from '@shared/models/index.js';
import type { LearningGoalStatus } from '@shared/types/report.types.js';
import { apiFetch, isLearnerSessionActive, learnerApiFetch } from '@infra/authentication/index.js';

export interface LiveMonitorResponse {
  generatedAt: string;
  realtimeTransport: 'supabase_broadcast' | 'polling_fallback';
  learners: LiveLearnerMonitorItem[];
  recentCommands: ClassroomCommandRecord[];
}

export const classroomService = {
  async getLiveMonitor(): Promise<LiveMonitorResponse> {
    return apiFetch<LiveMonitorResponse>('/classroom/monitor');
  },

  async issueCommand(input: {
    commandType: ClassroomCommandType;
    targetScope: ClassroomTargetScope;
    targetStudentId?: string;
    classroomGroup?: string;
    payload?: Record<string, unknown>;
    ttlSeconds?: number;
  }): Promise<{ command: ClassroomCommandRecord; broadcastDispatched: boolean }> {
    return apiFetch('/classroom/commands', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getActiveCommandsForStudent(
    studentId: string,
    liveContext?: { activityId?: string; cardId?: string },
  ): Promise<ClassroomCommandRecord[]> {
    const params = new URLSearchParams();
    if (liveContext?.activityId) params.set('activityId', liveContext.activityId);
    if (liveContext?.cardId) params.set('cardId', liveContext.cardId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    if (isLearnerSessionActive()) {
      const res = await learnerApiFetch<{ commands: ClassroomCommandRecord[] }>(
        `/learner-auth/me/commands${qs}`,
      );
      return res.commands;
    }
    const res = await apiFetch<{ commands: ClassroomCommandRecord[] }>(
      `/classroom/students/${encodeURIComponent(studentId)}/commands${qs}`,
    );
    return res.commands;
  },

  async acknowledgeCommand(
    commandId: string,
    input: { studentId: string; deviceId?: string; latencyMs?: number },
  ): Promise<ClassroomCommandAckRecord> {
    if (isLearnerSessionActive()) {
      const res = await learnerApiFetch<{ ack: ClassroomCommandAckRecord }>(
        `/learner-auth/me/commands/${encodeURIComponent(commandId)}/ack`,
        {
          method: 'POST',
          body: JSON.stringify({
            deviceId: input.deviceId ?? 'learner-device',
            ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
          }),
        },
      );
      return res.ack;
    }
    const res = await apiFetch<{ ack: ClassroomCommandAckRecord }>(
      `/classroom/commands/${encodeURIComponent(commandId)}/ack`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
    return res.ack;
  },

  // --- Curriculum & IEP/RPI ---
  async listFrameworks(): Promise<CurriculumFramework[]> {
    const res = await apiFetch<{ frameworks: CurriculumFramework[] }>('/curriculum/frameworks');
    return res.frameworks;
  },

  async createStandard(input: {
    frameworkId: string;
    code: string;
    domain: string;
    skill: string;
    description: string;
    recommendedTier?: 'KINDERGARTEN' | 'PRIMARY' | 'TEEN';
  }): Promise<CurriculumStandard> {
    const res = await apiFetch<{ standard: CurriculumStandard }>('/curriculum/standards', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.standard;
  },

  async listIepGoals(studentId: string): Promise<IepGoal[]> {
    const res = await apiFetch<{ goals: IepGoal[] }>(
      `/curriculum/students/${encodeURIComponent(studentId)}/iep-goals`,
    );
    return res.goals;
  },

  async createIepGoal(
    studentId: string,
    input: {
      standardId?: string;
      title: string;
      description: string;
      domain?: string;
      baselinePct?: number | null;
      requiredIndependenceLevel?: AssistanceLevel;
      requiredIndependencePct?: number | null;
      measurementMethod?: string;
      observationFrequency?: string;
      masteryCriterion?: string;
      minSessionsRequired?: number;
      minObservationsRequired?: number;
      targetMasteryPct?: number;
      targetDate?: string;
      parentSharingApproved?: boolean;
      instructionalChangeNote?: string;
    },
  ): Promise<IepGoal> {
    const res = await apiFetch<{ goal: IepGoal }>(
      `/curriculum/students/${encodeURIComponent(studentId)}/iep-goals`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
    return res.goal;
  },

  async updateIepGoal(
    studentId: string,
    goalId: string,
    input: {
      title?: string;
      description?: string;
      domain?: string;
      baselinePct?: number | null;
      requiredIndependenceLevel?: AssistanceLevel;
      requiredIndependencePct?: number | null;
      measurementMethod?: string;
      observationFrequency?: string;
      masteryCriterion?: string;
      minSessionsRequired?: number;
      minObservationsRequired?: number;
      manualStatus?: LearningGoalStatus | null;
      targetMasteryPct?: number;
      targetDate?: string | null;
      status?: 'ACTIVE' | 'ACHIEVED' | 'PAUSED' | 'ARCHIVED';
      parentSharingApproved?: boolean;
      instructionalChangeNote?: string;
    },
  ): Promise<IepGoal> {
    const res = await apiFetch<{ goal: IepGoal }>(
      `/curriculum/students/${encodeURIComponent(studentId)}/iep-goals/${encodeURIComponent(goalId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.goal;
  },

  async listActivityMappings(activityId?: string): Promise<ActivityCurriculumMapRecord[]> {
    const qs = activityId ? `?activityId=${encodeURIComponent(activityId)}` : '';
    const res = await apiFetch<{ mappings: ActivityCurriculumMapRecord[] }>(
      `/curriculum/activity-mappings${qs}`,
    );
    return res.mappings;
  },

  // --- Visual Schedules (1-4 ordered modules) ---
  async listVisualSchedules(filter?: {
    studentId?: string;
    classroomGroup?: string;
    scheduledDate?: string;
  }): Promise<VisualScheduleRecord[]> {
    const params = new URLSearchParams();
    if (filter?.studentId) params.set('studentId', filter.studentId);
    if (filter?.classroomGroup) params.set('classroomGroup', filter.classroomGroup);
    if (filter?.scheduledDate) params.set('scheduledDate', filter.scheduledDate);
    const qs = params.toString();
    const res = await apiFetch<{ schedules: VisualScheduleRecord[] }>(
      `/curriculum/schedules${qs ? `?${qs}` : ''}`,
    );
    return res.schedules;
  },

  async createVisualSchedule(input: {
    title: string;
    studentId?: string;
    classroomGroup?: string;
    scheduledDate: string;
    items: Array<{
      activityId: string;
      difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
      sortOrder: number;
    }>;
  }): Promise<VisualScheduleRecord> {
    const res = await apiFetch<{ schedule: VisualScheduleRecord }>('/curriculum/schedules', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.schedule;
  },

  async updateScheduleItemStatus(
    itemId: string,
    status: 'UPCOMING' | 'CURRENT' | 'COMPLETED',
  ): Promise<VisualScheduleRecord> {
    const res = await apiFetch<{ schedule: VisualScheduleRecord }>(
      `/curriculum/schedules/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    );
    return res.schedule;
  },

  // --- Private AAC / Photo / Voiceover Assets ---
  async listAssets(filter?: {
    activityId?: string;
    studentId?: string;
    assetType?: LessonAssetType;
  }): Promise<LessonAssetRecord[]> {
    const params = new URLSearchParams();
    if (filter?.activityId) params.set('activityId', filter.activityId);
    if (filter?.studentId) params.set('studentId', filter.studentId);
    if (filter?.assetType) params.set('assetType', filter.assetType);
    const qs = params.toString();
    const res = await apiFetch<{ assets: LessonAssetRecord[] }>(
      `/curriculum/assets${qs ? `?${qs}` : ''}`,
    );
    return res.assets;
  },

  async uploadAsset(input: {
    activityId?: string;
    studentId?: string;
    assetType: LessonAssetType;
    title: string;
    altText: string;
    aacSymbolCode?: string;
    language?: string;
    mimeType: string;
    contentBase64: string;
  }): Promise<LessonAssetRecord> {
    const res = await apiFetch<{ asset: LessonAssetRecord }>('/curriculum/assets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.asset;
  },

  async deleteAsset(assetId: string): Promise<void> {
    await apiFetch(`/curriculum/assets/${encodeURIComponent(assetId)}`, {
      method: 'DELETE',
    });
  },

  async getSchoolSettings(): Promise<SchoolSettingRecord> {
    const res = await apiFetch<{ settings: SchoolSettingRecord }>('/curriculum/school-settings');
    return res.settings;
  },
};
