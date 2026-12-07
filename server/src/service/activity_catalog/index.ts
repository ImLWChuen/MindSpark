/**
- server/src/service/activity_catalog
- Responsibility: Predefined literacy, numeracy, and visual matching activity catalog (UC-07).
 */
import type { Activity, ActivityType, DifficultyLevel } from '@shared/models/index.js';
import type { CreateActivityInput, IActivityRepository } from '@data/repositories/index.js';
import { ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';

export const ACTIVITY_CATALOG_PACKAGE = 'service.activity_catalog';

export class ActivityCatalogService {
  constructor(private readonly activityRepo: IActivityRepository) {}

  async listActivities(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
  }): Promise<Activity[]> {
    return this.activityRepo.list(filter);
  }

  async createActivity(actorId: string, input: CreateActivityInput): Promise<Activity> {
    if (input.supportedDifficulties.length === 0) {
      throw new ValidationError('Select at least one supported difficulty level.');
    }

    for (const level of input.supportedDifficulties) {
      const questions = input.questionsByDifficulty[level] ?? [];
      if (questions.length === 0) {
        throw new ValidationError(`Provide at least one question for ${level} difficulty.`);
      }
    }

    const created = await this.activityRepo.create(input);
    await recordAudit({
      userId: actorId,
      action: 'CREATE_ACTIVITY',
      resource: `activity:${created.id}`,
      details: `Added activity ${created.code} (${created.title})`,
    });

    return created;
  }
}
