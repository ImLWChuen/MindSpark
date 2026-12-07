import crypto from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/server.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { hashPassword } from '../src/infra/authentication/index.js';
import type { Activity, Student } from '../src/shared/models/index.js';

describe('Module 3 — Learning Sessions & Attempts API (UC-10)', () => {
    let aminaToken = '';
    let assignedStudent: Student;
    let literacyActivity: Activity;
    let unassignedStudentId = '';

    beforeAll(async () => {
        const loginRes = await request(app)
            .post('/api/auth/login')
            .send({ username: 'cikgu_amina', password: 'educator123' });
        expect(loginRes.status).toBe(200);
        aminaToken = loginRes.body.token;

        const dashRes = await request(app)
            .get('/api/dashboard')
            .set('Authorization', `Bearer ${aminaToken}`);
        expect(dashRes.status).toBe(200);

        assignedStudent = dashRes.body.students[0] as Student;
        literacyActivity = (dashRes.body.activities as Activity[]).find(
            (a) => a.code === 'LIT-01',
        ) ?? (dashRes.body.activities[0] as Activity);

        expect(assignedStudent).toBeTruthy();
        expect(literacyActivity).toBeTruthy();

        // Create another educator + learner NOT assigned to cikgu_amina
        const suffix = Date.now();
        const otherEducator = await prisma.user.create({
            data: {
                username: `other_edu_m3_${suffix}`,
                email: `other_edu_m3_${suffix}@ppdk.usm.my`,
                fullName: 'Other Educator',
                passwordHash: await hashPassword('EducatorPass123!'),
                role: 'EDUCATOR',
                approvalStatus: 'APPROVED',
                isActive: true,
            },
        });

        const otherStudent = await prisma.student.create({
            data: {
                displayName: 'Unassigned M3 Learner',
                ageGroup: '7-9',
                avatarColor: '#2563EB',
                isActive: true,
                educatorAccess: {
                    create: { educatorId: otherEducator.id },
                },
            },
        });
        unassignedStudentId = otherStudent.id;
    });

    it('starts a session, scores a COMPLETED attempt authoritatively, updates assignment, supports idempotency, and ends session', async () => {
        const questions = literacyActivity.questionsByDifficulty.EASY;
        expect(questions.length).toBeGreaterThanOrEqual(2);

        // 1. Create a fresh assignment
        const assignRes = await request(app)
            .post('/api/assignments')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
            });
        expect(assignRes.status).toBe(201);
        const assignmentId = assignRes.body.assignment.id as string;

        // 2. Start learning session
        const sessionRes = await request(app)
            .post('/api/sessions')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                studentId: assignedStudent.id,
                deviceId: 'vitest-tablet-1',
            });
        expect(sessionRes.status).toBe(201);
        const sessionId = sessionRes.body.session.id as string;

        // 3. Submit COMPLETED attempt (deliberately spoof isCorrect=true on wrong option to test server scoring)
        const wrongOptQ2 = questions[1].options.find(
            (opt) => opt.id !== questions[1].correctOptionId,
        )!;
        const now = new Date().toISOString();
        const clientId = crypto.randomUUID();

        const payload = {
            clientId,
            sessionId,
            assignmentId,
            studentId: assignedStudent.id,
            activityId: literacyActivity.id,
            difficulty: 'EASY' as const,
            status: 'COMPLETED' as const,
            startedAt: now,
            completedAt: now,
            responses: [
                {
                    questionId: questions[0].id,
                    selectedOptionId: questions[0].correctOptionId,
                    isCorrect: true,
                    retryCount: 0,
                    responseTimeMs: 1800,
                    answeredAt: now,
                },
                {
                    questionId: questions[1].id,
                    selectedOptionId: wrongOptQ2.id,
                    isCorrect: true, // Server must override this to false
                    retryCount: 2,
                    responseTimeMs: 3200,
                    answeredAt: now,
                },
            ],
        };

        const attemptRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send(payload);
        expect(attemptRes.status).toBe(201);
        expect(attemptRes.body.duplicate).toBe(false);
        expect(attemptRes.body.attempt.status).toBe('COMPLETED');
        expect(attemptRes.body.attempt.totalQuestions).toBe(questions.length);
        expect(attemptRes.body.attempt.correctCount).toBe(1);
        expect(attemptRes.body.attempt.retries).toBe(2);
        expect(attemptRes.body.attempt.accuracy).toBe(
            Number(((1 / questions.length) * 100).toFixed(1)),
        );
        expect(attemptRes.body.attempt.responses[1].isCorrect).toBe(false);

        // 4. Idempotent replay with same clientId returns 200 + duplicate: true
        const replayRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send(payload);
        expect(replayRes.status).toBe(200);
        expect(replayRes.body.duplicate).toBe(true);
        expect(replayRes.body.attempt.id).toBe(attemptRes.body.attempt.id);

        // 5. Assignment status updated to COMPLETED
        const updatedAssignment = await prisma.assignment.findUnique({
            where: { id: assignmentId },
        });
        expect(updatedAssignment?.status).toBe('COMPLETED');

        // 6. End session
        const endRes = await request(app)
            .patch(`/api/sessions/${sessionId}/end`)
            .set('Authorization', `Bearer ${aminaToken}`);
        expect(endRes.status).toBe(200);
        expect(endRes.body.session.endedAt).toBeTruthy();

        // 7. List student attempts includes the saved attempt
        const listRes = await request(app)
            .get(`/api/attempts/student/${assignedStudent.id}`)
            .set('Authorization', `Bearer ${aminaToken}`);
        expect(listRes.status).toBe(200);
        expect(
            listRes.body.attempts.some(
                (a: { id: string }) => a.id === attemptRes.body.attempt.id,
            ),
        ).toBe(true);
    });

    it('persists partial progress as INCOMPLETE on early exit', async () => {
        const firstQuestion = literacyActivity.questionsByDifficulty.EASY[0];
        const now = new Date().toISOString();

        const assignRes = await request(app)
            .post('/api/assignments')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
            });
        expect(assignRes.status).toBe(201);
        const assignmentId = assignRes.body.assignment.id as string;

        const incompleteRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                clientId: crypto.randomUUID(),
                assignmentId,
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
                status: 'INCOMPLETE',
                startedAt: now,
                completedAt: now,
                responses: [
                    {
                        questionId: firstQuestion.id,
                        selectedOptionId: firstQuestion.correctOptionId,
                        isCorrect: true,
                        retryCount: 0,
                        responseTimeMs: 1500,
                        answeredAt: now,
                    },
                ],
            });

        expect(incompleteRes.status).toBe(201);
        expect(incompleteRes.body.attempt.status).toBe('INCOMPLETE');
        expect(incompleteRes.body.attempt.responses).toHaveLength(1);

        const updatedAssignment = await prisma.assignment.findUnique({
            where: { id: assignmentId },
        });
        expect(updatedAssignment?.status).toBe('INCOMPLETE');
    });

    it('enforces educator-student authorization and rejects unauthenticated requests', async () => {
        const unauthRes = await request(app).post('/api/sessions').send({
            studentId: assignedStudent.id,
        });
        expect(unauthRes.status).toBe(401);

        const forbiddenSession = await request(app)
            .post('/api/sessions')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                studentId: unassignedStudentId,
                deviceId: 'tablet-unauth',
            });
        expect(forbiddenSession.status).toBe(403);

        const now = new Date().toISOString();
        const forbiddenAttempt = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                clientId: crypto.randomUUID(),
                studentId: unassignedStudentId,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
                status: 'INCOMPLETE',
                startedAt: now,
                completedAt: now,
                responses: [],
            });
        expect(forbiddenAttempt.status).toBe(403);

        const forbiddenList = await request(app)
            .get(`/api/attempts/student/${unassignedStudentId}`)
            .set('Authorization', `Bearer ${aminaToken}`);
        expect(forbiddenList.status).toBe(403);
    });

    it('rejects duplicate questionIds, incomplete COMPLETED submissions, difficulty mismatches, and preserves COMPLETED assignments', async () => {
        const now = new Date().toISOString();
        const questions = literacyActivity.questionsByDifficulty.EASY;
        expect(questions.length).toBeGreaterThanOrEqual(2);

        // 1. Reject duplicate questionId
        const dupRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                clientId: crypto.randomUUID(),
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
                status: 'INCOMPLETE',
                startedAt: now,
                completedAt: now,
                responses: [
                    {
                        questionId: questions[0].id,
                        selectedOptionId: questions[0].correctOptionId,
                        isCorrect: true,
                        retryCount: 0,
                        responseTimeMs: 500,
                        answeredAt: now,
                    },
                    {
                        questionId: questions[0].id,
                        selectedOptionId: questions[0].correctOptionId,
                        isCorrect: true,
                        retryCount: 0,
                        responseTimeMs: 500,
                        answeredAt: now,
                    },
                ],
            });
        expect(dupRes.status).toBe(400);

        // 2. Reject COMPLETED without full question coverage
        const partialCompletedRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                clientId: crypto.randomUUID(),
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
                status: 'COMPLETED',
                startedAt: now,
                completedAt: now,
                responses: [],
            });
        expect(partialCompletedRes.status).toBe(400);

        // 3. Reject difficulty mismatch against linked assignment & protect COMPLETED status
        const asgRes = await request(app)
            .post('/api/assignments')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
            });
        expect(asgRes.status).toBe(201);
        const assignmentId = asgRes.body.assignment.id as string;

        const wrongDiffRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                clientId: crypto.randomUUID(),
                assignmentId,
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'HARD',
                status: 'INCOMPLETE',
                startedAt: now,
                completedAt: now,
                responses: [],
            });
        expect(wrongDiffRes.status).toBe(400);

        const completeRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                clientId: crypto.randomUUID(),
                assignmentId,
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
                status: 'COMPLETED',
                startedAt: now,
                completedAt: now,
                responses: questions.map((q) => ({
                    questionId: q.id,
                    selectedOptionId: q.correctOptionId,
                    isCorrect: true,
                    retryCount: 0,
                    responseTimeMs: 400,
                    answeredAt: now,
                })),
            });
        expect(completeRes.status).toBe(201);

        // Delayed INCOMPLETE must not overwrite COMPLETED assignment
        const delayedIncompleteRes = await request(app)
            .post('/api/attempts')
            .set('Authorization', `Bearer ${aminaToken}`)
            .send({
                clientId: crypto.randomUUID(),
                assignmentId,
                studentId: assignedStudent.id,
                activityId: literacyActivity.id,
                difficulty: 'EASY',
                status: 'INCOMPLETE',
                startedAt: now,
                completedAt: now,
                responses: [],
            });
        expect(delayedIncompleteRes.status).toBe(201);

        const assignmentAfter = await prisma.assignment.findUnique({ where: { id: assignmentId } });
        expect(assignmentAfter?.status).toBe('COMPLETED');
    });
});