/**
- client/src/service/activity_catalog
- Responsibility: Client-side activity catalog retrieval and creation.
 */
import type {
  Activity,
  ActivityQuestion,
  ActivityType,
  DifficultyLevel,
} from '@shared/models/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export const CLIENT_ACTIVITY_CATALOG_PACKAGE = 'service.activity_catalog';

export interface CreateActivityPayload {
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  supportedDifficulties: DifficultyLevel[];
  estimatedMinutes: number;
  questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]>;
}

export const activityCatalogService = {
  async listActivities(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
  }): Promise<Activity[]> {
    const params = new URLSearchParams();
    if (filter?.type) params.set('type', filter.type);
    if (filter?.difficulty) params.set('difficulty', filter.difficulty);
    const qs = params.toString();
    const res = await apiFetch<{ activities: Activity[] }>(`/activities${qs ? `?${qs}` : ''}`);
    return res.activities;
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
