/**
- server/src/service/activity_catalog
- Responsibility: Predefined literacy, numeracy, and visual matching activity catalog (UC-07).
 */
import type {
  Activity,
  ActivityType,
  DifficultyLevel,
  LearningStage,
  ProgressionLevel,
} from '@shared/models/index.js';
import type {
  CreateActivityInput,
  IActivityRepository,
  UpdateActivityInput,
} from '@data/repositories/index.js';
import { NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';

export const ACTIVITY_CATALOG_PACKAGE = 'service.activity_catalog';

export class ActivityCatalogService {
  constructor(private readonly activityRepo: IActivityRepository) {}

  async listActivities(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
    learningStage?: LearningStage;
    subject?: string;
    skillCategory?: string;
    progressionLevel?: ProgressionLevel;
    summary?: boolean;
  }): Promise<Activity[]> {
    return this.activityRepo.list(filter);
  }

  async getActivityById(activityId: string): Promise<Activity> {
    const activity = await this.activityRepo.findById(activityId);
    if (!activity || !activity.isActive) {
      throw new NotFoundError('Activity not found.');
    }
    return activity;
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
      for (const q of questions) {
        if (!q.options.some((opt) => opt.id === q.correctOptionId)) {
          throw new ValidationError(
            `Question "${q.id}" has a correctOptionId that does not match any option.`,
          );
        }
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

  async updateActivity(
    actorId: string,
    activityId: string,
    input: UpdateActivityInput,
  ): Promise<Activity> {
    let updated: Activity;
    if (this.activityRepo.updateAtomic) {
      updated = await this.activityRepo.updateAtomic(activityId, input);
    } else {
      const existing = await this.activityRepo.findById(activityId);
      if (!existing) {
        throw new NotFoundError('Activity not found.');
      }

      const nextDifficulties = input.supportedDifficulties ?? existing.supportedDifficulties;
      const nextQuestions = input.questionsByDifficulty ?? existing.questionsByDifficulty;

      if (nextDifficulties.length === 0) {
        throw new ValidationError('Select at least one supported difficulty level.');
      }
      for (const level of nextDifficulties) {
        const questions = nextQuestions[level] ?? [];
        if (questions.length === 0) {
          throw new ValidationError(`Provide at least one question for ${level} difficulty.`);
        }
      }

      updated = await this.activityRepo.update(activityId, input);
    }

    await recordAudit({
      userId: actorId,
      action: 'UPDATE_ACTIVITY',
      resource: `activity:${updated.id}`,
      details: `Updated activity ${updated.code} (${updated.title})`,
    });

    return updated;
  }

  async archiveActivity(actorId: string, activityId: string): Promise<void> {
    const existing = await this.activityRepo.findById(activityId);
    if (!existing || !existing.isActive) {
      throw new NotFoundError('Activity not found.');
    }
    await this.activityRepo.archive(activityId);
    await recordAudit({
      userId: actorId,
      action: 'ARCHIVE_ACTIVITY',
      resource: `activity:${activityId}`,
      details: `Archived activity ${existing.code} (${existing.title})`,
    });
  }
}
