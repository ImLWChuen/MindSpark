import { useEffect, useState, type FormEvent } from 'react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import type { AdminAuditLogEntry } from '@shared/types/api.types.js';
import { educatorFormSchema, profileService } from '@service/profile_service/index.js';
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
  const [busyAction, setBusyAction] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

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
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleCreateEducator(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const parsed = educatorFormSchema.safeParse({ email, fullName, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid educator details');
      return;
    }

    setBusyAction(true);
    try {
      const created = await profileService.createEducator(parsed.data);
      setEmail('');
      setFullName('');
      setPassword('');
      setShowQuickCreate(false);
      setStatusMsg(`Created educator account for "${created.fullName}".`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create educator');
    } finally {
      setBusyAction(false);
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
    try {
      await profileService.assignStudentToEducator(selectedEducatorId, selectedStudentId);
      setStatusMsg('Assigned learner access to educator.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to assign learner');
    }
  }

  async function handleUnassign(educatorId = selectedEducatorId, studentId = selectedStudentId) {
    if (!educatorId || !studentId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await profileService.unassignStudentFromEducator(educatorId, studentId);
      setStatusMsg('Removed learner access from educator.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove learner access');
    }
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
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </span>
          <div>
            <div className="ms-mgmt-stat-value">{activeEducatorCount}</div>
            <div className="ms-mgmt-stat-label">Active educators ({educators.length} total)</div>
          </div>
        </div>

        <div className="ms-mgmt-stat-card">
          <span className="ms-mgmt-stat-icon ms-mgmt-stat-icon--amber" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </span>
          <div>
            <div className="ms-mgmt-stat-value">{pendingCount}</div>
            <div className="ms-mgmt-stat-label">Pending approvals</div>
          </div>
        </div>

        <div className="ms-mgmt-stat-card">
          <span className="ms-mgmt-stat-icon ms-mgmt-stat-icon--emerald" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <div>
            <div className="ms-mgmt-stat-value">{students.length}</div>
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
                className="ms-mgmt-btn ms-mgmt-btn--secondary"
                aria-expanded={showQuickCreate}
                onClick={() => setShowQuickCreate((prev) => !prev)}
              >
                {showQuickCreate ? 'Close form' : '+ Quick add'}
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
              className="ms-mgmt-form ms-mgmt-form--box"
            >
              <div className="ms-mgmt-field">
                <label htmlFor="admin-quick-fullname" className="ms-mgmt-label">
                  Full name
                </label>
                <div className="ms-mgmt-input-wrap">
                  <svg
                    className="ms-mgmt-input-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <input
                    id="admin-quick-fullname"
                    name="newEducatorFullName"
                    type="text"
                    autoComplete="off"
                    placeholder="e.g. Cikgu Hana"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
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
                  <svg
                    className="ms-mgmt-input-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  <input
                    id="admin-quick-email"
                    name="newEducatorEmail"
                    type="email"
                    autoComplete="off"
                    placeholder="hana@ppdk.usm.my"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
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
                  <svg
                    className="ms-mgmt-input-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <input
                    id="admin-quick-password"
                    name="newEducatorPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="ms-mgmt-input ms-mgmt-input--with-icon"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busyAction}
                className="ms-mgmt-btn ms-mgmt-btn--primary"
              >
                {busyAction ? 'Creating…' : 'Create Educator'}
              </button>
            </form>
          )}

          {educators.length > 4 && (
            <div style={{ marginBottom: '12px' }}>
              <div className="ms-mgmt-input-wrap">
                <svg
                  className="ms-mgmt-input-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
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

          <div className="ms-mgmt-list">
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
              <button
                type="button"
                onClick={() => void handleAssign()}
                className="ms-mgmt-btn ms-mgmt-btn--primary ms-mgmt-btn--full"
              >
                Assign Access
              </button>
              <button
                type="button"
                onClick={() => void handleUnassign()}
                className="ms-mgmt-btn ms-mgmt-btn--danger-soft ms-mgmt-btn--full"
              >
                Remove Access
              </button>
            </div>
          </div>

          <div className="ms-mgmt-list">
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
                            onClick={() => void handleUnassign(id, stu.id)}
                          >
                            ×
                          </button>
                        </span>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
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
              <p className="ms-mgmt-subtitle" aria-busy="true">
                Loading recent audit events…
              </p>
            ) : auditLogs.length === 0 ? (
              <p className="ms-mgmt-subtitle">No audit events match your filter.</p>
            ) : (
              <div className="ms-mgmt-list">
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
    </div>
  );
}
