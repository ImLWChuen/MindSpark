import { useEffect, useState, type FormEvent } from 'react';
import {
  Clock,
  Lock,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import type { AdminAuditLogEntry } from '@shared/types/api.types.js';
import { educatorFormSchema, profileService } from '@service/profile_service/index.js';
import {
  InlineFieldError,
  MorphButton,
  PullToRefresh,
  SkeletonRowList,
  useDenialShake,
  useToast,
  type MorphState,
} from '@ui/motion/index.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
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
  const [studentFilter, setStudentFilter] = useState('');
  const [studentAccessFilter, setStudentAccessFilter] = useState<StudentAccessFilter>('all');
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
  const { shakeClassName, triggerShake } = useDenialShake();
  const { pushUndoToast, pushToast } = useToast();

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
    if (!pendingRevoke || revokingAction) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPendingRevoke(null);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [pendingRevoke, revokingAction]);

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
  const visibleEducators = educators.filter((e) => {
    const status = e.approvalStatus ?? 'APPROVED';
    if (educatorAccessFilter === 'has_access') {
      if (!e.isActive || status === 'PENDING' || status === 'REJECTED') return false;
    } else if (educatorAccessFilter === 'pending') {
      if (status !== 'PENDING') return false;
    } else if (educatorAccessFilter === 'no_access') {
      if (!(status === 'REJECTED' || (!e.isActive && status !== 'PENDING'))) return false;
    }
    if (!normalizedFilter) return true;
    return (
      e.fullName.toLowerCase().includes(normalizedFilter) ||
      e.email.toLowerCase().includes(normalizedFilter)
    );
  });

  const normalizedStudentFilter = studentFilter.trim().toLowerCase();
  const visibleStudents = students.filter((stu) => {
    if (studentAccessFilter === 'has_access' && !stu.isActive) return false;
    if (studentAccessFilter === 'revoked' && stu.isActive) return false;
    if (studentAccessFilter === 'assigned' && stu.assignedEducators.length === 0) return false;
    if (studentAccessFilter === 'unassigned' && stu.assignedEducators.length > 0) return false;
    if (!normalizedStudentFilter) return true;
    if (stu.displayName.toLowerCase().includes(normalizedStudentFilter)) return true;
    return stu.assignedEducators.some((eduId) => {
      const edu = educators.find((e) => e.id === eduId);
      return edu
        ? edu.fullName.toLowerCase().includes(normalizedStudentFilter) ||
            edu.email.toLowerCase().includes(normalizedStudentFilter)
        : false;
    });
  });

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
            <div className="ms-mgmt-card-head">
              <div>
                <h3 className="ms-mgmt-title">
                  Educator Accounts
                  <span className="ms-mgmt-count-pill">{educators.length}</span>
                </h3>
                <p className="ms-mgmt-subtitle">
                  Approve new educator requests and manage account access.
                </p>
              </div>
              <div className="ms-mgmt-btn-row">
                <button
                  type="button"
                  className="ms-mgmt-btn ms-mgmt-btn--secondary ms-icon-inline"
                  aria-expanded={showQuickCreate}
                  onClick={() => setShowQuickCreate((prev) => !prev)}
                >
                  {showQuickCreate ? (
                    <>
                      <X size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Close form</span>
                    </>
                  ) : (
                    <>
                      <Plus size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Quick add</span>
                    </>
                  )}
                </button>
                {onOpenCreateEducator && (
                  <button
                    type="button"
                    className="ms-mgmt-btn ms-mgmt-btn--primary"
                    onClick={onOpenCreateEducator}
                  >
                    Create educator account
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
              <div className="ms-mgmt-filter-stack">
                <div className="ms-mgmt-input-wrap">
                  <Search
                    className="ms-mgmt-input-icon"
                    size={16}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filter educators"
                    placeholder="Filter educators by name or email…"
                    value={educatorFilter}
                    onChange={(e) => setEducatorFilter(e.target.value)}
                    className="ms-mgmt-input ms-mgmt-input--with-icon"
                  />
                </div>
                <div
                  className="ms-mgmt-filter-bar"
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
                      className={`ms-mgmt-filter-chip ${
                        educatorAccessFilter === opt.id ? 'ms-mgmt-filter-chip--active' : ''
                      }`}
                      aria-pressed={educatorAccessFilter === opt.id}
                      onClick={() => setEducatorAccessFilter(opt.id)}
                    >
                      <span>{opt.label}</span>
                      <span className="ms-mgmt-filter-count ms-tabular">{opt.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isLoading && educators.length === 0 ? (
              <SkeletonRowList rows={4} label="Loading educator accounts" />
            ) : (
              <div className="ms-mgmt-list ms-handoff-reveal">
                {visibleEducators.length === 0 ? (
                  <div className="ms-mgmt-empty-filter">
                    <p className="ms-mgmt-subtitle" style={{ margin: 0 }}>
                      No educators match your filter.
                    </p>
                    {(educatorFilter || educatorAccessFilter !== 'all') && (
                      <button
                        type="button"
                        className="ms-mgmt-btn ms-mgmt-btn--secondary ms-access-btn-sm"
                        onClick={() => {
                          setEducatorFilter('');
                          setEducatorAccessFilter('all');
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  visibleEducators.map((edu) => {
                    const status = edu.approvalStatus ?? 'APPROVED';
                    return (
                      <div
                        key={edu.id}
                        className={`ms-mgmt-row ${status === 'PENDING' ? 'ms-mgmt-row--pending' : ''}`}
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
                              <span>{edu.fullName}</span>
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
                              <span>{edu.email}</span>
                              <span
                                className={`ms-mgmt-pill ${
                                  status === 'PENDING'
                                    ? 'ms-mgmt-pill--pending'
                                    : status === 'REJECTED' || !edu.isActive
                                      ? 'ms-mgmt-pill--rejected'
                                      : 'ms-mgmt-pill--approved'
                                }`}
                              >
                                {status === 'PENDING'
                                  ? 'PENDING'
                                  : !edu.isActive
                                    ? status === 'REJECTED'
                                      ? 'REJECTED'
                                      : 'REVOKED'
                                    : 'ACTIVE'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {status === 'PENDING' ? (
                          <div className="ms-mgmt-btn-row">
                            <button
                              type="button"
                              className="ms-mgmt-btn ms-mgmt-btn--primary"
                              onClick={() => void handleApprove(edu)}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="ms-mgmt-btn ms-mgmt-btn--danger-soft"
                              onClick={() => void handleReject(edu)}
                            >
                              Reject
                            </button>
                          </div>
                        ) : edu.isActive ? (
                          <button
                            type="button"
                            className="ms-mgmt-btn ms-mgmt-btn--danger-soft"
                            aria-label={`Revoke access for ${edu.fullName}`}
                            onClick={() => setPendingRevoke({ kind: 'educator', educator: edu })}
                          >
                            Revoke access
                          </button>
                        ) : (
                          <div className="ms-mgmt-btn-row">
                            <button
                              type="button"
                              className="ms-mgmt-btn ms-mgmt-btn--secondary"
                              aria-label={`Restore access for ${edu.fullName}`}
                              onClick={() => void handleRestoreEducator(edu)}
                            >
                              Restore access
                            </button>
                            <button
                              type="button"
                              className="ms-mgmt-btn ms-mgmt-btn--danger-soft ms-icon-inline"
                              aria-label={`Delete ${edu.fullName} permanently`}
                              onClick={() =>
                                setPendingRevoke({ kind: 'delete_educator', educator: edu })
                              }
                            >
                              <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>

          {/* Learner Access Permissions */}
          <section aria-label="Access Permissions" className="ms-mgmt-card">
            <div className="ms-mgmt-card-head">
              <div>
                <h3 className="ms-mgmt-title">
                  Learner Access Permissions
                  <span className="ms-mgmt-count-pill">{students.length}</span>
                </h3>
                <p className="ms-mgmt-subtitle">
                  Assign educators or revoke educator and learner access.
                </p>
              </div>
            </div>

            <div className="ms-mgmt-form ms-mgmt-form--box">
              <label className="ms-mgmt-field">
                <span className="ms-mgmt-label">Educator</span>
                <select
                  value={selectedEducatorId}
                  onChange={(e) => setSelectedEducatorId(e.target.value)}
                  className="ms-mgmt-select"
                  disabled={eligibleEducators.length === 0}
                >
                  {eligibleEducators.length === 0 ? (
                    <option value="">No active educators available</option>
                  ) : (
                    eligibleEducators.map((edu) => (
                      <option key={edu.id} value={edu.id}>
                        {edu.fullName} ({edu.email})
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="ms-mgmt-field">
                <span className="ms-mgmt-label">Learner</span>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="ms-mgmt-select"
                >
                  {students.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.displayName}
                      {!stu.isActive ? ' (Access revoked)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ms-mgmt-btn-row">
                <MorphButton
                  type="button"
                  state={assignState}
                  idleLabel="Assign Access"
                  loadingLabel="Assigning…"
                  successLabel="Assigned"
                  onClick={() => void handleAssign()}
                  disabled={!selectedEducatorId || !selectedStudentId}
                  className="ms-mgmt-btn ms-mgmt-btn--primary ms-mgmt-btn--full"
                />
                <button
                  type="button"
                  onClick={() => handleUnassign()}
                  disabled={!selectedEducatorId || !selectedStudentId}
                  className="ms-mgmt-btn ms-mgmt-btn--danger-soft ms-mgmt-btn--full"
                >
                  Remove Access
                </button>
              </div>
            </div>

            {students.length > 0 && (
              <div className="ms-mgmt-filter-stack">
                <div className="ms-mgmt-input-wrap">
                  <Search
                    className="ms-mgmt-input-icon"
                    size={16}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filter learners"
                    placeholder="Filter learners by name or assigned educator…"
                    value={studentFilter}
                    onChange={(e) => setStudentFilter(e.target.value)}
                    className="ms-mgmt-input ms-mgmt-input--with-icon"
                  />
                </div>
                <div
                  className="ms-mgmt-filter-bar"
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
                      className={`ms-mgmt-filter-chip ${
                        studentAccessFilter === opt.id ? 'ms-mgmt-filter-chip--active' : ''
                      }`}
                      aria-pressed={studentAccessFilter === opt.id}
                      onClick={() => setStudentAccessFilter(opt.id)}
                    >
                      <span>{opt.label}</span>
                      <span className="ms-mgmt-filter-count ms-tabular">{opt.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isLoading && students.length === 0 ? (
              <SkeletonRowList rows={3} label="Loading learner permissions" />
            ) : (
              <div className="ms-mgmt-list ms-handoff-reveal">
                {visibleStudents.length === 0 ? (
                  <div className="ms-mgmt-empty-filter">
                    <p className="ms-mgmt-subtitle" style={{ margin: 0 }}>
                      No learners match your filter.
                    </p>
                    {(studentFilter || studentAccessFilter !== 'all') && (
                      <button
                        type="button"
                        className="ms-mgmt-btn ms-mgmt-btn--secondary ms-access-btn-sm"
                        onClick={() => {
                          setStudentFilter('');
                          setStudentAccessFilter('all');
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  visibleStudents.map((stu) => (
                    <div
                      key={stu.id}
                      className={`ms-access-row ${!stu.isActive ? 'ms-access-row--revoked' : ''}`}
                    >
                      <div className="ms-access-row-head">
                        <div className="ms-mgmt-person">
                          <LearnerAvatar
                            studentId={stu.id}
                            displayName={stu.displayName}
                            avatarColor={stu.avatarColor}
                            avatarPreset={stu.avatarEmoji}
                            size={36}
                            shape="circle"
                          />
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div className="ms-mgmt-person-name">{stu.displayName}</div>
                            {!stu.isActive && (
                              <span className="ms-mgmt-pill ms-mgmt-pill--rejected">
                                Access revoked
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="ms-mgmt-btn-row">
                          {stu.assignedEducators.length > 0 && (
                            <button
                              type="button"
                              className="ms-mgmt-btn ms-mgmt-btn--secondary ms-access-btn-sm"
                              aria-label={`Revoke all educators for ${stu.displayName}`}
                              onClick={() =>
                                setPendingRevoke({ kind: 'student_all_educators', student: stu })
                              }
                            >
                              Revoke all
                            </button>
                          )}
                          {stu.isActive ? (
                            <button
                              type="button"
                              className="ms-mgmt-btn ms-mgmt-btn--danger-soft ms-access-btn-sm"
                              aria-label={`Revoke learner access for ${stu.displayName}`}
                              onClick={() => setPendingRevoke({ kind: 'student', student: stu })}
                            >
                              Revoke access
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="ms-mgmt-btn ms-mgmt-btn--secondary ms-access-btn-sm"
                                aria-label={`Restore learner access for ${stu.displayName}`}
                                onClick={() => void handleRestoreStudent(stu)}
                              >
                                Restore access
                              </button>
                              <button
                                type="button"
                                className="ms-mgmt-btn ms-mgmt-btn--danger-soft ms-access-btn-sm ms-icon-inline"
                                aria-label={`Delete ${stu.displayName} permanently`}
                                onClick={() =>
                                  setPendingRevoke({ kind: 'delete_student', student: stu })
                                }
                              >
                                <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="ms-access-chips">
                        {stu.assignedEducators.length === 0 ? (
                          <span className="ms-mgmt-pill ms-mgmt-pill--muted">Unassigned</span>
                        ) : (
                          stu.assignedEducators.map((id) => {
                            const eduName = educators.find((e) => e.id === id)?.fullName ?? id;
                            return (
                              <span key={id} className="ms-access-chip">
                                <span>{eduName}</span>
                                <button
                                  type="button"
                                  className="ms-access-chip-remove"
                                  aria-label={`Remove ${eduName} from ${stu.displayName}`}
                                  title={`Remove ${eduName}`}
                                  onClick={() => handleUnassign(id, stu.id)}
                                >
                                  <X size={12} strokeWidth={2.5} aria-hidden="true" />
                                </button>
                              </span>
                            );
                          })
                        )}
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
