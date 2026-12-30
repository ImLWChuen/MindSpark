/**
 * client/src/service/learner_auth
 * Responsibility: Isolated at-home LEARNER login, session restoration, assignment queue
 * loading, and preference updates (respecting educator `sensoryLocked` policies).
 */
import type { Activity, Assignment, Student } from '@shared/models/index.js';
import { getOfflineDb } from '@data/database_adapter/index.js';
import {
  isLearnerSessionActive,
  learnerApiFetch,
  learnerTokenStorage,
  tokenStorage,
} from '@infra/authentication/index.js';

export interface LearnerVisualScheduleItem {
  id: string;
  label: string;
  iconCode?: string | null;
  sortOrder: number;
}

export interface LearnerVisualSchedule {
  id: string;
  title: string;
  items: LearnerVisualScheduleItem[];
}

export interface HydratedLearnerAssignment extends Assignment {
  activity: Activity;
}

export interface LearnerLoginResponse {
  token: string;
  refreshToken: string;
  student: Student;
}

export const learnerAuthService = {
  getCurrentLearner(): Student | null {
    if (!isLearnerSessionActive()) return null;
    return learnerTokenStorage.getLearner();
  },

  isActive(): boolean {
    return isLearnerSessionActive();
  },

  async loginWithUsernamePin(learnerUsername: string, quickPin: string): Promise<Student> {
    // Ensure educator session is never left active alongside a learner session
    tokenStorage.clear();
    const res = await learnerApiFetch<LearnerLoginResponse>('/learner-auth/login', {
      method: 'POST',
      body: JSON.stringify({
        learnerUsername: learnerUsername.trim().toLowerCase(),
        quickPin: quickPin.trim(),
      }),
    });
    learnerTokenStorage.setSession(res.token, res.refreshToken, res.student);
    return res.student;
  },

  async loginWithQrToken(qrToken: string): Promise<Student> {
    tokenStorage.clear();
    const res = await learnerApiFetch<LearnerLoginResponse>('/learner-auth/login', {
      method: 'POST',
      body: JSON.stringify({ qrToken: qrToken.trim() }),
    });
    learnerTokenStorage.setSession(res.token, res.refreshToken, res.student);
    return res.student;
  },

  async refreshMe(): Promise<Student> {
    const requestLearnerId = learnerTokenStorage.getLearner()?.id;
    const res = await learnerApiFetch<{ student: Student }>('/learner-auth/me');
    const current = learnerTokenStorage.getLearner();
    if (!requestLearnerId || (current && current.id === requestLearnerId)) {
      learnerTokenStorage.updateLearner(res.student);
    }
    return res.student;
  },

  async listMyAssignments(signal?: AbortSignal): Promise<HydratedLearnerAssignment[]> {
    const learner = learnerTokenStorage.getLearner();
    const studentId = learner?.id ?? '';
    const db = getOfflineDb();

    try {
      const res = await learnerApiFetch<{ assignments: HydratedLearnerAssignment[] }>(
        '/learner-auth/me/assignments',
        { signal },
      );
      // Stale-while-revalidate: cache top unfinished assignments + activities in Dexie for offline cold starts
      if (db && studentId) {
        try {
          const now = new Date().toISOString();
          const toCache = res.assignments.filter((item) => item.status !== 'COMPLETED').slice(0, 5);
          await db.transaction('rw', db.cachedAssignments, db.cachedActivities, async () => {
            await db.cachedAssignments.where('accountId').equals(studentId).delete();
            for (const item of toCache) {
              const { activity, ...assignment } = item;
              await db.cachedAssignments.put({
                key: `${studentId}::${assignment.id}`,
                accountId: studentId,
                studentId,
                assignment,
                updatedAt: now,
              });
              await db.cachedActivities.put({
                id: activity.id,
                code: activity.code,
                activity,
                updatedAt: now,
              });
            }
          });
        } catch {
          // Do not discard live server assignments if local cache persistence fails
        }
      }
      return res.assignments;
    } catch (err) {
      // Offline cold-start fallback from Dexie (scoped strictly to current studentId)
      if (db && studentId) {
        const cachedRows = await db.cachedAssignments
          .where('accountId')
          .equals(studentId)
          .toArray();
        if (cachedRows.length > 0) {
          const hydrated: HydratedLearnerAssignment[] = [];
          for (const row of cachedRows) {
            const actRow = await db.cachedActivities.get(row.assignment.activityId);
            if (actRow) {
              hydrated.push({
                ...row.assignment,
                activity: actRow.activity,
              });
            }
          }
          if (hydrated.length > 0) {
            return hydrated.sort((a, b) => a.queueOrder - b.queueOrder);
          }
        }
      }
      throw err;
    }
  },

  async updateMyPreferences(
    prefs: Partial<
      Pick<
        Student['preferences'],
        | 'audioEnabled'
        | 'animationEnabled'
        | 'celebrationSoundEnabled'
        | 'visualHighContrast'
        | 'sensoryConfig'
      >
    >,
  ): Promise<Student['preferences']> {
    const requestLearnerId = learnerTokenStorage.getLearner()?.id;
    const res = await learnerApiFetch<{ preferences: Student['preferences'] }>(
      '/learner-auth/me/preferences',
      {
        method: 'PATCH',
        body: JSON.stringify(prefs),
      },
    );
    const current = learnerTokenStorage.getLearner();
    if (current && (!requestLearnerId || current.id === requestLearnerId)) {
      learnerTokenStorage.updateLearner({
        ...current,
        preferences: res.preferences,
      });
    }
    return res.preferences;
  },

  logout(): void {
    learnerTokenStorage.clear();
    void fetch('/api/learner-auth/logout', { method: 'POST' }).catch(() => {
      // Ignore network errors on stateless logout
    });
  },

  async listMyVisualSchedules(signal?: AbortSignal): Promise<LearnerVisualSchedule[]> {
    try {
      const res = await learnerApiFetch<{ schedules: LearnerVisualSchedule[] }>(
        '/learner-auth/me/visual-schedules',
        { signal },
      );
      return res.schedules ?? [];
    } catch {
      return [];
    }
  },

  async sendCaregiverNote(message: string, authorName?: string): Promise<void> {
    await learnerApiFetch('/learner-auth/me/caregiver-notes', {
      method: 'POST',
      body: JSON.stringify({
        message: message.trim(),
        ...(authorName?.trim() ? { authorName: authorName.trim() } : {}),
      }),
    });
  },
};
