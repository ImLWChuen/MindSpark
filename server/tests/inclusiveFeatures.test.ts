import { describe, expect, it, vi } from 'vitest';
import { PREDEFINED_ACTIVITIES } from '../prisma/predefinedActivities.js';
import { ProfileService } from '../src/service/profile_service/index.js';
import { LearningEngineService } from '../src/service/learning_engine/index.js';
import {
  DEFAULT_PREFERENCES,
  type Activity,
  type Assignment,
  type Student,
} from '../src/shared/models/index.js';
import type {
  IActivityRepository,
  IAssignmentRepository,
  IAttemptRepository,
  IStudentRepository,
  IUserRepository,
} from '../src/data/repositories/index.js';
import type { ILearningSessionRepository } from '../src/data/repositories/learning.repositories.js';

describe('Expanded Inclusive Predefined Activity Catalogue & Audio-Required Enforcement', () => {
  it('provides at least 30 real predefined activities with at least 8 per stage and 4 progression levels', () => {
    expect(PREDEFINED_ACTIVITIES.length).toBeGreaterThanOrEqual(30);

    const codes = PREDEFINED_ACTIVITIES.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);

    // Preserves all 6 original codes
    for (const legacyCode of ['LIT-01', 'LIT-02', 'NUM-01', 'NUM-02', 'VIS-01', 'VIS-02']) {
      expect(codes).toContain(legacyCode);
    }

    const byStage = {
      EARLY_YEARS: PREDEFINED_ACTIVITIES.filter((a) => a.learningStage === 'EARLY_YEARS'),
      PRIMARY: PREDEFINED_ACTIVITIES.filter((a) => a.learningStage === 'PRIMARY'),
      SECONDARY: PREDEFINED_ACTIVITIES.filter((a) => a.learningStage === 'SECONDARY'),
    };

    expect(byStage.EARLY_YEARS.length).toBeGreaterThanOrEqual(8);
    expect(byStage.PRIMARY.length).toBeGreaterThanOrEqual(8);
    expect(byStage.SECONDARY.length).toBeGreaterThanOrEqual(8);

    for (const act of PREDEFINED_ACTIVITIES) {
      expect(act.learningObjectives.length).toBeGreaterThan(0);
      expect(act.coverImageUrl).toMatch(/^https:\/\//);
      expect(act.progressionLevels).toEqual(['STARTING', 'DEVELOPING', 'APPLYING', 'EXTENDING']);
      for (const prog of act.progressionLevels) {
        const questions = act.questionsByProgression[prog];
        expect(questions.length, `${act.code} ${prog}`).toBeGreaterThan(0);
        for (const q of questions) {
          expect(q.options.some((o) => o.id === q.correctOptionId)).toBe(true);
        }
      }
    }
  });

  it('prevents disabling Audio Prompts or setting narrationVol to 0 when audioCuesRequired is true', async () => {
    const audioReqStudent: Student = {
      id: 'stu-req-1',
      displayName: 'Haris',
      audioCuesRequired: true,
      avatarColor: '#2563EB',
      isActive: true,
      preferences: { ...DEFAULT_PREFERENCES, audioEnabled: true },
      assignedEducators: ['edu-1'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const studentRepo: Partial<IStudentRepository> = {
      findById: vi.fn().mockResolvedValue(audioReqStudent),
      updatePreferences: vi.fn().mockResolvedValue(audioReqStudent.preferences),
    };
    const service = new ProfileService({} as IUserRepository, studentRepo as IStudentRepository);

    await expect(
      service.updatePreferences('edu-1', audioReqStudent.id, { audioEnabled: false }),
    ).rejects.toThrow(/Audio Prompts cannot be disabled/i);

    await expect(
      service.updatePreferences('edu-1', audioReqStudent.id, {
        sensoryConfig: {
          schemaVersion: 1,
          audio: { narrationVol: 0, sfxVol: 25, bgmVol: 0, toneProfile: 'gentle_chime' },
          visual: {
            theme: 'soft_cream',
            fontFamily: 'Atkinson',
            fontScale: 1,
            reduceMotion: true,
            focusMode: false,
          },
          motor: { inputMode: 'tap_only', tapDebounceMs: 400 },
        },
      }),
    ).rejects.toThrow(/Narration volume cannot be set to 0%/i);
  });

  it('completes attempts scoped to an assignment progressionLevel even when MEDIUM difficulty spans two progression bands', async () => {
    const spec = PREDEFINED_ACTIVITIES.find((a) => a.code === 'EY-CAT-01')!;
    const developingQ = spec.questionsByProgression.DEVELOPING[0];
    const activity: Activity = {
      id: 'act-cat-01',
      code: spec.code,
      title: spec.title,
      description: spec.description,
      type: spec.type,
      supportedDifficulties: spec.supportedDifficulties,
      estimatedMinutes: spec.estimatedMinutes,
      questionsByDifficulty: spec.questionsByDifficulty,
      progressionLevels: spec.progressionLevels,
      questionsByProgression: spec.questionsByProgression,
      isActive: true,
    };
    const assignment: Assignment = {
      id: 'assign-prog-1',
      studentId: 'stu-1',
      activityId: activity.id,
      assignedByEducatorId: 'edu-1',
      difficulty: 'MEDIUM',
      progressionLevel: 'DEVELOPING',
      status: 'PENDING',
      queueOrder: 1,
      assignedAt: new Date().toISOString(),
    };
    const student: Student = {
      id: 'stu-1',
      displayName: 'Danial',
      avatarColor: '#D97706',
      isActive: true,
      preferences: { ...DEFAULT_PREFERENCES },
      assignedEducators: ['edu-1'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const attemptRepo: Partial<IAttemptRepository> = {
      findByClientId: vi.fn().mockResolvedValue(null),
      createFromSubmissionWithAssignment: vi.fn().mockImplementation(async (input, computed) => ({
        duplicate: false,
        attempt: {
          id: 'att-1',
          clientId: input.clientId,
          assignmentId: input.assignmentId,
          studentId: input.studentId,
          activityId: input.activityId,
          difficulty: input.difficulty,
          status: input.status,
          totalQuestions: computed.totalQuestions,
          correctCount: computed.correctCount,
          accuracy: computed.accuracy,
          retries: computed.retries,
          responses: input.responses,
          startedAt: input.startedAt,
          completedAt: input.completedAt,
          syncState: 'SYNCED',
        },
      })),
    };

    const service = new LearningEngineService(
      {} as ILearningSessionRepository,
      attemptRepo as IAttemptRepository,
      {
        findById: vi.fn().mockResolvedValue(student),
        isEducatorAssigned: vi.fn().mockResolvedValue(true),
      } as unknown as IStudentRepository,
      { findById: vi.fn().mockResolvedValue(activity) } as unknown as IActivityRepository,
      { findById: vi.fn().mockResolvedValue(assignment) } as unknown as IAssignmentRepository,
    );

    const now = new Date().toISOString();
    const res = await service.submitAttempt('edu-1', 'ADMIN', {
      clientId: 'prog-client-1',
      assignmentId: assignment.id,
      studentId: student.id,
      activityId: activity.id,
      difficulty: 'MEDIUM',
      status: 'COMPLETED',
      startedAt: now,
      completedAt: now,
      responses: [
        {
          questionId: developingQ.id,
          selectedOptionId: developingQ.correctOptionId,
          isCorrect: true,
          retryCount: 0,
          responseTimeMs: 1200,
          answeredAt: now,
        },
      ],
    });

    expect(res.attempt.status).toBe('COMPLETED');
    expect(res.attempt.totalQuestions).toBe(1);
    expect(res.attempt.accuracy).toBe(100);
  });
});
