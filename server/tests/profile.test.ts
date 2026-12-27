import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { resetLoginRateLimiter } from '../src/infra/authentication/index.js';

describe('Profile Management Module (UC-02, UC-03, UC-05, UC-06)', () => {
  let adminToken = '';
  let aminaToken = '';
  let faridToken = '';
  let arifId = '';

  beforeAll(async () => {
    resetLoginRateLimiter();

    const arif = await prisma.student.findFirst({ where: { displayName: 'Arif' } });
    if (!arif) throw new Error('Seeded student Arif not found.');
    arifId = arif.id;

    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    adminToken = adminRes.body.token;

    const aminaRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    aminaToken = aminaRes.body.token;

    const faridRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_farid', password: 'educator123' });
    faridToken = faridRes.body.token;
  });

  it('allows admin to create an educator without username, assign a student, and that educator signs in by email', async () => {
    const suffix = Date.now().toString().slice(-5);
    const email = `cikgu_test_${suffix}@ppdk.usm.my`;

    const createEduRes = await request(app)
      .post('/api/admin/educators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email,
        fullName: `Cikgu Test ${suffix}`,
        password: 'password123',
      });
    expect(createEduRes.status).toBe(201);
    expect(createEduRes.body.educator.passwordHash).toBeUndefined();
    const newEduId = createEduRes.body.educator.id as string;

    const assignRes = await request(app)
      .post('/api/admin/permissions/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ educatorId: newEduId, studentId: arifId });
    expect(assignRes.status).toBe(200);

    const newEduLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: email, password: 'password123' });
    expect(newEduLogin.status).toBe(200);

    const studentsRes = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${newEduLogin.body.token}`);
    expect(studentsRes.status).toBe(200);
    expect(studentsRes.body.students).toHaveLength(1);
    expect(studentsRes.body.students[0].id).toBe(arifId);
  });

  it('forbids educators from creating student profiles (admin only)', async () => {
    const res = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ displayName: 'Unauthorized Learner' });
    expect(res.status).toBe(403);
  });

  it('rejects student creation with email or password fields via strict Zod validation', async () => {
    const res = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        displayName: 'Zara',
        email: 'zara@example.com',
      });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('persists learning preference changes and returns them via Preference Lookup', async () => {
    const createStuRes = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ displayName: 'Nadia', ageGroup: '7-9' });
    expect(createStuRes.status).toBe(201);
    const nadiaId = createStuRes.body.student.id as string;
    expect(createStuRes.body.student.email).toBeUndefined();

    const aminaUser = await prisma.user.findFirst({ where: { username: 'cikgu_amina' } });
    expect(aminaUser).toBeTruthy();
    const assignNadiaRes = await request(app)
      .post('/api/admin/permissions/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ educatorId: aminaUser!.id, studentId: nadiaId });
    expect(assignNadiaRes.status).toBe(200);

    const updatePrefsRes = await request(app)
      .put(`/api/students/${nadiaId}/preferences`)
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        audioEnabled: false,
        animationEnabled: true,
        difficulty: 'HARD',
      });
    expect(updatePrefsRes.status).toBe(200);
    expect(updatePrefsRes.body.preferences.audioEnabled).toBe(false);
    expect(updatePrefsRes.body.preferences.animationEnabled).toBe(true);
    expect(updatePrefsRes.body.preferences.difficulty).toBe('HARD');

    // Preference Lookup contract
    const lookupRes = await request(app)
      .get(`/api/students/${nadiaId}/preferences`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.preferences.audioEnabled).toBe(false);
    expect(lookupRes.body.preferences.difficulty).toBe('HARD');

    // Permission failure: unassigned educator Farid cannot read or edit Nadia's preferences
    const forbiddenLookup = await request(app)
      .get(`/api/students/${nadiaId}/preferences`)
      .set('Authorization', `Bearer ${faridToken}`);
    expect(forbiddenLookup.status).toBe(403);
  });

  it('blocks educators from admin educator/permission endpoints with 403', async () => {
    const res = await request(app)
      .post('/api/admin/educators')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        email: 'unauth@ppdk.usm.my',
        fullName: 'Unauth Edu',
        password: 'password123',
      });
    expect(res.status).toBe(403);
  });
});
