import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Lock, Pencil, Unlock } from 'lucide-react';
import {
  buildDefaultSensoryConfigFromLegacy,
  DEVELOPMENTAL_TIERS,
  SENSORY_FONT_FAMILIES,
  SENSORY_INPUT_MODES,
  SENSORY_TONE_PROFILES,
  SENSORY_VISUAL_THEMES,
  TIER_EXPERIENCE_CONFIG,
  type DevelopmentalTier,
  type DifficultyLevel,
  type SensoryConfig,
  type Student,
} from '@shared/models/index.js';
import { profileService, studentFormSchema } from '@service/profile_service/index.js';
import { StickerBookModal } from '@ui/rewards_feedback/index.js';
import {
  InlineFieldError,
  MorphButton,
  OptimisticToggle,
  PullToRefresh,
  SkeletonRowList,
  SwipeableRow,
  useDenialShake,
  useToast,
  viewTransitionStyle,
  type MorphState,
} from '@ui/motion/index.js';
import './ManagementPanels.css';

const AVATAR_COLORS = ['#2563EB', '#0D9488', '#D97706', '#7C3AED', '#DB2777'];

export function StudentManagementPanel({ initialStudentId }: { initialStudentId?: string } = {}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [viewingStickerBookFor, setViewingStickerBookFor] = useState<Student | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [ageGroup, setAgeGroup] = useState('7-9');
  const [developmentalTier, setDevelopmentalTier] = useState<DevelopmentalTier>('PRIMARY');
  const [classroomGroup, setClassroomGroup] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasLoaded, setHasLoaded] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<MorphState>('idle');
  const [sensorySaving, setSensorySaving] = useState<boolean>(false);
  const { shakeClassName, triggerShake } = useDenialShake();
  const { pushToast } = useToast();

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
    setNameError(null);
    const parsed = studentFormSchema.safeParse({
      displayName,
      ageGroup,
      developmentalTier,
      classroomGroup: classroomGroup.trim() || undefined,
      avatarColor,
      notes,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Invalid student details';
      setNameError(msg);
      setErrorMsg(msg);
      triggerShake();
      return;
    }

    setSaveState('loading');
    try {
      if (editingId) {
        const updated = await profileService.updateStudent(editingId, {
          ...parsed.data,
          classroomGroup: classroomGroup.trim() ? classroomGroup.trim() : null,
        });
        setStatusMsg(`Updated student "${updated.displayName}".`);
      } else {
        const created = await profileService.createStudent(parsed.data);
        setSelectedStudent(created);
        setStatusMsg(`Created student "${created.displayName}" (no login required).`);
      }
      setSaveState('success');
      window.setTimeout(() => setSaveState('idle'), 1600);
      setEditingId(null);
      setDisplayName('');
      setNotes('');
      await loadStudents();
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setSaveState('error');
      window.setTimeout(() => setSaveState('idle'), 2000);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save student');
      triggerShake();
    }
  }

  function startEdit(student: Student) {
    setEditingId(student.id);
    setDisplayName(student.displayName);
    setAgeGroup(student.ageGroup ?? '7-9');
    setDevelopmentalTier(student.developmentalTier ?? 'PRIMARY');
    setClassroomGroup(student.classroomGroup ?? '');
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
      const message = nextActive
        ? `Restored learner "${updated.displayName}".`
        : `Archived learner "${updated.displayName}". You can restore them at any time.`;
      setStatusMsg(message);
      pushToast({ title: message, tone: 'success' });
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update learner status');
    }
  }

  async function handleTogglePref(
    key:
      | 'audioEnabled'
      | 'animationEnabled'
      | 'rewardsEnabled'
      | 'celebrationSoundEnabled'
      | 'visualHighContrast',
    nextValue: boolean,
  ) {
    if (!selectedStudent) return;
    const targetStudentId = selectedStudent.id;
    const targetStudentName = selectedStudent.displayName;
    setErrorMsg(null);
    setStatusMsg(null);
    const updatedPrefs = await profileService.updateStudentPreferences(targetStudentId, {
      [key]: nextValue,
    });
    setSelectedStudent((prev) =>
      prev?.id === targetStudentId ? { ...prev, preferences: updatedPrefs } : prev,
    );
    setStudents((prev) =>
      prev.map((s) => (s.id === targetStudentId ? { ...s, preferences: updatedPrefs } : s)),
    );
    setStatusMsg(`Saved sensory preference for ${targetStudentName}.`);
    window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
  }

  async function handleUpdateSensoryConfig(nextConfig: SensoryConfig) {
    if (!selectedStudent || sensorySaving) return;
    const targetStudentId = selectedStudent.id;
    const targetStudentName = selectedStudent.displayName;
    const wasLocked = Boolean(selectedStudent.preferences.sensoryLocked);
    setSensorySaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatedPrefs = await profileService.updateStudentPreferences(targetStudentId, {
        sensoryConfig: nextConfig,
        educatorOverride: wasLocked,
      });
      setSelectedStudent((prev) =>
        prev?.id === targetStudentId ? { ...prev, preferences: updatedPrefs } : prev,
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === targetStudentId ? { ...s, preferences: updatedPrefs } : s)),
      );
      setStatusMsg(`Updated sensory profile for ${targetStudentName}.`);
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update sensory profile');
    } finally {
      setSensorySaving(false);
    }
  }

  async function handleToggleSensoryLock() {
    if (!selectedStudent || sensorySaving) return;
    const targetStudentId = selectedStudent.id;
    const targetStudentName = selectedStudent.displayName;
    const nextLocked = !selectedStudent.preferences.sensoryLocked;
    setSensorySaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatedPrefs = await profileService.updateStudentPreferences(targetStudentId, {
        sensoryLocked: nextLocked,
        reason: nextLocked
          ? 'Educator locked sensory settings for consistent accommodation'
          : 'Educator unlocked sensory settings',
      });
      setSelectedStudent((prev) =>
        prev?.id === targetStudentId ? { ...prev, preferences: updatedPrefs } : prev,
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === targetStudentId ? { ...s, preferences: updatedPrefs } : s)),
      );
      setStatusMsg(
        nextLocked
          ? `Locked sensory settings for ${targetStudentName}.`
          : `Unlocked sensory settings for ${targetStudentName}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle sensory lock');
    } finally {
      setSensorySaving(false);
    }
  }

  async function handleDifficultyChange(difficulty: DifficultyLevel) {
    if (!selectedStudent || sensorySaving) return;
    const targetStudentId = selectedStudent.id;
    const targetStudentName = selectedStudent.displayName;
    setSensorySaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatedPrefs = await profileService.updateStudentPreferences(targetStudentId, {
        difficulty,
      });
      setSelectedStudent((prev) =>
        prev?.id === targetStudentId ? { ...prev, preferences: updatedPrefs } : prev,
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === targetStudentId ? { ...s, preferences: updatedPrefs } : s)),
      );
      setStatusMsg(`Set initial difficulty to ${difficulty} for ${targetStudentName}.`);
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update difficulty');
    } finally {
      setSensorySaving(false);
    }
  }

  const archivedCount = students.filter((s) => !s.isActive).length;
  const visibleStudents = showArchived ? students : students.filter((s) => s.isActive);

  return (
    <PullToRefresh onRefresh={loadStudents}>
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
              <SkeletonRowList rows={4} label="Loading assigned learners" />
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
              <div className="ms-mgmt-list ms-handoff-reveal">
                {visibleStudents.map((stu) => {
                  const isSelected = selectedStudent?.id === stu.id;
                  return (
                    <SwipeableRow
                      key={stu.id}
                      actions={[
                        {
                          id: 'edit',
                          label: 'Edit',
                          tone: 'primary',
                          icon: <Pencil size={14} strokeWidth={2} aria-hidden="true" />,
                          onTrigger: () => startEdit(stu),
                        },
                      ]}
                    >
                      <div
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
                            style={{
                              backgroundColor: stu.avatarColor,
                              color: '#ffffff',
                              ...viewTransitionStyle(`learner-avatar-${stu.id}`),
                            }}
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
                              <span>
                                {stu.preferences.audioEnabled ? 'Audio On' : 'Audio Muted'}
                              </span>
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
                              stu.isActive
                                ? `Archive ${stu.displayName}`
                                : `Restore ${stu.displayName}`
                            }
                          >
                            {stu.isActive ? 'Archive' : 'Restore'}
                          </button>
                        </div>
                      </div>
                    </SwipeableRow>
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

            <form
              onSubmit={handleSaveStudent}
              noValidate
              className={`ms-mgmt-form ${shakeClassName}`.trim()}
            >
              <div className="ms-mgmt-field">
                <label htmlFor="stu-name" className="ms-mgmt-label">
                  Display Name
                </label>
                <input
                  id="stu-name"
                  type="text"
                  required
                  aria-invalid={Boolean(nameError) || undefined}
                  aria-describedby={nameError ? 'stu-name-error' : undefined}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder="e.g. Aiman"
                  className="ms-mgmt-input"
                />
                <InlineFieldError id="stu-name-error" message={nameError} />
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
                <label htmlFor="stu-tier" className="ms-mgmt-label">
                  Developmental Tier
                </label>
                <select
                  id="stu-tier"
                  value={developmentalTier}
                  onChange={(e) => setDevelopmentalTier(e.target.value as DevelopmentalTier)}
                  className="ms-mgmt-input"
                >
                  {DEVELOPMENTAL_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {TIER_EXPERIENCE_CONFIG[tier].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ms-mgmt-field">
                <label htmlFor="stu-group" className="ms-mgmt-label">
                  Classroom Group (Optional)
                </label>
                <input
                  id="stu-group"
                  type="text"
                  value={classroomGroup}
                  onChange={(e) => setClassroomGroup(e.target.value)}
                  placeholder="e.g. Room A — Morning"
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
                <MorphButton
                  type="submit"
                  state={saveState}
                  idleLabel={editingId ? 'Save Changes' : 'Create Student'}
                  loadingLabel={editingId ? 'Saving…' : 'Creating…'}
                  successLabel={editingId ? 'Saved' : 'Created'}
                  className="ms-mgmt-btn ms-mgmt-btn--primary ms-mgmt-btn--full"
                />
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setDisplayName('');
                      setNotes('');
                      setNameError(null);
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
                <BookOpen size={17} strokeWidth={2} aria-hidden="true" />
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
                  <OptimisticToggle
                    key={key}
                    checked={active}
                    calmMode={!selectedStudent.preferences.animationEnabled}
                    onToggle={(nextVal) => handleTogglePref(key, nextVal)}
                    onError={(err) => {
                      const msg =
                        err instanceof Error ? err.message : 'Failed to update preferences';
                      setErrorMsg(msg);
                      pushToast({
                        title: 'Preference update failed',
                        description: msg,
                        tone: 'error',
                      });
                    }}
                    className="ms-pref-toggle"
                    activeClassName="ms-pref-toggle--on"
                    style={{ minHeight: '64px' }}
                  >
                    {({ checked }) => (
                      <>
                        <span>{label}</span>
                        <span
                          className={`ms-pref-state ms-opt-toggle-icon ${
                            checked ? 'ms-pref-state--on' : 'ms-pref-state--off'
                          }`}
                        >
                          {checked ? 'ON' : 'OFF'}
                        </span>
                      </>
                    )}
                  </OptimisticToggle>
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

            {(() => {
              const sc =
                selectedStudent.preferences.sensoryConfig ??
                buildDefaultSensoryConfigFromLegacy(selectedStudent.preferences);
              const locked = Boolean(selectedStudent.preferences.sensoryLocked);
              return (
                <div
                  style={{
                    marginTop: '16px',
                    paddingTop: '16px',
                    borderTop: '1px solid #e2e8f0',
                    display: 'grid',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <div>
                      <span className="ms-mgmt-label">
                        Sensory Profile Engine (Schema v1 —{' '}
                        {selectedStudent.developmentalTier ?? 'PRIMARY'})
                      </span>
                      <p className="ms-mgmt-subtitle" style={{ margin: '2px 0 0' }}>
                        Configure audio levels, color-vision themes, dyslexia-friendly typography,
                        and motor tap debounce.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="ms-mgmt-btn ms-mgmt-btn--secondary"
                      aria-pressed={locked}
                      disabled={sensorySaving}
                      onClick={() => void handleToggleSensoryLock()}
                    >
                      {locked ? (
                        <>
                          <Lock size={15} aria-hidden="true" />
                          <span>Sensory Locked (Unlock)</span>
                        </>
                      ) : (
                        <>
                          <Unlock size={15} aria-hidden="true" />
                          <span>Lock Sensory Settings</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                      gap: '10px',
                    }}
                  >
                    <label className="ms-mgmt-field">
                      <span className="ms-mgmt-label">Visual Theme</span>
                      <select
                        aria-label="Visual Theme"
                        className="ms-mgmt-input"
                        disabled={sensorySaving}
                        value={sc.visual.theme}
                        onChange={(e) =>
                          void handleUpdateSensoryConfig({
                            ...sc,
                            visual: {
                              ...sc.visual,
                              theme: e.target.value as SensoryConfig['visual']['theme'],
                            },
                          })
                        }
                      >
                        {SENSORY_VISUAL_THEMES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="ms-mgmt-field">
                      <span className="ms-mgmt-label">Typography</span>
                      <select
                        aria-label="Typography"
                        className="ms-mgmt-input"
                        disabled={sensorySaving}
                        value={sc.visual.fontFamily}
                        onChange={(e) =>
                          void handleUpdateSensoryConfig({
                            ...sc,
                            visual: {
                              ...sc.visual,
                              fontFamily: e.target.value as SensoryConfig['visual']['fontFamily'],
                            },
                          })
                        }
                      >
                        {SENSORY_FONT_FAMILIES.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="ms-mgmt-field">
                      <span className="ms-mgmt-label">Font Scale ({sc.visual.fontScale}x)</span>
                      <input
                        aria-label="Font Scale"
                        type="range"
                        min={1.0}
                        max={2.0}
                        step={0.1}
                        disabled={sensorySaving}
                        value={sc.visual.fontScale}
                        onChange={(e) =>
                          void handleUpdateSensoryConfig({
                            ...sc,
                            visual: { ...sc.visual, fontScale: Number(e.target.value) },
                          })
                        }
                      />
                    </label>

                    <label className="ms-mgmt-field">
                      <span className="ms-mgmt-label">Audio Tone Profile</span>
                      <select
                        aria-label="Audio Tone Profile"
                        className="ms-mgmt-input"
                        disabled={sensorySaving}
                        value={sc.audio.toneProfile}
                        onChange={(e) =>
                          void handleUpdateSensoryConfig({
                            ...sc,
                            audio: {
                              ...sc.audio,
                              toneProfile: e.target.value as SensoryConfig['audio']['toneProfile'],
                            },
                          })
                        }
                      >
                        {SENSORY_TONE_PROFILES.map((tp) => (
                          <option key={tp} value={tp}>
                            {tp}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="ms-mgmt-field">
                      <span className="ms-mgmt-label">Motor Input Mode</span>
                      <select
                        aria-label="Motor Input Mode"
                        className="ms-mgmt-input"
                        disabled={sensorySaving}
                        value={sc.motor.inputMode}
                        onChange={(e) =>
                          void handleUpdateSensoryConfig({
                            ...sc,
                            motor: {
                              ...sc.motor,
                              inputMode: e.target.value as SensoryConfig['motor']['inputMode'],
                            },
                          })
                        }
                      >
                        {SENSORY_INPUT_MODES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="ms-mgmt-field">
                      <span className="ms-mgmt-label">
                        Tap Debounce ({sc.motor.tapDebounceMs} ms)
                      </span>
                      <input
                        aria-label="Tap Debounce"
                        type="range"
                        min={300}
                        max={800}
                        step={50}
                        disabled={sensorySaving}
                        value={sc.motor.tapDebounceMs}
                        onChange={(e) =>
                          void handleUpdateSensoryConfig({
                            ...sc,
                            motor: { ...sc.motor, tapDebounceMs: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
              );
            })()}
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
              setSelectedStudent((prev) =>
                prev?.id === updatedStudent.id ? updatedStudent : prev,
              );
              setViewingStickerBookFor(updatedStudent);
            }}
            onClose={() => setViewingStickerBookFor(null)}
          />
        )}
      </div>
    </PullToRefresh>
  );
}
