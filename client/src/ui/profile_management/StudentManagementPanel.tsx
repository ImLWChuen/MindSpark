import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Minus,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  Wind,
  X,
} from 'lucide-react';
import {
  buildDefaultSensoryConfigFromLegacy,
  DEFAULT_LEARNER_ACCOMMODATIONS,
  deriveSuggestedTier,
  DEVELOPMENTAL_TIERS,
  getAgeTierValidationError,
  normalizeLearnerAccommodations,
  SCHOOL_LEVELS,
  SENSORY_FONT_FAMILIES,
  SENSORY_INPUT_MODES,
  SENSORY_TONE_PROFILES,
  SENSORY_VISUAL_THEMES,
  TIER_EXPERIENCE_CONFIG,
  type DevelopmentalTier,
  type DifficultyLevel,
  type LearnerAccommodations,
  type Preference,
  type SensoryConfig,
  type Student,
  type UserRole,
} from '@shared/models/index.js';
import { profileService, studentFormSchema } from '@service/profile_service/index.js';
import { apiFetch } from '@infra/authentication/index.js';
import { StickerBookModal } from '@ui/rewards_feedback/index.js';
import {
  InlineFieldError,
  MorphButton,
  PullToRefresh,
  SkeletonRowList,
  SwipeableRow,
  useCalmMode,
  useDenialShake,
  useToast,
  viewTransitionStyle,
  type MorphState,
} from '@ui/motion/index.js';
import {
  AVATAR_CATEGORIES,
  AVATAR_CATEGORY_LABELS,
  GOOGLE_AVATAR_PRESETS,
  GOOGLE_PROFILE_COLORS,
  LearnerAvatar,
  isUploadedAvatarImage,
  resolveAvatarPreset,
  type AvatarPresetCategory,
} from '@ui/educator_dashboard/LearnerAvatar.js';
import { ProfilePhotoCropModal } from '@ui/educator_dashboard/ProfilePhotoCropModal.js';
import { LearnerHomeAccessCard } from './LearnerHomeAccessCard.js';
import { EducatorCbrPanel } from './EducatorCbrPanel.js';
import { BatchQrPrintButton } from './BatchQrPrintButton.js';
import { LivePingBadge, useLivePingPreference } from '@ui/learner_home/LivePingBadge.js';
import './ManagementPanels.css';

const AVATAR_COLORS = [...GOOGLE_PROFILE_COLORS];

const VOLUME_STEPS = [0, 25, 50, 75, 100] as const;
const TAP_DELAY_STEPS = [300, 450, 600, 800] as const;

const VISUAL_THEME_META: Record<
  SensoryConfig['visual']['theme'],
  { label: string; bg: string; accent: string; border: string }
> = {
  soft_cream: {
    label: 'Soft Cream',
    bg: '#FDF8EF',
    accent: '#0066CC',
    border: '#E2D9C8',
  },
  dark_slate: {
    label: 'Dark Slate',
    bg: '#1E293B',
    accent: '#60A5FA',
    border: '#334155',
  },
  high_contrast: {
    label: 'High Contrast',
    bg: '#FFFFFF',
    accent: '#000000',
    border: '#0F172A',
  },
  protanopia: {
    label: 'Protanopia Safe',
    bg: '#F8FAFC',
    accent: '#0057B8',
    border: '#CBD5E1',
  },
  deuteranopia: {
    label: 'Deuteranopia Safe',
    bg: '#F8FAFC',
    accent: '#2563EB',
    border: '#CBD5E1',
  },
  tritanopia: {
    label: 'Tritanopia Safe',
    bg: '#F8FAFC',
    accent: '#0F766E',
    border: '#CBD5E1',
  },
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

function formatDifficulty(level: DifficultyLevel): string {
  if (level === 'EASY') return 'Easy';
  if (level === 'MEDIUM') return 'Medium';
  return 'Hard';
}

function nearestStep<T extends number>(value: number, steps: readonly T[]): T {
  let best = steps[0];
  let bestDist = Math.abs(value - best);
  for (const step of steps) {
    const dist = Math.abs(value - step);
    if (dist < bestDist) {
      bestDist = dist;
      best = step;
    }
  }
  return best;
}

function resolveSensoryConfig(preferences: Preference): SensoryConfig {
  const base = preferences.sensoryConfig ?? buildDefaultSensoryConfigFromLegacy(preferences);
  const theme =
    preferences.visualHighContrast && base.visual.theme !== 'high_contrast'
      ? 'high_contrast'
      : base.visual.theme;
  const reduceMotion = base.visual.reduceMotion || !preferences.animationEnabled;
  return {
    ...base,
    visual: {
      ...base.visual,
      theme,
      reduceMotion,
    },
  };
}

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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [consentVersion, setConsentVersion] = useState(0);
  const [photoConsent, setPhotoConsent] = useState<boolean | null>(null);
  useEffect(() => {
    if (!editingId) {
      setPhotoConsent(null);
      return;
    }
    let live = true;
    setPhotoConsent(null);
    void apiFetch<{ consent: { consentPhotoUsage: boolean } }>(
      `/cbr/students/${encodeURIComponent(editingId)}/consent`,
    )
      .then((result) => {
        if (live) setPhotoConsent(Boolean(result.consent?.consentPhotoUsage));
      })
      .catch(() => {
        if (live) setPhotoConsent(false);
      });
    return () => {
      live = false;
    };
  }, [editingId, consentVersion]);
  const [viewingStickerBookFor, setViewingStickerBookFor] = useState<Student | null>(null);
  const [profileModalMode, setProfileModalMode] = useState<'create' | 'edit' | null>(null);
  const [archiveCandidate, setArchiveCandidate] = useState<Student | null>(null);
  const [mobileListOpen, setMobileListOpen] = useState<boolean>(false);
  const [displayName, setDisplayName] = useState('');
  const [ageGroup, setAgeGroup] = useState('8');
  const [ageError, setAgeError] = useState<string | null>(null);
  const [developmentalTier, setDevelopmentalTier] = useState<DevelopmentalTier>('PRIMARY');
  const [tierError, setTierError] = useState<string | null>(null);
  const [schoolLevel, setSchoolLevel] = useState<string>('');
  const [audioCuesRequired, setAudioCuesRequired] = useState<boolean>(false);
  const [accommodations, setAccommodations] = useState<LearnerAccommodations>({
    ...DEFAULT_LEARNER_ACCOMMODATIONS,
  });
  const [classroomGroup, setClassroomGroup] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [avatarEmoji, setAvatarEmoji] = useState<string>('fox');
  const [avatarCategory, setAvatarCategory] = useState<AvatarPresetCategory>('animal');
  const [pendingCropImage, setPendingCropImage] = useState<string | null>(null);
  const studentPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [notes, setNotes] = useState('');
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasLoaded, setHasLoaded] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<MorphState>('idle');
  const [lockSaving, setLockSaving] = useState<boolean>(false);
  const [themePreviewOn, setThemePreviewOn] = useState<boolean>(false);
  const [pendingTheme, setPendingTheme] = useState<SensoryConfig['visual']['theme'] | null>(null);
  const [themeCountdown, setThemeCountdown] = useState<number>(0);
  const { shakeClassName, triggerShake } = useDenialShake();
  const { pushToast } = useToast();
  const { isCalmMode, toggleCalmMode } = useCalmMode();
  const [selectedLivePing, setSelectedLivePing] = useLivePingPreference(selectedStudent?.id ?? '');

  const prefSeqByStudentRef = useRef<Record<string, number>>({});

  // Clear pending theme preview when switching learners or locking settings
  useEffect(() => {
    setPendingTheme(null);
    setThemeCountdown(0);
    setThemePreviewOn(false);
  }, [selectedStudent?.id, selectedStudent?.preferences.sensoryLocked]);

  // 15-second auto-discard countdown after selecting a new visual theme
  useEffect(() => {
    if (!pendingTheme || themeCountdown <= 0) return;
    const timer = window.setTimeout(() => {
      if (themeCountdown === 1) {
        const savedThemeLabel = selectedStudent
          ? VISUAL_THEME_META[resolveSensoryConfig(selectedStudent.preferences).visual.theme].label
          : 'previous theme';
        setPendingTheme(null);
        setThemeCountdown(0);
        setStatusMsg(`Changes discarded. Reverted to ${savedThemeLabel}.`);
      } else {
        setThemeCountdown((prev) => prev - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [pendingTheme, themeCountdown, selectedStudent]);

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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load assigned students.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadStudents();
  }, [initialStudentId]);

  function normalizeEditableAge(raw?: string | null): string {
    if (!raw) return '';
    const match = /\d+/.exec(raw.trim());
    if (!match) return '';
    const n = Number(match[0]);
    return Number.isInteger(n) && n >= 1 ? String(n) : '';
  }

  function openCreateModal() {
    if (!isAdmin) return;
    setEditingId(null);
    setDisplayName('');
    setAgeGroup('8');
    setAgeError(null);
    setDevelopmentalTier('PRIMARY');
    setTierError(null);
    setSchoolLevel('');
    setAudioCuesRequired(false);
    setAccommodations({ ...DEFAULT_LEARNER_ACCOMMODATIONS });
    setClassroomGroup('');
    setAvatarColor(AVATAR_COLORS[0]);
    setAvatarEmoji('fox');
    setAvatarCategory('animal');
    setPendingCropImage(null);
    setNotes('');
    setNameError(null);
    setProfileModalMode('create');
  }

  function startEdit(student: Student) {
    setEditingId(student.id);
    setDisplayName(student.displayName);
    const normalizedAge = normalizeEditableAge(student.ageGroup);
    const initialTier = student.developmentalTier ?? 'PRIMARY';
    setAgeGroup(normalizedAge);
    setAgeError(null);
    setDevelopmentalTier(initialTier);
    setTierError(getAgeTierValidationError(normalizedAge, initialTier));
    setSchoolLevel(student.schoolLevel ?? '');
    setAudioCuesRequired(Boolean(student.audioCuesRequired));
    setAccommodations(
      normalizeLearnerAccommodations(student.accommodations, Boolean(student.audioCuesRequired)),
    );
    const resolvedPreset = resolveAvatarPreset(
      student.id,
      student.avatarColor,
      student.avatarEmoji,
    );
    setClassroomGroup(student.classroomGroup ?? '');
    setAvatarColor(student.avatarColor);
    setAvatarEmoji(
      isUploadedAvatarImage(student.avatarEmoji) ? student.avatarEmoji : resolvedPreset.id,
    );
    setAvatarCategory(resolvedPreset.category);
    setPendingCropImage(null);
    setNotes(student.notes ?? '');
    setNameError(null);
    setProfileModalMode('edit');
  }

  function closeProfileModal() {
    setProfileModalMode(null);
    setEditingId(null);
    setNameError(null);
    setAgeError(null);
    setPendingCropImage(null);
  }

  async function handleStudentPhotoSelected(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select an image file (JPEG, PNG, or WebP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Image file must be under 8 MB.');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Unable to read image file.'));
        reader.readAsDataURL(file);
      });
      setErrorMsg(null);
      setPendingCropImage(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read image file.');
    }
  }

  async function handleSaveStudent(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setNameError(null);
    setAgeError(null);
    setTierError(null);

    if (!editingId && !isAdmin) {
      setErrorMsg('Only administrators can add new learners.');
      return;
    }

    const normalizedAccommodations = normalizeLearnerAccommodations(
      accommodations,
      audioCuesRequired,
    );

    const parsed = studentFormSchema.safeParse({
      displayName,
      ageGroup,
      developmentalTier,
      schoolLevel: schoolLevel.trim() || undefined,
      audioCuesRequired,
      accommodations: normalizedAccommodations,
      classroomGroup: classroomGroup.trim() || undefined,
      avatarColor,
      avatarEmoji,
      notes,
    });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg = firstIssue?.message ?? 'Invalid learner details.';
      if (firstIssue?.path?.[0] === 'ageGroup') {
        setAgeError(msg);
      } else if (firstIssue?.path?.[0] === 'developmentalTier') {
        setTierError(msg);
      } else {
        setNameError(msg);
      }
      setErrorMsg(msg);
      triggerShake();
      return;
    }

    setSaveState('loading');
    try {
      if (editingId) {
        const existingStudent = students.find((s) => s.id === editingId);
        const updatePayload: Parameters<typeof profileService.updateStudent>[1] = {
          ...parsed.data,
          schoolLevel: schoolLevel.trim() ? schoolLevel.trim() : null,
          classroomGroup: classroomGroup.trim() ? classroomGroup.trim() : null,
        };
        if (
          existingStudent &&
          isUploadedAvatarImage(parsed.data.avatarEmoji) &&
          parsed.data.avatarEmoji === existingStudent.avatarEmoji
        ) {
          delete updatePayload.avatarEmoji;
        }
        const updated = await profileService.updateStudent(editingId, updatePayload);
        setStatusMsg(`Updated ${updated.displayName}.`);
        pushToast({ title: `Updated ${updated.displayName}`, tone: 'success' });
      } else {
        const created = await profileService.createStudent(parsed.data);
        setSelectedStudent(created);
        setStatusMsg(`Created learner profile for ${created.displayName}.`);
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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save learner profile.');
      triggerShake();
    }
  }

  async function performToggleArchive(student: Student) {
    setErrorMsg(null);
    setStatusMsg(null);
    const nextActive = !student.isActive;
    try {
      const updated = await profileService.updateStudent(student.id, { isActive: nextActive });
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      if (selectedStudent?.id === updated.id) {
        setSelectedStudent(updated);
      }
      const message = isAdmin
        ? nextActive
          ? `Restored learner access for ${updated.displayName}.`
          : `Revoked learner access for ${updated.displayName}. Progress stays saved and access can be restored at any time.`
        : nextActive
          ? `Restored ${updated.displayName}.`
          : `Archived ${updated.displayName}. You can restore this profile at any time.`;
      setStatusMsg(message);
      pushToast({ title: message, tone: 'success' });
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update learner status.');
    } finally {
      setArchiveCandidate(null);
    }
  }

  function applyLocalPreferences(studentId: string, prefs: Preference) {
    setSelectedStudent((prev) => (prev?.id === studentId ? { ...prev, preferences: prefs } : prev));
    setStudents((prev) => prev.map((s) => (s.id === studentId ? { ...s, preferences: prefs } : s)));
  }

  async function commitPreferences(
    patch: Parameters<typeof profileService.updateStudentPreferences>[1],
    optimisticNext: Preference,
    confirmMessage: string,
  ) {
    if (!selectedStudent) return;
    const studentId = selectedStudent.id;
    const prevPrefs = selectedStudent.preferences;
    const seq = (prefSeqByStudentRef.current[studentId] ?? 0) + 1;
    prefSeqByStudentRef.current[studentId] = seq;

    setErrorMsg(null);
    setStatusMsg(null);
    applyLocalPreferences(studentId, optimisticNext);

    try {
      const saved = await profileService.updateStudentPreferences(studentId, patch);
      if (prefSeqByStudentRef.current[studentId] === seq) {
        applyLocalPreferences(studentId, saved);
        setStatusMsg(confirmMessage);
        window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
      }
    } catch (err) {
      if (prefSeqByStudentRef.current[studentId] === seq) {
        applyLocalPreferences(studentId, prevPrefs);
        const msg = err instanceof Error ? err.message : 'Unable to save preference changes.';
        setErrorMsg(msg);
        pushToast({ title: 'Update failed', description: msg, tone: 'error' });
      }
    }
  }

  function handleSimpleToggle(
    key: 'audioEnabled' | 'rewardsEnabled' | 'celebrationSoundEnabled',
    label: string,
  ) {
    if (!selectedStudent || selectedStudent.preferences.sensoryLocked) return;
    if (
      key === 'audioEnabled' &&
      selectedStudent.audioCuesRequired &&
      selectedStudent.preferences.audioEnabled
    ) {
      setErrorMsg(
        'Audio Prompts cannot be disabled while Audio cues required is turned on for this learner.',
      );
      return;
    }
    const nextVal = !selectedStudent.preferences[key];
    const optimisticNext: Preference = {
      ...selectedStudent.preferences,
      [key]: nextVal,
    };
    void commitPreferences(
      { [key]: nextVal },
      optimisticNext,
      `Saved ${label} for ${selectedStudent.displayName}.`,
    );
  }

  // Keep Gentle Animations and Reduce Motion mutually consistent (AC10)
  function handleGentleAnimationsToggle() {
    if (!selectedStudent || selectedStudent.preferences.sensoryLocked) return;
    const sc = resolveSensoryConfig(selectedStudent.preferences);
    const nextGentle = !selectedStudent.preferences.animationEnabled;
    const nextSensory: SensoryConfig = {
      ...sc,
      visual: {
        ...sc.visual,
        reduceMotion: !nextGentle,
      },
    };
    const optimisticNext: Preference = {
      ...selectedStudent.preferences,
      animationEnabled: nextGentle,
      sensoryConfig: nextSensory,
    };
    void commitPreferences(
      { animationEnabled: nextGentle, sensoryConfig: nextSensory },
      optimisticNext,
      `Updated motion preferences for ${selectedStudent.displayName}.`,
    );
  }

  function handleReduceMotionToggle() {
    if (!selectedStudent || selectedStudent.preferences.sensoryLocked) return;
    const sc = resolveSensoryConfig(selectedStudent.preferences);
    const nextReduceMotion = !sc.visual.reduceMotion;
    const nextGentle = nextReduceMotion ? false : true;
    const nextSensory: SensoryConfig = {
      ...sc,
      visual: {
        ...sc.visual,
        reduceMotion: nextReduceMotion,
      },
    };
    const optimisticNext: Preference = {
      ...selectedStudent.preferences,
      animationEnabled: nextGentle,
      sensoryConfig: nextSensory,
    };
    void commitPreferences(
      { animationEnabled: nextGentle, sensoryConfig: nextSensory },
      optimisticNext,
      `Updated motion preferences for ${selectedStudent.displayName}.`,
    );
  }

  function handleDifficultyChange(difficulty: DifficultyLevel) {
    if (!selectedStudent || selectedStudent.preferences.sensoryLocked) return;
    if (selectedStudent.preferences.difficulty === difficulty) return;
    const optimisticNext: Preference = {
      ...selectedStudent.preferences,
      difficulty,
    };
    void commitPreferences(
      { difficulty },
      optimisticNext,
      `Set initial difficulty to ${formatDifficulty(difficulty)} for ${selectedStudent.displayName}.`,
    );
  }

  // Select a visual theme as a pending change with a 15-second Save / Discard countdown
  function handleThemeChange(theme: SensoryConfig['visual']['theme']) {
    if (!selectedStudent || selectedStudent.preferences.sensoryLocked) return;
    const sc = resolveSensoryConfig(selectedStudent.preferences);
    if (theme === sc.visual.theme) {
      setPendingTheme(null);
      setThemeCountdown(0);
      return;
    }
    setPendingTheme(theme);
    setThemeCountdown(15);
    setThemePreviewOn(true);
    setErrorMsg(null);
    setStatusMsg(null);
  }

  function handleSavePendingTheme() {
    if (!selectedStudent || !pendingTheme || selectedStudent.preferences.sensoryLocked) return;
    const sc = resolveSensoryConfig(selectedStudent.preferences);
    const chosen = pendingTheme;
    const isHighContrast = chosen === 'high_contrast';
    const nextSensory: SensoryConfig = {
      ...sc,
      visual: {
        ...sc.visual,
        theme: chosen,
      },
    };
    const optimisticNext: Preference = {
      ...selectedStudent.preferences,
      visualHighContrast: isHighContrast,
      sensoryConfig: nextSensory,
    };
    setPendingTheme(null);
    setThemeCountdown(0);
    void commitPreferences(
      { visualHighContrast: isHighContrast, sensoryConfig: nextSensory },
      optimisticNext,
      `Saved ${VISUAL_THEME_META[chosen].label} theme for ${selectedStudent.displayName}.`,
    );
  }

  function handleDiscardPendingTheme() {
    setPendingTheme(null);
    setThemeCountdown(0);
    setThemePreviewOn(false);
  }

  function handleSensoryUpdate(nextSensory: SensoryConfig, label: string) {
    if (!selectedStudent || selectedStudent.preferences.sensoryLocked) return;
    const optimisticNext: Preference = {
      ...selectedStudent.preferences,
      sensoryConfig: nextSensory,
    };
    void commitPreferences(
      { sensoryConfig: nextSensory },
      optimisticNext,
      `Updated ${label} for ${selectedStudent.displayName}.`,
    );
  }

  async function handleToggleSensoryLock() {
    if (!selectedStudent || lockSaving) return;
    const studentId = selectedStudent.id;
    const studentName = selectedStudent.displayName;
    const nextLocked = !selectedStudent.preferences.sensoryLocked;
    setLockSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatedPrefs = await profileService.updateStudentPreferences(studentId, {
        sensoryLocked: nextLocked,
        reason: nextLocked
          ? 'Educator locked sensory settings for consistent accommodation'
          : 'Educator unlocked sensory settings',
      });
      applyLocalPreferences(studentId, updatedPrefs);
      setStatusMsg(
        nextLocked
          ? `Locked settings for ${studentName}.`
          : `Unlocked settings for ${studentName}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update lock state.');
    } finally {
      setLockSaving(false);
    }
  }

  const archivedCount = students.filter((s) => !s.isActive).length;
  const visibleStudents = showArchived ? students : students.filter((s) => s.isActive);

  function renderStudentListItems() {
    if (isLoading && students.length === 0) {
      return <SkeletonRowList rows={4} label="Loading assigned learners" />;
    }
    if (!hasLoaded && students.length === 0) {
      return (
        <div className="ms-pref-empty-state">
          <p className="ms-mgmt-subtitle">Unable to load assigned learners right now.</p>
          <button
            type="button"
            className="ms-mgmt-btn ms-mgmt-btn--secondary"
            onClick={() => void loadStudents()}
          >
            Retry
          </button>
        </div>
      );
    }
    if (visibleStudents.length === 0) {
      return (
        <p className="ms-mgmt-subtitle">
          {archivedCount > 0
            ? 'All assigned learners are currently archived. Show archived profiles to restore one.'
            : isAdmin
              ? 'No learners added yet. Use Add Student to create a learner profile.'
              : 'No learners assigned yet. Ask an administrator to assign learners to your account.'}
        </p>
      );
    }

    return (
      <div className="ms-ws-student-list ms-handoff-reveal" role="list">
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
                role="listitem"
                className={`ms-ws-student-card ${isSelected ? 'ms-ws-student-card--selected' : ''} ${
                  !stu.isActive ? 'ms-ws-student-card--archived' : ''
                }`}
              >
                <button
                  type="button"
                  className="ms-ws-student-select"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedStudent(stu);
                    setMobileListOpen(false);
                  }}
                >
                  <LearnerAvatar
                    studentId={stu.id}
                    displayName={stu.displayName}
                    avatarColor={stu.avatarColor}
                    avatarPreset={stu.avatarEmoji}
                    size={40}
                    shape="circle"
                    className="ms-mgmt-avatar"
                    style={viewTransitionStyle(`learner-avatar-${stu.id}`)}
                  />
                  <span className="ms-ws-student-info">
                    <span className="ms-ws-student-name">
                      <span>{stu.displayName}</span>
                      {stu.audioCuesRequired && (
                        <span className="ms-ws-tag ms-ws-tag--audio ms-icon-inline">
                          <Volume2 size={11} strokeWidth={2.2} aria-hidden="true" />
                          <span>Audio Required</span>
                        </span>
                      )}
                      {!stu.isActive && (
                        <span className="ms-ws-tag">{isAdmin ? 'Revoked' : 'Archived'}</span>
                      )}
                    </span>
                    <span className="ms-ws-student-meta">
                      <span>{formatDifficulty(stu.preferences.difficulty)}</span>
                      {stu.schoolLevel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{stu.schoolLevel}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        {stu.audioCuesRequired
                          ? 'Audio Required'
                          : stu.preferences.audioEnabled
                            ? 'Audio On'
                            : 'Audio Muted'}
                      </span>
                    </span>
                  </span>
                  {isSelected && (
                    <span className="ms-ws-selected-mark" aria-label="Selected learner">
                      <Check size={15} strokeWidth={2.5} aria-hidden="true" />
                    </span>
                  )}
                </button>

                <div className="ms-ws-student-actions">
                  <button
                    type="button"
                    className="ms-ws-action-btn"
                    aria-label={`Edit ${stu.displayName}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      startEdit(stu);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="ms-ws-action-btn"
                    aria-label={
                      isAdmin
                        ? stu.isActive
                          ? `Revoke access for ${stu.displayName}`
                          : `Restore access for ${stu.displayName}`
                        : stu.isActive
                          ? `Archive ${stu.displayName}`
                          : `Restore ${stu.displayName}`
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (stu.isActive) {
                        setArchiveCandidate(stu);
                      } else {
                        void performToggleArchive(stu);
                      }
                    }}
                  >
                    {isAdmin
                      ? stu.isActive
                        ? 'Revoke access'
                        : 'Restore access'
                      : stu.isActive
                        ? 'Archive'
                        : 'Restore'}
                  </button>
                </div>
              </div>
            </SwipeableRow>
          );
        })}
      </div>
    );
  }

  return (
    <PullToRefresh onRefresh={loadStudents}>
      <div className="ms-ws-root">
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

        {/* Compact Learner Switcher for Tablet Portrait & Mobile */}
        <div className="ms-ws-mobile-bar">
          <button
            type="button"
            className="ms-ws-mobile-picker"
            aria-expanded={mobileListOpen}
            aria-controls="ms-assigned-students-panel"
            onClick={() => setMobileListOpen((prev) => !prev)}
          >
            <span className="ms-ws-mobile-picker-left">
              {selectedStudent ? (
                <LearnerAvatar
                  studentId={selectedStudent.id}
                  displayName={selectedStudent.displayName}
                  avatarColor={selectedStudent.avatarColor}
                  avatarPreset={selectedStudent.avatarEmoji}
                  size={34}
                  shape="circle"
                />
              ) : null}
              <span className="ms-ws-mobile-picker-copy">
                <span className="ms-ws-mobile-picker-label">
                  Assigned Students ({visibleStudents.length})
                </span>
                <span className="ms-ws-mobile-picker-name">
                  {selectedStudent ? selectedStudent.displayName : 'Choose a learner'}
                </span>
              </span>
            </span>
            <ChevronDown
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className={`ms-ws-mobile-chevron ${mobileListOpen ? 'ms-ws-mobile-chevron--open' : ''}`}
            />
          </button>
        </div>

        <div className="ms-ws-grid">
          {/* LEFT PANEL: Assigned Students */}
          <section
            id="ms-assigned-students-panel"
            aria-label="Assigned Students"
            className={`ms-ws-panel ms-ws-students-panel ${
              mobileListOpen ? 'ms-ws-students-panel--open' : ''
            }`}
          >
            <div className="ms-ws-panel-head">
              <div className="ms-ws-head-copy">
                <h2 className="ms-ws-title">
                  <span>Assigned Students</span>
                  <span className="ms-ws-count ms-tabular">{visibleStudents.length}</span>
                </h2>
                <p className="ms-ws-desc">Select a learner to manage their preferences.</p>
              </div>

              {(isAdmin || archivedCount > 0) && (
                <div className="ms-ws-head-actions">
                  {isAdmin && (
                    <button
                      type="button"
                      className="ms-ws-btn ms-ws-btn--primary"
                      onClick={openCreateModal}
                    >
                      <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                      <span>Add Student</span>
                    </button>
                  )}
                  {archivedCount > 0 && (
                    <button
                      type="button"
                      className="ms-ws-btn ms-ws-btn--subtle"
                      aria-pressed={showArchived}
                      onClick={() => setShowArchived((prev) => !prev)}
                    >
                      {showArchived
                        ? isAdmin
                          ? 'Hide revoked'
                          : 'Hide archived'
                        : isAdmin
                          ? `Revoked (${archivedCount})`
                          : `Archived (${archivedCount})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {renderStudentListItems()}
          </section>

          {/* RIGHT PANEL: Learning & Sensory Preferences */}
          <section aria-label="Learning Preferences" className="ms-ws-panel ms-ws-prefs-panel">
            {!selectedStudent ? (
              <div className="ms-pref-empty-state">
                <h2 className="ms-ws-title">Learning &amp; Sensory Preferences</h2>
                <p className="ms-ws-desc">
                  Select a learner from Assigned Students to view and manage their preferences.
                </p>
              </div>
            ) : (
              (() => {
                const sc = resolveSensoryConfig(selectedStudent.preferences);
                const locked = Boolean(selectedStudent.preferences.sensoryLocked);
                const tierLabel = TIER_SHORT_LABELS[selectedStudent.developmentalTier ?? 'PRIMARY'];
                const activeNarrationStep = nearestStep(sc.audio.narrationVol, VOLUME_STEPS);
                const activeSfxStep = nearestStep(sc.audio.sfxVol, VOLUME_STEPS);
                const activeDelayStep = nearestStep(sc.motor.tapDebounceMs, TAP_DELAY_STEPS);
                const canDecreaseFont = sc.visual.fontScale > 1.01;
                const canIncreaseFont = sc.visual.fontScale < 1.99;

                return (
                  <>
                    {/* Header */}
                    <div className="ms-ws-prefs-head">
                      <div className="ms-ws-head-copy">
                        <div className="ms-ws-selected-banner">
                          <LearnerAvatar
                            studentId={selectedStudent.id}
                            displayName={selectedStudent.displayName}
                            avatarColor={selectedStudent.avatarColor}
                            avatarPreset={selectedStudent.avatarEmoji}
                            size={44}
                            shape="circle"
                          />
                          <div className="ms-ws-selected-banner-copy">
                            <span
                              className="ms-ws-selected-banner-name"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span>{selectedStudent.displayName}</span>
                              {selectedStudent.audioCuesRequired && (
                                <span className="ms-ws-tag ms-ws-tag--audio ms-icon-inline">
                                  <Volume2 size={12} strokeWidth={2.2} aria-hidden="true" />
                                  <span>Audio Required</span>
                                </span>
                              )}
                            </span>
                            <span className="ms-ws-selected-banner-meta">
                              {tierLabel} ·{' '}
                              {formatDifficulty(selectedStudent.preferences.difficulty)}
                              {selectedStudent.schoolLevel
                                ? ` · ${selectedStudent.schoolLevel}`
                                : ''}
                            </span>
                          </div>
                        </div>
                        <h2 className="ms-ws-title">Learning &amp; Sensory Preferences</h2>
                        <p className="ms-ws-desc">
                          Changes apply immediately to supervised learning sessions.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ms-ws-sticker-btn"
                        onClick={() => setViewingStickerBookFor(selectedStudent)}
                      >
                        <BookOpen size={17} strokeWidth={2} aria-hidden="true" />
                        <span>View Sticker Book</span>
                      </button>
                    </div>

                    {locked && (
                      <div className="ms-ws-lock-banner" role="status">
                        <Lock size={16} strokeWidth={2} aria-hidden="true" />
                        <span>
                          Settings are locked for {selectedStudent.displayName}. Unlock settings in
                          Sensory Profile to make changes.
                        </span>
                      </div>
                    )}

                    {/* Section A: Learning & Feedback */}
                    <div className="ms-ws-section">
                      <h3 className="ms-ws-section-title">Learning &amp; Feedback</h3>
                      <div className="ms-ws-group-card">
                        <div className="ms-ws-setting-row">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Audio Prompts</span>
                            <span className="ms-ws-setting-desc">
                              {selectedStudent.audioCuesRequired
                                ? 'Locked on while Audio cues required is active on this profile.'
                                : 'Reads activity instructions aloud during sessions.'}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-pressed={
                              selectedStudent.audioCuesRequired
                                ? true
                                : selectedStudent.preferences.audioEnabled
                            }
                            aria-label="Audio Prompts"
                            disabled={locked || Boolean(selectedStudent.audioCuesRequired)}
                            style={{ minHeight: '64px' }}
                            className="ms-ws-switch-btn"
                            onClick={() => handleSimpleToggle('audioEnabled', 'Audio Prompts')}
                          >
                            <span
                              className={`ms-switch-track ${
                                selectedStudent.audioCuesRequired ||
                                selectedStudent.preferences.audioEnabled
                                  ? 'ms-switch-track--on'
                                  : ''
                              }`}
                              aria-hidden="true"
                            >
                              <span className="ms-switch-thumb" />
                            </span>
                          </button>
                        </div>

                        <div className="ms-ws-setting-row">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Gentle Animations</span>
                            <span className="ms-ws-setting-desc">
                              Uses calm transitions for feedback. Turning this on disables Reduce
                              Motion.
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-pressed={selectedStudent.preferences.animationEnabled}
                            aria-label="Gentle Animations"
                            disabled={locked}
                            style={{ minHeight: '64px' }}
                            className="ms-ws-switch-btn"
                            onClick={handleGentleAnimationsToggle}
                          >
                            <span
                              className={`ms-switch-track ${
                                selectedStudent.preferences.animationEnabled
                                  ? 'ms-switch-track--on'
                                  : ''
                              }`}
                              aria-hidden="true"
                            >
                              <span className="ms-switch-thumb" />
                            </span>
                          </button>
                        </div>

                        <div className="ms-ws-setting-row">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Show Stars &amp; Rewards</span>
                            <span className="ms-ws-setting-desc">
                              Displays earned stars and sticker progress after activities.
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-pressed={selectedStudent.preferences.rewardsEnabled}
                            aria-label="Show Stars & Rewards"
                            disabled={locked}
                            style={{ minHeight: '64px' }}
                            className="ms-ws-switch-btn"
                            onClick={() =>
                              handleSimpleToggle('rewardsEnabled', 'Show Stars & Rewards')
                            }
                          >
                            <span
                              className={`ms-switch-track ${
                                selectedStudent.preferences.rewardsEnabled
                                  ? 'ms-switch-track--on'
                                  : ''
                              }`}
                              aria-hidden="true"
                            >
                              <span className="ms-switch-thumb" />
                            </span>
                          </button>
                        </div>

                        <div className="ms-ws-setting-row">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Celebration Sound</span>
                            <span className="ms-ws-setting-desc">
                              Plays a soft chime when an activity is completed.
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-pressed={selectedStudent.preferences.celebrationSoundEnabled}
                            aria-label="Celebration Sound"
                            disabled={locked}
                            style={{ minHeight: '64px' }}
                            className="ms-ws-switch-btn"
                            onClick={() =>
                              handleSimpleToggle('celebrationSoundEnabled', 'Celebration Sound')
                            }
                          >
                            <span
                              className={`ms-switch-track ${
                                selectedStudent.preferences.celebrationSoundEnabled
                                  ? 'ms-switch-track--on'
                                  : ''
                              }`}
                              aria-hidden="true"
                            >
                              <span className="ms-switch-thumb" />
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Section B: Learning Difficulty */}
                    <div className="ms-ws-section">
                      <h3 className="ms-ws-section-title">Learning Difficulty</h3>
                      <div className="ms-ws-group-card ms-ws-group-card--padded">
                        <div className="ms-ws-control-head">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Initial Difficulty Level</span>
                            <span className="ms-ws-setting-desc">
                              Applied to newly assigned learning activities.
                            </span>
                          </div>
                        </div>
                        <div
                          className="ms-ws-segmented ms-ws-segmented--3"
                          role="group"
                          aria-label="Initial Difficulty Level"
                        >
                          {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => {
                            const active = selectedStudent.preferences.difficulty === level;
                            return (
                              <button
                                key={level}
                                type="button"
                                aria-pressed={active}
                                disabled={locked}
                                className={`ms-ws-seg-btn ${active ? 'ms-ws-seg-btn--active' : ''}`}
                                onClick={() => handleDifficultyChange(level)}
                              >
                                {formatDifficulty(level)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Section C: Sensory Profile Header & Lock */}
                    <div className="ms-ws-section">
                      <div className="ms-ws-sensory-banner">
                        <div className="ms-ws-head-copy">
                          <div className="ms-ws-title-row">
                            <h3 className="ms-ws-section-title" style={{ margin: 0 }}>
                              Sensory Profile
                            </h3>
                            <span className="ms-ws-meta-tag">Schema v1 · {tierLabel}</span>
                          </div>
                          <p className="ms-ws-desc">Adjust text, sound and touch settings.</p>
                        </div>
                        <button
                          type="button"
                          className={`ms-ws-btn ${
                            locked ? 'ms-ws-btn--primary' : 'ms-ws-btn--subtle'
                          }`}
                          aria-pressed={locked}
                          disabled={lockSaving}
                          onClick={() => void handleToggleSensoryLock()}
                        >
                          {locked ? (
                            <>
                              <Unlock size={15} strokeWidth={2} aria-hidden="true" />
                              <span>Unlock Settings</span>
                            </>
                          ) : (
                            <>
                              <Lock size={15} strokeWidth={2} aria-hidden="true" />
                              <span>Lock Settings</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div
                        className="ms-ws-group-card ms-ws-group-card--padded"
                        style={{ marginTop: '12px' }}
                      >
                        <div
                          className="ms-ws-setting-row"
                          style={{ padding: 0, minHeight: 'auto', border: 0 }}
                        >
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">
                              Calm Mode ({isCalmMode ? 'Active' : 'Off'})
                            </span>
                            <span className="ms-ws-setting-desc">
                              Keeps {selectedStudent.displayName}&apos;s saved visual theme and
                              spoken instructions while suppressing decorative animations, sound
                              effects, and unexpected autoplay.
                            </span>
                          </div>
                          <button
                            type="button"
                            className={`ms-ws-btn ms-ws-btn--compact ${
                              isCalmMode ? 'ms-ws-btn--primary' : 'ms-ws-btn--subtle'
                            }`}
                            aria-pressed={isCalmMode}
                            onClick={toggleCalmMode}
                          >
                            <Wind size={15} strokeWidth={2} aria-hidden="true" />
                            <span>{isCalmMode ? 'Calm Mode: On' : 'Turn On Calm Mode'}</span>
                          </button>
                        </div>

                        <div
                          className="ms-ws-setting-row"
                          style={{
                            paddingTop: '12px',
                            marginTop: '12px',
                            minHeight: 'auto',
                            borderTop: '1px solid var(--apple-separator, #e5e5ea)',
                          }}
                        >
                          <div className="ms-ws-setting-copy">
                            <span
                              className="ms-ws-setting-name"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                            >
                              <span>Show Live Ping / Latency</span>
                              <LivePingBadge enabled={selectedLivePing} compact />
                            </span>
                            <span className="ms-ws-setting-desc">
                              Displays a live connection badge on this device (Green: good, Yellow:
                              slow, Red: laggy).
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={selectedLivePing}
                            aria-label="Show Live Ping / Latency"
                            className="ms-ws-switch-btn"
                            onClick={() => setSelectedLivePing(!selectedLivePing)}
                          >
                            <span
                              className={`ms-switch-track ${
                                selectedLivePing ? 'ms-switch-track--on' : ''
                              }`}
                              aria-hidden="true"
                            >
                              <span className="ms-switch-thumb" />
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Section D: Visual Comfort */}
                    <div className="ms-ws-section">
                      <h3 className="ms-ws-section-title">Visual Comfort</h3>
                      <div className="ms-ws-group-card ms-ws-group-card--padded ms-ws-stack-lg">
                        {/* Font Scale Stepper (no slider) */}
                        <div className="ms-ws-inline-control">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Font Scale</span>
                            <span className="ms-ws-setting-desc">
                              Adjusts lesson text size between 1.0x and 2.0x.
                            </span>
                          </div>
                          <div className="ms-ws-stepper" role="group" aria-label="Font Scale">
                            <button
                              type="button"
                              className="ms-ws-stepper-btn"
                              aria-label="Decrease text size"
                              disabled={locked || !canDecreaseFont}
                              onClick={() => {
                                const nextScale = Math.max(
                                  1.0,
                                  Math.round((sc.visual.fontScale - 0.1) * 10) / 10,
                                );
                                handleSensoryUpdate(
                                  { ...sc, visual: { ...sc.visual, fontScale: nextScale } },
                                  'font scale',
                                );
                              }}
                            >
                              <Minus size={18} strokeWidth={2.2} aria-hidden="true" />
                            </button>
                            <span className="ms-ws-stepper-val ms-tabular" aria-live="polite">
                              {sc.visual.fontScale.toFixed(1)}x
                            </span>
                            <button
                              type="button"
                              className="ms-ws-stepper-btn"
                              aria-label="Increase text size"
                              disabled={locked || !canIncreaseFont}
                              onClick={() => {
                                const nextScale = Math.min(
                                  2.0,
                                  Math.round((sc.visual.fontScale + 0.1) * 10) / 10,
                                );
                                handleSensoryUpdate(
                                  { ...sc, visual: { ...sc.visual, fontScale: nextScale } },
                                  'font scale',
                                );
                              }}
                            >
                              <Plus size={18} strokeWidth={2.2} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Visual Theme Grid (single source of truth for High Contrast) */}
                        <div className="ms-ws-subblock">
                          <div className="ms-ws-value-head">
                            <div className="ms-ws-setting-copy">
                              <span className="ms-ws-setting-name">Visual Theme</span>
                              <span className="ms-ws-setting-desc">
                                Includes High Contrast and color-vision-safe palettes.
                              </span>
                            </div>
                            <button
                              type="button"
                              className={`ms-ws-preview-btn ${
                                themePreviewOn ? 'ms-ws-preview-btn--active' : ''
                              }`}
                              aria-pressed={themePreviewOn}
                              onClick={() => setThemePreviewOn((prev) => !prev)}
                            >
                              {themePreviewOn ? (
                                <EyeOff size={16} strokeWidth={2} aria-hidden="true" />
                              ) : (
                                <Eye size={16} strokeWidth={2} aria-hidden="true" />
                              )}
                              <span>{themePreviewOn ? 'Hide preview' : 'Preview'}</span>
                            </button>
                          </div>

                          <div className="ms-ws-theme-grid" role="group" aria-label="Visual Theme">
                            {SENSORY_VISUAL_THEMES.map((themeKey) => {
                              const meta = VISUAL_THEME_META[themeKey];
                              const displayedTheme = pendingTheme ?? sc.visual.theme;
                              const active = displayedTheme === themeKey;
                              return (
                                <button
                                  key={themeKey}
                                  type="button"
                                  aria-pressed={active}
                                  disabled={locked}
                                  className={`ms-ws-theme-card ${
                                    active ? 'ms-ws-theme-card--active' : ''
                                  }`}
                                  onClick={() => handleThemeChange(themeKey)}
                                >
                                  <span
                                    className="ms-ws-theme-preview"
                                    style={{
                                      backgroundColor: meta.bg,
                                      borderColor: meta.border,
                                    }}
                                    aria-hidden="true"
                                  >
                                    <span
                                      className="ms-ws-theme-preview-dot"
                                      style={{ backgroundColor: meta.accent }}
                                    />
                                  </span>
                                  <span className="ms-ws-theme-label">{meta.label}</span>
                                  {active && (
                                    <Check
                                      size={14}
                                      strokeWidth={2.5}
                                      className="ms-ws-theme-check"
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {pendingTheme && (
                            <div
                              className="ms-ws-theme-confirm-bar"
                              role="status"
                              aria-live="polite"
                            >
                              <div className="ms-ws-theme-confirm-copy">
                                <span>
                                  Save <strong>{VISUAL_THEME_META[pendingTheme].label}</strong> for{' '}
                                  {selectedStudent.displayName}?
                                </span>
                                <span className="ms-ws-theme-countdown ms-tabular">
                                  Discarding in {themeCountdown}s
                                </span>
                              </div>
                              <div className="ms-ws-theme-confirm-actions">
                                <button
                                  type="button"
                                  className="ms-ws-btn ms-ws-btn--subtle"
                                  onClick={handleDiscardPendingTheme}
                                >
                                  Discard
                                </button>
                                <button
                                  type="button"
                                  className="ms-ws-btn ms-ws-btn--primary"
                                  onClick={handleSavePendingTheme}
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          )}

                          {themePreviewOn && (
                            <div
                              className="ms-ws-theme-live-preview"
                              data-sensory-theme={pendingTheme ?? sc.visual.theme}
                              role="region"
                              aria-label="Visual theme preview"
                            >
                              <div className="ms-ws-live-preview-eyebrow">
                                Previewing{' '}
                                {VISUAL_THEME_META[pendingTheme ?? sc.visual.theme].label}
                              </div>
                              <div className="ms-ws-live-preview-card">
                                <div className="ms-ws-live-preview-prompt">
                                  Which picture matches the word apple?
                                </div>
                                <div className="ms-ws-live-preview-options">
                                  <span className="ms-ws-live-preview-opt ms-ws-live-preview-opt--accent">
                                    Apple
                                  </span>
                                  <span className="ms-ws-live-preview-opt">Chair</span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Typography */}
                        <div className="ms-ws-subblock">
                          <span className="ms-ws-setting-name">Typography</span>
                          <div
                            className="ms-ws-segmented ms-ws-segmented--3"
                            role="group"
                            aria-label="Typography"
                          >
                            {SENSORY_FONT_FAMILIES.map((font) => {
                              const active = sc.visual.fontFamily === font;
                              return (
                                <button
                                  key={font}
                                  type="button"
                                  aria-pressed={active}
                                  disabled={locked}
                                  className={`ms-ws-seg-btn ${active ? 'ms-ws-seg-btn--active' : ''}`}
                                  onClick={() =>
                                    handleSensoryUpdate(
                                      { ...sc, visual: { ...sc.visual, fontFamily: font } },
                                      'typography',
                                    )
                                  }
                                >
                                  {font}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Section E: Audio & Interaction */}
                    <div className="ms-ws-section">
                      <h3 className="ms-ws-section-title">Audio &amp; Interaction</h3>
                      <div className="ms-ws-group-card ms-ws-group-card--padded ms-ws-stack-lg">
                        {/* Narration Volume (5-step) */}
                        <div className="ms-ws-subblock">
                          <div className="ms-ws-value-head">
                            <span className="ms-ws-setting-name">Narration Volume</span>
                            <span className="ms-ws-value-pill ms-tabular">
                              {sc.audio.narrationVol}%
                            </span>
                          </div>
                          <div
                            className="ms-ws-segmented ms-ws-segmented--5"
                            role="group"
                            aria-label="Narration Volume"
                          >
                            {VOLUME_STEPS.map((vol) => {
                              const active = activeNarrationStep === vol;
                              const audioMuteBlocked =
                                Boolean(selectedStudent.audioCuesRequired) && vol === 0;
                              return (
                                <button
                                  key={vol}
                                  type="button"
                                  aria-pressed={active}
                                  disabled={locked || audioMuteBlocked}
                                  title={
                                    audioMuteBlocked
                                      ? 'Narration volume cannot be 0% while Audio cues required is enabled'
                                      : undefined
                                  }
                                  className={`ms-ws-seg-btn ms-tabular ${
                                    active ? 'ms-ws-seg-btn--active' : ''
                                  }`}
                                  onClick={() =>
                                    handleSensoryUpdate(
                                      { ...sc, audio: { ...sc.audio, narrationVol: vol } },
                                      'narration volume',
                                    )
                                  }
                                >
                                  {vol}%
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Effects Volume (5-step) */}
                        <div className="ms-ws-subblock">
                          <div className="ms-ws-value-head">
                            <span className="ms-ws-setting-name">Effects Volume</span>
                            <span className="ms-ws-value-pill ms-tabular">{sc.audio.sfxVol}%</span>
                          </div>
                          <div
                            className="ms-ws-segmented ms-ws-segmented--5"
                            role="group"
                            aria-label="Effects Volume"
                          >
                            {VOLUME_STEPS.map((vol) => {
                              const active = activeSfxStep === vol;
                              return (
                                <button
                                  key={vol}
                                  type="button"
                                  aria-pressed={active}
                                  disabled={locked}
                                  className={`ms-ws-seg-btn ms-tabular ${
                                    active ? 'ms-ws-seg-btn--active' : ''
                                  }`}
                                  onClick={() =>
                                    handleSensoryUpdate(
                                      { ...sc, audio: { ...sc.audio, sfxVol: vol } },
                                      'effects volume',
                                    )
                                  }
                                >
                                  {vol}%
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Audio Tone Profile & Motor Input Mode */}
                        <div className="ms-ws-two-col">
                          <div className="ms-ws-subblock">
                            <span className="ms-ws-setting-name">Audio Tone Profile</span>
                            <div
                              className="ms-ws-segmented ms-ws-segmented--2"
                              role="group"
                              aria-label="Audio Tone Profile"
                            >
                              {SENSORY_TONE_PROFILES.map((tp) => {
                                const active = sc.audio.toneProfile === tp;
                                return (
                                  <button
                                    key={tp}
                                    type="button"
                                    aria-pressed={active}
                                    disabled={locked}
                                    className={`ms-ws-seg-btn ${
                                      active ? 'ms-ws-seg-btn--active' : ''
                                    }`}
                                    onClick={() =>
                                      handleSensoryUpdate(
                                        { ...sc, audio: { ...sc.audio, toneProfile: tp } },
                                        'audio tone profile',
                                      )
                                    }
                                  >
                                    {TONE_PROFILE_LABELS[tp]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="ms-ws-subblock">
                            <span className="ms-ws-setting-name">Motor Input Mode</span>
                            <div
                              className="ms-ws-segmented ms-ws-segmented--2"
                              role="group"
                              aria-label="Motor Input Mode"
                            >
                              {SENSORY_INPUT_MODES.map((mode) => {
                                const active = sc.motor.inputMode === mode;
                                return (
                                  <button
                                    key={mode}
                                    type="button"
                                    aria-pressed={active}
                                    disabled={locked}
                                    className={`ms-ws-seg-btn ${
                                      active ? 'ms-ws-seg-btn--active' : ''
                                    }`}
                                    onClick={() =>
                                      handleSensoryUpdate(
                                        { ...sc, motor: { ...sc.motor, inputMode: mode } },
                                        'motor input mode',
                                      )
                                    }
                                  >
                                    {INPUT_MODE_LABELS[mode]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Tap Response Delay (replaces Tap Debounce slider) */}
                        <div className="ms-ws-subblock">
                          <div className="ms-ws-value-head">
                            <div className="ms-ws-setting-copy">
                              <span className="ms-ws-setting-name">Tap Response Delay</span>
                              <span className="ms-ws-setting-desc">
                                Prevents accidental repeated taps.
                              </span>
                            </div>
                            <span className="ms-ws-value-pill ms-tabular">
                              {sc.motor.tapDebounceMs} ms
                            </span>
                          </div>
                          <div
                            className="ms-ws-segmented ms-ws-segmented--4"
                            role="group"
                            aria-label="Tap Response Delay"
                          >
                            {TAP_DELAY_STEPS.map((ms) => {
                              const active = activeDelayStep === ms;
                              return (
                                <button
                                  key={ms}
                                  type="button"
                                  aria-pressed={active}
                                  disabled={locked}
                                  className={`ms-ws-seg-btn ms-tabular ${
                                    active ? 'ms-ws-seg-btn--active' : ''
                                  }`}
                                  onClick={() =>
                                    handleSensoryUpdate(
                                      { ...sc, motor: { ...sc.motor, tapDebounceMs: ms } },
                                      'tap response delay',
                                    )
                                  }
                                >
                                  {ms} ms
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Section F: Motion & Focus */}
                    <div className="ms-ws-section">
                      <h3 className="ms-ws-section-title">Motion &amp; Focus</h3>
                      <div className="ms-ws-group-card">
                        <div className="ms-ws-setting-row">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Reduce Motion</span>
                            <span className="ms-ws-setting-desc">
                              Disables non-essential animations across lessons.
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={sc.visual.reduceMotion}
                            aria-label="Reduce Motion"
                            disabled={locked}
                            className="ms-ws-switch-btn"
                            onClick={handleReduceMotionToggle}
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

                        <div className="ms-ws-setting-row">
                          <div className="ms-ws-setting-copy">
                            <span className="ms-ws-setting-name">Focus Mode</span>
                            <span className="ms-ws-setting-desc">
                              Hides secondary interface elements during active cards.
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={sc.visual.focusMode}
                            aria-label="Focus Mode"
                            disabled={locked}
                            className="ms-ws-switch-btn"
                            onClick={() =>
                              handleSensoryUpdate(
                                {
                                  ...sc,
                                  visual: { ...sc.visual, focusMode: !sc.visual.focusMode },
                                },
                                'focus mode',
                              )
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

                    {/* Section G: At-Home Student Sign-In Access */}
                    <LearnerHomeAccessCard
                      key={selectedStudent.id}
                      studentId={selectedStudent.id}
                      studentName={selectedStudent.displayName}
                      developmentalTier={selectedStudent.developmentalTier}
                      ageGroup={selectedStudent.ageGroup}
                      schoolLevel={selectedStudent.schoolLevel}
                      classroomGroup={selectedStudent.classroomGroup}
                      avatarColor={selectedStudent.avatarColor}
                      avatarEmoji={selectedStudent.avatarEmoji}
                      consentVersion={consentVersion}
                      onQrIssued={() => void loadStudents()}
                      headerAction={
                        <BatchQrPrintButton
                          students={students.map((s) => ({
                            id: s.id,
                            displayName: s.displayName,
                            classroomGroup: s.classroomGroup,
                            hasActiveQr: s.hasActiveQr,
                          }))}
                          onIssued={() => void loadStudents()}
                        />
                      }
                    />

                    {/* Section H: CBR Centre & Home Bridge */}
                    <EducatorCbrPanel
                      key={`cbr-${selectedStudent.id}`}
                      studentId={selectedStudent.id}
                      studentName={selectedStudent.displayName}
                      onConsentChanged={() => setConsentVersion((v) => v + 1)}
                    />
                  </>
                );
              })()
            )}
          </section>
        </div>

        {/* Archive / Revoke Confirmation Dialog */}
        {archiveCandidate && (
          <div
            className="ms-mgmt-modal-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setArchiveCandidate(null);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={
                isAdmin
                  ? `Revoke access for ${archiveCandidate.displayName}`
                  : `Archive ${archiveCandidate.displayName}`
              }
              className="ms-mgmt-card ms-mgmt-modal ms-ws-confirm-modal"
            >
              <h3 className="ms-ws-title">
                {isAdmin
                  ? `Revoke access for ${archiveCandidate.displayName}?`
                  : `Archive ${archiveCandidate.displayName}?`}
              </h3>
              <p className="ms-ws-desc" style={{ marginTop: '8px' }}>
                {isAdmin
                  ? 'This disables learning sessions, new assignments, and quick sign-in for this learner. All progress and preferences stay preserved and can be restored at any time.'
                  : 'This learner will be hidden from the active list. Their progress and preferences remain saved and can be restored at any time.'}
              </p>
              <div className="ms-ws-confirm-actions">
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--subtle"
                  onClick={() => setArchiveCandidate(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--danger"
                  onClick={() => void performToggleArchive(archiveCandidate)}
                >
                  {isAdmin ? 'Revoke access' : 'Archive learner'}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* Edit Learner Modal (all roles) / Add Student Modal (Admin only) */}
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
              aria-label={profileModalMode === 'edit' ? 'Edit learner' : 'Add Student Profile'}
              className="ms-ios-sheet"
            >
              <div className="ms-ios-sheet-header">
                <div className="ms-ios-sheet-title-wrap">
                  <h3 className="ms-ios-sheet-title">
                    {profileModalMode === 'edit' ? 'Edit learner' : 'Add Student Profile'}
                  </h3>
                  <p className="ms-ios-sheet-subtitle">
                    Learner profiles do not use email addresses or passwords.
                  </p>
                </div>
                <button
                  type="button"
                  className="ms-ios-close-btn"
                  aria-label="Close dialog"
                  onClick={closeProfileModal}
                >
                  <X size={17} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>

              <form
                onSubmit={handleSaveStudent}
                noValidate
                className={`ms-ios-sheet-form ${shakeClassName}`.trim()}
              >
                <div className="ms-ios-sheet-body">
                  {/* Section 1: Learner Identity */}
                  <div className="ms-ios-section">
                    <span className="ms-ios-section-label">Learner Identity</span>
                    <div className="ms-ios-group">
                      <div className="ms-ios-row-wrap">
                        <div className="ms-ios-row">
                          <label htmlFor="stu-name" className="ms-ios-row-label">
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
                            className="ms-ios-row-input"
                          />
                        </div>
                        <InlineFieldError id="stu-name-error" message={nameError} />
                      </div>

                      <div className="ms-ios-row-wrap">
                        <div className="ms-ios-row">
                          <label htmlFor="stu-age" className="ms-ios-row-label">
                            Age
                          </label>
                          <input
                            id="stu-age"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={120}
                            step={1}
                            value={ageGroup}
                            aria-invalid={ageError ? 'true' : undefined}
                            aria-describedby={ageError ? 'stu-age-error' : undefined}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E', '.'].includes(e.key)) {
                                e.preventDefault();
                              }
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAgeGroup(val);
                              if (val.trim() === '') {
                                setAgeError(null);
                                setTierError(null);
                              } else if (!/^[1-9]\d*$/.test(val.trim()) || Number(val) > 120) {
                                setAgeError('Age must be a positive whole number greater than 0.');
                                setTierError(null);
                              } else {
                                setAgeError(null);
                                const suggestedTier = deriveSuggestedTier(val);
                                setDevelopmentalTier(suggestedTier);
                                setTierError(null);
                              }
                            }}
                            placeholder="e.g. 8"
                            className="ms-ios-row-input"
                          />
                        </div>
                        <InlineFieldError id="stu-age-error" message={ageError} />
                      </div>

                      <div className="ms-ios-row-wrap">
                        <div className="ms-ios-row">
                          <label htmlFor="stu-tier" className="ms-ios-row-label">
                            Developmental Tier
                          </label>
                          <select
                            id="stu-tier"
                            value={developmentalTier}
                            aria-invalid={tierError ? 'true' : undefined}
                            aria-describedby={tierError ? 'stu-tier-error' : undefined}
                            onChange={(e) => {
                              const nextTier = e.target.value as DevelopmentalTier;
                              setDevelopmentalTier(nextTier);
                              setTierError(getAgeTierValidationError(ageGroup, nextTier));
                            }}
                            className="ms-ios-row-select"
                          >
                            {DEVELOPMENTAL_TIERS.map((tier) => (
                              <option key={tier} value={tier}>
                                {TIER_EXPERIENCE_CONFIG[tier].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <InlineFieldError id="stu-tier-error" message={tierError} />
                      </div>

                      <div className="ms-ios-row">
                        <label htmlFor="stu-school-level" className="ms-ios-row-label">
                          School Year or Level (Optional)
                        </label>
                        <select
                          id="stu-school-level"
                          value={schoolLevel}
                          onChange={(e) => setSchoolLevel(e.target.value)}
                          className="ms-ios-row-select"
                        >
                          <option value="">Not specified</option>
                          {SCHOOL_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="ms-ios-row">
                        <label htmlFor="stu-group" className="ms-ios-row-label">
                          Classroom Group (Optional)
                        </label>
                        <input
                          id="stu-group"
                          type="text"
                          value={classroomGroup}
                          onChange={(e) => setClassroomGroup(e.target.value)}
                          placeholder="e.g. Room A, Morning"
                          className="ms-ios-row-input"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Audio & Individual Accommodations */}
                  <div className="ms-ios-section">
                    <span className="ms-ios-section-label">Audio &amp; Accommodations</span>
                    <div className="ms-ios-group">
                      <div className="ms-ios-row ms-ios-row--switch">
                        <div className="ms-ios-switch-copy">
                          <span className="ms-ios-row-label ms-icon-inline">
                            <span className="ms-ios-icon-badge" aria-hidden="true">
                              <Volume2 size={14} strokeWidth={2.4} />
                            </span>
                            <span>Audio cues required</span>
                          </span>
                          <span className="ms-ios-row-desc">
                            This learner relies on spoken instructions during activities.
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={audioCuesRequired}
                          aria-label="Audio cues required"
                          className="ms-ws-switch-btn"
                          onClick={() => {
                            const next = !audioCuesRequired;
                            setAudioCuesRequired(next);
                            if (next) {
                              setAccommodations((prev) => ({
                                ...prev,
                                spokenInstructions: true,
                              }));
                            }
                          }}
                        >
                          <span
                            className={`ms-switch-track ms-ios-switch-track ${
                              audioCuesRequired ? 'ms-switch-track--on' : ''
                            }`}
                            aria-hidden="true"
                          >
                            <span className="ms-switch-thumb" />
                          </span>
                        </button>
                      </div>

                      <div className="ms-ios-accom-grid" aria-label="Individual Accommodations">
                        <label className="ms-ios-accom-row">
                          <span>Visual prompts</span>
                          <input
                            type="checkbox"
                            className="ms-ios-checkbox"
                            checked={accommodations.visualPrompts}
                            onChange={(e) =>
                              setAccommodations((prev) => ({
                                ...prev,
                                visualPrompts: e.target.checked,
                              }))
                            }
                          />
                        </label>
                        <label className="ms-ios-accom-row">
                          <span>Repeat instructions</span>
                          <input
                            type="checkbox"
                            className="ms-ios-checkbox"
                            checked={accommodations.repeatInstructions}
                            onChange={(e) =>
                              setAccommodations((prev) => ({
                                ...prev,
                                repeatInstructions: e.target.checked,
                              }))
                            }
                          />
                        </label>
                        <label className="ms-ios-accom-row">
                          <span>Reduced answer choices</span>
                          <input
                            type="checkbox"
                            className="ms-ios-checkbox"
                            checked={accommodations.reducedAnswerChoices}
                            onChange={(e) =>
                              setAccommodations((prev) => ({
                                ...prev,
                                reducedAnswerChoices: e.target.checked,
                              }))
                            }
                          />
                        </label>
                        <label className="ms-ios-accom-row">
                          <span>Simplified wording</span>
                          <input
                            type="checkbox"
                            className="ms-ios-checkbox"
                            checked={accommodations.simplifiedWording}
                            onChange={(e) =>
                              setAccommodations((prev) => ({
                                ...prev,
                                simplifiedWording: e.target.checked,
                              }))
                            }
                          />
                        </label>
                        <label className="ms-ios-accom-row">
                          <span>Tap-only interaction</span>
                          <input
                            type="checkbox"
                            className="ms-ios-checkbox"
                            checked={accommodations.tapOnlyInteraction}
                            onChange={(e) =>
                              setAccommodations((prev) => ({
                                ...prev,
                                tapOnlyInteraction: e.target.checked,
                                optionalDragInteraction: e.target.checked
                                  ? false
                                  : prev.optionalDragInteraction,
                              }))
                            }
                          />
                        </label>
                        <label
                          className={`ms-ios-accom-row ${
                            accommodations.tapOnlyInteraction ? 'ms-ios-accom-row--disabled' : ''
                          }`}
                        >
                          <span>Optional drag interaction</span>
                          <input
                            type="checkbox"
                            className="ms-ios-checkbox"
                            disabled={accommodations.tapOnlyInteraction}
                            checked={
                              !accommodations.tapOnlyInteraction &&
                              accommodations.optionalDragInteraction
                            }
                            onChange={(e) =>
                              setAccommodations((prev) => ({
                                ...prev,
                                optionalDragInteraction: e.target.checked,
                              }))
                            }
                          />
                        </label>
                      </div>

                      <div className="ms-ios-row">
                        <label htmlFor="stu-extra-time" className="ms-ios-row-label">
                          Additional response time
                        </label>
                        <select
                          id="stu-extra-time"
                          className="ms-ios-row-select"
                          value={accommodations.additionalResponseTimeMs}
                          onChange={(e) =>
                            setAccommodations((prev) => ({
                              ...prev,
                              additionalResponseTimeMs: Number(e.target.value) || 0,
                            }))
                          }
                        >
                          <option value={0}>Standard</option>
                          <option value={3000}>+3 seconds</option>
                          <option value={5000}>+5 seconds</option>
                          <option value={10000}>+10 seconds</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Profile Picture */}
                  <div className="ms-ios-section">
                    <span className="ms-ios-section-label">Profile Picture</span>
                    <div className="ms-ios-group ms-ios-group--padded">
                      <div className="ms-avatar-picker-preview">
                        <div className="ms-avatar-picker-preview-left">
                          <LearnerAvatar
                            studentId={editingId ?? 'new-learner'}
                            displayName={displayName || 'Learner'}
                            avatarColor={avatarColor}
                            avatarPreset={avatarEmoji}
                            size={60}
                            shape="circle"
                          />
                          <div className="ms-avatar-picker-preview-meta">
                            <strong>
                              {isUploadedAvatarImage(avatarEmoji)
                                ? 'Uploaded photo'
                                : (GOOGLE_AVATAR_PRESETS.find((p) => p.id === avatarEmoji)?.label ??
                                  'Fox')}
                            </strong>
                            <span>Upload a photo or pick a colour and graphic</span>
                          </div>
                        </div>

                        <div className="ms-avatar-upload-actions">
                          {!editingId ? (
                            <span role="status" className="ms-ios-status-note">
                              Save learner and record guardian photo consent before uploading a
                              photo.
                            </span>
                          ) : photoConsent === null ? (
                            <span role="status" className="ms-ios-status-note">
                              Checking photo consent...
                            </span>
                          ) : photoConsent === false ? (
                            <span role="status" className="ms-ios-status-note">
                              Photo upload disabled (no guardian consent).
                            </span>
                          ) : (
                            <>
                              <input
                                ref={studentPhotoInputRef}
                                type="file"
                                accept="image/*"
                                aria-label="Upload student photo"
                                style={{ display: 'none' }}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  void handleStudentPhotoSelected(file);
                                }}
                              />
                              <button
                                type="button"
                                className="ms-avatar-upload-btn"
                                onClick={() => studentPhotoInputRef.current?.click()}
                              >
                                <Upload size={14} strokeWidth={2.2} aria-hidden="true" />
                                <span>Upload photo</span>
                              </button>
                            </>
                          )}
                          {isUploadedAvatarImage(avatarEmoji) && (
                            <button
                              type="button"
                              className="ms-avatar-remove-btn"
                              onClick={() => {
                                const fallback = resolveAvatarPreset(
                                  editingId ?? 'new-learner',
                                  avatarColor,
                                );
                                setAvatarEmoji(fallback.id);
                                setAvatarCategory(fallback.category);
                              }}
                            >
                              <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />
                              <span>Remove photo</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="ms-color-swatches" role="group" aria-label="Avatar colour">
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

                      <div
                        className="ms-avatar-category-tabs ms-ios-segmented"
                        role="tablist"
                        aria-label="Graphic category"
                      >
                        {AVATAR_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={avatarCategory === cat}
                            className={`ms-avatar-cat-tab ${
                              avatarCategory === cat ? 'ms-avatar-cat-tab--active' : ''
                            }`}
                            onClick={() => setAvatarCategory(cat)}
                          >
                            {AVATAR_CATEGORY_LABELS[cat]}
                          </button>
                        ))}
                      </div>

                      <div
                        className="ms-avatar-preset-grid"
                        role="group"
                        aria-label={`${AVATAR_CATEGORY_LABELS[avatarCategory]} graphics`}
                      >
                        {GOOGLE_AVATAR_PRESETS.filter((p) => p.category === avatarCategory).map(
                          (preset) => {
                            const selected = avatarEmoji === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                aria-label={preset.label}
                                aria-pressed={selected}
                                className={`ms-avatar-preset-btn ${
                                  selected ? 'ms-avatar-preset-btn--selected' : ''
                                }`}
                                onClick={() => setAvatarEmoji(preset.id)}
                              >
                                <LearnerAvatar
                                  studentId={editingId ?? 'preview'}
                                  displayName={preset.label}
                                  avatarColor={avatarColor}
                                  avatarPreset={preset.id}
                                  size={40}
                                  shape="circle"
                                />
                                <span className="ms-avatar-preset-label">{preset.label}</span>
                              </button>
                            );
                          },
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Notes */}
                  <div className="ms-ios-section">
                    <label htmlFor="stu-notes" className="ms-ios-section-label">
                      Sensory / Learning Notes
                    </label>
                    <div className="ms-ios-group">
                      <textarea
                        id="stu-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Optional sensory cues, pacing notes, or preferred prompts"
                        className="ms-ios-textarea"
                      />
                    </div>
                  </div>
                </div>

                <div className="ms-ios-sheet-footer">
                  <button
                    type="button"
                    onClick={closeProfileModal}
                    className="ms-ios-btn ms-ios-btn--secondary"
                  >
                    Cancel
                  </button>
                  <MorphButton
                    type="submit"
                    state={saveState}
                    idleLabel={profileModalMode === 'edit' ? 'Save Changes' : 'Create Student'}
                    loadingLabel={profileModalMode === 'edit' ? 'Saving...' : 'Creating...'}
                    successLabel={profileModalMode === 'edit' ? 'Saved' : 'Created'}
                    className="ms-ios-btn ms-ios-btn--primary"
                  />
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

        {pendingCropImage && (
          <ProfilePhotoCropModal
            imageSrc={pendingCropImage}
            isSaving={false}
            onCancel={() => setPendingCropImage(null)}
            onSave={(croppedDataUrl) => {
              setAvatarEmoji(croppedDataUrl);
              setPendingCropImage(null);
            }}
          />
        )}
      </div>
    </PullToRefresh>
  );
}
