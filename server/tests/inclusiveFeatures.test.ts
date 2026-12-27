import { describe, expect, it, vi } from 'vitest';
import { PREDEFINED_ACTIVITIES } from '../prisma/predefinedActivities.js';
import { ProfileService } from '../src/service/profile_service/index.js';
import { DEFAULT_PREFERENCES, type Student } from '../src/shared/models/index.js';
import type { IStudentRepository, IUserRepository } from '../src/data/repositories/index.js';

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
});
