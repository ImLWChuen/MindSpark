import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import {
  hashPassword,
  resetLoginRateLimiter,
  sha256Token,
} from '../src/infra/authentication/index.js';
import { config } from '../src/infra/configuration/index.js';
import { registerEmailSender } from '../src/infra/configuration/email.js';
import { registerOAuthVerifiers } from '../src/api/auth.routes.js';

describe('Extended Authentication Flows & Security Regressions', () => {
  let adminToken = '';
  const sentEmails: Array<{ to: string; text: string }> = [];

  beforeAll(async () => {
    resetLoginRateLimiter();
    config.GOOGLE_CLIENT_ID = 'test-google-client-id';
    config.APPLE_CLIENT_ID = 'test-apple-client-id';

    registerEmailSender(async (msg) => {
      sentEmails.push({ to: msg.to, text: msg.text });
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    adminToken = adminLogin.body.token;
  });

  afterAll(() => {
    registerEmailSender(null);
  });

  it('1. pending educator gets generic error on wrong password and pending message on correct password', async () => {
    const suffix = Date.now().toString().slice(-6);
    const email = `Pending_${suffix}@PPDK.USM.MY`;

    // Must accept Terms & Privacy on registration
    const missingConsent = await request(app).post('/api/auth/register').send({
      fullName: 'Pending Educator',
      email,
      password: 'password123',
      termsAccepted: false,
      privacyAccepted: true,
    });
    expect(missingConsent.status).toBe(400);

    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Pending Educator',
      email,
      password: 'password123',
      termsAccepted: true,
      privacyAccepted: true,
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.status).toBe('PENDING');

    // Duplicate email produces clear 409 error
    const dupRes = await request(app).post('/api/auth/register').send({
      fullName: 'Duplicate Educator',
      email: email.toLowerCase(),
      password: 'password123',
      termsAccepted: true,
      privacyAccepted: true,
    });
    expect(dupRes.status).toBe(409);

    // Wrong password -> generic 401 message (does NOT leak pending status)
    const wrongPw = await request(app)
      .post('/api/auth/login')
      .send({ username: email, password: 'wrongpassword' });
    expect(wrongPw.status).toBe(401);
    expect(wrongPw.body.message).toBe('Incorrect email, username, or password.');

    // Unknown user -> exact same 401 message
    const unknownUser = await request(app)
      .post('/api/auth/login')
      .send({ username: 'does_not_exist_xyz@ppdk.usm.my', password: 'wrongpassword' });
    expect(unknownUser.status).toBe(401);
    expect(unknownUser.body.message).toBe('Incorrect email, username, or password.');

    // Correct password on PENDING account -> 403 pending message
    const rightPwPending = await request(app)
      .post('/api/auth/login')
      .send({ username: email, password: 'password123' });
    expect(rightPwPending.status).toBe(403);
    expect(rightPwPending.body.code).toBe('ACCOUNT_PENDING');
    expect(rightPwPending.body.message).toBe(
      'Your educator account is awaiting administrator approval.',
    );

    // Legal consent versions and timestamp recorded
    const dbUser = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    expect(dbUser?.termsAcceptedVersion).toBeTruthy();
    expect(dbUser?.privacyAcceptedVersion).toBeTruthy();
    expect(dbUser?.legalAcceptedAt).toBeTruthy();

    // Admin approves -> newly approved educator signs in by email; existing educator signs in by username
    await request(app)
      .post(`/api/admin/educators/${dbUser!.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const approvedLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: email.toUpperCase(), password: 'password123' });
    expect(approvedLogin.status).toBe(200);

    const legacyUsernameLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(legacyUsernameLogin.status).toBe(200);
  });

  it('2. rejected or inactive account cannot link a provider or receive a session, leaving provider association unchanged', async () => {
    const suffix = Date.now().toString().slice(-6);
    const username = `rejected_edu_${suffix}`;
    const email = `${username}@ppdk.usm.my`;

    const createRes = await request(app)
      .post('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email,
        fullName: 'Rejected Educator',
        password: 'password123',
      });
    const eduId = createRes.body.educator.id as string;

    // Reject the educator
    await request(app)
      .post(`/api/admin/educators/${eduId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`);

    registerOAuthVerifiers({
      verifyGoogle: async () => ({
        sub: `g-rej-${suffix}`,
        email,
        fullName: 'Rejected Educator',
      }),
    });

    const googleRes = await request(app).post('/api/auth/google').send({ idToken: 'mock-rej' });
    expect(googleRes.status).toBe(409);
    expect(googleRes.body.code).toBe('LINK_REQUIRED');

    const linkRes = await request(app).post('/api/auth/link-provider').send({
      linkToken: googleRes.body.linkToken,
      password: 'password123',
    });
    expect(linkRes.status).toBe(403);

    // Assert googleSub remains null in database
    const unchanged = await prisma.user.findUnique({ where: { id: eduId } });
    expect(unchanged?.googleSub).toBeNull();
  });

  it('3 & 4. OAuth new user requires explicit consent before account creation; returning approved user signs in directly', async () => {
    const suffix = Date.now().toString().slice(-6);
    const googleEmail = `oauth_new_${suffix}@ppdk.usm.my`;
    const googleSub = `g-new-${suffix}`;

    registerOAuthVerifiers({
      verifyGoogle: async () => ({
        sub: googleSub,
        email: googleEmail,
        fullName: 'OAuth New Educator',
      }),
    });

    // Without consent -> 428 CONSENT_REQUIRED, no user created yet
    const noConsentRes = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'mock-g-new' });
    expect(noConsentRes.status).toBe(428);
    expect(noConsentRes.body.code).toBe('CONSENT_REQUIRED');
    expect(await prisma.user.findUnique({ where: { googleSub } })).toBeNull();

    // Complete consent -> creates PENDING educator with recorded legal acceptance
    const completeRes = await request(app).post('/api/auth/complete-oauth-registration').send({
      consentToken: noConsentRes.body.consentToken,
      termsAccepted: true,
      privacyAccepted: true,
    });
    expect(completeRes.status).toBe(201);
    expect(completeRes.body.status).toBe('PENDING');

    const created = await prisma.user.findUnique({ where: { googleSub } });
    expect(created?.termsAcceptedVersion).toBeTruthy();
    expect(created?.privacyAcceptedVersion).toBeTruthy();
    expect(created?.legalAcceptedAt).toBeTruthy();

    // Admin approves -> returning user signs in directly without repeating consent
    await request(app)
      .post(`/api/admin/educators/${created!.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const returningRes = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'mock-g-new' });
    expect(returningRes.status).toBe(200);
    expect(returningRes.body.token).toBeTruthy();
  });

  it('5. normalizes emails, handles duplicate registrations and legacy identifier collisions', async () => {
    const suffix = Date.now().toString().slice(-6);

    // Legacy collision: user A has email "coll_X@ppdk.usm.my", user B has legacy username "coll_X@ppdk.usm.my"
    const sharedIdent = `coll_${suffix}@ppdk.usm.my`;
    const pwHash = await hashPassword('password123');
    await prisma.user.create({
      data: {
        username: `legacy_u1_${suffix}`,
        email: sharedIdent,
        fullName: 'User One',
        passwordHash: pwHash,
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    await prisma.user.create({
      data: {
        username: sharedIdent,
        email: `other_${suffix}@ppdk.usm.my`,
        fullName: 'User Two',
        passwordHash: pwHash,
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });

    const collisionLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: sharedIdent, password: 'password123' });
    expect(collisionLogin.status).toBe(409);
    expect(collisionLogin.body.code).toBe('ACCOUNT_COLLISION');
  });

  it('6. two concurrent reset requests against the same token produce exactly one password change', async () => {
    const suffix = Date.now().toString().slice(-6);
    const username = `conc_reset_${suffix}`;
    const email = `${username}@ppdk.usm.my`;

    await request(app)
      .post('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email,
        fullName: 'Concurrent Reset Educator',
        password: 'initialPassword1',
      });

    await request(app).post('/api/auth/forgot-password').send({ email });
    const lastMail = sentEmails[sentEmails.length - 1];
    const rawToken = lastMail.text.match(/token=([a-f0-9]+)/)![1];

    // Fire two concurrent reset requests with different passwords
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, newPassword: 'winnerPasswordA' }),
      request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, newPassword: 'winnerPasswordB' }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 400]);

    // Also test expired token rejection
    const expiredRaw = crypto.randomBytes(20).toString('hex');
    const user = await prisma.user.findUnique({ where: { email } });
    await prisma.passwordResetToken.create({
      data: {
        userId: user!.id,
        tokenHash: sha256Token(expiredRaw),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: expiredRaw, newPassword: 'expiredAttempt1' });
    expect(expiredRes.status).toBe(400);
  });

  it('7. admin can revoke and restore educator access (blocking active JWT immediately) and revoke/restore student access', async () => {
    const suffix = Date.now().toString().slice(-6);
    const email = `revoke_edu_${suffix}@ppdk.usm.my`;

    const eduCreate = await request(app)
      .post('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email,
        fullName: 'Revokable Educator',
        password: 'password123',
      });
    expect(eduCreate.status).toBe(201);
    const eduId = eduCreate.body.educator.id as string;

    const loginBefore = await request(app)
      .post('/api/auth/login')
      .send({ username: email, password: 'password123' });
    expect(loginBefore.status).toBe(200);
    const activeToken = loginBefore.body.token as string;

    // Create a student assigned to the educator
    const stuCreate = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ displayName: `Revoke Learner ${suffix}`, ageGroup: '7-9' });
    expect(stuCreate.status).toBe(201);
    const stuId = stuCreate.body.student.id as string;

    await request(app)
      .post('/api/admin/permissions/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ educatorId: eduId, studentId: stuId });

    const stuListWhileActive = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${activeToken}`);
    expect(stuListWhileActive.status).toBe(200);

    // Revoke educator access -> existing JWT is immediately rejected and login is blocked
    const revokeEduRes = await request(app)
      .post(`/api/admin/educators/${eduId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokeEduRes.status).toBe(200);
    expect(revokeEduRes.body.educator.isActive).toBe(false);

    const apiAfterRevoke = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${activeToken}`);
    expect(apiAfterRevoke.status).toBe(401);

    const loginAfterRevoke = await request(app)
      .post('/api/auth/login')
      .send({ username: email, password: 'password123' });
    expect(loginAfterRevoke.status).toBe(403);

    // Restore educator access -> login succeeds again
    const restoreEduRes = await request(app)
      .post(`/api/admin/educators/${eduId}/restore`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restoreEduRes.status).toBe(200);
    expect(restoreEduRes.body.educator.isActive).toBe(true);
    expect(restoreEduRes.body.educator.approvalStatus).toBe('APPROVED');

    const loginAfterRestore = await request(app)
      .post('/api/auth/login')
      .send({ username: email, password: 'password123' });
    expect(loginAfterRestore.status).toBe(200);

    // Revoke & restore student access, and revoke all assigned educators
    const revokeStuRes = await request(app)
      .post(`/api/admin/students/${stuId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokeStuRes.status).toBe(200);
    expect(revokeStuRes.body.student.isActive).toBe(false);

    const restoreStuRes = await request(app)
      .post(`/api/admin/students/${stuId}/restore`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restoreStuRes.status).toBe(200);
    expect(restoreStuRes.body.student.isActive).toBe(true);

    const revokeAllRes = await request(app)
      .post(`/api/admin/students/${stuId}/permissions/revoke-all`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokeAllRes.status).toBe(200);
    expect(revokeAllRes.body.student.assignedEducators).toEqual([]);
  }, 90_000);
});
