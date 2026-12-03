import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { resetLoginRateLimiter, sha256Token } from '../src/infra/authentication/index.js';
import { config } from '../src/infra/configuration/index.js';
import { registerEmailSender } from '../src/infra/configuration/email.js';
import { registerOAuthVerifiers } from '../src/api/auth.routes.js';

describe('Extended Authentication Flows (Registration, Recovery, Google/Apple OAuth)', () => {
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

  it('supports login by both username and email', async () => {
    const byUsername = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(byUsername.status).toBe(200);

    const byEmail = await request(app)
      .post('/api/auth/login')
      .send({ username: 'amina@ppdk.usm.my', password: 'educator123' });
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.user.username).toBe('cikgu_amina');
  });

  it('handles public educator registration as PENDING until approved by an admin', async () => {
    const suffix = Date.now().toString().slice(-6);
    const username = `pending_edu_${suffix}`;
    const email = `${username}@ppdk.usm.my`;

    // Rejects privilege escalation via strict schema
    const escalated = await request(app).post('/api/auth/register').send({
      fullName: 'Escalation Test',
      username,
      email,
      password: 'password123',
      role: 'ADMIN',
    });
    expect(escalated.status).toBe(400);

    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Pending Educator',
      username,
      email,
      password: 'password123',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.status).toBe('PENDING');

    // Cannot log in while PENDING
    const pendingLogin = await request(app)
      .post('/api/auth/login')
      .send({ username, password: 'password123' });
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.code).toBe('ACCOUNT_PENDING');

    // Admin approves
    const createdUser = await prisma.user.findUnique({ where: { username } });
    expect(createdUser?.role).toBe('EDUCATOR');

    const approveRes = await request(app)
      .post(`/api/admin/educators/${createdUser!.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.educator.approvalStatus).toBe('APPROVED');

    // Now can log in, with 0 assigned students by default
    const approvedLogin = await request(app)
      .post('/api/auth/login')
      .send({ username, password: 'password123' });
    expect(approvedLogin.status).toBe(200);

    const studentsRes = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${approvedLogin.body.token}`);
    expect(studentsRes.status).toBe(200);
    expect(studentsRes.body.students).toEqual([]);
  });

  it('supports single-use expiring password reset and rejects reuse/expiry', async () => {
    const suffix = Date.now().toString().slice(-6);
    const username = `reset_edu_${suffix}`;
    const email = `${username}@ppdk.usm.my`;

    await request(app)
      .post('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username,
        email,
        fullName: 'Reset Educator',
        password: 'oldpassword1',
      });

    // Identical response for unknown email
    const unknownRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@ppdk.usm.my' });
    expect(unknownRes.status).toBe(200);

    const knownRes = await request(app).post('/api/auth/forgot-password').send({ email });
    expect(knownRes.status).toBe(200);
    expect(knownRes.body.message).toBe(unknownRes.body.message);

    const lastMail = sentEmails[sentEmails.length - 1];
    expect(lastMail?.to).toBe(email);
    const tokenMatch = lastMail?.text.match(/token=([a-f0-9]+)/);
    expect(tokenMatch).toBeTruthy();
    const rawToken = tokenMatch![1];

    // Reset works once
    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, newPassword: 'newpassword1' });
    expect(resetRes.status).toBe(200);

    // Reusing the same token fails
    const reuseRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, newPassword: 'anotherpassword' });
    expect(reuseRes.status).toBe(400);

    // Expired token fails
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
      .send({ token: expiredRaw, newPassword: 'newpassword2' });
    expect(expiredRes.status).toBe(400);

    // Login with new password succeeds
    const loginNew = await request(app)
      .post('/api/auth/login')
      .send({ username, password: 'newpassword1' });
    expect(loginNew.status).toBe(200);
  });

  it('handles Google first-time PENDING, existing email LINK_REQUIRED, and Apple sign-in', async () => {
    const suffix = Date.now().toString().slice(-6);
    const googleEmail = `google_${suffix}@ppdk.usm.my`;
    const googleSub = `g-sub-${suffix}`;

    registerOAuthVerifiers({
      verifyGoogle: async () => ({
        sub: googleSub,
        email: googleEmail,
        fullName: 'Google Educator',
      }),
      verifyApple: async () => ({
        sub: `a-sub-${suffix}`,
        email: `apple_${suffix}@ppdk.usm.my`,
      }),
    });

    // 1. First-time Google user -> 202 PENDING
    const firstGoogle = await request(app).post('/api/auth/google').send({ idToken: 'mock-g-tok' });
    expect(firstGoogle.status).toBe(202);
    expect(firstGoogle.body.status).toBe('PENDING');

    // 2. Existing password user with same email -> 409 LINK_REQUIRED until password proven
    const existingUsername = `link_edu_${suffix}`;
    const existingEmail = `${existingUsername}@ppdk.usm.my`;
    await request(app)
      .post('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username: existingUsername,
        email: existingEmail,
        fullName: 'Link Educator',
        password: 'linkpassword1',
      });

    registerOAuthVerifiers({
      verifyGoogle: async () => ({
        sub: `g-link-${suffix}`,
        email: existingEmail,
        fullName: 'Link Educator',
      }),
    });

    const linkRequiredRes = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'mock-g-tok-2' });
    expect(linkRequiredRes.status).toBe(409);
    expect(linkRequiredRes.body.code).toBe('LINK_REQUIRED');

    const linkSuccessRes = await request(app).post('/api/auth/link-provider').send({
      linkToken: linkRequiredRes.body.linkToken,
      password: 'linkpassword1',
    });
    expect(linkSuccessRes.status).toBe(200);
    expect(linkSuccessRes.body.token).toBeTruthy();

    // Subsequent Google sign-in works directly
    const secondGoogle = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'mock-g-tok-2' });
    expect(secondGoogle.status).toBe(200);

    // 3. First-time Apple user -> 202 PENDING, then approved -> 200
    const firstApple = await request(app).post('/api/auth/apple').send({ idToken: 'mock-a-tok' });
    expect(firstApple.status).toBe(202);

    const appleUser = await prisma.user.findUnique({
      where: { appleSub: `a-sub-${suffix}` },
    });
    await request(app)
      .post(`/api/admin/educators/${appleUser!.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const secondApple = await request(app).post('/api/auth/apple').send({ idToken: 'mock-a-tok' });
    expect(secondApple.status).toBe(200);
    expect(secondApple.body.token).toBeTruthy();
  });
});
