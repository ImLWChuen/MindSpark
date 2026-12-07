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

  it('rejects student creation with email or password fields via strict Zod validation', async () => {
    const res = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${aminaToken}`)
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
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ displayName: 'Nadia', ageGroup: '7-9' });
    expect(createStuRes.status).toBe(201);
    const nadiaId = createStuRes.body.student.id as string;
    expect(createStuRes.body.student.email).toBeUndefined();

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

  it('supports UC-04 supervised learning sessions on a shared tablet with educator isolation', async () => {
    // Create two assigned learners under Amina: one audio-enabled, one visual-only
    const stuAudioRes = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        displayName: 'Haziq Audio',
        preferences: { audioEnabled: true, difficulty: 'EASY' },
      });
    expect(stuAudioRes.status).toBe(201);
    const haziqId = stuAudioRes.body.student.id as string;

    const stuVisualRes = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        displayName: 'Mei Visual',
        preferences: { audioEnabled: false, difficulty: 'MEDIUM' },
      });
    expect(stuVisualRes.status).toBe(201);
    const meiId = stuVisualRes.body.student.id as string;

    const deviceId = 'tablet-room-a1';

    // Start session for Haziq (audio prompts)
    const start1 = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ studentId: haziqId, deviceId });
    expect(start1.status).toBe(201);
    expect(start1.body.session.studentId).toBe(haziqId);
    expect(start1.body.student.preferences.audioEnabled).toBe(true);

    // Switch same tablet to Mei (visual prompts only) -> auto-closes previous session
    const start2 = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({ studentId: meiId, deviceId });
    expect(start2.status).toBe(201);
    expect(start2.body.session.studentId).toBe(meiId);
    expect(start2.body.student.preferences.audioEnabled).toBe(false);

    // Active session lookup returns Mei
    const activeRes = await request(app)
      .get(`/api/sessions/active?deviceId=${encodeURIComponent(deviceId)}`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.activeSession.student.id).toBe(meiId);
    expect(activeRes.body.activeSession.student.preferences.audioEnabled).toBe(false);

    // Unassigned educator Farid cannot start a session for Amina's learner (403)
    const forbiddenStart = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${faridToken}`)
      .send({ studentId: meiId, deviceId: 'tablet-farid' });
    expect(forbiddenStart.status).toBe(403);

    // End Mei's session
    const endRes = await request(app)
      .post(`/api/sessions/${start2.body.session.id}/end`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(endRes.status).toBe(200);
    expect(endRes.body.session.endedAt).toBeTruthy();

    // Active session is now null
    const afterEndRes = await request(app)
      .get(`/api/sessions/active?deviceId=${encodeURIComponent(deviceId)}`)
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(afterEndRes.status).toBe(200);
    expect(afterEndRes.body.activeSession).toBeNull();
  });
});
