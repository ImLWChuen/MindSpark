import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  type Attempt,
  type RewardTransaction,
  type Student,
  type User,
} from '../src/shared/models/index.js';

describe('Domain Models (Logical View)', () => {
  it('confirms Student has no email or password field', () => {
    const student: Student = {
      id: 'stu-1',
      displayName: 'Aiman',
      avatarColor: '#2563EB',
      isActive: true,
      preferences: DEFAULT_PREFERENCES,
      assignedEducators: ['edu-1'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    expect('email' in student).toBe(false);
    expect('password' in student).toBe(false);
    expect('passwordHash' in student).toBe(false);
    expect(student.assignedEducators).toEqual(['edu-1']);
  });

  it('supports User roles ADMIN and EDUCATOR', () => {
    const admin: User = {
      id: 'usr-1',
      username: 'admin',
      email: 'admin@ppdk.usm.my',
      fullName: 'PPDK Admin',
      role: 'ADMIN',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    expect(admin.role).toBe('ADMIN');
  });

  it('tracks clientId UUID and syncState on Attempt and PROVISIONAL/CONFIRMED on RewardTransaction', () => {
    const attempt: Attempt = {
      id: 'att-1',
      clientId: '550e8400-e29b-41d4-a716-446655440000',
      studentId: 'stu-1',
      activityId: 'act-1',
      difficulty: 'EASY',
      status: 'COMPLETED',
      totalQuestions: 2,
      correctCount: 2,
      accuracy: 100,
      retries: 0,
      responses: [],
      startedAt: new Date().toISOString(),
      syncState: 'PENDING_SYNC',
    };

    const reward: RewardTransaction = {
      id: 'rew-1',
      studentId: 'stu-1',
      attemptId: 'att-1',
      rewardType: 'STAR',
      amount: 3,
      status: 'PROVISIONAL',
      createdAt: new Date().toISOString(),
    };

    expect(attempt.syncState).toBe('PENDING_SYNC');
    expect(reward.status).toBe('PROVISIONAL');
  });
});
