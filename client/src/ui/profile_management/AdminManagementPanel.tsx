import { useEffect, useState, type FormEvent } from 'react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import { educatorFormSchema, profileService } from '@service/profile_service/index.js';

interface AdminManagementPanelProps {
  onOpenCreateEducator?: () => void;
}

export function AdminManagementPanel({ onOpenCreateEducator }: AdminManagementPanelProps) {
  const [educators, setEducators] = useState<User[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [username, setUsername] = useState('');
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
    const parsed = educatorFormSchema.safeParse({ username, email, fullName, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid educator details');
      return;
    }

    try {
      const created = await profileService.createEducator(parsed.data);
      setUsername('');
      setEmail('');
      setFullName('');
      setPassword('');
      setStatusMsg(`Created educator account "${created.username}".`);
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
        {/* UC-05: Educator Accounts */}
        <section
          aria-label="Educator Accounts"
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
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <h3 style={{ margin: 0 }}>Educator Accounts (UC-05)</h3>
            {onOpenCreateEducator && (
              <button type="button" className="btn btn-primary" onClick={onOpenCreateEducator}>
                Create educator account
              </button>
            )}
          </div>
          <form
            onSubmit={handleCreateEducator}
            style={{ display: 'grid', gap: '10px', marginBottom: '20px' }}
          >
            <input
              type="text"
              placeholder="Username (e.g. cikgu_hana)"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              style={{
                minHeight: '48px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '2px solid #64748B',
              }}
            />
            <input
              type="email"
              placeholder="Email (e.g. hana@ppdk.usm.my)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{
                minHeight: '48px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '2px solid #64748B',
              }}
            />
            <input
              type="text"
              placeholder="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              style={{
                minHeight: '48px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '2px solid #64748B',
              }}
            />
            <input
              type="password"
              placeholder="Initial Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={{
                minHeight: '48px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '2px solid #64748B',
              }}
            />
            <button
              type="submit"
              style={{
                minHeight: '64px',
                backgroundColor: '#1E3A8A',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Create Educator
            </button>
          </form>

          <div style={{ display: 'grid', gap: '10px' }}>
            {educators.map((edu) => (
              <div
                key={edu.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                  padding: '12px',
                  borderRadius: '10px',
                  border: '2px solid #E2E8F0',
                }}
              >
                <div>
                  <strong>{edu.fullName}</strong> ({edu.username})
                  <div style={{ fontSize: '0.875rem', color: '#475569' }}>
                    {edu.email} • {edu.approvalStatus ?? 'APPROVED'}
                  </div>
                </div>
                {edu.approvalStatus === 'PENDING' ? (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleApprove(edu)}
                    >
                      Approve
                    </button>
                    <button type="button" className="btn" onClick={() => void handleReject(edu)}>
                      Reject
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(edu)}
                    style={{
                      minHeight: '48px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '2px solid #1E3A8A',
                      backgroundColor: edu.isActive ? '#ECFDF5' : '#FEF2F2',
                      color: '#0F172A',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {edu.isActive ? 'Active' : 'Inactive'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* UC-06: Access Permissions */}
        <section
          aria-label="Access Permissions"
          style={{
            backgroundColor: '#FFFFFF',
            border: '2px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px',
          }}
        >
          <h3 style={{ marginTop: 0 }}>Student Access Permissions (UC-06)</h3>
          <div style={{ display: 'grid', gap: '12px', marginBottom: '20px' }}>
            <label style={{ fontWeight: 700 }}>
              Educator
              <select
                value={selectedEducatorId}
                onChange={(e) => setSelectedEducatorId(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: '52px',
                  marginTop: '6px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '2px solid #64748B',
                }}
              >
                {educators.map((edu) => (
                  <option key={edu.id} value={edu.id}>
                    {edu.fullName} ({edu.username})
                  </option>
                ))}
              </select>
            </label>

            <label style={{ fontWeight: 700 }}>
              Student
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: '52px',
                  marginTop: '6px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '2px solid #64748B',
                }}
              >
                {students.map((stu) => (
                  <option key={stu.id} value={stu.id}>
                    {stu.displayName}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="button"
                onClick={() => void handleAssign()}
                style={{
                  flex: 1,
                  minHeight: '64px',
                  backgroundColor: '#047857',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Assign Access
              </button>
              <button
                type="button"
                onClick={() => void handleUnassign()}
                style={{
                  flex: 1,
                  minHeight: '64px',
                  backgroundColor: '#B91C1C',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Remove Access
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gap: '8px' }}>
            {students.map((stu) => (
              <div
                key={stu.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #CBD5E1',
                }}
              >
                <strong>{stu.displayName}</strong> →{' '}
                {stu.assignedEducators
                  .map((id) => educators.find((e) => e.id === id)?.fullName ?? id)
                  .join(', ') || 'Unassigned'}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
