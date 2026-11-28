/**
 * client/src/service/profile_service
 * Responsibility: Client-side orchestration for authentication, student profiles,
 * sensory preferences, and educator-student access management (UC-01..UC-06).
 */
import { z } from 'zod';
import type {
  CreateStudentInput,
  CreateUserInput,
  Preference,
  Student,
  UpdateStudentInput,
  UpdateUserInput,
  User,
} from '@shared/models/index.js';
import type { LoginResponse } from '@shared/types/auth.types.js';
import { apiFetch, tokenStorage } from '@infra/authentication/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

export const studentFormSchema = z.object({
  displayName: z.string().trim().min(1, 'Student name is required').max(80),
  ageGroup: z.string().trim().max(20).optional(),
  avatarColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color')
    .optional(),
  notes: z.string().trim().max(500).optional(),
});

export const educatorFormSchema = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(40),
  email: z.string().trim().email('Valid email required'),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});

export const preferenceSchema = z.object({
  audioEnabled: z.boolean(),
  animationEnabled: z.boolean(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
  rewardsEnabled: z.boolean(),
  celebrationSoundEnabled: z.boolean(),
  visualHighContrast: z.boolean(),
});

export const profileService = {
  async login(username: string, password: string): Promise<User> {
    const res = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    tokenStorage.setSession(res.token, res.refreshToken, res.user);
    clientLogger.info('Educator/Admin logged in', {
      username: res.user.username,
      role: res.user.role,
    });
    return res.user;
  },

  logout(): void {
    tokenStorage.clear();
    clientLogger.info('User logged out');
  },

  getCurrentUser(): User | null {
    return tokenStorage.getUser();
  },

  // UC-02: Assigned Student Profiles
  async listStudents(): Promise<Student[]> {
    const res = await apiFetch<{ students: Student[] }>('/students');
    return res.students;
  },

  async createStudent(input: CreateStudentInput): Promise<Student> {
    const validated = studentFormSchema.parse(input);
    const res = await apiFetch<{ student: Student }>('/students', {
      method: 'POST',
      body: JSON.stringify(validated),
    });
    return res.student;
  },

  async updateStudent(studentId: string, input: UpdateStudentInput): Promise<Student> {
    const res = await apiFetch<{ student: Student }>(`/students/${studentId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.student;
  },

  // UC-03: Preference Lookup & Update
  async getStudentPreferences(studentId: string): Promise<Preference> {
    const res = await apiFetch<{ preferences: Preference }>(`/students/${studentId}/preferences`);
    return res.preferences;
  },

  async updateStudentPreferences(
    studentId: string,
    prefs: Partial<Preference>,
  ): Promise<Preference> {
    const res = await apiFetch<{ preferences: Preference }>(`/students/${studentId}/preferences`, {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
    return res.preferences;
  },

  // UC-05: Admin Educator Accounts
  async listEducators(): Promise<User[]> {
    const res = await apiFetch<{ educators: User[] }>('/admin/educators');
    return res.educators;
  },

  async createEducator(input: Omit<CreateUserInput, 'role'>): Promise<User> {
    const validated = educatorFormSchema.parse(input);
    const res = await apiFetch<{ educator: User }>('/admin/educators', {
      method: 'POST',
      body: JSON.stringify(validated),
    });
    return res.educator;
  },

  async updateEducator(educatorId: string, input: UpdateUserInput): Promise<User> {
    const res = await apiFetch<{ educator: User }>(`/admin/educators/${educatorId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.educator;
  },

  // UC-06: Admin Access Permissions
  async listAllStudentsAdmin(): Promise<Student[]> {
    const res = await apiFetch<{ students: Student[] }>('/admin/students');
    return res.students;
  },

  async assignStudentToEducator(educatorId: string, studentId: string): Promise<void> {
    await apiFetch('/admin/permissions/assign', {
      method: 'POST',
      body: JSON.stringify({ educatorId, studentId }),
    });
  },

  async unassignStudentFromEducator(educatorId: string, studentId: string): Promise<void> {
    await apiFetch('/admin/permissions/unassign', {
      method: 'POST',
      body: JSON.stringify({ educatorId, studentId }),
    });
  },
};
