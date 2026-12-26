/**
 * server/src/service/curriculum_service
 * Responsibility: Educator-managed Curriculum Frameworks/Standards/IEP goals,
 * Visual Schedules (1-4 ordered modules), and private AAC/Photo/Voiceover asset
 * storage with strict MIME/size validation and short-lived signed URLs.
 */
import crypto from 'node:crypto';
import type {
  ActivityCurriculumMapRecord,
  CurriculumFramework,
  CurriculumStandard,
  DevelopmentalTier,
  IepGoal,
  LessonAssetRecord,
  LessonAssetType,
  UserRole,
  VisualScheduleRecord,
} from '@shared/models/index.js';
import type { IStudentRepository } from '@data/repositories/index.js';
import {
  PrismaCurriculumRepository,
  PrismaLessonAssetRepository,
  PrismaVisualScheduleRepository,
} from '@data/repositories/classroom.repositories.js';
import { signAssetUrlToken, verifyAssetUrlToken } from '@infra/authentication/index.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';

export const ALLOWED_ASSET_MIME_TYPES: Record<LessonAssetType, readonly string[]> = {
  PHOTO: ['image/jpeg', 'image/png', 'image/webp'],
  AAC_SYMBOL: ['image/png', 'image/webp', 'image/svg+xml'],
  VOICEOVER: ['audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/wav', 'audio/ogg'],
};

export const MAX_ASSET_SIZE_BYTES = 1_500_000; // 1.5 MB per uploaded asset

export function sanitizeStorageSegment(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/\.{2,}/g, '-')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'asset'
  );
}

export class CurriculumOperationsService {
  constructor(
    private readonly studentRepo: IStudentRepository,
    private readonly curriculumRepo = new PrismaCurriculumRepository(),
    private readonly scheduleRepo = new PrismaVisualScheduleRepository(),
    private readonly assetRepo = new PrismaLessonAssetRepository(),
  ) {}

  private async assertStudentAccess(actorId: string, actorRole: UserRole, studentId: string) {
    const student = await this.studentRepo.findById(studentId);
    if (!student) throw new NotFoundError('Learner not found.');
    if (actorRole !== 'ADMIN') {
      const assigned = await this.studentRepo.isEducatorAssigned(actorId, studentId);
      if (!assigned) throw new ForbiddenError('You are not assigned to this learner.');
    }
    return student;
  }

  // --- Curriculum Frameworks, Standards, IEP Goals, Mappings ---
  async listFrameworks(): Promise<CurriculumFramework[]> {
    return this.curriculumRepo.listFrameworks();
  }

  async createFramework(
    actorId: string,
    input: { code: string; name: string; description?: string },
  ): Promise<CurriculumFramework> {
    const created = await this.curriculumRepo.createFramework(input);
    await recordAudit({
      userId: actorId,
      action: 'CREATE_CURRICULUM_FRAMEWORK',
      resource: `curriculum_framework:${created.id}`,
      details: `Created framework ${created.code}`,
    });
    return created;
  }

  async listStandards(frameworkId?: string): Promise<CurriculumStandard[]> {
    return this.curriculumRepo.listStandards(frameworkId);
  }

  async createStandard(
    actorId: string,
    input: {
      frameworkId: string;
      code: string;
      domain: string;
      skill: string;
      description: string;
      recommendedTier?: DevelopmentalTier;
    },
  ): Promise<CurriculumStandard> {
    const created = await this.curriculumRepo.createStandard(input);
    await recordAudit({
      userId: actorId,
      action: 'CREATE_CURRICULUM_STANDARD',
      resource: `curriculum_standard:${created.id}`,
      details: `Created standard ${created.code} (${created.domain} / ${created.skill})`,
    });
    return created;
  }

  async listIepGoals(actorId: string, actorRole: UserRole, studentId: string): Promise<IepGoal[]> {
    await this.assertStudentAccess(actorId, actorRole, studentId);
    return this.curriculumRepo.listIepGoalsByStudent(studentId);
  }

  async createIepGoal(
    actorId: string,
    actorRole: UserRole,
    input: {
      studentId: string;
      standardId?: string;
      title: string;
      description: string;
      targetMasteryPct?: number;
      targetDate?: string;
    },
  ): Promise<IepGoal> {
    await this.assertStudentAccess(actorId, actorRole, input.studentId);
    const created = await this.curriculumRepo.createIepGoal({
      studentId: input.studentId,
      standardId: input.standardId,
      title: input.title,
      description: input.description,
      targetMasteryPct: input.targetMasteryPct ?? 80,
      targetDate: input.targetDate ? new Date(input.targetDate) : undefined,
      createdById: actorId,
    });
    await recordAudit({
      userId: actorId,
      action: 'CREATE_IEP_GOAL',
      resource: `student:${input.studentId}`,
      details: `Created IEP/RPI goal "${created.title}"`,
    });
    return created;
  }

  async listActivityMappings(activityId?: string): Promise<ActivityCurriculumMapRecord[]> {
    return this.curriculumRepo.listActivityMappings(activityId);
  }

  async mapActivityStandard(
    actorId: string,
    input: { activityId: string; standardId: string; iepGoalId?: string },
  ): Promise<ActivityCurriculumMapRecord> {
    const mapped = await this.curriculumRepo.mapActivityToStandard(input);
    await recordAudit({
      userId: actorId,
      action: 'MAP_ACTIVITY_CURRICULUM',
      resource: `activity:${input.activityId}`,
      details: `Mapped activity to standard ${mapped.standardCode ?? input.standardId}`,
    });
    return mapped;
  }

  async unmapActivityStandard(actorId: string, activityId: string, standardId: string) {
    await this.curriculumRepo.unmapActivityStandard(activityId, standardId);
    await recordAudit({
      userId: actorId,
      action: 'UNMAP_ACTIVITY_CURRICULUM',
      resource: `activity:${activityId}`,
      details: `Unmapped standard ${standardId}`,
    });
  }

  private async getEducatorScope(
    actorId: string,
  ): Promise<{ allowedStudentIds: string[]; allowedClassroomGroups: string[] }> {
    const assigned = await this.studentRepo.listByEducator(actorId);
    const active = assigned.filter((s) => s.isActive);
    const allowedStudentIds = active.map((s) => s.id);
    const allowedClassroomGroups = Array.from(
      new Set(active.map((s) => s.classroomGroup?.trim()).filter((g): g is string => Boolean(g))),
    );
    return { allowedStudentIds, allowedClassroomGroups };
  }

  private async assertClassroomGroupAccess(
    actorId: string,
    actorRole: UserRole,
    classroomGroup: string,
  ): Promise<void> {
    if (actorRole === 'ADMIN') return;
    const { allowedClassroomGroups } = await this.getEducatorScope(actorId);
    if (!allowedClassroomGroups.includes(classroomGroup.trim())) {
      throw new ForbiddenError('You are not assigned to any learner in this classroom group.');
    }
  }

  // --- Visual Schedules (1–4 ordered modules) ---
  async listVisualSchedules(
    actorId: string,
    actorRole: UserRole,
    filter: { studentId?: string; classroomGroup?: string; scheduledDate?: string },
  ): Promise<VisualScheduleRecord[]> {
    if (filter.studentId) {
      await this.assertStudentAccess(actorId, actorRole, filter.studentId);
    }
    if (filter.classroomGroup) {
      await this.assertClassroomGroupAccess(actorId, actorRole, filter.classroomGroup);
    }
    if (actorRole === 'ADMIN') {
      return this.scheduleRepo.listSchedules(filter);
    }
    const { allowedStudentIds, allowedClassroomGroups } = await this.getEducatorScope(actorId);
    return this.scheduleRepo.listSchedules({
      ...filter,
      allowedStudentIds,
      allowedClassroomGroups,
    });
  }

  async createVisualSchedule(
    actorId: string,
    actorRole: UserRole,
    input: {
      title: string;
      studentId?: string;
      classroomGroup?: string;
      scheduledDate: string;
      items: Array<{ activityId: string; difficulty?: string; sortOrder: number }>;
    },
  ): Promise<VisualScheduleRecord> {
    if (!input.studentId && !input.classroomGroup) {
      throw new ValidationError('Visual schedule must target a learner or classroom group.');
    }
    if (input.items.length < 1 || input.items.length > 4) {
      throw new ValidationError('Visual schedule must contain between 1 and 4 ordered modules.');
    }
    if (input.studentId) {
      await this.assertStudentAccess(actorId, actorRole, input.studentId);
    }
    if (input.classroomGroup) {
      await this.assertClassroomGroupAccess(actorId, actorRole, input.classroomGroup);
    }

    const schedule = await this.scheduleRepo.createSchedule({
      ...input,
      createdById: actorId,
    });
    await recordAudit({
      userId: actorId,
      action: 'CREATE_VISUAL_SCHEDULE',
      resource: input.studentId
        ? `student:${input.studentId}`
        : `classroom:${input.classroomGroup}`,
      details: `Created visual schedule "${schedule.title}" (${schedule.items.length} modules)`,
    });
    return schedule;
  }

  async updateScheduleItemStatus(
    actorId: string,
    actorRole: UserRole,
    itemId: string,
    status: 'UPCOMING' | 'CURRENT' | 'COMPLETED',
  ): Promise<VisualScheduleRecord> {
    const existing = await this.scheduleRepo.findScheduleByItemId(itemId);
    if (!existing) throw new NotFoundError('Visual schedule item not found.');
    if (existing.studentId) {
      await this.assertStudentAccess(actorId, actorRole, existing.studentId);
    } else if (existing.classroomGroup) {
      await this.assertClassroomGroupAccess(actorId, actorRole, existing.classroomGroup);
    } else if (actorRole !== 'ADMIN' && existing.createdById !== actorId) {
      throw new ForbiddenError('You are not authorized to update this visual schedule.');
    }

    const updated = await this.scheduleRepo.updateItemStatus(itemId, status);
    if (!updated) throw new NotFoundError('Visual schedule item not found.');
    await recordAudit({
      userId: actorId,
      action: 'UPDATE_VISUAL_SCHEDULE_ITEM',
      resource: `schedule:${updated.id}`,
      details: `Updated item ${itemId} to ${status}`,
    });
    return updated;
  }

  // --- Private Lesson Media / AAC Assets ---
  async uploadAsset(
    actorId: string,
    actorRole: UserRole,
    input: {
      activityId?: string;
      studentId?: string;
      assetType: LessonAssetType;
      title: string;
      altText: string;
      aacSymbolCode?: string;
      language?: string;
      mimeType: string;
      contentBase64: string;
    },
  ): Promise<LessonAssetRecord> {
    if (input.studentId) {
      await this.assertStudentAccess(actorId, actorRole, input.studentId);
    }

    const allowed = ALLOWED_ASSET_MIME_TYPES[input.assetType];
    if (!allowed || !allowed.includes(input.mimeType.toLowerCase())) {
      throw new ValidationError(
        `Unsupported MIME type "${input.mimeType}" for ${input.assetType}. Allowed: ${allowed?.join(', ')}.`,
      );
    }

    // Reject script payloads inside SVG uploads
    const rawBuffer = Buffer.from(input.contentBase64, 'base64');
    if (rawBuffer.length === 0 || rawBuffer.length > MAX_ASSET_SIZE_BYTES) {
      throw new ValidationError(
        `Asset size must be between 1 byte and ${MAX_ASSET_SIZE_BYTES} bytes.`,
      );
    }
    if (input.mimeType.toLowerCase() === 'image/svg+xml') {
      const svgText = rawBuffer.toString('utf8').toLowerCase();
      if (
        svgText.includes('<script') ||
        svgText.includes('onload=') ||
        svgText.includes('javascript:')
      ) {
        throw new ValidationError('SVG assets must not contain active scripts or event handlers.');
      }
    }

    const storageKey = `private/${input.assetType.toLowerCase()}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${sanitizeStorageSegment(input.title)}`;

    const asset = await this.assetRepo.create({
      activityId: input.activityId,
      studentId: input.studentId,
      assetType: input.assetType,
      title: input.title.trim(),
      altText: input.altText.trim(),
      aacSymbolCode: input.aacSymbolCode?.trim(),
      language: input.language?.trim() || 'en-MY',
      mimeType: input.mimeType.toLowerCase(),
      sizeBytes: rawBuffer.length,
      storageKey,
      contentBase64: input.contentBase64,
      uploadedById: actorId,
    });

    await recordAudit({
      userId: actorId,
      action: 'UPLOAD_LESSON_ASSET',
      resource: `asset:${asset.id}`,
      details: `Uploaded private ${asset.assetType} (${asset.mimeType}, ${asset.sizeBytes} bytes)`,
    });

    const signed = signAssetUrlToken({
      assetId: asset.id,
      actorId,
      studentId: asset.studentId,
    });
    return {
      ...asset,
      signedUrl: `/api/curriculum/assets/${asset.id}/content?token=${encodeURIComponent(signed.token)}`,
      signedUrlExpiresAt: signed.expiresAt,
    };
  }

  async listAssets(
    actorId: string,
    actorRole: UserRole,
    filter: { activityId?: string; studentId?: string; assetType?: LessonAssetType },
  ): Promise<LessonAssetRecord[]> {
    if (filter.studentId) {
      await this.assertStudentAccess(actorId, actorRole, filter.studentId);
    }
    const assets =
      actorRole === 'ADMIN'
        ? await this.assetRepo.list(filter)
        : await this.assetRepo.list({
            ...filter,
            allowedStudentIds: (await this.getEducatorScope(actorId)).allowedStudentIds,
          });
    return assets.map((asset) => {
      const signed = signAssetUrlToken({
        assetId: asset.id,
        actorId,
        studentId: asset.studentId,
      });
      return {
        ...asset,
        signedUrl: `/api/curriculum/assets/${asset.id}/content?token=${encodeURIComponent(signed.token)}`,
        signedUrlExpiresAt: signed.expiresAt,
      };
    });
  }

  async getSignedAssetContent(
    assetId: string,
    token: string,
  ): Promise<{ buffer: Buffer; mimeType: string; title: string }> {
    const claims = verifyAssetUrlToken(token);
    if (claims.assetId !== assetId) {
      throw new ForbiddenError('Signed token does not match requested asset.');
    }
    const asset = await this.assetRepo.findByIdWithContent(assetId);
    if (!asset || !asset.contentBase64) {
      throw new NotFoundError('Lesson asset not found.');
    }
    await recordAudit({
      userId: claims.actorId,
      action: 'ACCESS_LESSON_ASSET',
      resource: `asset:${asset.id}`,
    });
    return {
      buffer: Buffer.from(asset.contentBase64, 'base64'),
      mimeType: asset.mimeType,
      title: asset.title,
    };
  }

  async deleteAsset(actorId: string, actorRole: UserRole, assetId: string): Promise<void> {
    const asset = await this.assetRepo.findByIdWithContent(assetId);
    if (!asset) throw new NotFoundError('Lesson asset not found.');
    if (asset.studentId) {
      await this.assertStudentAccess(actorId, actorRole, asset.studentId);
    } else if (actorRole !== 'ADMIN' && asset.uploadedById !== actorId) {
      throw new ForbiddenError('You can only delete assets you uploaded.');
    }
    await this.assetRepo.delete(assetId);
    await recordAudit({
      userId: actorId,
      action: 'DELETE_LESSON_ASSET',
      resource: `asset:${assetId}`,
    });
  }
}
