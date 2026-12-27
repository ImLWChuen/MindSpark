import crypto from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/data/database_adapter/index.js';
import { app } from '../src/server.js';

describe('Module 4 — Rewards & Feedback API (Atomic Idempotency)', () => {
  let aminaToken = '';
  let studentId = '';
  let activityId = '';
  let easyQuestions: Array<{ id: string; correctOptionId: string }> = [];

  beforeAll(async () => {
    const adminLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    expect(adminLoginRes.status).toBe(200);
    const adminToken = adminLoginRes.body.token as string;

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(loginRes.status).toBe(200);
    aminaToken = loginRes.body.token as string;
    const aminaId = loginRes.body.user.id as string;

    const createStu = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ displayName: `Reward Test ${Date.now()}` });
    expect(createStu.status).toBe(201);
    studentId = createStu.body.student.id as string;

    const assignRes = await request(app)
      .post('/api/admin/permissions/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ educatorId: aminaId, studentId });
    expect(assignRes.status).toBe(200);

    const actRes = await request(app)
      .get('/api/activities')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(actRes.status).toBe(200);
    const act = actRes.body.activities[0];
    activityId = act.id as string;
    easyQuestions = act.questionsByDifficulty.EASY;
  });

  it('enforces database-level per-attempt claim uniqueness under concurrent award requests', async () => {
    const now = new Date().toISOString();
    const clientId = crypto.randomUUID();
    const attemptRes = await request(app)
      .post('/api/attempts')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        clientId,
        studentId,
        activityId,
        difficulty: 'EASY',
        status: 'COMPLETED',
        startedAt: now,
        completedAt: now,
        responses: easyQuestions.map((q) => ({
          questionId: q.id,
          selectedOptionId: q.correctOptionId,
          isCorrect: true,
          retryCount: 0,
          responseTimeMs: 300,
          answeredAt: now,
        })),
      });
    expect(attemptRes.status).toBe(201);
    const attemptId = attemptRes.body.attempt.id as string;

    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/rewards/award')
        .set('Authorization', `Bearer ${aminaToken}`)
        .send({ studentId, attemptId, clientId }),
      request(app)
        .post('/api/rewards/award')
        .set('Authorization', `Bearer ${aminaToken}`)
        .send({ studentId, attemptId, clientId }),
    ]);

    expect(
      [res1.status, res2.status].sort(),
      JSON.stringify({ res1: res1.body, res2: res2.body }),
    ).toEqual([200, 201]);
    expect([res1.body.alreadyAwarded, res2.body.alreadyAwarded].sort()).toEqual([false, true]);

    const txRows = await prisma.rewardTransaction.findMany({
      where: { attemptId, studentId },
    });
    const starRows = txRows.filter((r) => r.rewardType === 'STAR');
    const pointRows = txRows.filter((r) => r.rewardType === 'POINT');
    expect(starRows).toHaveLength(1);
    expect(pointRows).toHaveLength(1);
    expect(starRows[0].amount).toBe(2);

    const summaryRes = await request(app)
      .get(`/api/rewards/students/${studentId}/summary`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.summary.totalStars).toBe(2);
  });
});
