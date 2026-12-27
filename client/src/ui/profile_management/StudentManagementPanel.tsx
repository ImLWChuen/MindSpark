import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Info, Lock, Pencil, Plus, Unlock, X } from 'lucide-react';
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
  type UserRole,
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
import { GOOGLE_PROFILE_COLORS, LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import './ManagementPanels.css';

const AVATAR_COLORS = [...GOOGLE_PROFILE_COLORS];

const PREF_TOGGLE_ITEMS: ReadonlyArray<{
  key:
    | 'audioEnabled'
    | 'animationEnabled'
    | 'rewardsEnabled'
    | 'celebrationSoundEnabled'
    | 'visualHighContrast';
  label: string;
  description: string;
}> = [
  {
    key: 'audioEnabled',
    label: 'Audio Prompts',
    description: 'Reads activity instructions and spoken cues aloud during supervised sessions.',
  },
  {
    key: 'animationEnabled',
    label: 'Gentle Animations',
    description:
      'Uses calm, predictable transitions for feedback without sudden or flashing motion.',
  },
  {
    key: 'rewardsEnabled',
    label: 'Show Stars & Rewards',
    description: 'Displays earned stars and sticker progress after completed activities.',
  },
  {
    key: 'celebrationSoundEnabled',
    label: 'Celebration Sound',
    description: 'Plays a soft chime when a learner finishes an activity.',
  },
  {
    key: 'visualHighContrast',
    label: 'High-Contrast Mode',
    description: 'Increases text and border contrast to make lesson cards easier to read.',
  },
];

const VISUAL_THEME_LABELS: Record<SensoryConfig['visual']['theme'], string> = {
  soft_cream: 'Soft Cream',
  dark_slate: 'Dark Slate',
  high_contrast: 'High Contrast',
  protanopia: 'Protanopia Safe',
  deuteranopia: 'Deuteranopia Safe',
  tritanopia: 'Tritanopia Safe',
};

const TONE_PROFILE_LABELS: Record<SensoryConfig['audio']['toneProfile'], string> = {
  gentle_chime: 'Gentle Chime',
  mute: 'Mute',
};

const INPUT_MODE_LABELS: Record<SensoryConfig['motor']['inputMode'], string> = {
  tap_only: 'Tap Only',
  tap_and_drag: 'Tap & Drag',
};

const TIER_SHORT_LABELS: Record<DevelopmentalTier, string> = {
  KINDERGARTEN: 'Kindergarten',
  PRIMARY: 'Primary',
  TEEN: 'Teen',
};

const SENSORY_HELP_TEXT: Record<string, string> = {
  difficulty: 'Sets the starting question difficulty for newly assigned activities.',
  fontScale: 'Scales learning card text from 100% up to 200% for comfortable reading.',
  tapDebounce: 'Ignores accidental rapid double-taps within the selected delay window.',
  narrationVol: 'Controls spoken instruction volume independently of sound effects.',
  sfxVol: 'Controls subtle interaction and feedback sound volume during lessons.',
  visualTheme: 'Applies a low-glare or color-vision-friendly palette in the learner player.',
  typography: 'Selects Atkinson Hyperlegible, OpenDyslexic, or system typography on lesson cards.',
  toneProfile: 'Chooses between gentle audio chimes or completely silent cues.',
  inputMode: 'Limits lessons to single-tap controls or enables optional drag interactions.',
  reduceMotion: 'Turns off decorative movement in the learner player for sensory comfort.',
  focusMode: 'Hides extra interface chrome during active cards to reduce visual distraction.',
};

interface StudentManagementPanelProps {
  initialStudentId?: string;
  userRole?: UserRole;
}

export function StudentManagementPanel({
  initialStudentId,
  userRole = 'EDUCATOR',
}: StudentManagementPanelProps = {}) {
  const isAdmin = userRole === 'ADMIN';
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [viewingStickerBookFor, setViewingStickerBookFor] = useState<Student | null>(null);
  const [profileModalMode, setProfileModalMode] = useState<'create' | 'edit' | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [ageGroup, setAgeGroup] = useState('7-9');
  const [developmentalTier, setDevelopmentalTier] = useState<DevelopmentalTier>('PRIMARY');
  const [classroomGroup, setClassroomGroup] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [openInfoKey, setOpenInfoKey] = useState<string | null>(null);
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
        const refreshed = list.find((s) => s.id === selectedStudent.id) ?? list[0] ?? null;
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

  function openCreateModal() {
    if (!isAdmin) return;
    setEditingId(null);
    setDisplayName('');
    setAgeGroup('7-9');
    setDevelopmentalTier('PRIMARY');
    setClassroomGroup('');
    setAvatarColor(AVATAR_COLORS[0]);
    setNotes('');
    setNameError(null);
    setProfileModalMode('create');
  }

  function startEdit(student: Student) {
    setEditingId(student.id);
    setDisplayName(student.displayName);
    setAgeGroup(student.ageGroup ?? '7-9');
    setDevelopmentalTier(student.developmentalTier ?? 'PRIMARY');
    setClassroomGroup(student.classroomGroup ?? '');
    setAvatarColor(student.avatarColor);
    setNotes(student.notes ?? '');
    setNameError(null);
    setProfileModalMode('edit');
  }

  function closeProfileModal() {
    setProfileModalMode(null);
    setEditingId(null);
    setNameError(null);
  }

  async function handleSaveStudent(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setNameError(null);

    if (!editingId && !isAdmin) {
      setErrorMsg('Only administrators can add new student profiles.');
      return;
    }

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
        pushToast({ title: `Updated ${updated.displayName}`, tone: 'success' });
      } else {
        const created = await profileService.createStudent(parsed.data);
        setSelectedStudent(created);
        setStatusMsg(`Created student "${created.displayName}" (no login required).`);
        pushToast({ title: `Created ${created.displayName}`, tone: 'success' });
      }
      setSaveState('success');
      window.setTimeout(() => setSaveState('idle'), 1200);
      closeProfileModal();
      await loadStudents();
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setSaveState('error');
      window.setTimeout(() => setSaveState('idle'), 2000);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save student');
      triggerShake();
    }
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

  function renderInfoToggle(infoKey: string, label: string, description: string) {
    const isOpen = openInfoKey === infoKey;
    return (
      <div className="ms-pref-label-block">
        <div className="ms-pref-label-row">
          <span className="ms-pref-row-title">{label}</span>
          <button
            type="button"
            className={`ms-pref-info-btn ${isOpen ? 'ms-pref-info-btn--active' : ''}`}
            aria-label={`Info about ${label}`}
            aria-expanded={isOpen}
            onClick={() => setOpenInfoKey((prev) => (prev === infoKey ? null : infoKey))}
          >
            <Info size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        {isOpen && <p className="ms-pref-info-desc">{description}</p>}
      </div>
    );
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

        <div className="ms-mgmt-learners-grid">
          {/* Left Column: Assigned Student List */}
          <section aria-label="Assigned Students" className="ms-mgmt-card">
            <div className="ms-mgmt-card-head">
              <div>
                <h3 className="ms-mgmt-title">
                  Assigned Students
                  <span className="ms-mgmt-count-pill">{visibleStudents.length}</span>
                </h3>
                <p className="ms-mgmt-subtitle">
                  Select a learner to configure preferences, edit details, or archive.
                </p>
              </div>

              <div className="ms-mgmt-btn-row">
                {isAdmin && (
                  <button
                    type="button"
                    className="ms-mgmt-btn ms-mgmt-btn--primary"
                    onClick={openCreateModal}
                  >
                    <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                    <span>Add Student</span>
                  </button>
                )}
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
                  : isAdmin
                    ? 'No learners added yet. Use Add Student above to create a learner profile.'
                    : 'No learners assigned yet. Ask an administrator to add and assign learners.'}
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
                          <LearnerAvatar
                            studentId={stu.id}
                            displayName={stu.displayName}
                            avatarColor={stu.avatarColor}
                            size={40}
                            shape="circle"
                            className="ms-mgmt-avatar"
                            style={viewTransitionStyle(`learner-avatar-${stu.id}`)}
                          />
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

          {/* Right Column: Learning & Sensory Preferences */}
          <section aria-label="Learning Preferences" className="ms-mgmt-card ms-pref-panel">
            {!selectedStudent ? (
              <div className="ms-pref-empty">
                <h3 className="ms-mgmt-title">Learning &amp; Sensory Preferences</h3>
                <p className="ms-mgmt-subtitle">
                  Select a learner on the left to adjust their sensory accommodations and learning
                  preferences.
                </p>
              </div>
            ) : (
              <>
                <div className="ms-mgmt-card-head">
                  <div>
                    <h3 className="ms-mgmt-title">
                      Learning &amp; Sensory Preferences
                      <span className="ms-mgmt-count-pill">{selectedStudent.displayName}</span>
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
                    <span>View Sticker Book</span>
                  </button>
                </div>

                {/* Section 1: Clean Toggle Switches */}
                <div className="ms-pref-section">
                  <div className="ms-pref-section-title">Learning &amp; Feedback</div>

                  <div className="ms-pref-list">
                    {PREF_TOGGLE_ITEMS.map(({ key, label, description }) => {
                      const active = selectedStudent.preferences[key];
                      return (
                        <div key={key} className="ms-pref-row">
                          {renderInfoToggle(key, label, description)}
                          <OptimisticToggle
                            checked={active}
                            calmMode={!selectedStudent.preferences.animationEnabled}
                            ariaLabel={label}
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
                            className="ms-pref-switch-btn"
                            activeClassName="ms-pref-switch-btn--on"
                            style={{ minHeight: '64px' }}
                          >
                            {({ checked }) => (
                              <span
                                className={`ms-switch-track ${
                                  checked ? 'ms-switch-track--on' : ''
                                }`}
                                aria-hidden="true"
                              >
                                <span className="ms-switch-thumb" />
                              </span>
                            )}
                          </OptimisticToggle>
                        </div>
                      );
                    })}

                    <div className="ms-pref-row ms-pref-row--wrap">
                      {renderInfoToggle(
                        'difficulty',
                        'Initial Difficulty Level',
                        SENSORY_HELP_TEXT.difficulty,
                      )}
                      <div className="ms-difficulty-segmented" role="group" aria-label="Difficulty">
                        {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => {
                          const isSelected = selectedStudent.preferences.difficulty === level;
                          return (
                            <button
                              key={level}
                              type="button"
                              aria-pressed={isSelected}
                              disabled={sensorySaving}
                              onClick={() => void handleDifficultyChange(level)}
                              className={`ms-seg-btn ${isSelected ? 'ms-seg-btn--active' : ''}`}
                            >
                              {level === 'EASY' ? 'Easy' : level === 'MEDIUM' ? 'Medium' : 'Hard'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 2: Sensory Profile Engine Sliders & Controls */}
                {(() => {
                  const sc =
                    selectedStudent.preferences.sensoryConfig ??
                    buildDefaultSensoryConfigFromLegacy(selectedStudent.preferences);
                  const locked = Boolean(selectedStudent.preferences.sensoryLocked);
                  const tierLabel =
                    TIER_SHORT_LABELS[selectedStudent.developmentalTier ?? 'PRIMARY'];

                  return (
                    <div className="ms-pref-section ms-pref-section--bordered">
                      <div className="ms-pref-section-head">
                        <div>
                          <div className="ms-pref-section-title">
                            Sensory Profile Engine (Schema v1, {tierLabel})
                          </div>
                          <p className="ms-mgmt-subtitle">
                            Fine-tune text size, tap timing, audio levels, and visual comfort.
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
                              <span>Locked (Unlock)</span>
                            </>
                          ) : (
                            <>
                              <Unlock size={15} aria-hidden="true" />
                              <span>Lock Settings</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="ms-pref-list">
                        {/* Sliders */}
                        <div className="ms-pref-slider-row">
                          <div className="ms-pref-slider-head">
                            {renderInfoToggle(
                              'fontScale',
                              'Font Scale',
                              SENSORY_HELP_TEXT.fontScale,
                            )}
                            <span className="ms-pref-slider-val ms-tabular">
                              {sc.visual.fontScale.toFixed(1)}x
                            </span>
                          </div>
                          <input
                            aria-label="Font Scale"
                            type="range"
                            className="ms-pref-slider"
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
                        </div>

                        <div className="ms-pref-slider-row">
                          <div className="ms-pref-slider-head">
                            {renderInfoToggle(
                              'tapDebounce',
                              'Tap Debounce',
                              SENSORY_HELP_TEXT.tapDebounce,
                            )}
                            <span className="ms-pref-slider-val ms-tabular">
                              {sc.motor.tapDebounceMs} ms
                            </span>
                          </div>
                          <input
                            aria-label="Tap Debounce"
                            type="range"
                            className="ms-pref-slider"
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
                        </div>

                        <div className="ms-pref-slider-row">
                          <div className="ms-pref-slider-head">
                            {renderInfoToggle(
                              'narrationVol',
                              'Narration Volume',
                              SENSORY_HELP_TEXT.narrationVol,
                            )}
                            <span className="ms-pref-slider-val ms-tabular">
                              {sc.audio.narrationVol}%
                            </span>
                          </div>
                          <input
                            aria-label="Narration Volume"
                            type="range"
                            className="ms-pref-slider"
                            min={0}
                            max={100}
                            step={5}
                            disabled={sensorySaving}
                            value={sc.audio.narrationVol}
                            onChange={(e) =>
                              void handleUpdateSensoryConfig({
                                ...sc,
                                audio: { ...sc.audio, narrationVol: Number(e.target.value) },
                              })
                            }
                          />
                        </div>

                        <div className="ms-pref-slider-row">
                          <div className="ms-pref-slider-head">
                            {renderInfoToggle('sfxVol', 'Effects Volume', SENSORY_HELP_TEXT.sfxVol)}
                            <span className="ms-pref-slider-val ms-tabular">
                              {sc.audio.sfxVol}%
                            </span>
                          </div>
                          <input
                            aria-label="Effects Volume"
                            type="range"
                            className="ms-pref-slider"
                            min={0}
                            max={100}
                            step={5}
                            disabled={sensorySaving}
                            value={sc.audio.sfxVol}
                            onChange={(e) =>
                              void handleUpdateSensoryConfig({
                                ...sc,
                                audio: { ...sc.audio, sfxVol: Number(e.target.value) },
                              })
                            }
                          />
                        </div>

                        {/* Selects & Toggles */}
                        <div className="ms-pref-row ms-pref-row--wrap">
                          {renderInfoToggle(
                            'visualTheme',
                            'Visual Theme',
                            SENSORY_HELP_TEXT.visualTheme,
                          )}
                          <select
                            aria-label="Visual Theme"
                            className="ms-pref-select"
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
                                {VISUAL_THEME_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="ms-pref-row ms-pref-row--wrap">
                          {renderInfoToggle(
                            'typography',
                            'Typography',
                            SENSORY_HELP_TEXT.typography,
                          )}
                          <select
                            aria-label="Typography"
                            className="ms-pref-select"
                            disabled={sensorySaving}
                            value={sc.visual.fontFamily}
                            onChange={(e) =>
                              void handleUpdateSensoryConfig({
                                ...sc,
                                visual: {
                                  ...sc.visual,
                                  fontFamily: e.target
                                    .value as SensoryConfig['visual']['fontFamily'],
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
                        </div>

                        <div className="ms-pref-row ms-pref-row--wrap">
                          {renderInfoToggle(
                            'toneProfile',
                            'Audio Tone Profile',
                            SENSORY_HELP_TEXT.toneProfile,
                          )}
                          <select
                            aria-label="Audio Tone Profile"
                            className="ms-pref-select"
                            disabled={sensorySaving}
                            value={sc.audio.toneProfile}
                            onChange={(e) =>
                              void handleUpdateSensoryConfig({
                                ...sc,
                                audio: {
                                  ...sc.audio,
                                  toneProfile: e.target
                                    .value as SensoryConfig['audio']['toneProfile'],
                                },
                              })
                            }
                          >
                            {SENSORY_TONE_PROFILES.map((tp) => (
                              <option key={tp} value={tp}>
                                {TONE_PROFILE_LABELS[tp]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="ms-pref-row ms-pref-row--wrap">
                          {renderInfoToggle(
                            'inputMode',
                            'Motor Input Mode',
                            SENSORY_HELP_TEXT.inputMode,
                          )}
                          <select
                            aria-label="Motor Input Mode"
                            className="ms-pref-select"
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
                                {INPUT_MODE_LABELS[m]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="ms-pref-row">
                          {renderInfoToggle(
                            'reduceMotion',
                            'Reduce Motion',
                            SENSORY_HELP_TEXT.reduceMotion,
                          )}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={sc.visual.reduceMotion}
                            aria-label="Reduce Motion"
                            disabled={sensorySaving}
                            className="ms-pref-switch-btn"
                            onClick={() =>
                              void handleUpdateSensoryConfig({
                                ...sc,
                                visual: { ...sc.visual, reduceMotion: !sc.visual.reduceMotion },
                              })
                            }
                          >
                            <span
                              className={`ms-switch-track ${
                                sc.visual.reduceMotion ? 'ms-switch-track--on' : ''
                              }`}
                              aria-hidden="true"
                            >
                              <span className="ms-switch-thumb" />
                            </span>
                          </button>
                        </div>

                        <div className="ms-pref-row">
                          {renderInfoToggle('focusMode', 'Focus Mode', SENSORY_HELP_TEXT.focusMode)}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={sc.visual.focusMode}
                            aria-label="Focus Mode"
                            disabled={sensorySaving}
                            className="ms-pref-switch-btn"
                            onClick={() =>
                              void handleUpdateSensoryConfig({
                                ...sc,
                                visual: { ...sc.visual, focusMode: !sc.visual.focusMode },
                              })
                            }
                          >
                            <span
                              className={`ms-switch-track ${
                                sc.visual.focusMode ? 'ms-switch-track--on' : ''
                              }`}
                              aria-hidden="true"
                            >
                              <span className="ms-switch-thumb" />
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </section>
        </div>

        {/* Edit Student Modal (all roles) / Add Student Modal (Admin only) */}
        {profileModalMode && (profileModalMode === 'edit' || isAdmin) && (
          <div
            className="ms-mgmt-modal-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeProfileModal();
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={
                profileModalMode === 'edit' ? 'Edit Student Profile' : 'Add Student Profile'
              }
              className="ms-mgmt-card ms-mgmt-modal"
            >
              <div className="ms-mgmt-card-head">
                <div>
                  <h3 className="ms-mgmt-title">
                    {profileModalMode === 'edit' ? 'Edit Student Profile' : 'Add Student Profile'}
                  </h3>
                  <p className="ms-mgmt-subtitle">
                    Learner profiles do not use email addresses or passwords.
                  </p>
                </div>
                <button
                  type="button"
                  className="ms-mgmt-modal-close"
                  aria-label="Close dialog"
                  onClick={closeProfileModal}
                >
                  <X size={18} strokeWidth={2} aria-hidden="true" />
                </button>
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
                    placeholder="e.g. Room A, Morning"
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
                    placeholder="Optional sensory cues, pacing notes, or preferred prompts..."
                    className="ms-mgmt-textarea"
                  />
                </div>

                <div className="ms-mgmt-btn-row" style={{ marginTop: '4px' }}>
                  <MorphButton
                    type="submit"
                    state={saveState}
                    idleLabel={profileModalMode === 'edit' ? 'Save Changes' : 'Create Student'}
                    loadingLabel={profileModalMode === 'edit' ? 'Saving...' : 'Creating...'}
                    successLabel={profileModalMode === 'edit' ? 'Saved' : 'Created'}
                    className="ms-mgmt-btn ms-mgmt-btn--primary ms-mgmt-btn--full"
                  />
                  <button
                    type="button"
                    onClick={closeProfileModal}
                    className="ms-mgmt-btn ms-mgmt-btn--secondary"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          </div>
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
