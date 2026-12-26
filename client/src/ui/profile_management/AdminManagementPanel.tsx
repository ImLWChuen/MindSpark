import { useEffect, useState, type FormEvent } from 'react';
import {
  Clock,
  Lock,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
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
import './ManagementPanels.css';

interface AdminManagementPanelProps {
  onOpenCreateEducator?: () => void;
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
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [createState, setCreateState] = useState<MorphState>('idle');
  const [assignState, setAssignState] = useState<MorphState>('idle');
  const { shakeClassName, triggerShake } = useDenialShake();
  const { pushUndoToast, pushToast } = useToast();

  async function loadAll() {
    setIsLoading(true);
    try {
      const [eduList, stuList] = await Promise.all([
        profileService.listEducators(),
        profileService.listAllStudentsAdmin(),
      ]);
      setEducators(eduList);
      setStudents(stuList);
      if (!selectedEducatorId && eduList.length > 0) setSelectedEducatorId(eduList[0].id);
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

  async function handleToggleActive(edu: User) {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await profileService.updateEducator(edu.id, { isActive: !edu.isActive });
      setStatusMsg(`${edu.fullName} is now ${!edu.isActive ? 'active' : 'inactive'}.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update educator');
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
    (e) => e.isActive && e.approvalStatus !== 'PENDING',
  ).length;
  const normalizedFilter = educatorFilter.trim().toLowerCase();
  const visibleEducators = normalizedFilter
    ? educators.filter(
        (e) =>
          e.fullName.toLowerCase().includes(normalizedFilter) ||
          e.email.toLowerCase().includes(normalizedFilter),
      )
    : educators;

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
              <div className="ms-mgmt-stat-value ms-tabular">{students.length}</div>
              <div className="ms-mgmt-stat-label">Supervised learners</div>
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

            {educators.length > 4 && (
              <div style={{ marginBottom: '12px' }}>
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
              </div>
            )}

            {isLoading && educators.length === 0 ? (
              <SkeletonRowList rows={4} label="Loading educator accounts" />
            ) : (
              <div className="ms-mgmt-list ms-handoff-reveal">
                {visibleEducators.length === 0 ? (
                  <p className="ms-mgmt-subtitle" style={{ margin: '8px 0' }}>
                    No educators match your filter.
                  </p>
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
                                    : status === 'REJECTED'
                                      ? 'ms-mgmt-pill--rejected'
                                      : 'ms-mgmt-pill--approved'
                                }`}
                              >
                                {status}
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
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(edu)}
                            className={`ms-mgmt-status-toggle ${
                              edu.isActive
                                ? 'ms-mgmt-status-toggle--active'
                                : 'ms-mgmt-status-toggle--inactive'
                            }`}
                          >
                            <span className="ms-mgmt-status-dot" aria-hidden="true" />
                            {edu.isActive ? 'Active' : 'Inactive'}
                          </button>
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
                <h3 className="ms-mgmt-title">Learner Access Permissions</h3>
                <p className="ms-mgmt-subtitle">
                  Assign or revoke educator visibility for each learner profile.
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
                >
                  {educators.map((edu) => (
                    <option key={edu.id} value={edu.id}>
                      {edu.fullName} ({edu.email})
                    </option>
                  ))}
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
                  className="ms-mgmt-btn ms-mgmt-btn--primary ms-mgmt-btn--full"
                />
                <button
                  type="button"
                  onClick={() => handleUnassign()}
                  className="ms-mgmt-btn ms-mgmt-btn--danger-soft ms-mgmt-btn--full"
                >
                  Remove Access
                </button>
              </div>
            </div>

            {isLoading && students.length === 0 ? (
              <SkeletonRowList rows={3} label="Loading learner permissions" />
            ) : (
              <div className="ms-mgmt-list ms-handoff-reveal">
                {students.map((stu) => (
                  <div key={stu.id} className="ms-access-row">
                    <div className="ms-mgmt-person">
                      <span
                        className="ms-mgmt-avatar"
                        style={{ backgroundColor: stu.avatarColor, color: '#ffffff' }}
                        aria-hidden="true"
                      >
                        {stu.displayName.charAt(0).toUpperCase()}
                      </span>
                      <div className="ms-mgmt-person-name">{stu.displayName}</div>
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
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </PullToRefresh>
  );
}
