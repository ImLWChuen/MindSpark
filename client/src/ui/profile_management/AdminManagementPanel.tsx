import { useEffect, useState, type FormEvent } from 'react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import { educatorFormSchema, profileService } from '@service/profile_service/index.js';
import './ProfileManagement.css';

interface AdminManagementPanelProps {
  onOpenCreateEducator?: () => void;
}

export function AdminManagementPanel({ onOpenCreateEducator }: AdminManagementPanelProps) {
  const [educators, setEducators] = useState<User[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [selectedEducatorId, setSelectedEducatorId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

    try {
      const created = await profileService.createEducator(parsed.data);
      setEmail('');
      setFullName('');
      setPassword('');
      setStatusMsg(`Created educator account for "${created.fullName}".`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create educator');
    }
  }

  async function handleToggleActive(edu: User) {
    setErrorMsg(null);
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
      setStatusMsg('Assigned student access to educator.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to assign student');
    }
  }

  async function handleUnassign() {
    if (!selectedEducatorId || !selectedStudentId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await profileService.unassignStudentFromEducator(selectedEducatorId, selectedStudentId);
      setStatusMsg('Removed student access from educator.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to unassign student');
    }
  }

  return (
    <div className="ms-pm-root">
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

      <div className="ms-pm-grid">
        {/* UC-05: Educator Accounts */}
        <section className="ms-pm-card" aria-label="Educator Accounts">
          <div className="ms-pm-card-head">
            <h3 className="ms-pm-card-title">Educator Accounts (UC-05)</h3>
            {onOpenCreateEducator && (
              <button type="button" className="btn btn-primary" onClick={onOpenCreateEducator}>
                Create educator account
              </button>
            )}
          </div>
          <form onSubmit={handleCreateEducator} className="ms-pm-form" style={{ marginBottom: 20 }}>
            <input
              type="text"
              placeholder="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="ms-pm-input"
            />
            <input
              type="email"
              placeholder="Email (e.g. hana@ppdk.usm.my)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="ms-pm-input"
            />
            <input
              type="password"
              placeholder="Initial Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="ms-pm-input"
            />
            <button type="submit" className="ms-pm-btn ms-pm-btn--primary">
              Create Educator
            </button>
          </form>

          <div className="ms-pm-student-list">
            {educators.map((edu) => (
              <div key={edu.id} className="ms-pm-student-row">
                <div>
                  <strong>{edu.fullName}</strong>
                  <div className="ms-pm-student-meta">
                    {edu.email} • {edu.approvalStatus ?? 'APPROVED'}
                  </div>
                </div>
                {edu.approvalStatus === 'PENDING' ? (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="ms-pm-btn ms-pm-btn--primary ms-pm-btn--compact"
                      onClick={() => void handleApprove(edu)}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="ms-pm-btn ms-pm-btn--compact"
                      onClick={() => void handleReject(edu)}
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(edu)}
                    className={`ms-pm-btn ms-pm-btn--compact ${
                      edu.isActive ? 'ms-pm-badge--visual' : 'ms-pm-btn--danger'
                    }`}
                  >
                    {edu.isActive ? 'Active' : 'Inactive'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* UC-06: Access Permissions */}
        <section className="ms-pm-card" aria-label="Access Permissions">
          <h3 className="ms-pm-card-title" style={{ marginBottom: '14px' }}>
            Student Access Permissions (UC-06)
          </h3>
          <div className="ms-pm-form" style={{ marginBottom: '20px' }}>
            <label className="ms-pm-label">
              Educator
              <select
                value={selectedEducatorId}
                onChange={(e) => setSelectedEducatorId(e.target.value)}
                className="ms-pm-select"
                style={{ marginTop: '6px' }}
              >
                {educators.map((edu) => (
                  <option key={edu.id} value={edu.id}>
                    {edu.fullName} ({edu.username})
                  </option>
                ))}
              </select>
            </label>

            <label className="ms-pm-label">
              Student
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="ms-pm-select"
                style={{ marginTop: '6px' }}
              >
                {students.map((stu) => (
                  <option key={stu.id} value={stu.id}>
                    {stu.displayName}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => void handleAssign()}
                className="ms-pm-btn ms-pm-btn--primary"
                style={{ flex: 1 }}
              >
                Assign Access
              </button>
              <button
                type="button"
                onClick={() => void handleUnassign()}
                className="ms-pm-btn ms-pm-btn--danger"
                style={{ flex: 1 }}
              >
                Remove Access
              </button>
            </div>
          </div>

          <div className="ms-pm-student-list">
            {students.map((stu) => (
              <div key={stu.id} className="ms-pm-student-row">
                <div>
                  <strong>{stu.displayName}</strong> →{' '}
                  {stu.assignedEducators
                    .map((id) => educators.find((e) => e.id === id)?.fullName ?? id)
                    .join(', ') || 'Unassigned'}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
