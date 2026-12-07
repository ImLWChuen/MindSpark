import { useEffect, useState, type FormEvent } from 'react';
import type { DifficultyLevel, Preference, Student } from '@shared/models/student.model.js';
import { clientMonitor } from '@infra/monitoring/index.js';
import {
  profileService,
  studentFormSchema,
  type ActiveSessionRecord,
} from '@service/profile_service/index.js';
import { syncManager, type SyncStatus } from '@service/sync_manager/index.js';
import './ProfileManagement.css';

const AVATAR_COLORS = ['#2563EB', '#0D9488', '#D97706', '#7C3AED', '#DB2777'];

const PREFERENCE_ITEMS: ReadonlyArray<{
  key: keyof Omit<Preference, 'difficulty'>;
  label: string;
  hint: string;
}> = [
  {
    key: 'audioEnabled',
    label: 'Audio Prompts',
    hint: 'Speak instructions aloud during activities (off = visual prompts only)',
  },
  {
    key: 'animationEnabled',
    label: 'Gentle Animations',
    hint: 'Subtle motion transitions during tasks',
  },
  {
    key: 'rewardsEnabled',
    label: 'Show Stars & Rewards',
    hint: 'Private celebration badge upon activity completion',
  },
  {
    key: 'celebrationSoundEnabled',
    label: 'Celebration Sound',
    hint: 'Play soft chime when a task is completed',
  },
  {
    key: 'visualHighContrast',
    label: 'High-Contrast Mode',
    hint: 'Stronger visual borders for learner prompts',
  },
];

export function StudentManagementPanel({ initialStudentId }: { initialStudentId?: string } = {}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveSessionRecord | null>(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    syncManager.getStatus(profileService.getCurrentUser()?.id),
  );

  const [displayName, setDisplayName] = useState('');
  const [ageGroup, setAgeGroup] = useState('7-9');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const deviceId = profileService.getDeviceId();
  const currentUserId = profileService.getCurrentUser()?.id;

  async function loadStudents() {
    try {
      const { students: list, fromCache: loadedFromCache } =
        await profileService.listStudentsWithMeta();
      setStudents(list);
      setFromCache(loadedFromCache);
      if (initialStudentId) {
        const matched = list.find((s) => s.id === initialStudentId) ?? list[0] ?? null;
        setSelectedStudent(matched);
      } else {
        setSelectedStudent((prev) => {
          if (prev) {
            return list.find((s) => s.id === prev.id) ?? list[0] ?? null;
          }
          return list[0] ?? null;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load students');
    }
  }

  async function loadActiveSession() {
    try {
      const active = await profileService.getActiveLearningSession();
      setActiveSession(active);
    } catch {
      // Keep current state if active session lookup fails.
    }
  }

  useEffect(() => {
    void loadStudents();
    void loadActiveSession();
  }, [initialStudentId]);

  useEffect(() => {
    return syncManager.subscribe(setSyncStatus, currentUserId);
  }, [currentUserId]);

  async function handleManualSync() {
    if (!currentUserId) return;
    setErrorMsg(null);
    const result = await syncManager.flush(currentUserId);
    if (result.synced > 0) {
      setStatusMsg(`Synced ${result.synced} offline update${result.synced === 1 ? '' : 's'}.`);
      await loadStudents();
      await loadActiveSession();
    } else if (result.remaining > 0) {
      setErrorMsg(
        'Still unable to reach server. Queued updates remain safely stored on this device.',
      );
    }
  }

  async function handleSaveStudent(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const parsed = studentFormSchema.safeParse({ displayName, ageGroup, avatarColor, notes });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid student details');
      return;
    }

    try {
      if (editingId) {
        const updated = await profileService.updateStudent(editingId, parsed.data);
        setStatusMsg(`Updated student "${updated.displayName}".`);
      } else {
        const created = await profileService.createStudent(parsed.data);
        setSelectedStudent(created);
        setStatusMsg(`Created student "${created.displayName}" (no login required).`);
      }
      setEditingId(null);
      setDisplayName('');
      setNotes('');
      await loadStudents();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save student');
    }
  }

  function startEdit(student: Student) {
    setEditingId(student.id);
    setDisplayName(student.displayName);
    setAgeGroup(student.ageGroup ?? '7-9');
    setAvatarColor(student.avatarColor);
    setNotes(student.notes ?? '');
  }

  async function applyPreferencePatch(patch: Partial<Preference>, successLabel: string) {
    if (!selectedStudent) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const target = selectedStudent;
    const optimisticPrefs: Preference = { ...target.preferences, ...patch };

    // Apply local optimistic feedback in <100ms (Report Table 2: Performance)
    clientMonitor.measureLocal('ui:preference-toggle', () => {
      setSelectedStudent((prev) =>
        prev && prev.id === target.id ? { ...prev, preferences: optimisticPrefs } : prev,
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === target.id ? { ...s, preferences: optimisticPrefs } : s)),
      );
      setActiveSession((prev) =>
        prev && prev.student.id === target.id
          ? { ...prev, student: { ...prev.student, preferences: optimisticPrefs } }
          : prev,
      );
    });

    try {
      const { preferences: savedPrefs, queuedOffline } =
        await profileService.updateStudentPreferencesResilient(target, patch);

      setSelectedStudent((prev) =>
        prev && prev.id === target.id ? { ...prev, preferences: savedPrefs } : prev,
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === target.id ? { ...s, preferences: savedPrefs } : s)),
      );
      setActiveSession((prev) =>
        prev && prev.student.id === target.id
          ? { ...prev, student: { ...prev.student, preferences: savedPrefs } }
          : prev,
      );

      setStatusMsg(
        queuedOffline ? `${successLabel} (saved offline — will sync automatically).` : successLabel,
      );
    } catch (err) {
      // Roll back optimistic state on 4xx validation/permission errors
      setSelectedStudent((prev) =>
        prev && prev.id === target.id ? { ...prev, preferences: target.preferences } : prev,
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === target.id ? { ...s, preferences: target.preferences } : s)),
      );
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update preferences');
    }
  }

  async function handleTogglePref(
    key: keyof Omit<Preference, 'difficulty'>,
    currentValue: boolean,
  ) {
    if (!selectedStudent) return;
    await applyPreferencePatch(
      { [key]: !currentValue },
      `Saved sensory preference for ${selectedStudent.displayName}.`,
    );
  }

  async function handleDifficultyChange(difficulty: DifficultyLevel) {
    if (!selectedStudent) return;
    await applyPreferencePatch(
      { difficulty },
      `Set initial difficulty to ${difficulty} for ${selectedStudent.displayName}.`,
    );
  }

  async function handleStartSession(student: Student) {
    setErrorMsg(null);
    setStatusMsg(null);
    setSessionBusy(true);
    try {
      const started = await profileService.startLearningSession(student);
      setActiveSession(started);
      const promptLabel = started.student.preferences.audioEnabled
        ? 'Audio + Visual Prompts'
        : 'Visual Prompts Only';
      setStatusMsg(
        started.pendingSync
          ? `Started offline supervised session for ${started.student.displayName} (${promptLabel}).`
          : `Bound tablet session to ${started.student.displayName} (${promptLabel}).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start learning session');
    } finally {
      setSessionBusy(false);
    }
  }

  async function handleEndSession() {
    if (!activeSession) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSessionBusy(true);
    try {
      const endedName = activeSession.student.displayName;
      await profileService.endLearningSession(activeSession.session.id);
      setActiveSession(null);
      setStatusMsg(`Ended supervised session for ${endedName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to end learning session');
    } finally {
      setSessionBusy(false);
    }
  }

  const isSelectedBound =
    Boolean(selectedStudent) && activeSession?.student.id === selectedStudent?.id;

  return (
    <div className="ms-pm-root">
      {(!syncStatus.online || fromCache || syncStatus.pendingCount > 0) && (
        <div role="status" className="ms-pm-banner ms-pm-banner--offline">
          <span>
            {!syncStatus.online
              ? 'Offline mode — learner profiles and preference changes are cached safely on this tablet.'
              : fromCache
                ? 'Showing cached learner profiles from this device.'
                : `${syncStatus.pendingCount} offline update${syncStatus.pendingCount === 1 ? '' : 's'} queued for sync.`}
          </span>
          {syncStatus.pendingCount > 0 && (
            <button
              type="button"
              className="ms-pm-btn ms-pm-btn--compact"
              disabled={syncStatus.isSyncing}
              onClick={() => void handleManualSync()}
            >
              {syncStatus.isSyncing ? 'Syncing…' : 'Sync now'}
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="ms-pm-banner ms-pm-banner--error">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="ms-pm-banner ms-pm-banner--status">
          {statusMsg}
        </div>
      )}

      {/* UC-04: Supervised Learning Session Binding (Shared Tablet Support) */}
      <section className="ms-pm-session-card" aria-label="Supervised Learning Session">
        <div className="ms-pm-session-row">
          <div>
            <h3 className="ms-pm-card-title">Supervised Learning Session (UC-04)</h3>
            <p className="ms-pm-card-sub">
              Bind this tablet (<code>{deviceId}</code>) to a specific assigned learner before
              launching activities.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {selectedStudent && !isSelectedBound && (
              <button
                type="button"
                className="ms-pm-btn ms-pm-btn--primary"
                disabled={sessionBusy}
                onClick={() => void handleStartSession(selectedStudent)}
              >
                {activeSession
                  ? `Switch Session to ${selectedStudent.displayName}`
                  : `Start Session for ${selectedStudent.displayName}`}
              </button>
            )}
            {activeSession && (
              <button
                type="button"
                className="ms-pm-btn ms-pm-btn--danger"
                disabled={sessionBusy}
                onClick={() => void handleEndSession()}
              >
                End Session
              </button>
            )}
          </div>
        </div>

        {activeSession ? (
          <div className="ms-pm-session-row">
            <div className="ms-pm-session-learner">
              <span
                className="ms-pm-avatar"
                style={{ backgroundColor: activeSession.student.avatarColor }}
              >
                {activeSession.student.displayName.charAt(0).toUpperCase()}
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                  Active Learner: {activeSession.student.displayName}
                </div>
                <div className="ms-pm-student-meta">
                  Session ID: {activeSession.session.id} • Started{' '}
                  {new Date(activeSession.session.startedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            </div>

            <div className="ms-pm-session-badges">
              <span
                className={`ms-pm-badge ${
                  activeSession.student.preferences.audioEnabled
                    ? 'ms-pm-badge--audio'
                    : 'ms-pm-badge--visual'
                }`}
              >
                {activeSession.student.preferences.audioEnabled
                  ? 'Audio + Visual Prompts'
                  : 'Visual Prompts Only'}
              </span>
              <span className="ms-pm-badge">
                Difficulty: {activeSession.student.preferences.difficulty}
              </span>
              <span className="ms-pm-badge">
                {activeSession.student.preferences.visualHighContrast
                  ? 'High-Contrast Layout'
                  : 'Standard Layout'}
              </span>
              {activeSession.pendingSync && (
                <span className="ms-pm-badge ms-pm-badge--pending">Pending Sync</span>
              )}
            </div>
          </div>
        ) : (
          <p className="ms-pm-card-sub" style={{ margin: 0 }}>
            No learner is currently bound to this tablet. Select an assigned student below and press{' '}
            <strong>Start Session</strong>.
          </p>
        )}
      </section>

      <div className="ms-pm-grid">
        {/* UC-02: Assigned Student List */}
        <section className="ms-pm-card" aria-label="Assigned Students">
          <div className="ms-pm-card-head">
            <div>
              <h3 className="ms-pm-card-title">Assigned Students ({students.length})</h3>
              <p className="ms-pm-card-sub">
                Only learners assigned to your educator account are visible.
              </p>
            </div>
          </div>
          <div className="ms-pm-student-list">
            {students.map((stu) => {
              const isSelected = selectedStudent?.id === stu.id;
              const isBound = activeSession?.student.id === stu.id;
              return (
                <div
                  key={stu.id}
                  className={`ms-pm-student-row ${isSelected ? 'ms-pm-student-row--selected' : ''}`}
                >
                  <button
                    type="button"
                    className="ms-pm-student-select"
                    onClick={() => setSelectedStudent(stu)}
                  >
                    <span className="ms-pm-avatar" style={{ backgroundColor: stu.avatarColor }}>
                      {stu.displayName.charAt(0).toUpperCase()}
                    </span>
                    <span>
                      {stu.displayName} {isBound ? '• Active' : ''}
                      <small className="ms-pm-student-meta">
                        {stu.preferences.difficulty} •{' '}
                        {stu.preferences.audioEnabled ? 'Audio Prompts' : 'Visual Prompts Only'}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="ms-pm-btn ms-pm-btn--compact"
                    onClick={() => startEdit(stu)}
                  >
                    Edit
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* UC-02: Create / Edit Student Profile (NO email/password) */}
        <section className="ms-pm-card" aria-label="Student Profile Form">
          <h3 className="ms-pm-card-title">
            {editingId ? 'Edit Student Profile' : 'Add Student Profile'}
          </h3>
          <p className="ms-pm-card-sub" style={{ marginBottom: '14px' }}>
            Learner profiles do not use email addresses or passwords.
          </p>
          <form onSubmit={handleSaveStudent} className="ms-pm-form">
            <div>
              <label htmlFor="stu-name" className="ms-pm-label">
                Display Name
              </label>
              <input
                id="stu-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Aiman"
                className="ms-pm-input"
              />
            </div>

            <div>
              <label htmlFor="stu-age" className="ms-pm-label">
                Age Group
              </label>
              <input
                id="stu-age"
                type="text"
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                placeholder="e.g. 7-9"
                className="ms-pm-input"
              />
            </div>

            <div>
              <span className="ms-pm-label">Avatar Color</span>
              <div className="ms-pm-swatch-row">
                {AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Select color ${color}`}
                    aria-pressed={avatarColor === color}
                    onClick={() => setAvatarColor(color)}
                    className={`ms-pm-swatch ${avatarColor === color ? 'ms-pm-swatch--active' : ''}`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="stu-notes" className="ms-pm-label">
                Sensory / Learning Notes
              </label>
              <textarea
                id="stu-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="ms-pm-textarea"
              />
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button type="submit" className="ms-pm-btn ms-pm-btn--primary" style={{ flex: 1 }}>
                {editingId ? 'Save Changes' : 'Create Student'}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="ms-pm-btn"
                  onClick={() => {
                    setEditingId(null);
                    setDisplayName('');
                    setNotes('');
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      </div>

      {/* UC-03: Learning Preferences Panel */}
      {selectedStudent && (
        <section className="ms-pm-card" aria-label="Learning Preferences">
          <div className="ms-pm-card-head">
            <div>
              <h3 className="ms-pm-card-title">
                Learning &amp; Sensory Preferences — {selectedStudent.displayName}
              </h3>
              <p className="ms-pm-card-sub">
                Changes apply immediately on this device and sync to the server.
              </p>
            </div>
            <span
              className={`ms-pm-badge ${
                selectedStudent.preferences.audioEnabled
                  ? 'ms-pm-badge--audio'
                  : 'ms-pm-badge--visual'
              }`}
            >
              {selectedStudent.preferences.audioEnabled
                ? 'Audio + Visual Prompts'
                : 'Visual Prompts Only'}
            </span>
          </div>

          <div className="ms-pm-pref-grid">
            {PREFERENCE_ITEMS.map(({ key, label, hint }) => {
              const active = selectedStudent.preferences[key];
              return (
                <div key={key} className="ms-pm-pref-row">
                  <div>
                    <div className="ms-pm-pref-title">{label}</div>
                    <div className="ms-pm-pref-hint">{hint}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={active}
                    aria-label={label}
                    onClick={() => void handleTogglePref(key, active)}
                    className={`ms-pm-switch ${active ? 'ms-pm-switch--on' : ''}`}
                  />
                </div>
              );
            })}
          </div>

          <div>
            <span className="ms-pm-label">Initial Difficulty Level</span>
            <div className="ms-pm-pill-row" role="group" aria-label="Initial Difficulty Level">
              {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => {
                const isSelected = selectedStudent.preferences.difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void handleDifficultyChange(level)}
                    className={`ms-pm-pill ${isSelected ? 'ms-pm-pill--active' : ''}`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
