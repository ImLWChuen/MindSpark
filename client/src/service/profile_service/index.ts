/**
 * client/src/service/profile_service
 * Responsibility: Client-side orchestration for authentication, registration, password recovery,
 * OAuth sign-in, student profiles, sensory preferences, and educator-student access (UC-01..UC-06).
 */
import { z } from 'zod';
import type {
  CreateStudentInput,
  CreateUserInput,
  Preference,
  Session,
  Student,
  UpdateStudentInput,
  UpdateUserInput,
  User,
} from '@shared/models/index.js';
import type {
  LoginResponse,
  OAuthConsentRequiredResponse,
  OAuthLinkRequiredResponse,
  OAuthPendingResponse,
  OAuthProvidersConfig,
  RegisterEducatorRequest,
  RegisterEducatorResponse,
} from '@shared/types/auth.types.js';
import { localCache, type ActiveSessionRecord } from '@data/local_cache/index.js';
export type { ActiveSessionRecord };
import { syncQueue } from '@data/sync_queue/index.js';
import { apiFetch, tokenStorage } from '@infra/authentication/index.js';
import { clientConfig } from '@infra/configuration/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import { syncManager } from '@service/sync_manager/index.js';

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
  email: z.string().trim().email('Enter a valid email address'),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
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

export type OAuthOutcome =
  | { outcome: 'SESSION'; user: User }
  | { outcome: 'PENDING'; message: string }
  | { outcome: 'LINK_REQUIRED'; data: OAuthLinkRequiredResponse }
  | { outcome: 'CONSENT_REQUIRED'; data: OAuthConsentRequiredResponse };

async function postOAuthToken(
  endpoint: '/auth/google' | '/auth/apple',
  body: Record<string, unknown>,
): Promise<OAuthOutcome> {
  const response = await fetch(`${clientConfig.apiBaseUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => ({}));

  if (response.status === 428 && payload?.code === 'CONSENT_REQUIRED') {
    return { outcome: 'CONSENT_REQUIRED', data: payload as OAuthConsentRequiredResponse };
  }

  if (response.status === 409 && payload?.code === 'LINK_REQUIRED') {
    return { outcome: 'LINK_REQUIRED', data: payload as OAuthLinkRequiredResponse };
  }

  if (response.status === 202 && payload?.status === 'PENDING') {
    return { outcome: 'PENDING', message: (payload as OAuthPendingResponse).message };
  }

  if (!response.ok) {
    throw new ApiClientError(response.status, payload);
  }

  const session = payload as LoginResponse;
  tokenStorage.setSession(session.token, session.refreshToken, session.user);
  return { outcome: 'SESSION', user: session.user };
}

let inFlightStudentsRequest: Promise<Student[]> | null = null;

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

  async registerEducator(input: RegisterEducatorRequest): Promise<RegisterEducatorResponse> {
    const validated = educatorFormSchema.parse(input);
    return apiFetch<RegisterEducatorResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        ...validated,
        termsAccepted: input.termsAccepted,
        privacyAccepted: input.privacyAccepted,
      }),
    });
  },

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim() }),
    });
  },

  async updateProfile(
    input:
      | string
      | {
          fullName?: string;
          title?: string | null;
          titlePlacement?: 'before' | 'after' | 'none' | null;
          avatarUrl?: string | null;
          dateOfBirth?: string | null;
          homeAddress?: string | null;
          nationality?: string | null;
          qualifications?: string | null;
          gender?: string | null;
          officePhone?: string | null;
          personalPhone?: string | null;
          roomNumber?: string | null;
        },
  ): Promise<User> {
    const payload = typeof input === 'string' ? { fullName: input } : { ...input };
    if (payload.fullName !== undefined) {
      const trimmed = payload.fullName.trim();
      if (trimmed.length < 2) {
        throw new Error('Display name must be at least 2 characters.');
      }
      payload.fullName = trimmed;
    }
    const res = await apiFetch<{ user: User }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const accessToken = tokenStorage.getAccessToken() ?? '';
    const refreshToken = tokenStorage.getRefreshToken() ?? '';
    if (accessToken || refreshToken) {
      tokenStorage.setSession(accessToken, refreshToken, res.user);
    }
    return res.user;
  },

  async refreshCurrentUser(): Promise<User> {
    const res = await apiFetch<{ user: User }>('/auth/me');
    const accessToken = tokenStorage.getAccessToken() ?? '';
    const refreshToken = tokenStorage.getRefreshToken() ?? '';
    if (accessToken || refreshToken) {
      tokenStorage.setSession(accessToken, refreshToken, res.user);
    }
    return res.user;
  },

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
  },

  async getOAuthProviders(): Promise<OAuthProvidersConfig> {
    return apiFetch<OAuthProvidersConfig>('/auth/providers');
  },

  async signInWithGoogle(
    idToken: string,
    consent?: { termsAccepted?: boolean; privacyAccepted?: boolean },
  ): Promise<OAuthOutcome> {
    return postOAuthToken('/auth/google', { idToken, ...consent });
  },

  async signInWithApple(
    idToken: string,
    fullName?: string,
    consent?: { termsAccepted?: boolean; privacyAccepted?: boolean },
  ): Promise<OAuthOutcome> {
    return postOAuthToken('/auth/apple', { idToken, fullName, ...consent });
  },

  async completeOAuthRegistration(consentToken: string): Promise<OAuthPendingResponse> {
    return apiFetch<OAuthPendingResponse>('/auth/complete-oauth-registration', {
      method: 'POST',
      body: JSON.stringify({
        consentToken,
        termsAccepted: true,
        privacyAccepted: true,
      }),
    });
  },

  async linkProviderAccount(linkToken: string, password: string): Promise<User> {
    const res = await apiFetch<LoginResponse>('/auth/link-provider', {
      method: 'POST',
      body: JSON.stringify({ linkToken, password }),
    });
    tokenStorage.setSession(res.token, res.refreshToken, res.user);
    return res.user;
  },

  logout(): void {
    const current = tokenStorage.getUser();
    if (current) {
      localCache.clearUserCache(current.id);
      syncQueue.clearUser(current.id);
    }
    tokenStorage.clear();
    clientLogger.info('User logged out');
  },

  getCurrentUser(): User | null {
    return tokenStorage.getUser();
  },

  getDeviceId(): string {
    return localCache.getOrCreateDeviceId();
  },

  // UC-02: Assigned Student Profiles (with in-flight dedupe + offline local cache fallback)
  async listStudentsWithMeta(): Promise<{
    students: Student[];
    fromCache: boolean;
    cachedAt?: string;
  }> {
    const userId = tokenStorage.getUser()?.id;
    try {
      if (!inFlightStudentsRequest) {
        inFlightStudentsRequest = apiFetch<{ students: Student[] }>('/students')
          .then((res) => res.students)
          .finally(() => {
            inFlightStudentsRequest = null;
          });
      }
      const students = await inFlightStudentsRequest;
      if (userId) {
        localCache.saveAssignedStudents(userId, students);
      }
      return { students, fromCache: false };
    } catch (err) {
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      if (userId) {
        const cached = localCache.getAssignedStudents(userId);
        if (cached) {
          clientLogger.warn('Loaded assigned students from local cache (offline fallback)', {
            count: cached.students.length,
          });
          return { students: cached.students, fromCache: true, cachedAt: cached.cachedAt };
        }
      }
      throw err;
    }
  },

  async listStudents(): Promise<Student[]> {
    const result = await this.listStudentsWithMeta();
    return result.students;
  },

  async createStudent(input: CreateStudentInput): Promise<Student> {
    const validated = studentFormSchema.parse(input);
    const res = await apiFetch<{ student: Student }>('/students', {
      method: 'POST',
      body: JSON.stringify(validated),
    });
    const userId = tokenStorage.getUser()?.id;
    if (userId) {
      localCache.upsertCachedStudent(userId, res.student);
    }
    return res.student;
  },

  async updateStudent(studentId: string, input: UpdateStudentInput): Promise<Student> {
    const res = await apiFetch<{ student: Student }>(`/students/${studentId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    const userId = tokenStorage.getUser()?.id;
    if (userId) {
      localCache.upsertCachedStudent(userId, res.student);
    }
    return res.student;
  },

  // UC-03: Preference Lookup & Update (with offline queue fallback)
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
    const userId = tokenStorage.getUser()?.id;
    if (userId) {
      const cached = localCache.getAssignedStudents(userId);
      const match = cached?.students.find((s) => s.id === studentId);
      if (match) {
        localCache.upsertCachedStudent(userId, { ...match, preferences: res.preferences });
      }
    }
    return res.preferences;
  },

  async updateStudentPreferencesResilient(
    student: Student,
    prefs: Partial<Preference>,
  ): Promise<{ preferences: Preference; queuedOffline: boolean }> {
    const merged: Preference = { ...student.preferences, ...prefs };
    const userId = tokenStorage.getUser()?.id;
    try {
      const saved = await this.updateStudentPreferences(student.id, prefs);
      return { preferences: saved, queuedOffline: false };
    } catch (err) {
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      if (userId) {
        localCache.upsertCachedStudent(userId, { ...student, preferences: merged });
        syncQueue.enqueuePreferenceUpdate(userId, student.id, prefs);
        syncManager.notifyChanged(userId);
        return { preferences: merged, queuedOffline: true };
      }
      throw err;
    }
  },

  // UC-04: Select Student for Learning Session (tablet/device binding)
  async getActiveLearningSession(): Promise<ActiveSessionRecord | null> {
    const userId = tokenStorage.getUser()?.id;
    const deviceId = this.getDeviceId();
    try {
      const res = await apiFetch<{ activeSession: ActiveSessionRecord | null }>(
        `/sessions/active?deviceId=${encodeURIComponent(deviceId)}`,
      );
      if (userId) {
        if (res.activeSession) {
          localCache.saveActiveSession(userId, res.activeSession);
        } else {
          const cached = localCache.getActiveSession(userId);
          if (cached?.pendingSync) {
            return cached;
          }
          localCache.clearActiveSession(userId);
        }
      }
      return res.activeSession;
    } catch (err) {
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      return userId ? localCache.getActiveSession(userId) : null;
    }
  },

  async startLearningSession(student: Student): Promise<ActiveSessionRecord> {
    const user = tokenStorage.getUser();
    const deviceId = this.getDeviceId();
    try {
      const res = await apiFetch<{ session: Session; student: Student }>('/sessions', {
        method: 'POST',
        body: JSON.stringify({ studentId: student.id, deviceId }),
      });
      const record: ActiveSessionRecord = {
        session: res.session,
        student: res.student,
        pendingSync: false,
      };
      if (user) {
        localCache.saveActiveSession(user.id, record);
      }
      clientLogger.info('Started supervised learning session', {
        sessionId: res.session.id,
        studentId: res.student.id,
        deviceId,
      });
      return record;
    } catch (err) {
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      if (!user) throw err;
      const provisional: ActiveSessionRecord = {
        session: {
          id: `offline-session-${Date.now().toString(36)}`,
          studentId: student.id,
          educatorId: user.id,
          deviceId,
          startedAt: new Date().toISOString(),
        },
        student,
        pendingSync: true,
      };
      localCache.saveActiveSession(user.id, provisional);
      syncQueue.enqueueStartSession(user.id, student.id, deviceId);
      syncManager.notifyChanged(user.id);
      return provisional;
    }
  },

  async endLearningSession(sessionId: string): Promise<void> {
    const userId = tokenStorage.getUser()?.id;
    if (userId) {
      localCache.clearActiveSession(userId);
    }
    if (sessionId.startsWith('offline-session-')) {
      return;
    }
    try {
      await apiFetch<{ session: Session }>(`/sessions/${sessionId}/end`, {
        method: 'POST',
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      if (userId) {
        syncQueue.enqueueEndSession(userId, sessionId);
        syncManager.notifyChanged(userId);
      }
    }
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

  async approveEducator(educatorId: string): Promise<User> {
    const res = await apiFetch<{ educator: User }>(`/admin/educators/${educatorId}/approve`, {
      method: 'POST',
    });
    return res.educator;
  },

  async rejectEducator(educatorId: string): Promise<User> {
    const res = await apiFetch<{ educator: User }>(`/admin/educators/${educatorId}/reject`, {
      method: 'POST',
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

syncManager.registerHandler('UPDATE_PREFERENCES', async (item) => {
  if (item.type !== 'UPDATE_PREFERENCES') return;
  await profileService.updateStudentPreferences(item.studentId, item.payload);
});

syncManager.registerHandler('START_SESSION', async (item) => {
  if (item.type !== 'START_SESSION') return;
  const res = await apiFetch<{ session: Session; student: Student }>('/sessions', {
    method: 'POST',
    body: JSON.stringify({ studentId: item.studentId, deviceId: item.deviceId }),
  });
  localCache.saveActiveSession(item.userId, {
    session: res.session,
    student: res.student,
    pendingSync: false,
  });
});

syncManager.registerHandler('END_SESSION', async (item) => {
  if (item.type !== 'END_SESSION') return;
  await apiFetch<{ session: Session }>(`/sessions/${item.sessionId}/end`, {
    method: 'POST',
  });
});
