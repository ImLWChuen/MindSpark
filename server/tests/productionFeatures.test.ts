import crypto from 'node:crypto';
import request from 'supertest';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { config, loadConfig } from '../src/infra/configuration/index.js';
import { hashPassword, resetLoginRateLimiter } from '../src/infra/authentication/index.js';
import { registerOAuthVerifiers } from '../src/api/auth.routes.js';
import {
  formatIsoWeek,
  parseIsoWeek,
  resolveReportWindow,
  slugifyLearnerName,
} from '../src/shared/utils/reportWindow.js';

describe('Report Window & ISO Week Date Math (unit)', () => {
  it('resolves exact Mon-Sun ISO week boundaries in Asia/Kuala_Lumpur (UTC+8)', () => {
    const parsed = parseIsoWeek('2026-W50');
    expect(parsed).toBeTruthy();
    expect(parsed!.monday).toEqual({ year: 2026, month: 12, day: 7 });
    expect(parsed!.sunday).toEqual({ year: 2026, month: 12, day: 13 });

    const win = resolveReportWindow({ week: '2026-W50', timeZone: 'Asia/Kuala_Lumpur' });
    // 2026-12-07 00:00:00+08:00 == 2026-12-06T16:00:00.000Z
    expect(win.start?.toISOString()).toBe('2026-12-06T16:00:00.000Z');
    // 2026-12-14 00:00:00+08:00 == 2026-12-13T16:00:00.000Z
    expect(win.end?.toISOString()).toBe('2026-12-13T16:00:00.000Z');
    expect(win.periodStartDate).toBe('2026-12-07');
    expect(win.periodEndDate).toBe('2026-12-13');
  });

  it('rejects non-existent week 53 in a 52-week year and computes slugs safely', () => {
    expect(parseIsoWeek('2025-W53')).toBeNull();
    expect(parseIsoWeek('2026-W53')).not.toBeNull();
    expect(() => resolveReportWindow({ week: '2025-W53' })).toThrow();
    expect(formatIsoWeek(new Date('2026-12-06T17:00:00.000Z'), 'Asia/Kuala_Lumpur')).toBe(
      '2026-W50',
    );
    expect(slugifyLearnerName('  Mei Ling (PPDK)  ')).toBe('mei-ling-ppdk');
  });

  it('fails fast in production when DATABASE_URL or JWT secrets are insecure', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'file:./dev.db',
        JWT_SECRET: 'a'.repeat(40),
        JWT_REFRESH_SECRET: 'b'.repeat(40),
      }),
    ).toThrow(/PostgreSQL/);

    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@host:5432/db?sslmode=require',
        JWT_SECRET: 'short',
        JWT_REFRESH_SECRET: 'b'.repeat(40),
      }),
    ).toThrow(/JWT_SECRET/);

    const validProd = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@host:6543/db?pgbouncer=true&sslmode=require',
      JWT_SECRET: 'a'.repeat(48),
      JWT_REFRESH_SECRET: 'b'.repeat(48),
    });
    expect(validProd.NODE_ENV).toBe('production');
  });
});

describe('Production Readiness API — Search, Notifications, Idempotent Notes, OAuth & Weekly PDFs', () => {
  let aminaToken = '';
  let unassignedToken = '';
  let aimanId = '';
  let activityId = '';
  let attemptId = '';

  beforeAll(async () => {
    resetLoginRateLimiter();
    config.GOOGLE_CLIENT_ID = 'test-google-client-id';
    config.APPLE_CLIENT_ID = 'test-apple-client-id';

    const aminaLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(aminaLogin.status).toBe(200);
    aminaToken = aminaLogin.body.token;

    const suffix = Date.now().toString().slice(-6);
    const otherEmail = `unassigned_prod_${suffix}@ppdk.usm.my`;
    await prisma.user.create({
      data: {
        username: `unassigned_prod_${suffix}`,
        email: otherEmail,
        fullName: 'Unassigned Educator Prod',
        passwordHash: await hashPassword('ProdPass123!'),
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    const otherLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: otherEmail, password: 'ProdPass123!' });
    expect(otherLogin.status).toBe(200);
    unassignedToken = otherLogin.body.token;

    const aiman = await prisma.student.findFirst({ where: { displayName: 'Aiman' } });
    expect(aiman).toBeTruthy();
    aimanId = aiman!.id;

    const lit01 = await prisma.activity.findUnique({ where: { code: 'LIT-01' } });
    expect(lit01).toBeTruthy();
    activityId = lit01!.id;

    const createdAttempt = await prisma.attempt.create({
      data: {
        clientId: crypto.randomUUID(),
        studentId: aimanId,
        activityId,
        difficulty: 'EASY',
        status: 'COMPLETED',
        totalQuestions: 2,
        correctCount: 2,
        accuracy: 100,
        retries: 0,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });
    attemptId = createdAttempt.id;
  });

  it('scopes GET /api/search strictly to authorized learners, notes, and reports', async () => {
    const authRes = await request(app)
      .get('/api/search?q=aiman')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(authRes.status).toBe(200);
    expect(
      authRes.body.groups.learners.some((l: { studentId?: string }) => l.studentId === aimanId),
    ).toBe(true);
    expect(
      authRes.body.groups.reports.some((r: { studentId?: string }) => r.studentId === aimanId),
    ).toBe(true);

    const activityRes = await request(app)
      .get('/api/search?q=literacy')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(activityRes.status).toBe(200);
    expect(activityRes.body.groups.activities.length).toBeGreaterThan(0);

    // Unassigned educator MUST NOT discover Aiman, Aiman's notes, or Aiman's reports
    const scopedRes = await request(app)
      .get('/api/search?q=aiman')
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(scopedRes.status).toBe(200);
    expect(scopedRes.body.groups.learners).toHaveLength(0);
    expect(scopedRes.body.groups.notes).toHaveLength(0);
    expect(scopedRes.body.groups.reports).toHaveLength(0);
  });

  it('deduplicates EducatorNote retries via clientId without creating duplicates', async () => {
    const clientId = `idem-note-${crypto.randomUUID()}`;
    const first = await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        clientId,
        assistanceLevel: 'VERBAL_PROMPT',
        text: 'Idempotent observation sync retry test',
      });
    expect(first.status).toBe(201);
    expect(first.body.duplicate).toBe(false);

    const replay = await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        clientId,
        assistanceLevel: 'VERBAL_PROMPT',
        text: 'Idempotent observation sync retry test',
      });
    expect(replay.status).toBe(200);
    expect(replay.body.duplicate).toBe(true);
    expect(replay.body.note.id).toBe(first.body.note.id);

    const matchingCount = await prisma.educatorNote.count({ where: { clientId } });
    expect(matchingCount).toBe(1);
  });

  it('triggers persistent notifications, scopes unread counts, and supports mark-read & mark-all-read', async () => {
    const beforeCountRes = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(beforeCountRes.status).toBe(200);

    // Trigger ASSIGNMENT_UPDATED notification
    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ studentId: aimanId, activityId, difficulty: 'EASY' });
    expect(assignRes.status).toBe(201);

    const listRes = await request(app)
      .get('/api/notifications?unreadOnly=true&limit=10')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.notifications.length).toBeGreaterThan(0);
    expect(listRes.body.unreadCount).toBeGreaterThan(0);

    const firstNotifId = listRes.body.notifications[0].id as string;

    // Cross-user isolation: unassigned educator cannot mark Amina's notification read
    const crossRead = await request(app)
      .patch(`/api/notifications/${firstNotifId}/read`)
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(crossRead.status).toBe(404);

    // Amina marks single notification read
    const readOne = await request(app)
      .patch(`/api/notifications/${firstNotifId}/read`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(readOne.status).toBe(200);
    expect(readOne.body.notification.readAt).toBeTruthy();

    // Mark all read clears unread count to 0
    const readAll = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(readAll.status).toBe(200);
    expect(readAll.body.unreadCount).toBe(0);
  });

  it('aligns reward summaries strictly to attempt startedAt date window even when synced later', async () => {
    // Create an attempt whose startedAt was in ISO week 2026-W40, but whose rewardTransaction createdAt is NOW
    const oldAttempt = await prisma.attempt.create({
      data: {
        clientId: crypto.randomUUID(),
        studentId: aimanId,
        activityId,
        difficulty: 'EASY',
        status: 'COMPLETED',
        totalQuestions: 2,
        correctCount: 2,
        accuracy: 100,
        retries: 0,
        startedAt: new Date('2026-10-01T04:00:00.000Z'), // 2026-W40
        completedAt: new Date('2026-10-01T04:05:00.000Z'),
      },
    });
    await prisma.rewardTransaction.create({
      data: {
        id: `star-claim:${oldAttempt.id}`,
        studentId: aimanId,
        attemptId: oldAttempt.id,
        rewardType: 'STAR',
        amount: 2,
        status: 'CONFIRMED',
        validatedAt: new Date(),
        createdAt: new Date(), // synced TODAY, not in 2026-W40!
      },
    });

    // Querying 2026-W40 MUST include BOTH the attempt and its 2 stars!
    const w40Res = await request(app)
      .get(`/api/progress/students/${aimanId}?week=2026-W40&tz=Asia/Kuala_Lumpur`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(w40Res.status).toBe(200);
    expect(w40Res.body.summary.completedAttempts).toBeGreaterThanOrEqual(1);
    expect(w40Res.body.rewards.totalStars).toBeGreaterThanOrEqual(2);

    // Querying an empty week 2025-W10 MUST NOT leak that reward synced today!
    const emptyWeekRes = await request(app)
      .get(`/api/progress/students/${aimanId}?week=2025-W10&tz=Asia/Kuala_Lumpur`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(emptyWeekRes.status).toBe(200);
    expect(emptyWeekRes.body.summary.totalAttempts).toBe(0);
    expect(emptyWeekRes.body.rewards.totalStars).toBe(0);
  });

  it('enforces OAuth email_verified, signed Apple form_post state, and first-auth name preservation', async () => {
    // 1. Unverified Google email is rejected before linking/registration
    registerOAuthVerifiers({
      verifyGoogle: async () => ({
        sub: `unverified-g-${Date.now()}`,
        email: 'amina@ppdk.usm.my',
        emailVerified: false,
        fullName: 'Attacker',
      }),
    });
    const unverifiedRes = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'mock-unverified' });
    expect(unverifiedRes.status).toBe(403);

    // 2. Tampered state in Apple form_post callback is rejected
    const badStateRes = await request(app)
      .post('/api/auth/apple/callback')
      .set('Accept', 'application/json')
      .type('form')
      .send({ id_token: 'mock-apple-token', state: 'forged-state' });
    expect(badStateRes.status).toBe(401);

    // 3. Valid Apple state + first-auth user JSON captures name & Private Relay flag
    const stateRes = await request(app).post('/api/auth/oauth-state').send({ provider: 'apple' });
    expect(stateRes.status).toBe(200);

    const appleSub = `apple-sub-${Date.now()}`;
    const relayEmail = `${appleSub}@privaterelay.appleid.com`;
    registerOAuthVerifiers({
      verifyApple: async () => ({
        sub: appleSub,
        email: relayEmail,
        emailVerified: true,
        isPrivateEmail: true,
      }),
    });

    const callbackRes = await request(app)
      .post('/api/auth/apple/callback')
      .set('Accept', 'application/json')
      .type('form')
      .send({
        id_token: 'mock-apple-token',
        state: stateRes.body.state,
        user: JSON.stringify({ name: { firstName: 'Nurul', lastName: 'Huda' } }),
      });
    expect(callbackRes.status).toBe(428);
    expect(callbackRes.body.code).toBe('CONSENT_REQUIRED');
    expect(callbackRes.body.fullName).toBe('Nurul Huda');
  });

  it('generates valid non-empty single-learner and consolidated educator weekly PDFs with scoping', async () => {
    const currentWeek = formatIsoWeek(new Date(), 'Asia/Kuala_Lumpur');

    // Unassigned educator blocked from downloading Aiman's PDF
    const forbiddenPdf = await request(app)
      .get(`/api/progress/students/${aimanId}/weekly-pdf?week=${currentWeek}`)
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(forbiddenPdf.status).toBe(403);

    // Authorized single-learner weekly PDF
    const learnerPdfRes = await request(app)
      .get(`/api/progress/students/${aimanId}/weekly-pdf?week=${currentWeek}&tz=Asia/Kuala_Lumpur`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .buffer(true);
    expect(learnerPdfRes.status).toBe(200);
    expect(learnerPdfRes.headers['content-type']).toContain('application/pdf');
    expect(learnerPdfRes.headers['content-disposition']).toContain(
      `mindspark-weekly-report-aiman-${currentWeek}.pdf`,
    );
    const learnerBytes = new Uint8Array(learnerPdfRes.body as Buffer);
    expect(learnerBytes.length).toBeGreaterThan(500);
    expect(Buffer.from(learnerBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    const parsedLearnerPdf = await PDFDocument.load(learnerBytes);
    expect(parsedLearnerPdf.getPageCount()).toBeGreaterThanOrEqual(1);

    // Consolidated educator weekly summary PDF
    const summaryPdfRes = await request(app)
      .get(`/api/progress/weekly-summary-pdf?week=${currentWeek}&tz=Asia/Kuala_Lumpur`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .buffer(true);
    expect(summaryPdfRes.status).toBe(200);
    expect(summaryPdfRes.headers['content-type']).toContain('application/pdf');
    expect(summaryPdfRes.headers['content-disposition']).toContain(
      `mindspark-weekly-summary-${currentWeek}.pdf`,
    );
    const summaryBytes = new Uint8Array(summaryPdfRes.body as Buffer);
    expect(summaryBytes.length).toBeGreaterThan(500);
    const parsedSummaryPdf = await PDFDocument.load(summaryBytes);
    expect(parsedSummaryPdf.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
