import crypto from 'node:crypto';
import request from 'supertest';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { PrismaUserRepository } from '../src/data/repositories/prisma.repositories.js';
import {
  config,
  getVercelAllowedOrigins,
  loadConfig,
  normalizeHttpsOrigin,
} from '../src/infra/configuration/index.js';
import { hashPassword, resetLoginRateLimiter } from '../src/infra/authentication/index.js';
import { registerOAuthVerifiers } from '../src/api/auth.routes.js';
import {
  DEFAULT_SUPPORT_EMAIL,
  getEmailSenderAddress,
  registerEmailSender,
  type EmailMessage,
} from '../src/infra/configuration/email.js';
import {
  generateEducatorWeeklySummaryPdf,
  generateStudentWeeklyPdf,
  toPdfSafeText,
} from '../src/service/progress_service/weeklyPdfGenerator.js';
import {
  formatIsoWeek,
  getLocalDateKeyInTimeZone,
  parseIsoWeek,
  resolveReportWindow,
  slugifyLearnerName,
  startOfLocalDayUtc,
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

  it('handles DST spring-forward nonexistent local midnight without slipping onto the previous day', () => {
    // America/Sao_Paulo jumped from 2018-11-04 00:00 -> 01:00 (00:00 did not exist).
    const start = startOfLocalDayUtc({ year: 2018, month: 11, day: 4 }, 'America/Sao_Paulo');
    expect(getLocalDateKeyInTimeZone(start, 'America/Sao_Paulo')).toBe('2018-11-04');
    expect(getLocalDateKeyInTimeZone(new Date(start.getTime() - 1), 'America/Sao_Paulo')).toBe(
      '2018-11-03',
    );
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

  it('normalizes Vercel URLs with https:// without double-prefixing or trailing slashes', () => {
    expect(normalizeHttpsOrigin('mindspark.vercel.app')).toBe('https://mindspark.vercel.app');
    expect(normalizeHttpsOrigin('https://mindspark.vercel.app/')).toBe(
      'https://mindspark.vercel.app',
    );
    expect(normalizeHttpsOrigin('http://localhost:3000/')).toBe('http://localhost:3000');
    expect(normalizeHttpsOrigin('   ')).toBeNull();

    const origins = getVercelAllowedOrigins({
      VERCEL_URL: 'mindspark-123.vercel.app',
      VERCEL_BRANCH_URL: 'https://mindspark-git-pr.vercel.app/',
      VERCEL_PROJECT_PRODUCTION_URL: 'https://mindspark.vercel.app///',
    });
    expect(origins).toEqual([
      'https://mindspark-123.vercel.app',
      'https://mindspark-git-pr.vercel.app',
      'https://mindspark.vercel.app',
    ]);

    const prodWithPrefixedHost = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@host:6543/db?pgbouncer=true&sslmode=require',
      JWT_SECRET: 'a'.repeat(48),
      JWT_REFRESH_SECRET: 'b'.repeat(48),
      VERCEL_ENV: 'preview',
      VERCEL_BRANCH_URL: 'https://mindspark-git-feat.vercel.app/',
      VERCEL_PROJECT_PRODUCTION_URL: 'mindspark.vercel.app',
    });
    expect(prodWithPrefixedHost.CLIENT_ORIGIN).toBe('https://mindspark-git-feat.vercel.app');
    expect(prodWithPrefixedHost.CORS_ORIGIN).toBe('https://mindspark-git-feat.vercel.app');
    expect(prodWithPrefixedHost.APPLE_REDIRECT_URI).toBe(
      'https://mindspark-git-feat.vercel.app/api/auth/apple/callback',
    );
  });
});

describe('Production Readiness API — Search, Notifications, Idempotent Notes, OAuth & Weekly PDFs', () => {
  let adminToken = '';
  let aminaToken = '';
  let unassignedToken = '';
  let unassignedUserId = '';
  let aimanId = '';
  let activityId = '';
  let attemptId = '';

  beforeAll(async () => {
    resetLoginRateLimiter();
    config.GOOGLE_CLIENT_ID = 'test-google-client-id';
    config.APPLE_CLIENT_ID = 'test-apple-client-id';

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.token;

    const aminaLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(aminaLogin.status).toBe(200);
    aminaToken = aminaLogin.body.token;

    const suffix = Date.now().toString().slice(-6);
    const otherEmail = `unassigned_prod_${suffix}@ppdk.usm.my`;
    const otherUser = await prisma.user.create({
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
    unassignedUserId = otherUser.id;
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

  it('rejects OAuth state tokens when presented as Bearer access tokens on protected routes', async () => {
    const stateRes = await request(app).post('/api/auth/oauth-state').send({ provider: 'apple' });
    expect(stateRes.status).toBe(200);
    const stateToken = stateRes.body.state as string;

    const metricsRes = await request(app)
      .get('/api/metrics')
      .set('Authorization', `Bearer ${stateToken}`);
    expect(metricsRes.status).toBe(401);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${stateToken}`);
    expect(meRes.status).toBe(401);
  });

  it('performs exact case-insensitive email lookup without SQL LIKE wildcard collisions on underscores', async () => {
    const suffix = Date.now().toString().slice(-6);
    const underscoreEmail = `a_b_${suffix}@ppdk.usm.my`;
    await prisma.user.create({
      data: {
        username: `wildcard_user_${suffix}`,
        email: underscoreEmail,
        fullName: 'Underscore Email User',
        passwordHash: await hashPassword('WildcardPass123!'),
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });

    const repo = new PrismaUserRepository();
    expect(await repo.findByEmail(`axb_${suffix}@ppdk.usm.my`)).toBeNull();
    const matched = await repo.findByEmail(underscoreEmail.toUpperCase());
    expect(matched?.email).toBe(underscoreEmail);
  });

  it('scopes GET /api/search strictly to authorized learners, notes, reports, and human-readable assistance labels', async () => {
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

    // Add a FULL_ASSISTANCE note and search by its display label "Hand-over-hand"
    await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        assistanceLevel: 'FULL_ASSISTANCE',
        text: 'Guided tracing task',
      });
    const labelSearch = await request(app)
      .get('/api/search?q=Hand-over-hand')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(labelSearch.status).toBe(200);
    expect(
      labelSearch.body.groups.notes.some(
        (n: { studentId?: string; attemptId?: string }) =>
          n.studentId === aimanId && n.attemptId === attemptId,
      ),
    ).toBe(true);

    // Unassigned educator MUST NOT discover Aiman, Aiman's notes, or Aiman's reports
    const scopedRes = await request(app)
      .get('/api/search?q=aiman')
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(scopedRes.status).toBe(200);
    expect(scopedRes.body.groups.learners).toHaveLength(0);
    expect(scopedRes.body.groups.notes).toHaveLength(0);
    expect(scopedRes.body.groups.reports).toHaveLength(0);
  });

  it('deduplicates EducatorNote retries via clientId and blocks cross-educator/cross-attempt replay collisions', async () => {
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

    // Different educator (ADMIN) reusing Amina's clientId MUST be rejected with 403
    const crossAuthorReplay = await request(app)
      .post(`/api/progress/attempts/${attemptId}/notes`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId,
        assistanceLevel: 'INDEPENDENT',
        text: 'Collision attempt',
      });
    expect(crossAuthorReplay.status).toBe(403);

    const matchingCount = await prisma.educatorNote.count({ where: { clientId } });
    expect(matchingCount).toBe(1);
  });

  it('triggers persistent ASSIGNMENT_UPDATED notifications, persists read-all, and revokes inbox access after unassignment', async () => {
    // Trigger ASSIGNMENT_UPDATED notification
    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ studentId: aimanId, activityId, difficulty: 'EASY' });
    expect(assignRes.status).toBe(201);

    const listRes = await request(app)
      .get('/api/notifications?unreadOnly=true&limit=20')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(listRes.status).toBe(200);
    const assignNotif = (
      listRes.body.notifications as Array<{ id: string; type: string; entityId?: string }>
    ).find((n) => n.type === 'ASSIGNMENT_UPDATED' && n.entityId === aimanId);
    expect(assignNotif).toBeTruthy();

    // Cross-user isolation: unassigned educator cannot mark Amina's notification read
    const crossRead = await request(app)
      .patch(`/api/notifications/${assignNotif!.id}/read`)
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(crossRead.status).toBe(404);

    // Amina marks single notification read
    const readOne = await request(app)
      .patch(`/api/notifications/${assignNotif!.id}/read`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(readOne.status).toBe(200);
    expect(readOne.body.notification.readAt).toBeTruthy();

    // Mark all read clears unread count AND persists across subsequent unread-count queries
    const readAll = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(readAll.status).toBe(200);
    expect(readAll.body.unreadCount).toBe(0);

    const persistedUnread = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(persistedUnread.status).toBe(200);
    expect(persistedUnread.body.unreadCount).toBe(0);

    // Revocation scoping: assign unassignedUserId to Aiman, create an assignment notification, then unassign
    await request(app)
      .post('/api/admin/permissions/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ educatorId: unassignedUserId, studentId: aimanId });

    await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${unassignedToken}`)
      .send({ studentId: aimanId, activityId, difficulty: 'EASY' });

    const beforeRevoke = await request(app)
      .get('/api/notifications?limit=20')
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(
      beforeRevoke.body.notifications.some((n: { entityId?: string }) => n.entityId === aimanId),
    ).toBe(true);

    await request(app)
      .post('/api/admin/permissions/unassign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ educatorId: unassignedUserId, studentId: aimanId });

    const afterRevoke = await request(app)
      .get('/api/notifications?limit=20')
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(afterRevoke.status).toBe(200);
    expect(
      afterRevoke.body.notifications.some((n: { entityId?: string }) => n.entityId === aimanId),
    ).toBe(false);
  });

  it('protects grading content on PATCH for activities with attempts and preserves attempt submission after archiving', async () => {
    // Editing questions on LIT-01 (which has attempts) MUST fail with 409
    const badEdit = await request(app)
      .patch(`/api/activities/${activityId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        questionsByDifficulty: {
          EASY: [
            {
              id: 'mutated-q1',
              promptText: 'Mutated?',
              options: [
                { id: 'a', label: 'A' },
                { id: 'b', label: 'B' },
              ],
              correctOptionId: 'a',
              maxRetries: 2,
            },
          ],
          MEDIUM: [
            {
              id: 'mutated-m1',
              promptText: 'Mutated M?',
              options: [
                { id: 'a', label: 'A' },
                { id: 'b', label: 'B' },
              ],
              correctOptionId: 'a',
              maxRetries: 2,
            },
          ],
          HARD: [
            {
              id: 'mutated-h1',
              promptText: 'Mutated H?',
              options: [
                { id: 'a', label: 'A' },
                { id: 'b', label: 'B' },
              ],
              correctOptionId: 'a',
              maxRetries: 2,
            },
          ],
        },
      });
    expect(badEdit.status).toBe(409);

    // Metadata-only edit on LIT-01 succeeds
    const metaEdit = await request(app)
      .patch(`/api/activities/${activityId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ estimatedMinutes: 5 });
    expect(metaEdit.status).toBe(200);

    // Create a fresh activity, archive it, verify new assignments are blocked (404),
    // yet in-flight / offline attempt submission still succeeds (201)
    const code = `ARC-${Date.now().toString().slice(-5)}`;
    const created = await request(app)
      .post('/api/activities')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        title: 'Archive Test Activity',
        description: 'Testing archive safety',
        type: 'NUMERACY',
        supportedDifficulties: ['EASY'],
        estimatedMinutes: 3,
        questionsByDifficulty: {
          EASY: [
            {
              id: 'arc-q1',
              promptText: '1 + 1?',
              options: [
                { id: 'opt-2', label: '2' },
                { id: 'opt-3', label: '3' },
              ],
              correctOptionId: 'opt-2',
              maxRetries: 2,
            },
          ],
          MEDIUM: [],
          HARD: [],
        },
      });
    expect(created.status).toBe(201);
    const archivedActId = created.body.activity.id as string;

    const archRes = await request(app)
      .delete(`/api/activities/${archivedActId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(archRes.status).toBe(200);

    const newAssignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ studentId: aimanId, activityId: archivedActId, difficulty: 'EASY' });
    expect(newAssignRes.status).toBe(404);

    const nowIso = new Date().toISOString();
    const submitRes = await request(app)
      .post('/api/attempts')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        clientId: crypto.randomUUID(),
        studentId: aimanId,
        activityId: archivedActId,
        difficulty: 'EASY',
        status: 'COMPLETED',
        startedAt: nowIso,
        completedAt: nowIso,
        responses: [
          {
            questionId: 'arc-q1',
            selectedOptionId: 'opt-2',
            isCorrect: true,
            retryCount: 0,
            responseTimeMs: 1200,
            answeredAt: nowIso,
          },
        ],
      });
    expect(submitRes.status).toBe(201);
  });

  it('aligns reward summaries to attempt startedAt window without fabricating period badges from star totals', async () => {
    // Attempt started in 2026-W40 with 3 stars earned (and NO BADGE transaction row in that week)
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
        amount: 3,
        status: 'CONFIRMED',
        validatedAt: new Date(),
        createdAt: new Date(), // synced TODAY, not in 2026-W40
      },
    });

    const w40Res = await request(app)
      .get(`/api/progress/students/${aimanId}?week=2026-W40&tz=Asia/Kuala_Lumpur`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(w40Res.status).toBe(200);
    expect(w40Res.body.summary.completedAttempts).toBeGreaterThanOrEqual(1);
    expect(w40Res.body.rewards.totalStars).toBeGreaterThanOrEqual(3);
    // Bounded weekly report MUST NOT fabricate cumulative badges from period stars
    expect(w40Res.body.rewards.badges).toEqual([]);

    const emptyWeekRes = await request(app)
      .get(`/api/progress/students/${aimanId}?week=2025-W10&tz=Asia/Kuala_Lumpur`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(emptyWeekRes.status).toBe(200);
    expect(emptyWeekRes.body.summary.totalAttempts).toBe(0);
    expect(emptyWeekRes.body.rewards.totalStars).toBe(0);
  });

  it('enforces OAuth email_verified, signed Apple form_post state, and browser-bound single-use redirect handoff', async () => {
    // 1. Unverified Google email is rejected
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

    // 2. Tampered state in Apple form_post JSON callback is rejected
    const badStateRes = await request(app)
      .post('/api/auth/apple/callback')
      .set('Accept', 'application/json')
      .type('form')
      .send({ id_token: 'mock-apple-token', state: 'forged-state' });
    expect(badStateRes.status).toBe(401);

    // 3. Valid Apple state + browser HTML redirect preserves consent challenge via single-use cookie-bound handoff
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

    const redirectRes = await request(app)
      .post('/api/auth/apple/callback')
      .set('Origin', 'https://appleid.apple.com')
      .set('Accept', '*/*')
      .type('form')
      .send({
        id_token: 'mock-apple-token',
        state: stateRes.body.state,
        user: JSON.stringify({ name: { firstName: 'Nurul', lastName: 'Huda' } }),
      });
    expect(redirectRes.status).toBe(303);
    expect(redirectRes.headers['access-control-allow-origin']).toBeUndefined();
    const location = String(redirectRes.headers.location ?? '');
    expect(location).toContain('#/oauth-callback?code=');
    expect(location).not.toContain('eyJ'); // Never place JWTs in redirect URLs

    const code = new URLSearchParams(location.split('?')[1]).get('code')!;
    const setCookieHeader = redirectRes.headers['set-cookie'];
    const rawCookie = Array.isArray(setCookieHeader) ? setCookieHeader[0] : String(setCookieHeader);
    expect(rawCookie).toContain('ms_oauth_handoff=');
    expect(rawCookie).toContain('HttpOnly');
    expect(rawCookie).toContain('SameSite=Lax');
    expect(rawCookie).toContain('Path=/api/auth/oauth-handoff');
    const cookiePair = rawCookie.split(';')[0];

    // Redeeming without browser cookie fails with 401
    const noCookieRedeem = await request(app).post('/api/auth/oauth-handoff').send({ code });
    expect(noCookieRedeem.status).toBe(401);

    // Redeeming with matching browser cookie returns the preserved CONSENT_REQUIRED challenge
    const redeemRes = await request(app)
      .post('/api/auth/oauth-handoff')
      .set('Cookie', cookiePair)
      .send({ code });
    expect(redeemRes.status).toBe(428);
    expect(redeemRes.body.code).toBe('CONSENT_REQUIRED');
    expect(redeemRes.body.fullName).toBe('Nurul Huda');
    expect(redeemRes.body.consentToken).toBeTruthy();

    // Replaying the same one-time code fails with 401
    const replayRedeem = await request(app)
      .post('/api/auth/oauth-handoff')
      .set('Cookie', cookiePair)
      .send({ code });
    expect(replayRedeem.status).toBe(401);
  });

  it('generates valid single-learner and consolidated educator weekly PDFs preserving non-Latin scripts', async () => {
    const currentWeek = formatIsoWeek(new Date(), 'Asia/Kuala_Lumpur');

    // Verify Unicode preservation in text normalizer (Malay, Chinese, Tamil, Arabic)
    const multiScript = '美玲 · கவிதா · عائشة · Café — Bagus!';
    expect(toPdfSafeText(multiScript)).toBe(multiScript);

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

    // Direct non-Latin Unicode PDF generation check for BOTH generators
    const multiScriptReport = {
      student: {
        id: 'stu-multi',
        displayName: '美玲 · கவிதா · عائشة',
        ageGroup: '7-9',
        avatarColor: '#2563EB',
        isActive: true,
        assignedEducators: ['edu-1'],
        preferences: {
          audioEnabled: true,
          animationEnabled: false,
          difficulty: 'EASY' as const,
          rewardsEnabled: true,
          celebrationSoundEnabled: false,
          visualHighContrast: true,
        },
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      range: '7d' as const,
      week: currentWeek,
      timeZone: 'Asia/Kuala_Lumpur',
      periodLabel: `Week ${currentWeek}`,
      generatedAt: new Date().toISOString(),
      summary: {
        studentId: 'stu-multi',
        totalAttempts: 1,
        completedAttempts: 1,
        incompleteAttempts: 0,
        averageAccuracy: 100,
        totalCorrect: 2,
        totalQuestions: 2,
        totalRetries: 0,
        sessionsCount: 1,
        notesCount: 1,
        totalStarsEarned: 3,
      },
      rewards: {
        studentId: 'stu-multi',
        totalStars: 3,
        totalPoints: 20,
        badges: [],
        hasProvisionalRewards: false,
      },
      categories: [],
      activities: [],
      sessions: [],
      recentAttempts: [
        {
          attemptId: 'att-multi',
          activityId: 'act-1',
          activityCode: 'LIT-01',
          activityTitle: 'Letter & Picture Match',
          activityType: 'LITERACY' as const,
          difficulty: 'EASY' as const,
          status: 'COMPLETED' as const,
          accuracy: 100,
          correctCount: 2,
          totalQuestions: 2,
          retries: 0,
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          educatorNotes: [
            {
              id: 'note-multi',
              attemptId: 'att-multi',
              studentId: 'stu-multi',
              educatorId: 'edu-1',
              educatorName: 'Cikgu 林佩萱',
              assistanceLevel: 'INDEPENDENT' as const,
              text: 'Bagus! 表现很好 · மிக அருமை · ممتاز',
              createdAt: new Date().toISOString(),
            },
          ],
        },
      ],
    };

    const multiStudentPdf = await generateStudentWeeklyPdf(multiScriptReport, {
      educatorName: 'Cikgu 林佩萱',
    });
    expect((await PDFDocument.load(multiStudentPdf)).getPageCount()).toBeGreaterThanOrEqual(1);

    const multiSummaryPdf = await generateEducatorWeeklySummaryPdf(
      {
        range: '7d',
        week: currentWeek,
        timeZone: 'Asia/Kuala_Lumpur',
        periodLabel: `Week ${currentWeek}`,
        generatedAt: new Date().toISOString(),
        learners: [
          {
            studentId: 'stu-multi',
            displayName: '美玲 · கவிதா · عائشة',
            avatarColor: '#2563EB',
            attemptsCount: 1,
            completedCount: 1,
            averageAccuracy: 100,
            attemptsWithoutNotes: 0,
          },
        ],
      },
      [multiScriptReport],
      { educatorName: 'Cikgu 林佩萱' },
    );
    expect((await PDFDocument.load(multiSummaryPdf)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('persists teacher email notification preferences, dispatches preference-aware emails, supports test-email, and links Google from Profile', async () => {
    const sentEmails: EmailMessage[] = [];
    registerEmailSender(async (msg) => {
      sentEmails.push(msg);
    });

    try {
      expect(getEmailSenderAddress()).toContain(DEFAULT_SUPPORT_EMAIL);

      // 1. Check default emailPreferences on GET /api/auth/me
      const meBefore = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${aminaToken}`);
      expect(meBefore.status).toBe(200);
      expect(meBefore.body.user.emailNotifications.enabled).toBe(true);
      expect(meBefore.body.user.emailNotifications.sessionCompleted).toBe(true);

      // 2. Send test email -> delivered cleanly
      const testEmailRes = await request(app)
        .post('/api/notifications/test-email')
        .set('Authorization', `Bearer ${aminaToken}`);
      expect(testEmailRes.status).toBe(200);
      expect(testEmailRes.body.delivered).toBe(true);
      expect(testEmailRes.body.sender).toContain(DEFAULT_SUPPORT_EMAIL);
      expect(
        sentEmails.some((m) => m.to === 'amina@ppdk.usm.my' && m.html?.includes('MindSpark')),
      ).toBe(true);

      // 3. Disable sessionCompleted via PATCH /api/auth/me and verify persistence
      const patchRes = await request(app)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${aminaToken}`)
        .send({ emailNotifications: { sessionCompleted: false } });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.user.emailNotifications.sessionCompleted).toBe(false);
      expect(patchRes.body.user.emailNotifications.weeklyReportReady).toBe(true);

      // Submit a completed attempt for Aiman — Amina opted out of sessionCompleted emails
      const actRow = await prisma.activity.findUniqueOrThrow({ where: { id: activityId } });
      const parsedQuestions = JSON.parse(actRow.questionsJson) as {
        EASY: Array<{ id: string; correctOptionId: string }>;
      };
      const easyResponses = (nowIso: string) =>
        parsedQuestions.EASY.map((q) => ({
          questionId: q.id,
          selectedOptionId: q.correctOptionId,
          isCorrect: true,
          retryCount: 0,
          responseTimeMs: 900,
          answeredAt: nowIso,
        }));

      const countBeforeOptOutAttempt = sentEmails.length;
      const nowIso = new Date().toISOString();
      const attemptRes = await request(app)
        .post('/api/attempts')
        .set('Authorization', `Bearer ${aminaToken}`)
        .send({
          clientId: crypto.randomUUID(),
          studentId: aimanId,
          activityId,
          difficulty: 'EASY',
          status: 'COMPLETED',
          startedAt: nowIso,
          completedAt: nowIso,
          responses: easyResponses(nowIso),
        });
      expect(attemptRes.status).toBe(201);
      // Allow background dispatch promise tick to settle
      await new Promise((r) => setTimeout(r, 80));
      const aminaOptOutEmails = sentEmails
        .slice(countBeforeOptOutAttempt)
        .filter((m) => m.to === 'amina@ppdk.usm.my' && m.subject.includes('completed'));
      expect(aminaOptOutEmails.length).toBe(0);

      // Re-enable sessionCompleted and verify teacher receives the session completion email
      await request(app)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${aminaToken}`)
        .send({ emailNotifications: { sessionCompleted: true } });

      const countBeforeOptInAttempt = sentEmails.length;
      const nowIso2 = new Date().toISOString();
      const optInAttemptRes = await request(app)
        .post('/api/attempts')
        .set('Authorization', `Bearer ${aminaToken}`)
        .send({
          clientId: crypto.randomUUID(),
          studentId: aimanId,
          activityId,
          difficulty: 'EASY',
          status: 'COMPLETED',
          startedAt: nowIso2,
          completedAt: nowIso2,
          responses: easyResponses(nowIso2),
        });
      expect(optInAttemptRes.status).toBe(201);
      await new Promise((r) => setTimeout(r, 80));
      const aminaOptInEmails = sentEmails
        .slice(countBeforeOptInAttempt)
        .filter((m) => m.to === 'amina@ppdk.usm.my' && m.subject.includes('completed'));
      expect(aminaOptInEmails.length).toBe(1);

      // 4. Authenticated POST /api/auth/me/link-google links Google identity and exposes googleConnected + googleEmail
      const linkedSub = `google-linked-${Date.now()}`;
      registerOAuthVerifiers({
        verifyGoogle: async () => ({
          sub: linkedSub,
          email: 'amina.google@gmail.com',
          emailVerified: true,
          fullName: 'Cikgu Amina',
        }),
      });
      const linkRes = await request(app)
        .post('/api/auth/me/link-google')
        .set('Authorization', `Bearer ${aminaToken}`)
        .send({ idToken: 'valid-mock-google-id-token' });
      expect(linkRes.status).toBe(200);
      expect(linkRes.body.user.googleConnected).toBe(true);
      expect(linkRes.body.user.googleEmail).toBe('amina.google@gmail.com');

      // Another educator trying to link the same Google sub MUST get 409 Conflict
      const duplicateLinkRes = await request(app)
        .post('/api/auth/me/link-google')
        .set('Authorization', `Bearer ${unassignedToken}`)
        .send({ idToken: 'valid-mock-google-id-token' });
      expect(duplicateLinkRes.status).toBe(409);

      // 5. Different-email Google account linking via consentToken + existing MindSpark username & original password -> auto-login
      const altGoogleSub = `google-alt-email-${Date.now()}`;
      registerOAuthVerifiers({
        verifyGoogle: async () => ({
          sub: altGoogleSub,
          email: 'personal.gmail.alias@gmail.com',
          emailVerified: true,
          fullName: 'Unassigned Personal',
        }),
      });
      const consentChallengeRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'mock-alt-email-google-token' });
      expect(consentChallengeRes.status).toBe(428);
      expect(consentChallengeRes.body.consentToken).toBeTruthy();

      const unassignedUser = await prisma.user.findUniqueOrThrow({
        where: { id: unassignedUserId },
      });
      const linkedAutoLoginRes = await request(app).post('/api/auth/link-provider').send({
        consentToken: consentChallengeRes.body.consentToken,
        username: unassignedUser.email,
        password: 'ProdPass123!',
      });
      expect(linkedAutoLoginRes.status).toBe(200);
      expect(linkedAutoLoginRes.body.token).toBeTruthy();
      expect(linkedAutoLoginRes.body.user.googleConnected).toBe(true);
      expect(linkedAutoLoginRes.body.user.googleEmail).toBe('personal.gmail.alias@gmail.com');
    } finally {
      registerEmailSender(null);
    }
  });
});
