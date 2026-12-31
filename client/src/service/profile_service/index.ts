/**
 * client/src/service/profile_service
 * Responsibility: Client-side orchestration for authentication, registration, password recovery,
 * OAuth sign-in, student profiles, sensory preferences, and educator-student access (UC-01..UC-06).
 */
import { z } from 'zod';
import type {
  CreateStudentInput,
  CreateUserInput,
  EmailNotificationPreferences,
  Preference,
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
import type { AdminAuditLogListResponse } from '@shared/types/api.types.js';
import { apiFetch, tokenStorage } from '@infra/authentication/index.js';
import { clientConfig } from '@infra/configuration/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import {
  cacheStudentPreference,
  cacheStudentProfiles,
  getCachedStudentPreference,
  getCachedStudentProfiles,
} from '@data/local_cache/index.js';
import { offlineSyncManager } from '@service/sync_manager/index.js';
import {
  getAgeTierValidationError,
  type DevelopmentalTier,
  type SensoryProfileAuditEntry,
  type StudentTierAuditEntry,
} from '@shared/models/index.js';

export const accommodationsSchema = z.object({
  spokenInstructions: z.boolean().optional(),
  visualPrompts: z.boolean().optional(),
  repeatInstructions: z.boolean().optional(),
  reducedAnswerChoices: z.boolean().optional(),
  additionalResponseTimeMs: z.number().int().min(0).max(30000).optional(),
  simplifiedWording: z.boolean().optional(),
  tapOnlyInteraction: z.boolean().optional(),
  optionalDragInteraction: z.boolean().optional(),
});

const SAFE_AVATAR_DATA_URI_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const avatarValueSchema = z
  .string()
  .trim()
  .refine(
    (v) => v.length <= 12 || (v.length <= 1_500_000 && SAFE_AVATAR_DATA_URI_RE.test(v)),
    'Profile picture must be a preset graphic or a valid JPEG, PNG, or WebP image under 1.5 MB.',
  );

const POSITIVE_AGE_RE = /^[1-9]\d*$/;

const studentAgeSchema = z
  .string()
  .trim()
  .refine((v) => {
    if (v === '') return true;
    if (!POSITIVE_AGE_RE.test(v)) return false;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 120;
  }, 'Age must be a positive whole number greater than 0.')
  .optional();

export const studentFormSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Student name is required').max(80),
    ageGroup: studentAgeSchema,
    developmentalTier: z.enum(['KINDERGARTEN', 'PRIMARY', 'TEEN']).optional(),
    schoolLevel: z.string().trim().max(40).optional(),
    audioCuesRequired: z.boolean().optional(),
    accommodations: accommodationsSchema.optional(),
    classroomGroup: z.string().trim().max(80).optional(),
    avatarEmoji: avatarValueSchema.optional(),
    avatarColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color')
      .optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    const tierError = getAgeTierValidationError(data.ageGroup, data.developmentalTier);
    if (tierError) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['developmentalTier'],
        message: tierError,
      });
    }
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
  endpoint: '/auth/google' | '/auth/apple' | '/auth/oauth-handoff',
  body: Record<string, unknown>,
  options?: { credentials?: RequestCredentials },
): Promise<OAuthOutcome> {
  const response = await fetch(`${clientConfig.apiBaseUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: options?.credentials,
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
  void offlineSyncManager.handleAccountSwitch(session.user.id).catch(() => {});
  return { outcome: 'SESSION', user: session.user };
}

export const profileService = {
  async login(username: string, password: string): Promise<User> {
    const res = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    tokenStorage.setSession(res.token, res.refreshToken, res.user);
    void offlineSyncManager.handleAccountSwitch(res.user.id).catch(() => {});
    clientLogger.info('Educator/Admin logged in', {
      username: res.user.username,
      role: res.user.role,
    });
    return res.user;
  },

  async issueStaffQrToken(): Promise<{ qrToken: string; expiresAt: string }> {
    return apiFetch<{ qrToken: string; expiresAt: string }>('/auth/me/qr-token', {
      method: 'POST',
    });
  },

  async loginWithQrToken(qrToken: string): Promise<User> {
    const res = await apiFetch<LoginResponse>('/auth/qr-login', {
      method: 'POST',
      body: JSON.stringify({ qrToken: qrToken.trim() }),
    });
    tokenStorage.setSession(res.token, res.refreshToken, res.user);
    void offlineSyncManager.handleAccountSwitch(res.user.id).catch(() => {});
    clientLogger.info('Educator/Admin logged in via QR', {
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
          emailNotifications?: Partial<EmailNotificationPreferences>;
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

  async redeemOAuthHandoff(code: string): Promise<OAuthOutcome> {
    return postOAuthToken('/auth/oauth-handoff', { code }, { credentials: 'include' });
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

  async linkExistingAccountWithConsent(
    consentToken: string,
    username: string,
    password: string,
  ): Promise<User> {
    const res = await apiFetch<LoginResponse>('/auth/link-provider', {
      method: 'POST',
      body: JSON.stringify({ consentToken, username: username.trim(), password }),
    });
    tokenStorage.setSession(res.token, res.refreshToken, res.user);
    return res.user;
  },

  async linkGoogleAccount(idToken: string): Promise<User> {
    const res = await apiFetch<{ user: User }>('/auth/me/link-google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    });
    const accessToken = tokenStorage.getAccessToken() ?? '';
    const refreshToken = tokenStorage.getRefreshToken() ?? '';
    if (accessToken || refreshToken) {
      tokenStorage.setSession(accessToken, refreshToken, res.user);
    }
    return res.user;
  },

  logout(): void {
    tokenStorage.clear();
    void offlineSyncManager.handleAccountSwitch(null).catch(() => {});
    clientLogger.info('User logged out');
  },

  getCurrentUser(): User | null {
    const token = tokenStorage.getAccessToken();
    const user = tokenStorage.getUser();
    if (!token || !user) {
      if (user && !token) {
        tokenStorage.clear();
      }
      return null;
    }
    return user;
  },

  // UC-02: Assigned Student Profiles (with Dexie offline cache fallback)
  async listStudents(): Promise<Student[]> {
    const requestAccountId = tokenStorage.getUser()?.id ?? 'anonymous';
    try {
      const res = await apiFetch<{ students: Student[] }>('/students');
      if ((tokenStorage.getUser()?.id ?? 'anonymous') === requestAccountId) {
        void cacheStudentProfiles(requestAccountId, res.students).catch(() => {});
      }
      return res.students;
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        throw err;
      }
      const cached = await getCachedStudentProfiles(requestAccountId);
      if (cached.length > 0) return cached;
      throw err;
    }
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

  async listTierHistory(studentId: string): Promise<StudentTierAuditEntry[]> {
    const res = await apiFetch<{ history: StudentTierAuditEntry[] }>(
      `/students/${encodeURIComponent(studentId)}/tier-history`,
    );
    return res.history;
  },

  async listSensoryHistory(studentId: string): Promise<SensoryProfileAuditEntry[]> {
    const res = await apiFetch<{ history: SensoryProfileAuditEntry[] }>(
      `/students/${encodeURIComponent(studentId)}/sensory-history`,
    );
    return res.history;
  },

  async configureQuickAccess(
    studentId: string,
    input: {
      quickPin?: string;
      quickPinType?: 'EMOJI_PIN' | 'NUMERIC_PIN' | 'USERNAME_PIN';
      learnerUsername?: string;
      issueQrToken?: boolean;
    },
  ): Promise<{ qrToken?: string; quickPinType?: string; learnerUsername?: string }> {
    return apiFetch(`/students/${encodeURIComponent(studentId)}/quick-access`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async verifyLearnerQuickEntry(input: {
    studentId?: string;
    learnerUsername?: string;
    quickPin?: string;
    qrToken?: string;
  }): Promise<Student> {
    const res = await apiFetch<{ student: Student }>('/students/quick-entry/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.student;
  },

  // UC-03: Preference Lookup & Update (with Sensory Config & Lock)
  async getStudentPreferences(studentId: string): Promise<Preference> {
    const requestAccountId = tokenStorage.getUser()?.id ?? 'anonymous';
    try {
      const res = await apiFetch<{ preferences: Preference }>(`/students/${studentId}/preferences`);
      if ((tokenStorage.getUser()?.id ?? 'anonymous') === requestAccountId) {
        void cacheStudentPreference(requestAccountId, studentId, res.preferences).catch(() => {});
      }
      return res.preferences;
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        throw err;
      }
      const cached = await getCachedStudentPreference(requestAccountId, studentId);
      if (cached) return cached;
      throw err;
    }
  },

  async updateStudentPreferences(
    studentId: string,
    prefs: Partial<Preference> & {
      isLearnerInitiated?: boolean;
      educatorOverride?: boolean;
      reason?: string;
    },
  ): Promise<Preference> {
    const requestAccountId = tokenStorage.getUser()?.id ?? 'anonymous';
    const res = await apiFetch<{ preferences: Preference }>(`/students/${studentId}/preferences`, {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
    if ((tokenStorage.getUser()?.id ?? 'anonymous') === requestAccountId) {
      void cacheStudentPreference(requestAccountId, studentId, res.preferences).catch(() => {});
    }
    return res.preferences;
  },

  async overrideStudentTier(
    studentId: string,
    developmentalTier: DevelopmentalTier,
    tierOverrideReason?: string,
  ): Promise<Student> {
    return this.updateStudent(studentId, { developmentalTier, tierOverrideReason });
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

  async revokeEducator(educatorId: string): Promise<User> {
    const res = await apiFetch<{ educator: User }>(`/admin/educators/${educatorId}/revoke`, {
      method: 'POST',
    });
    return res.educator;
  },

  async restoreEducator(educatorId: string): Promise<User> {
    const res = await apiFetch<{ educator: User }>(`/admin/educators/${educatorId}/restore`, {
      method: 'POST',
    });
    return res.educator;
  },

  async deleteEducatorPermanently(educatorId: string): Promise<void> {
    await apiFetch<{ deleted: boolean }>(`/admin/educators/${educatorId}`, {
      method: 'DELETE',
    });
  },

  // UC-06: Admin Access Permissions
  async listAllStudentsAdmin(): Promise<Student[]> {
    const res = await apiFetch<{ students: Student[] }>('/admin/students');
    return res.students;
  },

  async revokeStudentAccess(studentId: string): Promise<Student> {
    const res = await apiFetch<{ student: Student }>(`/admin/students/${studentId}/revoke`, {
      method: 'POST',
    });
    return res.student;
  },

  async restoreStudentAccess(studentId: string): Promise<Student> {
    const res = await apiFetch<{ student: Student }>(`/admin/students/${studentId}/restore`, {
      method: 'POST',
    });
    return res.student;
  },

  async deleteStudentPermanently(studentId: string): Promise<void> {
    await apiFetch<{ deleted: boolean }>(`/admin/students/${studentId}`, {
      method: 'DELETE',
    });
  },

  async revokeAllStudentEducators(studentId: string): Promise<Student> {
    const res = await apiFetch<{ student: Student }>(
      `/admin/students/${studentId}/permissions/revoke-all`,
      { method: 'POST' },
    );
    return res.student;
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

  async listAuditLogs(options?: {
    limit?: number;
    action?: string;
    q?: string;
  }): Promise<AdminAuditLogListResponse> {
    const params = new URLSearchParams();
    if (options?.limit) params.set('limit', String(options.limit));
    if (options?.action) params.set('action', options.action);
    if (options?.q) params.set('q', options.q);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return apiFetch<AdminAuditLogListResponse>(`/admin/audit-logs${suffix}`);
  },
};
