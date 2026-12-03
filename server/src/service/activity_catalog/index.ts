/**
 * server/src/service/activity_catalog
 * Responsibility: Predefined literacy, numeracy, and visual matching activity catalog (UC-07).
 */
import type { Activity, ActivityType, DifficultyLevel } from '@shared/models/index.js';
import type { IActivityRepository } from '@data/repositories/index.js';

export const ACTIVITY_CATALOG_PACKAGE = 'service.activity_catalog';

export class ActivityCatalogService {
  constructor(private readonly activityRepo: IActivityRepository) {}

  async listActivities(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
  }): Promise<Activity[]> {
    return this.activityRepo.list(filter);
  }
}
