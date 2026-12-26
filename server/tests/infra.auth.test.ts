import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { resetLoginRateLimiter } from '../src/infra/authentication/index.js';

describe('Infrastructure: Auth, RBAC, Audit Logs, Error Handling & Monitoring', () => {
  let adminToken = '';
  let aminaToken = '';
  let faridToken = '';
  let aimanId = '';

  beforeAll(async () => {
    resetLoginRateLimiter();

    const aiman = await prisma.student.findFirst({ where: { displayName: 'Aiman' } });
    if (!aiman) throw new Error('Seeded student Aiman not found. Run db:seed first.');
    aimanId = aiman.id;

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    adminToken = adminLogin.body.token;

    const aminaLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    aminaToken = aminaLogin.body.token;

    const faridLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_farid', password: 'educator123' });
    faridToken = faridLogin.body.token;
  });

  it('(a) returns 401 when unauthenticated', async () => {
    const res1 = await request(app).get('/api/auth/me');
    expect(res1.status).toBe(401);
    expect(res1.body.code).toBe('UNAUTHORIZED');

    const res2 = await request(app).get(`/api/students/${aimanId}`);
    expect(res2.status).toBe(401);

    const res3 = await request(app).get('/api/admin/educators');
    expect(res3.status).toBe(401);
  });

  it('(b) returns 403 when educator B requests educator A student, and 200 when assigned educator requests', async () => {
    const forbiddenRes = await request(app)
      .get(`/api/students/${aimanId}`)
      .set('Authorization', `Bearer ${faridToken}`);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.code).toBe('FORBIDDEN');

    const allowedRes = await request(app)
      .get(`/api/students/${aimanId}`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.body.student.displayName).toBe('Aiman');
  });

  it('(c) returns 403 when educator calls admin route, and 200 for admin', async () => {
    const forbiddenRes = await request(app)
      .get('/api/admin/educators')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.code).toBe('FORBIDDEN');

    const allowedRes = await request(app)
      .get('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(allowedRes.status).toBe(200);
    expect(Array.isArray(allowedRes.body.educators)).toBe(true);
  });

  it('(d) never returns password or passwordHash in auth or admin responses', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.password).toBeUndefined();
    expect(loginRes.body.user.passwordHash).toBeUndefined();

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: loginRes.body.refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.token).toBeTruthy();
    expect(refreshRes.body.user.passwordHash).toBeUndefined();

    const educatorsRes = await request(app)
      .get('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`);
    for (const edu of educatorsRes.body.educators) {
      expect(edu.password).toBeUndefined();
      expect(edu.passwordHash).toBeUndefined();
    }
  });

  it('creates audit log rows for login and student profile views', async () => {
    const loginLogs = await prisma.auditLog.count({ where: { action: 'LOGIN_SUCCESS' } });
    const viewLogs = await prisma.auditLog.count({ where: { action: 'VIEW_STUDENT_PROFILE' } });
    expect(loginLogs).toBeGreaterThan(0);
    expect(viewLogs).toBeGreaterThan(0);
  });

  it('tracks route p50/p95 metrics via /api/metrics (authenticated)', async () => {
    await request(app).get('/api/health');
    const unauthRes = await request(app).get('/api/metrics');
    expect(unauthRes.status).toBe(401);

    const metricsRes = await request(app)
      .get('/api/metrics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(metricsRes.status).toBe(200);
    expect(Array.isArray(metricsRes.body.routes)).toBe(true);
    expect(metricsRes.body.routes.length).toBeGreaterThan(0);
    expect(typeof metricsRes.body.routes[0].p50Ms).toBe('number');
    expect(typeof metricsRes.body.routes[0].p95Ms).toBe('number');
  });
});
