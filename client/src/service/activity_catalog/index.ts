/**
 * client/src/service/activity_catalog
 * Responsibility: Client-side activity catalog retrieval.
 */
import type { Activity, ActivityType, DifficultyLevel } from '@shared/models/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export const CLIENT_ACTIVITY_CATALOG_PACKAGE = 'service.activity_catalog';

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
};
