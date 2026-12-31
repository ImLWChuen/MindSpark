import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Lock,
  Mail,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  User as UserIcon,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import {
  deriveSuggestedTier,
  DEVELOPMENTAL_TIERS,
  getAgeTierValidationError,
  TIER_EXPERIENCE_CONFIG,
  type DevelopmentalTier,
} from '@shared/models/sensory.model.js';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import type { AdminAuditLogEntry } from '@shared/types/api.types.js';
import {
  educatorFormSchema,
  profileService,
  studentFormSchema,
} from '@service/profile_service/index.js';
import {
  InlineFieldError,
  MorphButton,
  PullToRefresh,
  SkeletonRowList,
  useDenialShake,
  useToast,
  type MorphState,
} from '@ui/motion/index.js';
import {
  AVATAR_CATEGORIES,
  AVATAR_CATEGORY_LABELS,
  GOOGLE_AVATAR_PRESETS,
  GOOGLE_PROFILE_COLORS,
  LearnerAvatar,
  type AvatarPresetCategory,
} from '@ui/educator_dashboard/LearnerAvatar.js';
import { RowOverflowMenu, type RowOverflowAction } from './RowOverflowMenu.js';
import './ManagementPanels.css';

interface AdminManagementPanelProps {
  onOpenCreateEducator?: () => void;
}

type PendingRevokeTarget =
  | { kind: 'educator'; educator: User }
  | { kind: 'student'; student: Student }
  | { kind: 'student_all_educators'; student: Student }
  | { kind: 'delete_educator'; educator: User }
  | { kind: 'delete_student'; student: Student };

type EducatorAccessFilter = 'all' | 'has_access' | 'pending' | 'no_access';
type StudentAccessFilter = 'all' | 'has_access' | 'revoked' | 'assigned' | 'unassigned';
type DateRangeFilter = 'all' | 'today' | '7d' | '30d';
type DirectorySortOrder = 'name_asc' | 'name_desc' | 'newest' | 'oldest';

function matchesDateFilter(isoDate: string | undefined, filter: DateRangeFilter): boolean {
  if (filter === 'all' || !isoDate) return true;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return true;
  const now = new Date();
  if (filter === 'today') {
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return ts >= startOfDay;
  }
  const days = filter === '7d' ? 7 : 30;
  return ts >= now.getTime() - days * 86_400_000;
}

function formatShortDate(isoDate?: string): string {
  if (!isoDate) return '';
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return '';
  return new Date(ts).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function compareBySortOrder(
  nameA: string,
  dateA: string,
  nameB: string,
  dateB: string,
  order: DirectorySortOrder,
): number {
  if (order === 'name_asc') return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
  if (order === 'name_desc') return nameB.localeCompare(nameA, undefined, { sensitivity: 'base' });
  const timeA = Date.parse(dateA) || 0;
  const timeB = Date.parse(dateB) || 0;
  return order === 'newest' ? timeB - timeA : timeA - timeB;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'ED';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function AdminManagementPanel({ onOpenCreateEducator }: AdminManagementPanelProps) {
  const [educators, setEducators] = useState<User[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [selectedEducatorId, setSelectedEducatorId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [educatorFilter, setEducatorFilter] = useState('');
  const [educatorAccessFilter, setEducatorAccessFilter] = useState<EducatorAccessFilter>('all');
  const [educatorDateFilter, setEducatorDateFilter] = useState<DateRangeFilter>('all');
  const [educatorSort, setEducatorSort] = useState<DirectorySortOrder>('name_asc');
  const [studentFilter, setStudentFilter] = useState('');
  const [studentAccessFilter, setStudentAccessFilter] = useState<StudentAccessFilter>('all');
  const [studentDateFilter, setStudentDateFilter] = useState<DateRangeFilter>('all');
  const [studentSort, setStudentSort] = useState<DirectorySortOrder>('name_asc');
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentAge, setNewStudentAge] = useState('8');
  const [newStudentTier, setNewStudentTier] = useState<DevelopmentalTier>('PRIMARY');
  const [newStudentEducatorId, setNewStudentEducatorId] = useState('');
  const [newStudentAudioReq, setNewStudentAudioReq] = useState(false);
  const [newStudentColor, setNewStudentColor] = useState<string>(GOOGLE_PROFILE_COLORS[0]);
  const [newStudentPreset, setNewStudentPreset] = useState<string>('fox');
  const [newStudentAvatarCat, setNewStudentAvatarCat] = useState<AvatarPresetCategory>('animal');
  const [newStudentNameError, setNewStudentNameError] = useState<string | null>(null);
  const [newStudentAgeError, setNewStudentAgeError] = useState<string | null>(null);
  const [newStudentTierError, setNewStudentTierError] = useState<string | null>(null);
  const [createStudentState, setCreateStudentState] = useState<MorphState>('idle');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [createState, setCreateState] = useState<MorphState>('idle');
  const [assignState, setAssignState] = useState<MorphState>('idle');
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<PendingRevokeTarget | null>(null);
  const [revokingAction, setRevokingAction] = useState(false);
  const [expandedLearnerIds, setExpandedLearnerIds] = useState<Set<string>>(() => new Set());
  const { shakeClassName, triggerShake } = useDenialShake();
  const { pushUndoToast, pushToast } = useToast();

  function toggleLearnerAssignments(studentId: string) {
    setExpandedLearnerIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  async function loadAuditLogs(queryOverride?: string) {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const q = (queryOverride ?? auditSearch).trim();
      const res = await profileService.listAuditLogs({
        limit: 50,
        q: q || undefined,
      });
      setAuditLogs(res.logs);
      setAuditTotal(res.total);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to load audit logs.');
    } finally {
      setAuditLoading(false);
    }
  }

  async function loadAll() {
    setIsLoading(true);
    try {
      const [eduList, stuList] = await Promise.all([
        profileService.listEducators(),
        profileService.listAllStudentsAdmin(),
      ]);
      setEducators(eduList);
      setStudents(stuList);
      const firstEligible = eduList.find(
        (e) => e.isActive && e.approvalStatus !== 'PENDING' && e.approvalStatus !== 'REJECTED',
      );
      setSelectedEducatorId((prev) => {
        if (
          prev &&
          eduList.some(
            (e) =>
              e.id === prev &&
              e.isActive &&
              e.approvalStatus !== 'PENDING' &&
              e.approvalStatus !== 'REJECTED',
          )
        ) {
          return prev;
        }
        return firstEligible?.id ?? '';
      });
      if (!selectedStudentId && stuList.length > 0) setSelectedStudentId(stuList[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load admin data');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if ((!pendingRevoke && !showAddStudent) || revokingAction) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (pendingRevoke) setPendingRevoke(null);
        else if (showAddStudent) setShowAddStudent(false);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [pendingRevoke, showAddStudent, revokingAction]);

  function openAddStudentModal() {
    setNewStudentName('');
    setNewStudentAge('8');
    setNewStudentTier('PRIMARY');
    setNewStudentEducatorId('');
    setNewStudentAudioReq(false);
    setNewStudentColor(GOOGLE_PROFILE_COLORS[0]);
    setNewStudentPreset('fox');
    setNewStudentAvatarCat('animal');
    setNewStudentNameError(null);
    setNewStudentAgeError(null);
    setNewStudentTierError(null);
    setShowAddStudent(true);
  }

  async function handleCreateStudentFromAdmin(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setNewStudentNameError(null);
    setNewStudentAgeError(null);
    setNewStudentTierError(null);

    const parsed = studentFormSchema.safeParse({
      displayName: newStudentName,
      ageGroup: newStudentAge,
      developmentalTier: newStudentTier,
      audioCuesRequired: newStudentAudioReq,
      avatarColor: newStudentColor,
      avatarEmoji: newStudentPreset,
    });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg = firstIssue?.message ?? 'Invalid learner details.';
      if (firstIssue?.path?.[0] === 'ageGroup') {
        setNewStudentAgeError(msg);
      } else if (firstIssue?.path?.[0] === 'developmentalTier') {
        setNewStudentTierError(msg);
      } else {
        setNewStudentNameError(msg);
      }
      triggerShake();
      return;
    }

    setCreateStudentState('loading');
    try {
      const created = await profileService.createStudent(parsed.data);
      if (newStudentEducatorId) {
        await profileService.assignStudentToEducator(newStudentEducatorId, created.id);
      }
      setCreateStudentState('success');
      window.setTimeout(() => setCreateStudentState('idle'), 1400);
      setShowAddStudent(false);
      const msg = newStudentEducatorId
        ? `Added learner "${created.displayName}" and assigned educator access.`
        : `Added learner "${created.displayName}".`;
      setStatusMsg(msg);
      pushToast({ title: msg, tone: 'success' });
      await loadAll();
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setCreateStudentState('error');
      window.setTimeout(() => setCreateStudentState('idle'), 1800);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create learner');
      triggerShake();
    }
  }

  async function handleCreateEducator(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setFormError(null);
    const parsed = educatorFormSchema.safeParse({ email, fullName, password });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Invalid educator details';
      setFormError(msg);
      setErrorMsg(msg);
      triggerShake();
      return;
    }

    setCreateState('loading');
    try {
      const created = await profileService.createEducator(parsed.data);
      setEmail('');
      setFullName('');
      setPassword('');
      setShowQuickCreate(false);
      setCreateState('success');
      window.setTimeout(() => setCreateState('idle'), 1600);
      setStatusMsg(`Created educator account for "${created.fullName}".`);
      pushToast({ title: `Created educator "${created.fullName}"`, tone: 'success' });
      await loadAll();
    } catch (err) {
      setCreateState('error');
      window.setTimeout(() => setCreateState('idle'), 2000);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create educator');
      triggerShake();
    }
  }

  async function handleRestoreEducator(edu: User) {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await profileService.restoreEducator(edu.id);
      const msg = `Restored platform access for ${edu.fullName}.`;
      setStatusMsg(msg);
      pushToast({ title: msg, tone: 'success' });
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to restore educator access');
    }
  }

  async function handleRestoreStudent(stu: Student) {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await profileService.restoreStudentAccess(stu.id);
      const msg = `Restored learner access for ${stu.displayName}.`;
      setStatusMsg(msg);
      pushToast({ title: msg, tone: 'success' });
      await loadAll();
      window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to restore learner access');
    }
  }

  async function handleConfirmPendingRevoke() {
    if (!pendingRevoke) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setRevokingAction(true);
    try {
      if (pendingRevoke.kind === 'educator') {
        await profileService.revokeEducator(pendingRevoke.educator.id);
        const msg = `Revoked access for ${pendingRevoke.educator.fullName}.`;
        setStatusMsg(msg);
        pushToast({ title: msg, tone: 'info' });
      } else if (pendingRevoke.kind === 'student') {
        await profileService.revokeStudentAccess(pendingRevoke.student.id);
        const msg = `Revoked learner access for ${pendingRevoke.student.displayName}.`;
        setStatusMsg(msg);
        pushToast({ title: msg, tone: 'info' });
        window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
      } else if (pendingRevoke.kind === 'student_all_educators') {
        await profileService.revokeAllStudentEducators(pendingRevoke.student.id);
        const msg = `Revoked all educator access for ${pendingRevoke.student.displayName}.`;
        setStatusMsg(msg);
        pushToast({ title: msg, tone: 'info' });
      } else if (pendingRevoke.kind === 'delete_educator') {
        await profileService.deleteEducatorPermanently(pendingRevoke.educator.id);
        const msg = `Permanently deleted educator account and history for ${pendingRevoke.educator.fullName}.`;
        setStatusMsg(msg);
        pushToast({ title: msg, tone: 'info' });
      } else {
        const deletedId = pendingRevoke.student.id;
        await profileService.deleteStudentPermanently(deletedId);
        if (selectedStudentId === deletedId) {
          setSelectedStudentId('');
        }
        const msg = `Permanently deleted learner profile and history for ${pendingRevoke.student.displayName}.`;
        setStatusMsg(msg);
        pushToast({ title: msg, tone: 'info' });
        window.dispatchEvent(new CustomEvent('ppdk:students-updated'));
      }
      setPendingRevoke(null);
      await loadAll();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : pendingRevoke.kind === 'delete_educator' || pendingRevoke.kind === 'delete_student'
            ? 'Failed to permanently delete account'
            : 'Failed to revoke access',
      );
    } finally {
      setRevokingAction(false);
    }
  }

  async function handleApprove(edu: User) {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await profileService.approveEducator(edu.id);
      setStatusMsg(`Approved educator account for ${edu.fullName}.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to approve educator');
    }
  }

  async function handleReject(edu: User) {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await profileService.rejectEducator(edu.id);
      setStatusMsg(`Rejected educator request for ${edu.fullName}.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reject educator');
    }
  }

  async function handleAssign() {
    if (!selectedEducatorId || !selectedStudentId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setAssignState('loading');
    try {
      await profileService.assignStudentToEducator(selectedEducatorId, selectedStudentId);
      setAssignState('success');
      window.setTimeout(() => setAssignState('idle'), 1500);
      setStatusMsg('Assigned learner access to educator.');
      await loadAll();
    } catch (err) {
      setAssignState('error');
      window.setTimeout(() => setAssignState('idle'), 2000);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to assign learner');
    }
  }

  function handleUnassign(educatorId = selectedEducatorId, studentId = selectedStudentId) {
    if (!educatorId || !studentId) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const prevStudents = students;
    const targetStudent = students.find((s) => s.id === studentId);
    const targetEduName = educators.find((e) => e.id === educatorId)?.fullName ?? 'Educator';

    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? { ...s, assignedEducators: s.assignedEducators.filter((id) => id !== educatorId) }
          : s,
      ),
    );

    pushUndoToast({
      title: 'Removed learner access',
      description: `${targetEduName} → ${targetStudent?.displayName ?? 'Learner'}`,
      tone: 'info',
      durationMs: 4800,
      onCommit: async () => {
        await profileService.unassignStudentFromEducator(educatorId, studentId);
        setStatusMsg('Removed learner access from educator.');
      },
      onUndo: () => {
        setStudents(prevStudents);
      },
      commitErrorTitle: 'Failed to remove learner access',
    });
  }

  const pendingCount = educators.filter((e) => e.approvalStatus === 'PENDING').length;
  const activeEducatorCount = educators.filter(
    (e) => e.isActive && e.approvalStatus !== 'PENDING' && e.approvalStatus !== 'REJECTED',
  ).length;
  const noAccessEducatorCount = educators.filter(
    (e) => e.approvalStatus === 'REJECTED' || (!e.isActive && e.approvalStatus !== 'PENDING'),
  ).length;
  const eligibleEducators = educators.filter(
    (e) => e.isActive && e.approvalStatus !== 'PENDING' && e.approvalStatus !== 'REJECTED',
  );
  const activeStudentCount = students.filter((s) => s.isActive).length;
  const revokedStudentCount = students.filter((s) => !s.isActive).length;
  const assignedStudentCount = students.filter((s) => s.assignedEducators.length > 0).length;
  const unassignedStudentCount = students.filter((s) => s.assignedEducators.length === 0).length;

  const normalizedFilter = educatorFilter.trim().toLowerCase();
  const visibleEducators = educators
    .filter((e) => {
      const status = e.approvalStatus ?? 'APPROVED';
      if (educatorAccessFilter === 'has_access') {
        if (!e.isActive || status === 'PENDING' || status === 'REJECTED') return false;
      } else if (educatorAccessFilter === 'pending') {
        if (status !== 'PENDING') return false;
      } else if (educatorAccessFilter === 'no_access') {
        if (!(status === 'REJECTED' || (!e.isActive && status !== 'PENDING'))) return false;
      }
      if (!matchesDateFilter(e.createdAt, educatorDateFilter)) return false;
      if (!normalizedFilter) return true;
      return (
        e.fullName.toLowerCase().includes(normalizedFilter) ||
        e.email.toLowerCase().includes(normalizedFilter)
      );
    })
    .sort((a, b) =>
      compareBySortOrder(a.fullName, a.createdAt, b.fullName, b.createdAt, educatorSort),
    );

  const normalizedStudentFilter = studentFilter.trim().toLowerCase();
  const visibleStudents = students
    .filter((stu) => {
      if (studentAccessFilter === 'has_access' && !stu.isActive) return false;
      if (studentAccessFilter === 'revoked' && stu.isActive) return false;
      if (studentAccessFilter === 'assigned' && stu.assignedEducators.length === 0) return false;
      if (studentAccessFilter === 'unassigned' && stu.assignedEducators.length > 0) return false;
      if (!matchesDateFilter(stu.createdAt, studentDateFilter)) return false;
      if (!normalizedStudentFilter) return true;
      if (stu.displayName.toLowerCase().includes(normalizedStudentFilter)) return true;
      return stu.assignedEducators.some((eduId) => {
        const edu = educators.find((e) => e.id === eduId);
        return edu
          ? edu.fullName.toLowerCase().includes(normalizedStudentFilter) ||
              edu.email.toLowerCase().includes(normalizedStudentFilter)
          : false;
      });
    })
    .sort((a, b) =>
      compareBySortOrder(a.displayName, a.createdAt, b.displayName, b.createdAt, studentSort),
    );

  const pendingEducators = visibleEducators.filter(
    (e) => (e.approvalStatus ?? 'APPROVED') === 'PENDING',
  );
  const activeEducators = visibleEducators.filter((e) => {
    const st = e.approvalStatus ?? 'APPROVED';
    return e.isActive && st !== 'PENDING' && st !== 'REJECTED';
  });
  const revokedEducators = visibleEducators.filter((e) => {
    const st = e.approvalStatus ?? 'APPROVED';
    return st === 'REJECTED' || (!e.isActive && st !== 'PENDING');
  });

  const educatorGroups: Array<{
    key: 'pending' | 'active' | 'revoked';
    title: string;
    items: User[];
  }> = [
    { key: 'pending' as const, title: 'Pending', items: pendingEducators },
    { key: 'active' as const, title: 'Active / Accessed', items: activeEducators },
    { key: 'revoked' as const, title: 'Revoked / No Access', items: revokedEducators },
  ].filter((g) => g.items.length > 0);

  const activeStudents = visibleStudents.filter((s) => s.isActive);
  const revokedStudents = visibleStudents.filter((s) => !s.isActive);

  const studentGroups: Array<{
    key: 'pending' | 'active' | 'revoked';
    title: string;
    items: Student[];
  }> = [
    { key: 'pending' as const, title: 'Pending', items: [] as Student[] },
    { key: 'active' as const, title: 'Active / Accessed', items: activeStudents },
    { key: 'revoked' as const, title: 'Revoked / No Access', items: revokedStudents },
  ].filter((g) => g.items.length > 0);

  return (
    <PullToRefresh onRefresh={loadAll}>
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

        {/* Calm KPI summary row */}
        <div className="ms-mgmt-stats" aria-label="Centre overview">
          <div className="ms-mgmt-stat-card">
            <span className="ms-mgmt-stat-icon ms-mgmt-stat-icon--blue" aria-hidden="true">
              <Users size={20} strokeWidth={2} />
            </span>
            <div>
              <div className="ms-mgmt-stat-value ms-tabular">{activeEducatorCount}</div>
              <div className="ms-mgmt-stat-label">Active educators ({educators.length} total)</div>
            </div>
          </div>

          <div className="ms-mgmt-stat-card">
            <span className="ms-mgmt-stat-icon ms-mgmt-stat-icon--amber" aria-hidden="true">
              <Clock size={20} strokeWidth={2} />
            </span>
            <div>
              <div className="ms-mgmt-stat-value ms-tabular">{pendingCount}</div>
              <div className="ms-mgmt-stat-label">Pending approvals</div>
            </div>
          </div>

          <div className="ms-mgmt-stat-card">
            <span className="ms-mgmt-stat-icon ms-mgmt-stat-icon--emerald" aria-hidden="true">
              <ShieldCheck size={20} strokeWidth={2} />
            </span>
            <div>
              <div className="ms-mgmt-stat-value ms-tabular">{activeStudentCount}</div>
              <div className="ms-mgmt-stat-label">Active learners ({students.length} total)</div>
            </div>
          </div>
        </div>

        <div className="ms-mgmt-grid">
          {/* Educator Accounts */}
          <section aria-label="Educator Accounts" className="ms-mgmt-card">
            <div className="ms-mgmt-card-head ms-admin-card-head">
              <div className="ms-admin-head-title-wrap">
                <h3 className="ms-mgmt-title">
                  Educator Accounts
                  <span className="ms-mgmt-count-pill">{educators.length}</span>
                </h3>
              </div>
              <div className="ms-admin-head-actions">
                <button
                  type="button"
                  className="ms-admin-action-btn ms-admin-action-btn--ghost ms-icon-inline"
                  aria-expanded={showQuickCreate}
                  onClick={() => setShowQuickCreate((prev) => !prev)}
                >
                  {showQuickCreate ? (
                    <>
                      <X size={15} strokeWidth={2.2} aria-hidden="true" />
                      <span>Close</span>
                    </>
                  ) : (
                    <>
                      <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                      <span>Quick add</span>
                    </>
                  )}
                </button>
                {onOpenCreateEducator && (
                  <button
                    type="button"
                    className="ms-admin-action-btn ms-admin-action-btn--primary"
                    onClick={onOpenCreateEducator}
                  >
                    Create educator
                  </button>
                )}
              </div>
            </div>

            {showQuickCreate && (
              <form
                onSubmit={handleCreateEducator}
                autoComplete="off"
                noValidate
                className={`ms-mgmt-form ms-mgmt-form--box ${shakeClassName}`.trim()}
              >
                <div className="ms-mgmt-field">
                  <label htmlFor="admin-quick-fullname" className="ms-mgmt-label">
                    Full name
                  </label>
                  <div className="ms-mgmt-input-wrap">
                    <UserIcon
                      className="ms-mgmt-input-icon"
                      size={16}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <input
                      id="admin-quick-fullname"
                      name="newEducatorFullName"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. Cikgu Hana"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      required
                      className="ms-mgmt-input ms-mgmt-input--with-icon"
                    />
                  </div>
                </div>

                <div className="ms-mgmt-field">
                  <label htmlFor="admin-quick-email" className="ms-mgmt-label">
                    Email
                  </label>
                  <div className="ms-mgmt-input-wrap">
                    <Mail
                      className="ms-mgmt-input-icon"
                      size={16}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <input
                      id="admin-quick-email"
                      name="newEducatorEmail"
                      type="email"
                      autoComplete="off"
                      placeholder="hana@ppdk.usm.my"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      required
                      className="ms-mgmt-input ms-mgmt-input--with-icon"
                    />
                  </div>
                </div>

                <div className="ms-mgmt-field">
                  <label htmlFor="admin-quick-password" className="ms-mgmt-label">
                    Initial password
                  </label>
                  <div className="ms-mgmt-input-wrap">
                    <Lock
                      className="ms-mgmt-input-icon"
                      size={16}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <input
                      id="admin-quick-password"
                      name="newEducatorPassword"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Minimum 6 characters"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      required
                      className="ms-mgmt-input ms-mgmt-input--with-icon"
                    />
                  </div>
                </div>

                <InlineFieldError id="admin-quick-form-error" message={formError} />

                <MorphButton
                  type="submit"
                  state={createState}
                  idleLabel="Create Educator"
                  loadingLabel="Creating…"
                  successLabel="Created"
                  className="ms-mgmt-btn ms-mgmt-btn--primary"
                />
              </form>
            )}

            {educators.length > 0 && (
              <div className="ms-admin-toolbar">
                <div className="ms-mgmt-input-wrap ms-admin-search-full">
                  <Search
                    className="ms-mgmt-input-icon"
                    size={16}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filter educators"
                    placeholder="Search educators by name or email…"
                    value={educatorFilter}
                    onChange={(e) => setEducatorFilter(e.target.value)}
                    className="ms-mgmt-input ms-mgmt-input--with-icon ms-admin-search-input"
                  />
                </div>
                <div className="ms-admin-controls-row">
                  <div
                    className="ms-admin-segmented"
                    role="group"
                    aria-label="Filter educators by access status"
                  >
                    {(
                      [
                        { id: 'all', label: 'All', count: educators.length },
                        { id: 'has_access', label: 'Has access', count: activeEducatorCount },
                        { id: 'pending', label: 'Pending', count: pendingCount },
                        { id: 'no_access', label: 'No access', count: noAccessEducatorCount },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`ms-admin-seg-btn ${
                          educatorAccessFilter === opt.id ? 'ms-admin-seg-btn--active' : ''
                        }`}
                        aria-pressed={educatorAccessFilter === opt.id}
                        onClick={() => setEducatorAccessFilter(opt.id)}
                      >
                        <span>{opt.label}</span>
                        <span className="ms-admin-seg-count ms-tabular">{opt.count}</span>
                      </button>
                    ))}
                  </div>
                  <div className="ms-admin-selects">
                    <label className="ms-admin-select-pill">
                      <Calendar size={13} strokeWidth={2.2} aria-hidden="true" />
                      <select
                        aria-label="Filter educators by date"
                        value={educatorDateFilter}
                        onChange={(e) => setEducatorDateFilter(e.target.value as DateRangeFilter)}
                        className="ms-admin-native-select"
                      >
                        <option value="all">All dates</option>
                        <option value="today">Today</option>
                        <option value="7d">Last 7 days</option>
                        <option value="30d">Last 30 days</option>
                      </select>
                    </label>
                    <label className="ms-admin-select-pill">
                      <ArrowUpDown size={13} strokeWidth={2.2} aria-hidden="true" />
                      <select
                        aria-label="Sort educators"
                        value={educatorSort}
                        onChange={(e) => setEducatorSort(e.target.value as DirectorySortOrder)}
                        className="ms-admin-native-select"
                      >
                        <option value="name_asc">Name A-Z</option>
                        <option value="name_desc">Name Z-A</option>
                        <option value="newest">Newest</option>
                        <option value="oldest">Oldest</option>
                      </select>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {isLoading && educators.length === 0 ? (
              <SkeletonRowList rows={4} label="Loading educator accounts" />
            ) : (
              <div className="ms-mgmt-grouped-list ms-handoff-reveal">
                {visibleEducators.length === 0 ? (
                  <div className="ms-mgmt-empty-filter">
                    <p className="ms-mgmt-subtitle" style={{ margin: 0 }}>
                      No educators match your filter.
                    </p>
                    {(educatorFilter ||
                      educatorAccessFilter !== 'all' ||
                      educatorDateFilter !== 'all') && (
                      <button
                        type="button"
                        className="ms-mgmt-btn ms-mgmt-btn--secondary ms-access-btn-sm"
                        onClick={() => {
                          setEducatorFilter('');
                          setEducatorAccessFilter('all');
                          setEducatorDateFilter('all');
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  educatorGroups.map((group) => (
                    <div key={group.key} className="ms-access-group" data-access-group={group.key}>
                      <div className="ms-access-group-head">
                        <span
                          className={`ms-status-dot ms-status-dot--${group.key}`}
                          aria-hidden="true"
                        />
                        <h4 className="ms-access-group-title">{group.title}</h4>
                        <span className="ms-access-group-count ms-tabular">
                          {group.items.length}
                        </span>
                      </div>

                      <div className="ms-mgmt-list">
                        {group.items.map((edu) => {
                          const status = edu.approvalStatus ?? 'APPROVED';
                          const statusKind: 'pending' | 'active' | 'revoked' =
                            status === 'PENDING'
                              ? 'pending'
                              : status === 'REJECTED' || !edu.isActive
                                ? 'revoked'
                                : 'active';
                          const statusLabel =
                            statusKind === 'pending'
                              ? 'Pending approval'
                              : statusKind === 'active'
                                ? 'Active'
                                : status === 'REJECTED'
                                  ? 'Rejected'
                                  : 'Revoked';

                          const rowActions: RowOverflowAction[] =
                            statusKind === 'pending'
                              ? [
                                  {
                                    id: 'approve',
                                    label: 'Approve',
                                    ariaLabel: `Approve ${edu.fullName}`,
                                    icon: <CheckCircle2 size={16} strokeWidth={2} />,
                                    tone: 'primary',
                                    onSelect: () => void handleApprove(edu),
                                  },
                                  {
                                    id: 'reject',
                                    label: 'Reject',
                                    ariaLabel: `Reject ${edu.fullName}`,
                                    icon: <XCircle size={16} strokeWidth={2} />,
                                    tone: 'danger',
                                    onSelect: () => void handleReject(edu),
                                  },
                                ]
                              : statusKind === 'active'
                                ? [
                                    {
                                      id: 'revoke',
                                      label: 'Revoke access',
                                      ariaLabel: `Revoke access for ${edu.fullName}`,
                                      icon: <ShieldOff size={16} strokeWidth={2} />,
                                      tone: 'danger',
                                      onSelect: () =>
                                        setPendingRevoke({ kind: 'educator', educator: edu }),
                                    },
                                  ]
                                : [
                                    {
                                      id: 'restore',
                                      label: 'Restore access',
                                      ariaLabel: `Restore access for ${edu.fullName}`,
                                      icon: <RotateCcw size={16} strokeWidth={2} />,
                                      tone: 'primary',
                                      onSelect: () => void handleRestoreEducator(edu),
                                    },
                                    {
                                      id: 'delete',
                                      label: 'Delete permanently',
                                      ariaLabel: `Delete ${edu.fullName} permanently`,
                                      icon: <Trash2 size={16} strokeWidth={2} />,
                                      tone: 'danger',
                                      onSelect: () =>
                                        setPendingRevoke({
                                          kind: 'delete_educator',
                                          educator: edu,
                                        }),
                                    },
                                  ];

                          return (
                            <div
                              key={edu.id}
                              className={`ms-mgmt-row ms-access-compact-row ${
                                statusKind === 'pending'
                                  ? 'ms-mgmt-row--pending'
                                  : statusKind === 'revoked'
                                    ? 'ms-access-row--revoked'
                                    : ''
                              }`}
                            >
                              <div className="ms-mgmt-person">
                                <span className="ms-mgmt-avatar" aria-hidden="true">
                                  {edu.avatarUrl ? (
                                    <img src={edu.avatarUrl} alt="" />
                                  ) : (
                                    getInitials(edu.fullName)
                                  )}
                                </span>
                                <div style={{ minWidth: 0 }}>
                                  <div className="ms-mgmt-person-name">
                                    <span
                                      className={`ms-status-dot ms-status-dot--${statusKind}`}
                                      role="img"
                                      aria-label={`Status: ${statusLabel}`}
                                      title={statusLabel}
                                    />
                                    <span className="ms-mgmt-name-text">{edu.fullName}</span>
                                    {edu.googleConnected && (
                                      <img
                                        src="/assets/google-logo.webp"
                                        alt="Google linked"
                                        title="Google linked"
                                        className="ms-mgmt-mini-logo"
                                      />
                                    )}
                                    {edu.appleConnected && (
                                      <img
                                        src="/assets/apple-logo.png"
                                        alt="Apple linked"
                                        title="Apple linked"
                                        className="ms-mgmt-mini-logo"
                                      />
                                    )}
                                  </div>
                                  <div className="ms-mgmt-person-meta">
                                    <span className="ms-mgmt-email-text">{edu.email}</span>
                                  </div>
                                </div>
                              </div>

                              <RowOverflowMenu
                                triggerLabel={`Actions for ${edu.fullName}`}
                                actions={rowActions}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>

          {/* Learner Access Permissions */}
          <section aria-label="Access Permissions" className="ms-mgmt-card ms-gg-panel">
            <div className="ms-mgmt-card-head ms-admin-card-head">
              <div className="ms-admin-head-title-wrap">
                <h3 className="ms-mgmt-title">
                  Learner Access Permissions
                  <span className="ms-mgmt-count-pill">{students.length}</span>
                </h3>
              </div>
              <div className="ms-admin-head-actions">
                <button
                  type="button"
                  className="ms-admin-action-btn ms-admin-action-btn--primary ms-icon-inline"
                  onClick={openAddStudentModal}
                >
                  <UserPlus size={15} strokeWidth={2.2} aria-hidden="true" />
                  <span>Add student</span>
                </button>
              </div>
            </div>

            <div className="ms-admin-assign-strip">
              <div className="ms-admin-assign-fields">
                <label className="ms-admin-assign-field">
                  <span className="ms-admin-assign-label">Educator</span>
                  <select
                    value={selectedEducatorId}
                    onChange={(e) => setSelectedEducatorId(e.target.value)}
                    className="ms-admin-assign-select"
                    disabled={eligibleEducators.length === 0}
                  >
                    {eligibleEducators.length === 0 ? (
                      <option value="">No active educators</option>
                    ) : (
                      eligibleEducators.map((edu) => (
                        <option key={edu.id} value={edu.id}>
                          {edu.fullName}
                        </option>
                      ))
                    )}
                  </select>
                </label>

                <label className="ms-admin-assign-field">
                  <span className="ms-admin-assign-label">Learner</span>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="ms-admin-assign-select"
                  >
                    {students.map((stu) => (
                      <option key={stu.id} value={stu.id}>
                        {stu.displayName}
                        {!stu.isActive ? ' (Revoked)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="ms-admin-assign-btns">
                <MorphButton
                  type="button"
                  state={assignState}
                  idleLabel="Assign Access"
                  loadingLabel="Assigning…"
                  successLabel="Assigned"
                  onClick={() => void handleAssign()}
                  disabled={!selectedEducatorId || !selectedStudentId}
                  className="ms-admin-action-btn ms-admin-action-btn--primary ms-admin-action-btn--grow"
                />
                <button
                  type="button"
                  onClick={() => handleUnassign()}
                  disabled={!selectedEducatorId || !selectedStudentId}
                  className="ms-admin-action-btn ms-admin-action-btn--danger-soft ms-admin-action-btn--grow"
                >
                  Remove Access
                </button>
              </div>
            </div>

            {students.length > 0 && (
              <div className="ms-admin-toolbar">
                <div className="ms-mgmt-input-wrap ms-admin-search-full">
                  <Search
                    className="ms-mgmt-input-icon"
                    size={16}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filter learners"
                    placeholder="Search learners or assigned educator…"
                    value={studentFilter}
                    onChange={(e) => setStudentFilter(e.target.value)}
                    className="ms-mgmt-input ms-mgmt-input--with-icon ms-admin-search-input"
                  />
                </div>
                <div className="ms-admin-controls-row">
                  <div
                    className="ms-admin-segmented"
                    role="group"
                    aria-label="Filter learners by access status"
                  >
                    {(
                      [
                        { id: 'all', label: 'All', count: students.length },
                        { id: 'has_access', label: 'Has access', count: activeStudentCount },
                        { id: 'revoked', label: 'Revoked', count: revokedStudentCount },
                        { id: 'assigned', label: 'Assigned', count: assignedStudentCount },
                        { id: 'unassigned', label: 'Unassigned', count: unassignedStudentCount },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`ms-admin-seg-btn ${
                          studentAccessFilter === opt.id ? 'ms-admin-seg-btn--active' : ''
                        }`}
                        aria-pressed={studentAccessFilter === opt.id}
                        onClick={() => setStudentAccessFilter(opt.id)}
                      >
                        <span>{opt.label}</span>
                        <span className="ms-admin-seg-count ms-tabular">{opt.count}</span>
                      </button>
                    ))}
                  </div>
                  <div className="ms-admin-selects">
                    <label className="ms-admin-select-pill">
                      <Calendar size={13} strokeWidth={2.2} aria-hidden="true" />
                      <select
                        aria-label="Filter learners by date"
                        value={studentDateFilter}
                        onChange={(e) => setStudentDateFilter(e.target.value as DateRangeFilter)}
                        className="ms-admin-native-select"
                      >
                        <option value="all">All dates</option>
                        <option value="today">Today</option>
                        <option value="7d">Last 7 days</option>
                        <option value="30d">Last 30 days</option>
                      </select>
                    </label>
                    <label className="ms-admin-select-pill">
                      <ArrowUpDown size={13} strokeWidth={2.2} aria-hidden="true" />
                      <select
                        aria-label="Sort learners"
                        value={studentSort}
                        onChange={(e) => setStudentSort(e.target.value as DirectorySortOrder)}
                        className="ms-admin-native-select"
                      >
                        <option value="name_asc">Name A-Z</option>
                        <option value="name_desc">Name Z-A</option>
                        <option value="newest">Newest</option>
                        <option value="oldest">Oldest</option>
                      </select>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {isLoading && students.length === 0 ? (
              <SkeletonRowList rows={3} label="Loading learner permissions" />
            ) : (
              <div className="ms-mgmt-grouped-list ms-handoff-reveal">
                {visibleStudents.length === 0 ? (
                  <div className="ms-mgmt-empty-filter">
                    <p className="ms-mgmt-subtitle" style={{ margin: 0 }}>
                      No learners match your filter.
                    </p>
                    {(studentFilter ||
                      studentAccessFilter !== 'all' ||
                      studentDateFilter !== 'all') && (
                      <button
                        type="button"
                        className="ms-mgmt-btn ms-mgmt-btn--secondary ms-access-btn-sm"
                        onClick={() => {
                          setStudentFilter('');
                          setStudentAccessFilter('all');
                          setStudentDateFilter('all');
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  studentGroups.map((group) => (
                    <div key={group.key} className="ms-access-group" data-access-group={group.key}>
                      <div className="ms-access-group-head">
                        <span
                          className={`ms-status-dot ms-status-dot--${group.key}`}
                          aria-hidden="true"
                        />
                        <h4 className="ms-access-group-title">{group.title}</h4>
                        <span className="ms-access-group-count ms-tabular">
                          {group.items.length}
                        </span>
                      </div>

                      <div className="ms-mgmt-list">
                        {group.items.map((stu) => {
                          const addedLabel = formatShortDate(stu.createdAt);
                          const isExpanded = expandedLearnerIds.has(stu.id);
                          const statusKind: 'active' | 'revoked' = stu.isActive
                            ? 'active'
                            : 'revoked';
                          const statusLabel = stu.isActive ? 'Active' : 'Revoked';

                          const learnerActions: RowOverflowAction[] = [
                            ...(stu.assignedEducators.length > 0
                              ? [
                                  {
                                    id: 'revoke-all',
                                    label: 'Revoke all educators',
                                    ariaLabel: `Revoke all educators for ${stu.displayName}`,
                                    icon: <UserMinus size={16} strokeWidth={2} />,
                                    tone: 'default' as const,
                                    onSelect: () =>
                                      setPendingRevoke({
                                        kind: 'student_all_educators',
                                        student: stu,
                                      }),
                                  },
                                ]
                              : []),
                            ...(stu.isActive
                              ? [
                                  {
                                    id: 'revoke',
                                    label: 'Revoke access',
                                    ariaLabel: `Revoke learner access for ${stu.displayName}`,
                                    icon: <ShieldOff size={16} strokeWidth={2} />,
                                    tone: 'danger' as const,
                                    onSelect: () =>
                                      setPendingRevoke({ kind: 'student', student: stu }),
                                  },
                                ]
                              : [
                                  {
                                    id: 'restore',
                                    label: 'Restore access',
                                    ariaLabel: `Restore learner access for ${stu.displayName}`,
                                    icon: <RotateCcw size={16} strokeWidth={2} />,
                                    tone: 'primary' as const,
                                    onSelect: () => void handleRestoreStudent(stu),
                                  },
                                  {
                                    id: 'delete',
                                    label: 'Delete permanently',
                                    ariaLabel: `Delete ${stu.displayName} permanently`,
                                    icon: <Trash2 size={16} strokeWidth={2} />,
                                    tone: 'danger' as const,
                                    onSelect: () =>
                                      setPendingRevoke({ kind: 'delete_student', student: stu }),
                                  },
                                ]),
                          ];

                          const previewEducators = stu.assignedEducators
                            .slice(0, 3)
                            .map((id) => educators.find((e) => e.id === id))
                            .filter((e): e is User => Boolean(e));
                          const panelId = `learner-assigned-${stu.id}`;

                          return (
                            <div
                              key={stu.id}
                              className={`ms-access-row ms-gg-access-card ${
                                !stu.isActive ? 'ms-access-row--revoked' : ''
                              }`}
                            >
                              <div className="ms-access-row-head">
                                <div className="ms-mgmt-person">
                                  <LearnerAvatar
                                    studentId={stu.id}
                                    displayName={stu.displayName}
                                    avatarColor={stu.avatarColor}
                                    avatarPreset={stu.avatarEmoji}
                                    size={42}
                                    shape="circle"
                                  />
                                  <div className="ms-gg-learner-meta">
                                    <div className="ms-gg-learner-title-row">
                                      <span
                                        className={`ms-status-dot ms-status-dot--${statusKind}`}
                                        role="img"
                                        aria-label={`Status: ${statusLabel}`}
                                        title={statusLabel}
                                      />
                                      <div className="ms-mgmt-person-name">{stu.displayName}</div>
                                    </div>
                                    <div className="ms-gg-learner-sub">
                                      {stu.ageGroup ? <span>Age {stu.ageGroup}</span> : null}
                                      {stu.ageGroup && addedLabel ? (
                                        <span aria-hidden="true">·</span>
                                      ) : null}
                                      {addedLabel ? <span>Added {addedLabel}</span> : null}
                                    </div>
                                  </div>
                                </div>

                                <RowOverflowMenu
                                  triggerLabel={`Actions for ${stu.displayName}`}
                                  actions={learnerActions}
                                />
                              </div>

                              <div className="ms-gg-assigned-accordion">
                                <button
                                  type="button"
                                  className={`ms-gg-assigned-toggle ${
                                    isExpanded ? 'ms-gg-assigned-toggle--open' : ''
                                  }`}
                                  aria-expanded={isExpanded}
                                  aria-controls={panelId}
                                  aria-label={`Assigned educators for ${stu.displayName} (${stu.assignedEducators.length})`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleLearnerAssignments(stu.id);
                                  }}
                                >
                                  <span className="ms-gg-assigned-toggle-left">
                                    <Users size={14} strokeWidth={2.2} aria-hidden="true" />
                                    <span>
                                      {stu.assignedEducators.length === 0
                                        ? 'No educators assigned'
                                        : `Assigned educators (${stu.assignedEducators.length})`}
                                    </span>
                                  </span>

                                  <span className="ms-gg-assigned-toggle-right">
                                    {previewEducators.length > 0 && !isExpanded && (
                                      <span className="ms-gg-avatar-stack" aria-hidden="true">
                                        {previewEducators.map((eduObj) => (
                                          <span key={eduObj.id} className="ms-gg-avatar-stack-dot">
                                            {eduObj.avatarUrl ? (
                                              <img src={eduObj.avatarUrl} alt="" />
                                            ) : (
                                              getInitials(eduObj.fullName)
                                            )}
                                          </span>
                                        ))}
                                      </span>
                                    )}
                                    <ChevronDown
                                      size={16}
                                      strokeWidth={2.2}
                                      aria-hidden="true"
                                      className={`ms-gg-assigned-chevron ${
                                        isExpanded ? 'ms-gg-assigned-chevron--open' : ''
                                      }`}
                                    />
                                  </span>
                                </button>

                                {isExpanded && (
                                  <div
                                    id={panelId}
                                    className="ms-gg-assigned-panel"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {stu.assignedEducators.length === 0 ? (
                                      <span className="ms-gg-unassigned-pill">
                                        Unassigned. Use Assign Access above to add an educator.
                                      </span>
                                    ) : (
                                      <div className="ms-access-chips">
                                        {stu.assignedEducators.map((id) => {
                                          const eduObj = educators.find((e) => e.id === id);
                                          const eduName = eduObj?.fullName ?? id;
                                          return (
                                            <span
                                              key={id}
                                              className="ms-access-chip ms-gg-person-token"
                                            >
                                              <span
                                                className="ms-gg-token-avatar"
                                                aria-hidden="true"
                                              >
                                                {eduObj?.avatarUrl ? (
                                                  <img src={eduObj.avatarUrl} alt="" />
                                                ) : (
                                                  getInitials(eduName)
                                                )}
                                              </span>
                                              <span className="ms-gg-token-name">{eduName}</span>
                                              <button
                                                type="button"
                                                className="ms-access-chip-remove ms-gg-token-remove"
                                                aria-label={`Remove ${eduName} from ${stu.displayName}`}
                                                title={`Remove ${eduName}`}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleUnassign(id, stu.id);
                                                }}
                                              >
                                                <X size={13} strokeWidth={2.5} aria-hidden="true" />
                                              </button>
                                            </span>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>

        {/* Operational Audit Trail (loaded on demand) */}
        <section aria-label="Security & Access Audit Log" className="ms-mgmt-card">
          <div className="ms-mgmt-card-head">
            <div>
              <h3 className="ms-mgmt-title">
                Security &amp; Access Audit Log
                {auditOpen && <span className="ms-mgmt-count-pill">{auditTotal}</span>}
              </h3>
              <p className="ms-mgmt-subtitle">
                Track educator approvals, learner access changes, and account actions for centre
                compliance.
              </p>
            </div>
            <div className="ms-mgmt-btn-row">
              {auditOpen && (
                <button
                  type="button"
                  className="ms-mgmt-btn ms-mgmt-btn--secondary"
                  disabled={auditLoading}
                  onClick={() => void loadAuditLogs()}
                >
                  {auditLoading ? 'Refreshing…' : 'Refresh'}
                </button>
              )}
              <button
                type="button"
                className="ms-mgmt-btn ms-mgmt-btn--secondary"
                aria-expanded={auditOpen}
                onClick={() => {
                  const next = !auditOpen;
                  setAuditOpen(next);
                  if (next) void loadAuditLogs();
                }}
              >
                {auditOpen ? 'Hide log' : 'View recent events'}
              </button>
            </div>
          </div>

          {auditOpen && (
            <div style={{ display: 'grid', gap: '12px' }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadAuditLogs();
                }}
                style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
              >
                <input
                  type="search"
                  aria-label="Filter audit events"
                  placeholder="Filter by action, educator, email, or resource…"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="ms-mgmt-input"
                  style={{ flex: '1 1 240px' }}
                />
                <button
                  type="submit"
                  className="ms-mgmt-btn ms-mgmt-btn--primary"
                  disabled={auditLoading}
                >
                  Filter
                </button>
              </form>

              {auditError && (
                <div role="alert" className="ms-alert-error">
                  {auditError}
                </div>
              )}

              {auditLoading && auditLogs.length === 0 ? (
                <SkeletonRowList rows={3} label="Loading recent audit events" />
              ) : auditLogs.length === 0 ? (
                <p className="ms-mgmt-subtitle">No audit events match your filter.</p>
              ) : (
                <div className="ms-mgmt-list ms-handoff-reveal">
                  {auditLogs.map((entry) => (
                    <div key={entry.id} className="ms-mgmt-row">
                      <div style={{ minWidth: 0, display: 'grid', gap: '4px' }}>
                        <div className="ms-mgmt-person-name" style={{ flexWrap: 'wrap' }}>
                          <span className="ms-mgmt-pill ms-mgmt-pill--muted">{entry.action}</span>
                          <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                            {entry.actorName ?? entry.userId ?? 'System'}
                          </span>
                          {entry.actorEmail && (
                            <span style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                              ({entry.actorEmail})
                            </span>
                          )}
                        </div>
                        <div className="ms-mgmt-person-meta">
                          <span>{entry.details ?? entry.resource}</span>
                        </div>
                      </div>
                      <time
                        dateTime={entry.createdAt}
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--ink-muted)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {new Date(entry.createdAt).toLocaleString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {showAddStudent && (
          <div
            className="ms-mgmt-modal-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowAddStudent(false);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label="Add Student Profile"
              className="ms-ios-sheet"
            >
              <div className="ms-ios-sheet-header">
                <div className="ms-ios-sheet-title-wrap">
                  <h3 className="ms-ios-sheet-title">Add Student Profile</h3>
                  <p className="ms-ios-sheet-subtitle">
                    Create a learner profile and optionally assign an educator right away.
                  </p>
                </div>
                <button
                  type="button"
                  className="ms-ios-close-btn"
                  aria-label="Close add student dialog"
                  onClick={() => setShowAddStudent(false)}
                >
                  <X size={17} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>

              <form
                onSubmit={handleCreateStudentFromAdmin}
                noValidate
                className={`ms-ios-sheet-form ${shakeClassName}`.trim()}
              >
                <div className="ms-ios-sheet-body">
                  <div className="ms-ios-section">
                    <span className="ms-ios-section-label">Learner Identity</span>
                    <div className="ms-ios-group">
                      <div className="ms-ios-row-wrap">
                        <div className="ms-ios-row">
                          <label htmlFor="admin-stu-name" className="ms-ios-row-label">
                            Display Name
                          </label>
                          <input
                            id="admin-stu-name"
                            type="text"
                            required
                            value={newStudentName}
                            aria-invalid={Boolean(newStudentNameError) || undefined}
                            onChange={(e) => {
                              setNewStudentName(e.target.value);
                              if (newStudentNameError) setNewStudentNameError(null);
                            }}
                            placeholder="e.g. Jayne"
                            className="ms-ios-row-input"
                          />
                        </div>
                        <InlineFieldError id="admin-stu-name-error" message={newStudentNameError} />
                      </div>

                      <div className="ms-ios-row-wrap">
                        <div className="ms-ios-row">
                          <label htmlFor="admin-stu-age" className="ms-ios-row-label">
                            Age
                          </label>
                          <input
                            id="admin-stu-age"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={120}
                            step={1}
                            value={newStudentAge}
                            aria-invalid={Boolean(newStudentAgeError) || undefined}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E', '.'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewStudentAge(val);
                              if (val.trim() === '') {
                                setNewStudentAgeError(null);
                                setNewStudentTierError(null);
                              } else if (!/^[1-9]\d*$/.test(val.trim()) || Number(val) > 120) {
                                setNewStudentAgeError(
                                  'Age must be a positive whole number greater than 0.',
                                );
                                setNewStudentTierError(null);
                              } else {
                                setNewStudentAgeError(null);
                                setNewStudentTier(deriveSuggestedTier(val));
                                setNewStudentTierError(null);
                              }
                            }}
                            placeholder="e.g. 8"
                            className="ms-ios-row-input"
                          />
                        </div>
                        <InlineFieldError id="admin-stu-age-error" message={newStudentAgeError} />
                      </div>

                      <div className="ms-ios-row-wrap">
                        <div className="ms-ios-row">
                          <label htmlFor="admin-stu-tier" className="ms-ios-row-label">
                            Developmental Tier
                          </label>
                          <select
                            id="admin-stu-tier"
                            value={newStudentTier}
                            aria-invalid={Boolean(newStudentTierError) || undefined}
                            aria-describedby={
                              newStudentTierError ? 'admin-stu-tier-error' : undefined
                            }
                            onChange={(e) => {
                              const nextTier = e.target.value as DevelopmentalTier;
                              setNewStudentTier(nextTier);
                              setNewStudentTierError(
                                getAgeTierValidationError(newStudentAge, nextTier),
                              );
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
                        <InlineFieldError id="admin-stu-tier-error" message={newStudentTierError} />
                      </div>

                      <div className="ms-ios-row">
                        <label htmlFor="admin-stu-educator" className="ms-ios-row-label">
                          Assign Educator (Optional)
                        </label>
                        <select
                          id="admin-stu-educator"
                          value={newStudentEducatorId}
                          onChange={(e) => setNewStudentEducatorId(e.target.value)}
                          className="ms-ios-row-select"
                        >
                          <option value="">Assign later</option>
                          {eligibleEducators.map((edu) => (
                            <option key={edu.id} value={edu.id}>
                              {edu.fullName}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="ms-ios-section">
                    <span className="ms-ios-section-label">Accessibility</span>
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
                          aria-checked={newStudentAudioReq}
                          aria-label="Audio cues required"
                          className="ms-ws-switch-btn"
                          onClick={() => setNewStudentAudioReq((prev) => !prev)}
                        >
                          <span
                            className={`ms-switch-track ms-ios-switch-track ${
                              newStudentAudioReq ? 'ms-switch-track--on' : ''
                            }`}
                            aria-hidden="true"
                          >
                            <span className="ms-switch-thumb" />
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="ms-ios-section">
                    <span className="ms-ios-section-label">Profile Picture</span>
                    <div className="ms-ios-group ms-ios-group--padded">
                      <div className="ms-avatar-picker-preview-left">
                        <LearnerAvatar
                          studentId="admin-new-learner"
                          displayName={newStudentName || 'Learner'}
                          avatarColor={newStudentColor}
                          avatarPreset={newStudentPreset}
                          size={52}
                          shape="circle"
                        />
                        <div className="ms-avatar-picker-preview-meta">
                          <strong>
                            {GOOGLE_AVATAR_PRESETS.find((p) => p.id === newStudentPreset)?.label ??
                              'Fox'}
                          </strong>
                          <span>Pick a colour and graphic</span>
                        </div>
                      </div>

                      <div className="ms-color-swatches" role="group" aria-label="Avatar colour">
                        {GOOGLE_PROFILE_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            aria-label={`Select color ${color}`}
                            aria-pressed={newStudentColor === color}
                            onClick={() => setNewStudentColor(color)}
                            className={`ms-color-swatch ${
                              newStudentColor === color ? 'ms-color-swatch--selected' : ''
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
                            aria-selected={newStudentAvatarCat === cat}
                            className={`ms-avatar-cat-tab ${
                              newStudentAvatarCat === cat ? 'ms-avatar-cat-tab--active' : ''
                            }`}
                            onClick={() => setNewStudentAvatarCat(cat)}
                          >
                            {AVATAR_CATEGORY_LABELS[cat]}
                          </button>
                        ))}
                      </div>

                      <div
                        className="ms-avatar-preset-grid"
                        role="group"
                        aria-label={`${AVATAR_CATEGORY_LABELS[newStudentAvatarCat]} graphics`}
                      >
                        {GOOGLE_AVATAR_PRESETS.filter(
                          (p) => p.category === newStudentAvatarCat,
                        ).map((preset) => {
                          const selected = newStudentPreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-label={preset.label}
                              aria-pressed={selected}
                              className={`ms-avatar-preset-btn ${
                                selected ? 'ms-avatar-preset-btn--selected' : ''
                              }`}
                              onClick={() => setNewStudentPreset(preset.id)}
                            >
                              <LearnerAvatar
                                studentId="admin-new-preview"
                                displayName={preset.label}
                                avatarColor={newStudentColor}
                                avatarPreset={preset.id}
                                size={38}
                                shape="circle"
                              />
                              <span className="ms-avatar-preset-label">{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ms-ios-sheet-footer">
                  <button
                    type="button"
                    className="ms-ios-btn ms-ios-btn--secondary"
                    onClick={() => setShowAddStudent(false)}
                  >
                    Cancel
                  </button>
                  <MorphButton
                    type="submit"
                    state={createStudentState}
                    idleLabel="Create Student"
                    loadingLabel="Creating..."
                    successLabel="Created"
                    className="ms-ios-btn ms-ios-btn--primary"
                  />
                </div>
              </form>
            </section>
          </div>
        )}

        {pendingRevoke && (
          <div
            className="ms-mgmt-modal-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget && !revokingAction) {
                setPendingRevoke(null);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={
                pendingRevoke.kind === 'educator'
                  ? `Revoke access for ${pendingRevoke.educator.fullName}`
                  : pendingRevoke.kind === 'student'
                    ? `Revoke learner access for ${pendingRevoke.student.displayName}`
                    : pendingRevoke.kind === 'student_all_educators'
                      ? `Revoke all educators for ${pendingRevoke.student.displayName}`
                      : pendingRevoke.kind === 'delete_educator'
                        ? `Permanently delete ${pendingRevoke.educator.fullName}`
                        : `Permanently delete ${pendingRevoke.student.displayName}`
              }
              className="ms-mgmt-card ms-mgmt-modal ms-ws-confirm-modal"
            >
              <h3 className="ms-ws-title">
                {pendingRevoke.kind === 'educator'
                  ? `Revoke access for ${pendingRevoke.educator.fullName}?`
                  : pendingRevoke.kind === 'student'
                    ? `Revoke access for ${pendingRevoke.student.displayName}?`
                    : pendingRevoke.kind === 'student_all_educators'
                      ? `Revoke all educators for ${pendingRevoke.student.displayName}?`
                      : pendingRevoke.kind === 'delete_educator'
                        ? `Are you sure you want to permanently delete ${pendingRevoke.educator.fullName}?`
                        : `Are you sure you want to permanently delete ${pendingRevoke.student.displayName}?`}
              </h3>
              <p className="ms-ws-desc" style={{ marginTop: '8px' }}>
                {pendingRevoke.kind === 'educator'
                  ? 'This educator will be signed out and blocked from accessing MindSpark and learner records until restored.'
                  : pendingRevoke.kind === 'student'
                    ? 'This disables quick sign-in, new assignments, and learning sessions for this learner. All progress and reports remain saved until restored.'
                    : pendingRevoke.kind === 'student_all_educators'
                      ? 'All educators currently assigned to this learner will lose visibility until reassigned.'
                      : pendingRevoke.kind === 'delete_educator'
                        ? 'This will permanently delete this educator account along with their sessions, assignments, observation notes, and history. This action cannot be undone.'
                        : 'This will permanently delete this learner profile along with all attempts, progress reports, rewards, and learning history. This action cannot be undone.'}
              </p>
              <div className="ms-ws-confirm-actions">
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--subtle"
                  disabled={revokingAction}
                  onClick={() => setPendingRevoke(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--danger"
                  disabled={revokingAction}
                  onClick={() => void handleConfirmPendingRevoke()}
                >
                  {revokingAction
                    ? pendingRevoke.kind === 'delete_educator' ||
                      pendingRevoke.kind === 'delete_student'
                      ? 'Deleting…'
                      : 'Revoking…'
                    : pendingRevoke.kind === 'student_all_educators'
                      ? 'Revoke all'
                      : pendingRevoke.kind === 'delete_educator' ||
                          pendingRevoke.kind === 'delete_student'
                        ? 'Yes, delete permanently'
                        : 'Revoke access'}
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </PullToRefresh>
  );
}
