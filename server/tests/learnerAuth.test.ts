import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import {
  PrismaAssignmentRepository,
  PrismaStudentRepository,
} from '../src/data/repositories/prisma.repositories.js';
import {
  invalidateLearnerAccessCache,
  signAccessToken,
  signLearnerAccessToken,
  signLearnerRefreshToken,
  verifyAccessToken,
  verifyLearnerAccessToken,
  verifyLearnerRefreshToken,
} from '../src/infra/authentication/index.js';

describe('Learner At-Home Auth & Privilege Isolation', () => {
  beforeEach(() => {
    invalidateLearnerAccessCache();
  });
  const learnerAToken = signLearnerAccessToken('student-a');
  const learnerARefresh = signLearnerRefreshToken('student-a');
  const educatorToken = signAccessToken({
    sub: 'educator-1',
    username: 'cikgu_test',
    role: 'EDUCATOR',
  });

  it('issues scoped LEARNER tokens with role=LEARNER and tokenType=learner', () => {
    const access = verifyLearnerAccessToken(learnerAToken);
    expect(access.sub).toBe('student-a');
    expect(access.role).toBe('LEARNER');
    expect(access.tokenType).toBe('learner');

    const refresh = verifyLearnerRefreshToken(learnerARefresh);
    expect(refresh.sub).toBe('student-a');
    expect(refresh.role).toBe('LEARNER');
    expect(refresh.tokenType).toBe('learner');
  });

  it('cryptographically isolates LEARNER and staff JWTs', () => {
    expect(() => verifyAccessToken(learnerAToken)).toThrow();
    expect(() => verifyLearnerAccessToken(educatorToken)).toThrow();
    expect(() => verifyLearnerAccessToken(learnerARefresh)).toThrow();
  });

  it('rejects LEARNER JWT on educator/admin endpoints with 401', async () => {
    const authHeader = `Bearer ${learnerAToken}`;
    const endpoints = [
      { method: 'get' as const, path: '/api/students' },
      { method: 'get' as const, path: '/api/students/student-b' },
      { method: 'get' as const, path: '/api/admin/educators' },
      { method: 'get' as const, path: '/api/assignments/student/student-b' },
      { method: 'get' as const, path: '/api/rewards/students/student-b/summary' },
      { method: 'get' as const, path: '/api/dashboard' },
    ];

    for (const ep of endpoints) {
      const res = await request(app)[ep.method](ep.path).set('Authorization', authHeader);
      expect(res.status).toBe(401);
    }
  });

  it('rejects staff JWT on learner-only endpoints with 401', async () => {
    const res = await request(app)
      .get('/api/learner-auth/me')
      .set('Authorization', `Bearer ${educatorToken}`);
    expect(res.status).toBe(401);
  });

  it('returns learner assignments in the flat hydrated API shape', async () => {
    const accessSpy = vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      isActive: true,
      consentHomePractice: true,
    } as never);
    const assignmentSpy = vi
      .spyOn(PrismaAssignmentRepository.prototype, 'listHydratedByStudent')
      .mockResolvedValue([
        {
          assignment: {
            id: 'assignment-1',
            studentId: 'student-shaped',
            activityId: 'activity-1',
            assignedByEducatorId: 'educator-1',
            difficulty: 'EASY',
            status: 'PENDING',
            queueOrder: 1,
            assignedAt: new Date().toISOString(),
          },
          activity: {
            id: 'activity-1',
            code: 'COUNT-1',
            title: 'Count objects',
            type: 'NUMERACY',
            isActive: true,
          },
        } as never,
      ]);

    try {
      const res = await request(app)
        .get('/api/learner-auth/me/assignments')
        .set('Authorization', `Bearer ${signLearnerAccessToken('student-shaped')}`);

      expect(res.status).toBe(200);
      expect(res.body.assignments).toHaveLength(1);
      expect(res.body.assignments[0]).toMatchObject({
        id: 'assignment-1',
        activityId: 'activity-1',
        activity: { id: 'activity-1', title: 'Count objects' },
      });
      expect(res.body.assignments[0].assignment).toBeUndefined();
    } finally {
      accessSpy.mockRestore();
      assignmentSpy.mockRestore();
    }
  });

  it('blocks LEARNER A from accessing LEARNER B data with 403', async () => {
    const accessSpy = vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      isActive: true,
      consentHomePractice: true,
    } as never);
    const authHeader = `Bearer ${learnerAToken}`;

    try {
      const otherPathRes = await request(app)
        .get('/api/learner-auth/me/students/student-b/assignments')
        .set('Authorization', authHeader);
      expect(otherPathRes.status).toBe(403);

      const otherAwardRes = await request(app)
        .post('/api/learner-auth/me/rewards/award')
        .set('Authorization', authHeader)
        .send({ studentId: 'student-b', clientId: 'client-1' });
      expect(otherAwardRes.status).toBe(403);

      const otherSessionRes = await request(app)
        .post('/api/learner-auth/me/sessions')
        .set('Authorization', authHeader)
        .send({ studentId: 'student-b', source: 'HOME' });
      expect(otherSessionRes.status).toBe(403);

      const otherAttemptRes = await request(app)
        .post('/api/learner-auth/me/attempts')
        .set('Authorization', authHeader)
        .send({
          clientId: 'client-1',
          studentId: 'student-b',
          activityId: 'activity-1',
          difficulty: 'EASY',
          status: 'COMPLETED',
          responses: [],
          startedAt: '2026-12-30T00:00:00.000Z',
          completedAt: '2026-12-30T00:01:00.000Z',
          source: 'HOME',
        });
      expect(otherAttemptRes.status).toBe(403);
    } finally {
      accessSpy.mockRestore();
    }
  });

  it('rejects deactivated learner tokens with 401 and revoked home-practice consent with 403', async () => {
    const accessSpy = vi.spyOn(prisma.student, 'findUnique');
    try {
      accessSpy.mockResolvedValueOnce({
        isActive: false,
        consentHomePractice: true,
      } as never);
      const inactiveRes = await request(app)
        .get('/api/learner-auth/me')
        .set('Authorization', `Bearer ${signLearnerAccessToken('student-inactive')}`);
      expect(inactiveRes.status).toBe(401);

      accessSpy.mockResolvedValueOnce({
        isActive: true,
        consentHomePractice: false,
      } as never);
      const noConsentRes = await request(app)
        .get('/api/learner-auth/me')
        .set('Authorization', `Bearer ${signLearnerAccessToken('student-no-consent')}`);
      expect(noConsentRes.status).toBe(403);
    } finally {
      accessSpy.mockRestore();
    }
  });

  it('rejects PATCH /api/learner-auth/me/preferences with 403 when sensoryLocked is true', async () => {
    const accessSpy = vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      isActive: true,
      consentHomePractice: true,
    } as never);
    const spy = vi.spyOn(PrismaStudentRepository.prototype, 'findById').mockResolvedValueOnce({
      id: 'student-locked',
      displayName: 'Locked Learner',
      avatarColor: '#2563EB',
      isActive: true,
      preferences: {
        studentId: 'student-locked',
        audioEnabled: true,
        animationEnabled: true,
        difficulty: 'EASY',
        rewardsEnabled: true,
        celebrationSoundEnabled: true,
        visualHighContrast: false,
        sensoryLocked: true,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    try {
      const lockedToken = signLearnerAccessToken('student-locked');
      const res = await request(app)
        .patch('/api/learner-auth/me/preferences')
        .set('Authorization', `Bearer ${lockedToken}`)
        .send({ visualHighContrast: true });
      expect(res.status).toBe(403);
    } finally {
      spy.mockRestore();
      accessSpy.mockRestore();
    }
  });
});
