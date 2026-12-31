/**
- client/src/service/activity_catalog
- Responsibility: Client-side activity catalog retrieval and creation.
 */
import type {
  Activity,
  ActivityQuestion,
  ActivityType,
  DifficultyLevel,
  LearningStage,
  ProgressionLevel,
} from '@shared/models/index.js';
import { apiFetch } from '@infra/authentication/index.js';
import {
  cacheActivities,
  cacheSingleActivity,
  getCachedActivities,
  getCachedActivityById,
} from '@data/local_cache/index.js';

export const CLIENT_ACTIVITY_CATALOG_PACKAGE = 'service.activity_catalog';

export interface CreateActivityPayload {
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  supportedDifficulties: DifficultyLevel[];
  estimatedMinutes: number;
  questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]>;
  learningStage?: LearningStage;
  ageRange?: string;
  subject?: string;
  skillCategory?: string;
  learningObjectives?: string[];
  coverImageUrl?: string;
  progressionLevels?: ProgressionLevel[];
  questionsByProgression?: Partial<Record<ProgressionLevel, ActivityQuestion[]>>;
}

export const activityCatalogService = {
  async listActivities(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
    learningStage?: LearningStage;
    subject?: string;
    skillCategory?: string;
    progressionLevel?: ProgressionLevel;
    summary?: boolean;
  }): Promise<Activity[]> {
    const params = new URLSearchParams();
    if (filter?.type) params.set('type', filter.type);
    if (filter?.difficulty) params.set('difficulty', filter.difficulty);
    if (filter?.learningStage) params.set('learningStage', filter.learningStage);
    if (filter?.subject) params.set('subject', filter.subject);
    if (filter?.skillCategory) params.set('skillCategory', filter.skillCategory);
    if (filter?.progressionLevel) params.set('progressionLevel', filter.progressionLevel);
    if (filter?.summary) params.set('summary', 'true');
    const qs = params.toString();
    try {
      const res = await apiFetch<{ activities: Activity[] }>(`/activities${qs ? `?${qs}` : ''}`, {
        cacheTtlMs: 30_000,
      });
      if (!qs || qs === 'summary=true') {
        void cacheActivities(res.activities).catch(() => {});
      }
      return res.activities;
    } catch (err) {
      // Offline fallback: serve locally cached activities from Dexie/IndexedDB
      const cached = await getCachedActivities();
      if (cached.length > 0) {
        return cached.filter((a) => {
          if (filter?.type && a.type !== filter.type) return false;
          if (filter?.difficulty && !a.supportedDifficulties.includes(filter.difficulty)) {
            return false;
          }
          if (filter?.learningStage && a.learningStage !== filter.learningStage) return false;
          if (
            filter?.subject &&
            a.subject?.trim().toLowerCase() !== filter.subject.trim().toLowerCase()
          ) {
            return false;
          }
          if (
            filter?.skillCategory &&
            a.skillCategory?.trim().toLowerCase() !== filter.skillCategory.trim().toLowerCase()
          ) {
            return false;
          }
          if (
            filter?.progressionLevel &&
            a.progressionLevels &&
            !a.progressionLevels.includes(filter.progressionLevel)
          ) {
            return false;
          }
          return true;
        });
      }
      throw err;
    }
  },

  async getActivityById(activityId: string): Promise<Activity> {
    try {
      const res = await apiFetch<{ activity: Activity }>(
        `/activities/${encodeURIComponent(activityId)}`,
        { cacheTtlMs: 60_000 },
      );
      void cacheSingleActivity(res.activity).catch(() => {});
      return res.activity;
    } catch (err) {
      const cached = await getCachedActivityById(activityId);
      if (cached && !cached.isSummary) {
        return cached;
      }
      throw err;
    }
  },

  async createActivity(input: CreateActivityPayload): Promise<Activity> {
    const res = await apiFetch<{ activity: Activity }>('/activities', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.activity;
  },

  async updateActivity(
    activityId: string,
    input: Partial<Omit<CreateActivityPayload, 'code'>>,
  ): Promise<Activity> {
    const res = await apiFetch<{ activity: Activity }>(
      `/activities/${encodeURIComponent(activityId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.activity;
  },

  async archiveActivity(activityId: string): Promise<void> {
    await apiFetch<{ archived: boolean }>(`/activities/${encodeURIComponent(activityId)}`, {
      method: 'DELETE',
    });
  },
};
