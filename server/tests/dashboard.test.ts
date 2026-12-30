import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { hashPassword } from '../src/infra/authentication/index.js';

describe('Educator Dashboard & Assignments API', () => {
  let aminaToken = '';
  let emptyEducatorToken = '';
  let unassignedStudentId = '';

  beforeAll(async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'cikgu_amina', password: 'educator123' });
    expect(loginRes.status).toBe(200);
    aminaToken = loginRes.body.token;

    const emptyEmail = `empty_dash_${Date.now()}@ppdk.usm.my`;
    const emptyUser = await prisma.user.create({
      data: {
        username: `empty_dash_${Date.now()}`,
        email: emptyEmail,
        fullName: 'Cikgu Empty',
        passwordHash: await hashPassword('EducatorPass123!'),
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    const emptyLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: emptyEmail, password: 'EducatorPass123!' });
    expect(emptyLogin.status).toBe(200);
    emptyEducatorToken = emptyLogin.body.token;

    // Create a student not assigned to cikgu_amina
    const otherStudent = await prisma.student.create({
      data: {
        displayName: 'Unassigned Test Learner',
        ageGroup: '7-9',
        avatarColor: '#2563EB',
        isActive: true,
        educatorAccess: {
          create: { educatorId: emptyUser.id },
        },
      },
    });
    unassignedStudentId = otherStudent.id;
  });

  it('returns scoped dashboard summary, allows assigning an activity, and shows it on dashboard', async () => {
    const dashBefore = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(dashBefore.status).toBe(200);
    expect(dashBefore.body.students.length).toBeGreaterThan(0);
    expect(dashBefore.body.activities.length).toBeGreaterThan(0);
    expect(dashBefore.body.dailySessions.days).toHaveLength(7);

    const targetStudent = dashBefore.body.students[0];
    const targetActivity = dashBefore.body.activities[0];

    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        studentId: targetStudent.id,
        activityId: targetActivity.id,
        difficulty: targetActivity.supportedDifficulties[0],
      });
    expect(assignRes.status).toBe(201);
    expect(assignRes.body.assignment.studentId).toBe(targetStudent.id);
    expect(assignRes.body.assignment.status).toBe('PENDING');

    const dashAfter = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(dashAfter.status).toBe(200);
    expect(
      dashAfter.body.assignments.some(
        (a: { id: string; studentName: string }) =>
          a.id === assignRes.body.assignment.id && a.studentName === targetStudent.displayName,
      ),
    ).toBe(true);
  });

  it('stores whether the how-to-play tutorial is shown, defaulting to shown', async () => {
    const auth = { Authorization: `Bearer ${aminaToken}` };
    const dash = await request(app).get('/api/dashboard').set(auth);
    const activity = dash.body.activities[0];
    const base = {
      studentId: dash.body.students[0].id,
      activityId: activity.id,
      difficulty: activity.supportedDifficulties[0],
    };

    const byDefault = await request(app).post('/api/assignments').set(auth).send(base);
    expect(byDefault.status).toBe(201);
    expect(byDefault.body.assignment.showTutorial).toBe(true);

    const skipped = await request(app)
      .post('/api/assignments')
      .set(auth)
      .send({ ...base, showTutorial: false });
    expect(skipped.status).toBe(201);
    expect(skipped.body.assignment.showTutorial).toBe(false);

    const after = await request(app).get('/api/dashboard').set(auth);
    const row = after.body.assignments.find(
      (a: { id: string }) => a.id === skipped.body.assignment.id,
    );
    expect(row.showTutorial).toBe(false);

    const invalid = await request(app)
      .post('/api/assignments')
      .set(auth)
      .send({ ...base, showTutorial: 'no' });
    expect(invalid.status).toBe(400);
  });

  it('forbids assigning an activity to an unassigned learner', async () => {
    const actsRes = await request(app)
      .get('/api/activities')
      .set('Authorization', `Bearer ${aminaToken}`);
    expect(actsRes.status).toBe(200);

    const res = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${aminaToken}`)
      .send({
        studentId: unassignedStudentId,
        activityId: actsRes.body.activities[0].id,
        difficulty: 'EASY',
      });
    expect(res.status).toBe(403);
  });

  it('returns empty collections for an educator with no assigned learners or assignments', async () => {
    // Use an educator with no students
    const isolatedEmail = `isolated_${Date.now()}@ppdk.usm.my`;
    await prisma.user.create({
      data: {
        username: `isolated_${Date.now()}`,
        email: isolatedEmail,
        fullName: 'Cikgu Isolated',
        passwordHash: await hashPassword('EducatorPass123!'),
        role: 'EDUCATOR',
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: isolatedEmail, password: 'EducatorPass123!' });
    expect(loginRes.status).toBe(200);

    const res = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(res.status).toBe(200);
    expect(res.body.students).toEqual([]);
    expect(res.body.assignments).toEqual([]);
    expect(res.body.recentActivity).toEqual([]);
    expect(res.body.weeklySummary.completedActivitiesCount).toBe(0);
    expect(emptyEducatorToken.length).toBeGreaterThan(0);
  });
});
