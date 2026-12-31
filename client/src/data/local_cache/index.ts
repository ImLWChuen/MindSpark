/**
 * client/src/data/local_cache
 * Responsibility: Local IndexedDB (Dexie) cache for student profiles, sensory preferences,
 * activity catalog, queued assignments, required media, and session checkpoints.
 * Enforces strict account partitioning so switching accounts never exposes another learner's cache.
 */
import type {
  Activity,
  Assignment,
  LessonAssetRecord,
  Preference,
  Student,
} from '@shared/models/index.js';
import {
  getOfflineDb,
  type CachedMediaRecord,
  type SessionCheckpointRecord,
} from '../database_adapter/index.js';

export const CLIENT_LOCAL_CACHE_PACKAGE = 'data.local_cache';

// Safe in-memory fallback when IndexedDB is unavailable (e.g. private browsing / restricted JSDOM)
const memProfiles = new Map<string, Student[]>();
const memPreferences = new Map<string, Preference>();
const memAssignments = new Map<string, Assignment[]>();
const memActivities = new Map<string, Activity>();
const memMedia = new Map<string, CachedMediaRecord>();
const memCheckpoints = new Map<string, SessionCheckpointRecord>();

export async function cacheStudentProfiles(accountId: string, students: Student[]): Promise<void> {
  memProfiles.set(accountId, [...students]);
  const db = getOfflineDb();
  if (!db) return;

  const now = new Date().toISOString();
  await db.transaction('rw', db.cachedProfiles, db.cachedPreferences, async () => {
    await db.cachedProfiles.where('accountId').equals(accountId).delete();
    await db.cachedProfiles.bulkPut(
      students.map((student) => ({
        key: `${accountId}::${student.id}`,
        accountId,
        studentId: student.id,
        student,
        updatedAt: now,
      })),
    );
    await db.cachedPreferences.bulkPut(
      students.map((student) => ({
        key: `${accountId}::${student.id}`,
        accountId,
        studentId: student.id,
        preference: student.preferences,
        updatedAt: now,
      })),
    );
  });
}

export async function getCachedStudentProfiles(accountId: string): Promise<Student[]> {
  const db = getOfflineDb();
  if (!db) {
    return [...(memProfiles.get(accountId) ?? [])];
  }
  const rows = await db.cachedProfiles.where('accountId').equals(accountId).toArray();
  return rows.map((r) => r.student);
}

export async function cacheStudentPreference(
  accountId: string,
  studentId: string,
  preference: Preference,
): Promise<void> {
  const key = `${accountId}::${studentId}`;
  const now = new Date().toISOString();
  memPreferences.set(key, preference);
  const existingMemProfiles = memProfiles.get(accountId);
  if (existingMemProfiles) {
    memProfiles.set(
      accountId,
      existingMemProfiles.map((s) => (s.id === studentId ? { ...s, preferences: preference } : s)),
    );
  }
  const db = getOfflineDb();
  if (!db) return;
  await db.transaction('rw', db.cachedPreferences, db.cachedProfiles, async () => {
    await db.cachedPreferences.put({
      key,
      accountId,
      studentId,
      preference,
      updatedAt: now,
    });
    const cachedProfile = await db.cachedProfiles.get(key);
    if (cachedProfile) {
      await db.cachedProfiles.put({
        ...cachedProfile,
        student: { ...cachedProfile.student, preferences: preference },
        updatedAt: now,
      });
    }
  });
}

export async function getCachedStudentPreference(
  accountId: string,
  studentId: string,
): Promise<Preference | null> {
  const key = `${accountId}::${studentId}`;
  const db = getOfflineDb();
  if (!db) {
    return memPreferences.get(key) ?? null;
  }
  const row = await db.cachedPreferences.get(key);
  return row?.preference ?? null;
}

export async function cacheStudentAssignments(
  accountId: string,
  studentId: string,
  assignments: Assignment[],
): Promise<void> {
  memAssignments.set(`${accountId}::${studentId}`, [...assignments]);
  const db = getOfflineDb();
  if (!db) return;

  const now = new Date().toISOString();
  await db.transaction('rw', db.cachedAssignments, async () => {
    const existing = await db.cachedAssignments
      .where('accountId')
      .equals(accountId)
      .filter((r) => r.studentId === studentId)
      .primaryKeys();
    if (existing.length > 0) {
      await db.cachedAssignments.bulkDelete(existing);
    }
    await db.cachedAssignments.bulkPut(
      assignments.map((assignment) => ({
        key: `${accountId}::${assignment.id}`,
        accountId,
        studentId,
        assignment,
        updatedAt: now,
      })),
    );
  });
}

export async function getCachedStudentAssignments(
  accountId: string,
  studentId: string,
): Promise<Assignment[]> {
  const db = getOfflineDb();
  if (!db) {
    return [...(memAssignments.get(`${accountId}::${studentId}`) ?? [])];
  }
  const rows = await db.cachedAssignments
    .where('accountId')
    .equals(accountId)
    .filter((r) => r.studentId === studentId)
    .toArray();
  return rows.map((r) => r.assignment).sort((a, b) => a.queueOrder - b.queueOrder);
}

function mergeActivityWithCachedFull(incoming: Activity, existing?: Activity): Activity {
  if (incoming.isSummary && existing && !existing.isSummary) {
    return {
      ...incoming,
      isSummary: false,
      questionsByDifficulty: existing.questionsByDifficulty,
    };
  }
  return incoming;
}

export async function cacheActivities(activities: Activity[]): Promise<void> {
  const merged = activities.map((activity) =>
    mergeActivityWithCachedFull(activity, memActivities.get(activity.id)),
  );
  memActivities.clear();
  for (const act of merged) {
    memActivities.set(act.id, act);
  }
  const db = getOfflineDb();
  if (!db) return;
  const now = new Date().toISOString();
  await db.transaction('rw', db.cachedActivities, async () => {
    const existingRows = await db.cachedActivities.toArray();
    const existingById = new Map(existingRows.map((row) => [row.id, row.activity]));
    await db.cachedActivities.clear();
    if (merged.length > 0) {
      await db.cachedActivities.bulkPut(
        merged.map((activity) => {
          const toStore = mergeActivityWithCachedFull(activity, existingById.get(activity.id));
          return {
            id: toStore.id,
            code: toStore.code,
            activity: toStore,
            updatedAt: now,
          };
        }),
      );
    }
  });
}

export async function cacheSingleActivity(activity: Activity): Promise<void> {
  const mergedMem = mergeActivityWithCachedFull(activity, memActivities.get(activity.id));
  memActivities.set(mergedMem.id, mergedMem);
  const db = getOfflineDb();
  if (!db) return;
  const prev = await db.cachedActivities.get(activity.id);
  const toStore = mergeActivityWithCachedFull(activity, prev?.activity);
  await db.cachedActivities.put({
    id: toStore.id,
    code: toStore.code,
    activity: toStore,
    updatedAt: new Date().toISOString(),
  });
}

export async function getCachedActivityById(activityId: string): Promise<Activity | null> {
  const db = getOfflineDb();
  if (!db) {
    return memActivities.get(activityId) ?? null;
  }
  const row = await db.cachedActivities.get(activityId);
  return row?.activity ?? memActivities.get(activityId) ?? null;
}

export async function getCachedActivities(): Promise<Activity[]> {
  const db = getOfflineDb();
  if (!db) {
    return Array.from(memActivities.values());
  }
  const rows = await db.cachedActivities.toArray();
  return rows.map((r) => r.activity);
}

export async function cacheLessonMedia(asset: LessonAssetRecord, dataUrl?: string): Promise<void> {
  const rec: CachedMediaRecord = {
    id: asset.id,
    activityId: asset.activityId,
    studentId: asset.studentId,
    asset,
    dataUrl,
    updatedAt: new Date().toISOString(),
  };
  memMedia.set(asset.id, rec);
  const db = getOfflineDb();
  if (!db) return;
  await db.cachedMedia.put(rec);
}

export async function getCachedLessonMedia(activityId?: string): Promise<CachedMediaRecord[]> {
  const db = getOfflineDb();
  if (!db) {
    const all = Array.from(memMedia.values());
    return activityId ? all.filter((m) => m.activityId === activityId) : all;
  }
  if (activityId) {
    return db.cachedMedia.where('activityId').equals(activityId).toArray();
  }
  return db.cachedMedia.toArray();
}

export async function saveSessionCheckpoint(record: SessionCheckpointRecord): Promise<void> {
  memCheckpoints.set(record.key, record);
  const db = getOfflineDb();
  if (!db) return;
  await db.sessionCheckpoints.put(record);
}

export async function getSessionCheckpoint(key: string): Promise<SessionCheckpointRecord | null> {
  const db = getOfflineDb();
  if (!db) return memCheckpoints.get(key) ?? null;
  return (await db.sessionCheckpoints.get(key)) ?? null;
}

export async function clearSessionCheckpoint(key: string): Promise<void> {
  memCheckpoints.delete(key);
  const db = getOfflineDb();
  if (!db) return;
  await db.sessionCheckpoints.delete(key);
}

/**
 * Purges cached learner profile/preference/assignment/checkpoint views belonging to any
 * account other than `activeAccountId` (or ALL cached views when `activeAccountId` is null on logout),
 * while NEVER discarding unsynced outbox items (`pendingEvents`, `pendingAttempts`, `pendingNotes`).
 */
export async function purgeCachedViewsForAccountSwitch(
  activeAccountId: string | null,
): Promise<void> {
  for (const k of Array.from(memProfiles.keys())) {
    if (k !== activeAccountId) memProfiles.delete(k);
  }
  for (const k of Array.from(memPreferences.keys())) {
    if (!activeAccountId || !k.startsWith(`${activeAccountId}::`)) memPreferences.delete(k);
  }
  for (const k of Array.from(memAssignments.keys())) {
    if (!activeAccountId || !k.startsWith(`${activeAccountId}::`)) memAssignments.delete(k);
  }
  for (const k of Array.from(memCheckpoints.keys())) {
    if (!activeAccountId || !k.startsWith(`${activeAccountId}::`)) memCheckpoints.delete(k);
  }

  const db = getOfflineDb();
  if (!db) return;

  await db.transaction(
    'rw',
    db.cachedProfiles,
    db.cachedPreferences,
    db.cachedAssignments,
    db.sessionCheckpoints,
    async () => {
      if (!activeAccountId) {
        await db.cachedProfiles.clear();
        await db.cachedPreferences.clear();
        await db.cachedAssignments.clear();
        await db.sessionCheckpoints.clear();
        return;
      }
      await db.cachedProfiles.where('accountId').notEqual(activeAccountId).delete();
      await db.cachedPreferences.where('accountId').notEqual(activeAccountId).delete();
      await db.cachedAssignments.where('accountId').notEqual(activeAccountId).delete();
      await db.sessionCheckpoints.where('accountId').notEqual(activeAccountId).delete();
    },
  );
}
