import { useEffect, useState, type FormEvent } from 'react';
import type { DifficultyLevel, Preference, Student } from '@shared/models/student.model.js';
import { profileService, studentFormSchema } from '@service/profile_service/index.js';
import { StickerBookModal } from '@ui/rewards_feedback/index.js';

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

  return (
    <div style={{ display: 'grid', gap: '24px', textAlign: 'left', width: '100%' }}>
      {errorMsg && (
        <div
          role="alert"
          style={{
            backgroundColor: '#FEF2F2',
            border: '2px solid #DC2626',
            color: '#991B1B',
            padding: '12px 16px',
            borderRadius: '10px',
            fontWeight: 600,
          }}
        >
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          style={{
            backgroundColor: '#ECFDF5',
            border: '2px solid #059669',
            color: '#065F46',
            padding: '12px 16px',
            borderRadius: '10px',
            fontWeight: 600,
          }}
        >
          {statusMsg}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '24px',
        }}
      >
        {/* Assigned Student List */}
        <section
          aria-label="Assigned Students"
          style={{
            backgroundColor: '#FFFFFF',
            border: '2px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px',
          }}
        >
          <h3 style={{ marginTop: 0, fontSize: '1.25rem' }}>
            Assigned Students ({students.length})
          </h3>
          {isLoading && students.length === 0 ? (
            <p style={{ margin: 0, color: '#475569' }} aria-busy="true">
              Loading assigned learners…
            </p>
          ) : !hasLoaded && students.length === 0 ? (
            <div style={{ display: 'grid', gap: '10px' }}>
              <p style={{ margin: 0, color: '#475569' }}>
                Unable to load assigned learners right now.
              </p>
              <button
                type="button"
                className="btn"
                style={{ justifySelf: 'start' }}
                onClick={() => void loadStudents()}
              >
                Retry
              </button>
            </div>
          ) : students.length === 0 ? (
            <p style={{ margin: 0, color: '#475569' }}>
              No learners assigned yet. Create a learner profile on the right to get started.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: '12px' }}>
              {students.map((stu) => {
                const isSelected = selectedStudent?.id === stu.id;
                return (
                  <div
                    key={stu.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '12px',
                      borderRadius: '12px',
                      border: isSelected ? '3px solid #1E3A8A' : '2px solid #E2E8F0',
                      backgroundColor: isSelected ? '#EFF6FF' : '#F8FAFC',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(stu)}
                      style={{
                        flex: 1,
                        minHeight: '64px',
                        textAlign: 'left',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        color: '#0F172A',
                        fontSize: '1.125rem',
                        fontWeight: 700,
                      }}
                    >
                      <span
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          backgroundColor: stu.avatarColor,
                          color: '#FFFFFF',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {stu.displayName.charAt(0).toUpperCase()}
                      </span>
                      <span>
                        {stu.displayName}
                        <small style={{ display: 'block', fontWeight: 400, color: '#475569' }}>
                          {stu.preferences.difficulty} •{' '}
                          {stu.preferences.audioEnabled ? 'Audio On' : 'Audio Muted'}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(stu)}
                      style={{
                        minHeight: '64px',
                        minWidth: '84px',
                        padding: '0 16px',
                        borderRadius: '10px',
                        border: '2px solid #1E3A8A',
                        backgroundColor: '#FFFFFF',
                        color: '#1E3A8A',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Edit
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Create / Edit Student Profile (NO email/password) */}
        <section
          aria-label="Student Profile Form"
          style={{
            backgroundColor: '#FFFFFF',
            border: '2px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px',
          }}
        >
          <h3 style={{ marginTop: 0, fontSize: '1.25rem' }}>
            {editingId ? 'Edit Student Profile' : 'Add Student Profile'}
          </h3>
          <p style={{ color: '#475569', fontSize: '0.95rem', marginTop: 0 }}>
            Learner profiles do not use email addresses or passwords.
          </p>
          <form onSubmit={handleSaveStudent} style={{ display: 'grid', gap: '14px' }}>
            <div>
              <label
                htmlFor="stu-name"
                style={{ fontWeight: 700, display: 'block', marginBottom: 6 }}
              >
                Display Name
              </label>
              <input
                id="stu-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Aiman"
                style={{
                  width: '100%',
                  minHeight: '52px',
                  padding: '10px 14px',
                  fontSize: '1rem',
                  borderRadius: '10px',
                  border: '2px solid #64748B',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="stu-age"
                style={{ fontWeight: 700, display: 'block', marginBottom: 6 }}
              >
                Age Group
              </label>
              <input
                id="stu-age"
                type="text"
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                placeholder="e.g. 7-9"
                style={{
                  width: '100%',
                  minHeight: '52px',
                  padding: '10px 14px',
                  fontSize: '1rem',
                  borderRadius: '10px',
                  border: '2px solid #64748B',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <span style={{ fontWeight: 700, display: 'block', marginBottom: 6 }}>
                Avatar Color
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                {AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Select color ${color}`}
                    onClick={() => setAvatarColor(color)}
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '50%',
                      backgroundColor: color,
                      border: avatarColor === color ? '4px solid #0F172A' : '2px solid #CBD5E1',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="stu-notes"
                style={{ fontWeight: 700, display: 'block', marginBottom: 6 }}
              >
                Sensory / Learning Notes
              </label>
              <textarea
                id="stu-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  fontSize: '1rem',
                  borderRadius: '10px',
                  border: '2px solid #64748B',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="submit"
                style={{
                  flex: 1,
                  minHeight: '64px',
                  backgroundColor: '#1E3A8A',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '12px',
                  fontWeight: 700,
                  fontSize: '1.125rem',
                  cursor: 'pointer',
                }}
              >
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
                  style={{
                    minHeight: '64px',
                    padding: '0 20px',
                    backgroundColor: '#E2E8F0',
                    color: '#0F172A',
                    border: 'none',
                    borderRadius: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      </div>

      {/* UC-03: Learning Preferences & Rewards Panel */}
      {selectedStudent && (
        <section
          aria-label="Learning Preferences"
          style={{
            backgroundColor: '#FFFFFF',
            border: '2px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.25rem' }}>
              Learning &amp; Sensory Preferences — {selectedStudent.displayName}
            </h3>
            <button
              type="button"
              onClick={() => setViewingStickerBookFor(selectedStudent)}
              style={{
                minHeight: '56px',
                padding: '0 20px',
                borderRadius: '12px',
                border: '3px solid #1E3A8A',
                backgroundColor: '#EFF6FF',
                color: '#1E3A8A',
                fontWeight: 800,
                fontSize: '1rem',
                cursor: 'pointer',
              }}
            >
              📘 View {selectedStudent.displayName}&apos;s Sticker Book
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '14px',
              marginBottom: '20px',
            }}
          >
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
                  style={{
                    minHeight: '64px',
                    padding: '12px 16px',
                    borderRadius: '12px',
                    border: active ? '3px solid #047857' : '2px solid #94A3B8',
                    backgroundColor: active ? '#ECFDF5' : '#F8FAFC',
                    color: '#0F172A',
                    fontWeight: 700,
                    fontSize: '1rem',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>{label}</span>
                  <span>{active ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>

          <div>
            <span style={{ fontWeight: 700, display: 'block', marginBottom: '10px' }}>
              Initial Difficulty Level
            </span>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => {
                const isSelected = selectedStudent.preferences.difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void handleDifficultyChange(level)}
                    style={{
                      minHeight: '64px',
                      minWidth: '120px',
                      padding: '0 20px',
                      borderRadius: '12px',
                      border: isSelected ? '3px solid #1E3A8A' : '2px solid #94A3B8',
                      backgroundColor: isSelected ? '#1E3A8A' : '#FFFFFF',
                      color: isSelected ? '#FFFFFF' : '#0F172A',
                      fontWeight: 700,
                      fontSize: '1rem',
                      cursor: 'pointer',
                    }}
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
