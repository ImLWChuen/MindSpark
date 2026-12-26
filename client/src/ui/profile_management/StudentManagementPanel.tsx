import { useEffect, useState, type FormEvent } from 'react';
import type { DifficultyLevel, Preference, Student } from '@shared/models/student.model.js';
import { profileService, studentFormSchema } from '@service/profile_service/index.js';
import { StickerBookModal } from '@ui/rewards_feedback/index.js';
import './ManagementPanels.css';

const AVATAR_COLORS = ['#2563EB', '#0D9488', '#D97706', '#7C3AED', '#DB2777'];

export function StudentManagementPanel({ initialStudentId }: { initialStudentId?: string } = {}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [viewingStickerBookFor, setViewingStickerBookFor] = useState<Student | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [ageGroup, setAgeGroup] = useState('7-9');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasLoaded, setHasLoaded] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadStudents() {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const list = await profileService.listStudents();
      setStudents(list);
      setHasLoaded(true);
      if (initialStudentId) {
        const matched = list.find((s) => s.id === initialStudentId) ?? list[0] ?? null;
        setSelectedStudent(matched);
      } else if (selectedStudent) {
        const refreshed = list.find((s) => s.id === selectedStudent.id) ?? null;
        setSelectedStudent(refreshed);
      } else if (list.length > 0) {
        setSelectedStudent(list[0]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load students');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadStudents();
  }, [initialStudentId]);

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
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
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

  async function handleToggleArchive(student: Student) {
    setErrorMsg(null);
    setStatusMsg(null);
    const nextActive = !student.isActive;
    try {
      const updated = await profileService.updateStudent(student.id, { isActive: nextActive });
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      if (selectedStudent?.id === updated.id) {
        setSelectedStudent(updated);
      }
      setStatusMsg(
        nextActive
          ? `Restored learner "${updated.displayName}".`
          : `Archived learner "${updated.displayName}". You can restore them at any time.`,
      );
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update learner status');
    }
  }

  async function handleTogglePref(
    key: keyof Omit<Preference, 'difficulty'>,
    currentValue: boolean,
  ) {
    if (!selectedStudent) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatedPrefs = await profileService.updateStudentPreferences(selectedStudent.id, {
        [key]: !currentValue,
      });
      setSelectedStudent({ ...selectedStudent, preferences: updatedPrefs });
      setStudents((prev) =>
        prev.map((s) => (s.id === selectedStudent.id ? { ...s, preferences: updatedPrefs } : s)),
      );
      setStatusMsg(`Saved sensory preference for ${selectedStudent.displayName}.`);
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update preferences');
    }
  }

  async function handleDifficultyChange(difficulty: DifficultyLevel) {
    if (!selectedStudent) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatedPrefs = await profileService.updateStudentPreferences(selectedStudent.id, {
        difficulty,
      });
      setSelectedStudent({ ...selectedStudent, preferences: updatedPrefs });
      setStudents((prev) =>
        prev.map((s) => (s.id === selectedStudent.id ? { ...s, preferences: updatedPrefs } : s)),
      );
      setStatusMsg(`Set initial difficulty to ${difficulty} for ${selectedStudent.displayName}.`);
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update difficulty');
    }
  }

  const archivedCount = students.filter((s) => !s.isActive).length;
  const visibleStudents = showArchived ? students : students.filter((s) => s.isActive);

  return (
    <div className="ms-mgmt-stack">
      {errorMsg && (
        <div role="alert" className="ms-alert-error">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="ms-alert-success">
          {statusMsg}
        </div>
      )}

      <div className="ms-mgmt-grid">
        {/* Assigned Student List */}
        <section aria-label="Assigned Students" className="ms-mgmt-card">
          <div className="ms-mgmt-card-head">
            <div>
              <h3 className="ms-mgmt-title">
                Assigned Students
                <span className="ms-mgmt-count-pill">{visibleStudents.length}</span>
              </h3>
              <p className="ms-mgmt-subtitle">
                Select a learner to configure sensory preferences or view their sticker book.
              </p>
            </div>
            {archivedCount > 0 && (
              <button
                type="button"
                className="ms-mgmt-btn ms-mgmt-btn--secondary"
                aria-pressed={showArchived}
                onClick={() => setShowArchived((prev) => !prev)}
              >
                {showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}
              </button>
            )}
          </div>

          {isLoading && students.length === 0 ? (
            <p className="ms-mgmt-subtitle" aria-busy="true">
              Loading assigned learners…
            </p>
          ) : !hasLoaded && students.length === 0 ? (
            <div style={{ display: 'grid', gap: '10px' }}>
              <p className="ms-mgmt-subtitle">Unable to load assigned learners right now.</p>
              <button
                type="button"
                className="ms-mgmt-btn ms-mgmt-btn--secondary"
                style={{ justifySelf: 'start' }}
                onClick={() => void loadStudents()}
              >
                Retry
              </button>
            </div>
          ) : visibleStudents.length === 0 ? (
            <p className="ms-mgmt-subtitle">
              {archivedCount > 0
                ? 'All assigned learners are currently archived. Toggle "Show archived" to restore a profile.'
                : 'No learners assigned yet. Create a learner profile on the right to get started.'}
            </p>
          ) : (
            <div className="ms-mgmt-list">
              {visibleStudents.map((stu) => {
                const isSelected = selectedStudent?.id === stu.id;
                return (
                  <div
                    key={stu.id}
                    className={`ms-mgmt-row ${isSelected ? 'ms-mgmt-row--selected' : ''}`}
                    style={stu.isActive ? undefined : { opacity: 0.78 }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(stu)}
                      className="ms-mgmt-person-btn"
                    >
                      <span
                        className="ms-mgmt-avatar"
                        style={{ backgroundColor: stu.avatarColor, color: '#ffffff' }}
                        aria-hidden="true"
                      >
                        {stu.displayName.charAt(0).toUpperCase()}
                      </span>
                      <span style={{ minWidth: 0 }}>
                        <span className="ms-mgmt-person-name">
                          {stu.displayName}
                          {!stu.isActive && (
                            <span className="ms-mgmt-pill ms-mgmt-pill--muted">Archived</span>
                          )}
                        </span>
                        <span className="ms-mgmt-person-meta">
                          <span className="ms-mgmt-pill ms-mgmt-pill--muted">
                            {stu.preferences.difficulty}
                          </span>
                          <span>{stu.preferences.audioEnabled ? 'Audio On' : 'Audio Muted'}</span>
                        </span>
                      </span>
                    </button>
                    <div className="ms-mgmt-btn-row">
                      <button
                        type="button"
                        onClick={() => startEdit(stu)}
                        className="ms-mgmt-btn ms-mgmt-btn--secondary"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleArchive(stu)}
                        className="ms-mgmt-btn ms-mgmt-btn--secondary"
                        aria-label={
                          stu.isActive ? `Archive ${stu.displayName}` : `Restore ${stu.displayName}`
                        }
                      >
                        {stu.isActive ? 'Archive' : 'Restore'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Create / Edit Student Profile (NO email/password) */}
        <section aria-label="Student Profile Form" className="ms-mgmt-card">
          <div className="ms-mgmt-card-head">
            <div>
              <h3 className="ms-mgmt-title">
                {editingId ? 'Edit Student Profile' : 'Add Student Profile'}
              </h3>
              <p className="ms-mgmt-subtitle">
                Learner profiles do not use email addresses or passwords.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveStudent} className="ms-mgmt-form">
            <div className="ms-mgmt-field">
              <label htmlFor="stu-name" className="ms-mgmt-label">
                Display Name
              </label>
              <input
                id="stu-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Aiman"
                className="ms-mgmt-input"
              />
            </div>

            <div className="ms-mgmt-field">
              <label htmlFor="stu-age" className="ms-mgmt-label">
                Age Group
              </label>
              <input
                id="stu-age"
                type="text"
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                placeholder="e.g. 7-9"
                className="ms-mgmt-input"
              />
            </div>

            <div className="ms-mgmt-field">
              <span className="ms-mgmt-label">Avatar Color</span>
              <div className="ms-color-swatches">
                {AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Select color ${color}`}
                    aria-pressed={avatarColor === color}
                    onClick={() => setAvatarColor(color)}
                    className={`ms-color-swatch ${
                      avatarColor === color ? 'ms-color-swatch--selected' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            <div className="ms-mgmt-field">
              <label htmlFor="stu-notes" className="ms-mgmt-label">
                Sensory / Learning Notes
              </label>
              <textarea
                id="stu-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional sensory cues, pacing notes, or preferred prompts…"
                className="ms-mgmt-textarea"
              />
            </div>

            <div className="ms-mgmt-btn-row" style={{ marginTop: '4px' }}>
              <button type="submit" className="ms-mgmt-btn ms-mgmt-btn--primary ms-mgmt-btn--full">
                {editingId ? 'Save Changes' : 'Create Student'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setDisplayName('');
                    setNotes('');
                  }}
                  className="ms-mgmt-btn ms-mgmt-btn--secondary"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      </div>

      {/* Learning & Sensory Preferences Panel */}
      {selectedStudent && (
        <section aria-label="Learning Preferences" className="ms-mgmt-card">
          <div className="ms-mgmt-card-head">
            <div>
              <h3 className="ms-mgmt-title">
                Learning &amp; Sensory Preferences — {selectedStudent.displayName}
              </h3>
              <p className="ms-mgmt-subtitle">
                Changes apply immediately to supervised learning sessions for{' '}
                {selectedStudent.displayName}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewingStickerBookFor(selectedStudent)}
              className="ms-sticker-book-btn"
            >
              <span aria-hidden="true">📘</span>
              <span>View {selectedStudent.displayName}&apos;s Sticker Book</span>
            </button>
          </div>

          <div className="ms-pref-grid">
            {(
              [
                ['audioEnabled', 'Audio Prompts'],
                ['animationEnabled', 'Gentle Animations'],
                ['rewardsEnabled', 'Show Stars & Rewards'],
                ['celebrationSoundEnabled', 'Celebration Sound'],
                ['visualHighContrast', 'High-Contrast Mode'],
              ] as const
            ).map(([key, label]) => {
              const active = selectedStudent.preferences[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void handleTogglePref(key, active)}
                  className={`ms-pref-toggle ${active ? 'ms-pref-toggle--on' : ''}`}
                  style={{ minHeight: '64px' }}
                >
                  <span>{label}</span>
                  <span
                    className={`ms-pref-state ${
                      active ? 'ms-pref-state--on' : 'ms-pref-state--off'
                    }`}
                  >
                    {active ? 'ON' : 'OFF'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="ms-mgmt-field">
            <span className="ms-mgmt-label">Initial Difficulty Level</span>
            <div className="ms-difficulty-row">
              {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => {
                const isSelected = selectedStudent.preferences.difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void handleDifficultyChange(level)}
                    className={`ms-difficulty-btn ${isSelected ? 'ms-difficulty-btn--active' : ''}`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {viewingStickerBookFor && (
        <StickerBookModal
          student={viewingStickerBookFor}
          canEditPraise
          onStudentUpdated={(updatedStudent) => {
            setStudents((prev) =>
              prev.map((s) => (s.id === updatedStudent.id ? updatedStudent : s)),
            );
            setSelectedStudent((prev) => (prev?.id === updatedStudent.id ? updatedStudent : prev));
            setViewingStickerBookFor(updatedStudent);
          }}
          onClose={() => setViewingStickerBookFor(null)}
        />
      )}
    </div>
  );
}
