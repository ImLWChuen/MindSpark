import crypto from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { hashPassword } from '../src/infra/authentication/index.js';
import type { ReportAttemptRow } from '../src/data/repositories/index.js';
import {
  accuracyTrend,
  rangeStart,
  summariseByActivity,
  summariseBySession,
} from '../src/service/progress_service/index.js';
import type {
  ProgressOverviewResponse,
  SessionComparisonReport,
  StudentProgressReport,
} from '../src/shared/types/index.js';

function row(overrides: Partial<ReportAttemptRow>): ReportAttemptRow {
  return {
    id: crypto.randomUUID(),
    studentId: 's1',
    activityId: 'a1',
    activityCode: 'LIT-01',
    activityTitle: 'Letter match',
    activityType: 'LITERACY',
    difficulty: 'EASY',
    status: 'COMPLETED',
    accuracy: 50,
    correctCount: 1,
    totalQuestions: 2,
    retries: 0,
    startedAt: '2026-12-01T09:00:00.000Z',
    completedAt: '2026-12-01T09:05:00.000Z',
    educatorNotes: [],
    ...overrides,
  };
}

describe('Module 5 — progress aggregation (unit)', () => {
  it('computes trend from first to latest COMPLETED attempt, ignoring incomplete ones', () => {
    expect(
      accuracyTrend([
        { status: 'COMPLETED', accuracy: 40 },
        { status: 'INCOMPLETE', accuracy: 0 },
        { status: 'COMPLETED', accuracy: 80 },
      ]),
    ).toBe(40);
    expect(accuracyTrend([{ status: 'COMPLETED', accuracy: 80 }])).toBe(0);
  });

  it('groups by activity + difficulty so only like-for-like attempts are compared', () => {
    const summaries = summariseByActivity([
      row({ accuracy: 50, startedAt: '2026-12-01T09:00:00.000Z' }),
      row({ accuracy: 100, correctCount: 2, startedAt: '2026-12-02T09:00:00.000Z' }),
      row({ difficulty: 'MEDIUM', accuracy: 25, startedAt: '2026-12-03T09:00:00.000Z' }),
    ]);
    expect(summaries).toHaveLength(2);
    const easy = summaries.find((s) => s.difficulty === 'EASY')!;
    expect(easy.attemptsCount).toBe(2);
    expect(easy.bestAccuracy).toBe(100);
    expect(easy.averageAccuracy).toBe(75);
    expect(easy.accuracyTrendDelta).toBe(50);
    expect(easy.latestCorrectCount).toBe(2);
  });

  it('groups attempts by session, falling back to calendar day when no session exists', () => {
    const sessions = summariseBySession([
      row({ sessionId: 'sess-1', sessionStartedAt: '2026-12-01T08:55:00.000Z', accuracy: 50 }),
      row({
        sessionId: 'sess-1',
        sessionStartedAt: '2026-12-01T08:55:00.000Z',
        accuracy: 100,
        correctCount: 2,
      }),
      row({
        status: 'INCOMPLETE',
        accuracy: 0,
        correctCount: 0,
        startedAt: '2026-12-02T10:00:00.000Z',
      }),
    ]);
    expect(sessions).toHaveLength(2);
    const sess = sessions.find((s) => s.sessionId === 'sess-1')!;
    expect(sess.attemptsCount).toBe(2);
    expect(sess.averageAccuracy).toBe(75);
    expect(sess.correctCount).toBe(3);
    expect(sess.totalQuestions).toBe(4);
    const day = sessions.find((s) => !s.sessionId)!;
    expect(day.key.startsWith('day:')).toBe(true);
    expect(day.completedCount).toBe(0);
    expect(day.averageAccuracy).toBe(0);
  });

  it('computes inclusive range starts at local midnight', () => {
    const now = new Date(2026, 11, 7, 15, 30);
    expect(rangeStart('all', now)).toBeUndefined();
    const start = rangeStart('7d', now)!;
    expect(start.getDate()).toBe(1);
    expect(start.getHours()).toBe(0);
  });
});

describe('Module 5 — Progress reports & educator observations API (UC-13..UC-15)', () => {
  let aminaToken = '';
  let aminaFullName = '';
  let otherToken = '';
  let aimanId = '';
  let attemptId = '';
  let activityId = '';

  beforeAll(async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(login.status).toBe(200);
    aminaToken = login.body.token;
    aminaFullName = login.body.user.fullName;

    const aiman = await prisma.student.findFirst({ where: { displayName: 'Aiman' } });
    expect(aiman).toBeTruthy();
    aimanId = aiman!.id;

    const lit01 = await prisma.activity.findUnique({ where: { code: 'LIT-01' } });
    activityId = lit01!.id;

    // A fresh, known attempt so the test does not depend on seed history.
    const attempt = await prisma.attempt.create({
      data: {
        clientId: crypto.randomUUID(),
        studentId: aimanId,
        activityId,
        difficulty: 'EASY',
        status: 'COMPLETED',
        totalQuestions: 2,
        correctCount: 1,
        accuracy: 50,
        retries: 1,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });
    attemptId = attempt.id;

    const suffix = Date.now();
    await prisma.user.create({
      data: {
        username: `other_edu_m5_${suffix}`,
        email: `other_edu_m5_${suffix}@ppdk.usm.my`,
        fullName: 'Other Educator M5',
        passwordHash: await hashPassword('EducatorPass123!'),
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    const otherLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: `other_edu_m5_${suffix}@ppdk.usm.my`, password: 'EducatorPass123!' });
    expect(otherLogin.status).toBe(200);
    otherToken = otherLogin.body.token;
  });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/progress/overview');
    expect(res.status).toBe(401);
  });

  it('returns an overview scoped to the educator’s learners', async () => {
    const res = await request(app)
      .get('/api/progress/overview?range=30d')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(res.status).toBe(200);
    const body = res.body as ProgressOverviewResponse;
    expect(body.range).toBe('30d');
    const aiman = body.learners.find((l) => l.studentId === aimanId);
    expect(aiman).toBeTruthy();
    expect(aiman!.attemptsCount).toBeGreaterThan(0);

    const otherRes = await request(app)
      .get('/api/progress/overview')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherRes.status).toBe(200);
    expect((otherRes.body as ProgressOverviewResponse).learners).toHaveLength(0);
  });

  it('rejects an invalid range', async () => {
    const res = await request(app)
      .get('/api/progress/overview?range=forever')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(res.status).toBe(400);
  });

  it('returns a learner report with summary, activity and session breakdowns', async () => {
    const res = await request(app)
      .get(`/api/progress/students/${aimanId}?range=all`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(res.status).toBe(200);
    const report = res.body as StudentProgressReport;
    expect(report.student.id).toBe(aimanId);
    expect(report.summary.totalAttempts).toBeGreaterThan(0);
    expect(report.summary.totalAttempts).toBe(report.recentAttempts.length);
    expect(
      report.activities.some((a) => a.activityCode === 'LIT-01' && a.difficulty === 'EASY'),
    ).toBe(true);
    expect(report.sessions.reduce((n, s) => n + s.attemptsCount, 0)).toBe(
      report.summary.totalAttempts,
    );
    expect(report.recentAttempts.some((a) => a.attemptId === attemptId)).toBe(true);
  });

  it('blocks reports for learners not assigned to the educator', async () => {
    const res = await request(app)
      .get(`/api/progress/students/${aimanId}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(res.status).toBe(403);
  });

  it('compares attempts at the same activity and difficulty, oldest first', async () => {
    const res = await request(app)
      .get(`/api/progress/students/${aimanId}/comparison`)
      .query({ activityId, difficulty: 'EASY' })
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(res.status).toBe(200);
    const body = res.body as SessionComparisonReport;
    expect(body.sessions.length).toBeGreaterThan(0);
    expect(body.sessions.every((s) => s.activityId === activityId && s.difficulty === 'EASY')).toBe(
      true,
    );
    const times = body.sessions.map((s) => s.startedAt);
    expect([...times].sort()).toEqual(times);
  });

  it('validates, adds, lists and deletes educator observations', async () => {
    const invalid = await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ text: 'Missing assistance level' });
    expect(invalid.status).toBe(400);

    const tooLong = await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ assistanceLevel: 'VERBAL_PROMPT', text: 'x'.repeat(1001) });
    expect(tooLong.status).toBe(400);

    const blocked = await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ assistanceLevel: 'INDEPENDENT', text: 'Not my learner' });
    expect(blocked.status).toBe(403);

    const created = await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        assistanceLevel: 'FULL_ASSISTANCE',
        text: '  Context: Tired, Schedule change. Needed hand-over-hand guidance.  ',
      });
    expect(created.status).toBe(201);
    const noteId = created.body.note.id as string;
    expect(created.body.note.text).toBe(
      'Context: Tired, Schedule change. Needed hand-over-hand guidance.',
    );
    expect(created.body.note.educatorName).toBe(aminaFullName);

    const report = await request(app)
      .get(`/api/progress/students/${aimanId}?range=all`)
      .set('Authorization', `Bearer ${aminaToken}`);
    const entry = (report.body as StudentProgressReport).recentAttempts.find(
      (a) => a.attemptId === attemptId,
    );
    expect(entry?.educatorNotes.map((n) => n.id)).toContain(noteId);

    const otherDelete = await request(app)
      .delete(`/api/progress/notes/${noteId}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherDelete.status).toBe(403);

    const deleted = await request(app)
      .delete(`/api/progress/notes/${noteId}`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(deleted.status).toBe(200);
    expect(await prisma.educatorNote.findUnique({ where: { id: noteId } })).toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ADD_EDUCATOR_NOTE', resource: `attempt:${attemptId}` },
    });
    expect(audit).toBeTruthy();
  });

  it('returns 404 when adding a note to an unknown attempt', async () => {
    const res = await request(app)
      .post('/api/progress/attempts/does-not-exist/notes')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ assistanceLevel: 'INDEPENDENT', text: '' });
    expect(res.status).toBe(404);
  });
});

describe('Module 5 — report performance (Table 2: 95% of report requests within 2 s)', () => {
  function p95(samples: number[]): number {
    const sorted = [...samples].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  }

  it('serves the overview and a full learner report within 2 s at the 95th percentile', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    const token = login.body.token as string;
    const aiman = await prisma.student.findFirst({ where: { displayName: 'Aiman' } });

    const timings: Record<string, number[]> = { overview: [], report: [] };
    for (let i = 0; i < 20; i += 1) {
      let start = performance.now();
      const o = await request(app)
        .get('/api/progress/overview?range=all')
        .set('Authorization', `Bearer ${token}`);
      timings.overview.push(performance.now() - start);
      expect(o.status).toBe(200);

      start = performance.now();
      const r = await request(app)
        .get(`/api/progress/students/${aiman!.id}?range=all`)
        .set('Authorization', `Bearer ${token}`);
      timings.report.push(performance.now() - start);
      expect(r.status).toBe(200);
    }

    expect(p95(timings.overview)).toBeLessThan(2000);
    expect(p95(timings.report)).toBeLessThan(2000);

    // The same latencies are exposed operationally through the ADMIN-only monitoring endpoint.
    const educatorMetrics = await request(app)
      .get('/api/metrics')
      .set('Authorization', `Bearer ${token}`);
    expect(educatorMetrics.status).toBe(403);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    const adminToken = adminLogin.body.token as string;
    const metrics = await request(app)
      .get('/api/metrics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(metrics.status).toBe(200);
    const routes = (metrics.body.routes as Array<{ route: string }>).map((m) => m.route);
    expect(routes.some((r) => r.includes('/api/progress'))).toBe(true);
  });
});
