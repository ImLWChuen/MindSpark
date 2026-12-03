import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { hashPassword } from '../src/infra/authentication/index.js';

describe('Educator Settings & Profile API (/api/auth/me)', () => {
  let educatorToken = '';
  let educatorId = '';

  beforeAll(async () => {
    const email = `settings_edu_${Date.now()}@ppdk.usm.my`;
    const created = await prisma.user.create({
      data: {
        username: `settings_edu_${Date.now()}`,
        email,
        fullName: 'Cikgu Settings Test',
        passwordHash: await hashPassword('EducatorPass123!'),
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    educatorId = created.id;

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: email, password: 'EducatorPass123!' });
    expect(loginRes.status).toBe(200);
    educatorToken = loginRes.body.token;
  });

  it('returns real sign-in method flags on GET /api/auth/me', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${educatorToken}`);
    expect(res.status).toBe(200);
    expect(res.body.user.hasPassword).toBe(true);
    expect(res.body.user.googleConnected).toBe(false);
    expect(res.body.user.appleConnected).toBe(false);

    await prisma.user.update({
      where: { id: educatorId },
      data: { googleSub: `google-sub-${Date.now()}` },
    });

    const resAfterLink = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${educatorToken}`);
    expect(resAfterLink.status).toBe(200);
    expect(resAfterLink.body.user.googleConnected).toBe(true);
    expect(resAfterLink.body.user.appleConnected).toBe(false);
  });

  it('updates own fullName on PATCH /api/auth/me and persists across requests', async () => {
    const patchRes = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${educatorToken}`)
      .send({ fullName: 'Cikgu Nurul Huda' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.fullName).toBe('Cikgu Nurul Huda');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${educatorToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.fullName).toBe('Cikgu Nurul Huda');
  });

  it('rejects invalid fullName or unauthenticated PATCH /api/auth/me', async () => {
    const unauth = await request(app).patch('/api/auth/me').send({ fullName: 'Valid Name' });
    expect(unauth.status).toBe(401);

    const shortName = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${educatorToken}`)
      .send({ fullName: 'A' });
    expect(shortName.status).toBe(400);
  });
});
