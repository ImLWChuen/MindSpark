import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutGrid,
  LogOut,
  Menu,
  MoreVertical,
  Plus,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import type {
  Activity,
  AssignmentStatus,
  DifficultyLevel,
  Student,
  User,
} from '@shared/models/index.js';
import type {
  DashboardAssignmentItem,
  DashboardSummaryResponse,
} from '@shared/types/dashboard.types.js';
import type { AppNotification } from '@shared/types/notification.types.js';
import type { SearchResultItem } from '@shared/types/search.types.js';
import { progressService } from '@service/progress_service/index.js';
import { notificationService } from '@service/notification_service/index.js';
import { LegalConsentModal, MindSparkWordmark } from '@ui/profile_management/index.js';
import { ProgressReportsPanel } from '@ui/progress_reports/index.js';
import { AssignActivityModal } from './AssignActivityModal.js';
import { ActivitiesCatalogPanel } from './ActivitiesCatalogPanel.js';
import { EducatorDashboard } from './EducatorDashboard.js';
import { EducatorSettingsPanel } from './EducatorSettingsPanel.js';
import { GlobalSearchBar } from './GlobalSearchBar.js';
import { NotificationBell } from './NotificationBell.js';
import './EducatorDashboard.css';

export type WorkspaceTab =
  'dashboard' | 'schedule' | 'students' | 'activities' | 'reports' | 'settings' | 'admin';

interface EducatorShellProps {
  user: User;
  activeTab: WorkspaceTab;
  permissionNotice: string | null;
  onSelectTab: (tab: WorkspaceTab) => void;
  onOpenLearner: (studentId: string) => void;
  onLogout: () => void;
  onUserUpdated?: (user: User) => void;
  renderLearnersView: () => ReactNode;
  renderAdminView: () => ReactNode;
  onLaunchLearningSession?: (payload: LaunchLearningSessionPayload) => void;
}

export interface LaunchLearningSessionPayload {
  student: Student;
  activity: Activity;
  difficulty: DifficultyLevel;
  assignmentId: string;
  assignmentStatus?: AssignmentStatus;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function EducatorShell({
  user,
  activeTab,
  permissionNotice,
  onSelectTab,
  onOpenLearner,
  onLogout,
  onUserUpdated,
  renderLearnersView,
  renderAdminView,
  onLaunchLearningSession,
}: EducatorShellProps) {
  const [dashboardData, setDashboardData] = useState<DashboardSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [footerLegalDoc, setFooterLegalDoc] = useState<'terms' | 'privacy' | null>(null);
  const [selectedReportLearnerId, setSelectedReportLearnerId] = useState<string | undefined>(
    undefined,
  );
  const [selectedReportWeek, setSelectedReportWeek] = useState<string | undefined>(undefined);
  const [selectedReportAttemptId, setSelectedReportAttemptId] = useState<string | undefined>(
    undefined,
  );
  const [reportNavKey, setReportNavKey] = useState<number>(0);
  const [assignModal, setAssignModal] = useState<{
    open: boolean;
    studentId?: string;
    activityId?: string;
  }>({ open: false });
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const unreadCountGenRef = useRef<number>(0);

  function handleUnreadCountChange(count: number) {
    unreadCountGenRef.current += 1;
    setUnreadCount(count);
  }

  async function refreshUnreadCount() {
    const gen = ++unreadCountGenRef.current;
    try {
      const count = await notificationService.getUnreadCount();
      if (gen === unreadCountGenRef.current) {
        setUnreadCount(count);
      }
    } catch {
      // Non-blocking: ignore notification count fetch failure when offline or unmocked.
    }
  }

  async function loadDashboard(options?: { silent?: boolean }) {
    if (!options?.silent) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const summary = await progressService.getDashboardSummary();
      setDashboardData(summary);
      void refreshUnreadCount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!profileMenuOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    }
    function handlePointerDown(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [profileMenuOpen]);

  function handleSearchResultSelect(item: SearchResultItem) {
    if (item.kind === 'LEARNER' && item.studentId) {
      onOpenLearner(item.studentId);
      return;
    }
    if ((item.kind === 'REPORT' || item.kind === 'NOTE') && item.studentId) {
      setSelectedReportLearnerId(item.studentId);
      setSelectedReportWeek(undefined);
      setSelectedReportAttemptId(item.kind === 'NOTE' ? item.attemptId : undefined);
      setReportNavKey((k) => k + 1);
      handleNavClick('reports');
      return;
    }
    if (item.kind === 'ACTIVITY') {
      handleNavClick('activities');
    }
  }

  function handleNotificationNavigate(notification: AppNotification) {
    if (notification.href?.startsWith('#reports:week:')) {
      const week = notification.href.slice('#reports:week:'.length);
      setSelectedReportLearnerId(undefined);
      setSelectedReportWeek(week || undefined);
      setSelectedReportAttemptId(undefined);
      setReportNavKey((k) => k + 1);
      handleNavClick('reports');
      return;
    }
    if (notification.entityType === 'REPORT' && notification.entityId) {
      if (/^\d{4}-W\d{2}$/.test(notification.entityId)) {
        setSelectedReportLearnerId(undefined);
        setSelectedReportWeek(notification.entityId);
      } else {
        setSelectedReportLearnerId(notification.entityId);
        setSelectedReportWeek(undefined);
      }
      setSelectedReportAttemptId(undefined);
      setReportNavKey((k) => k + 1);
      handleNavClick('reports');
      return;
    }
    if (notification.entityType === 'STUDENT' && notification.entityId) {
      onOpenLearner(notification.entityId);
      return;
    }
    if (notification.entityType === 'ACTIVITY') {
      handleNavClick('activities');
      return;
    }
    setSelectedReportAttemptId(undefined);
    setReportNavKey((k) => k + 1);
    handleNavClick('reports');
  }

  function handleStartAssignment(item: DashboardAssignmentItem) {
    if (!dashboardData || !onLaunchLearningSession) return;
    const student = dashboardData.students.find((s) => s.id === item.studentId);
    const activity = dashboardData.activities.find((a) => a.id === item.activityId);
    if (!student || !activity) return;
    onLaunchLearningSession({
      student,
      activity,
      difficulty: item.difficulty,
      assignmentId: item.id,
      assignmentStatus: item.status,
    });
  }

  useEffect(() => {
    void loadDashboard();
  }, [user.id]);

  // Keep dashboardData (students, preferences, assignments) fresh after edits in Learners/Admin
  const prevTabRef = useRef<WorkspaceTab>(activeTab);
  useEffect(() => {
    const prevTab = prevTabRef.current;
    prevTabRef.current = activeTab;
    if (
      prevTab !== activeTab &&
      (prevTab === 'students' || prevTab === 'admin') &&
      (activeTab === 'dashboard' || activeTab === 'schedule' || activeTab === 'activities')
    ) {
      void loadDashboard({ silent: true });
    }
  }, [activeTab]);

  useEffect(() => {
    function handleStudentsUpdated() {
      void loadDashboard({ silent: true });
    }
    window.addEventListener('ppdk:students-updated', handleStudentsUpdated);
    return () => window.removeEventListener('ppdk:students-updated', handleStudentsUpdated);
  }, []);

  const [settingsSearch, setSettingsSearch] = useState('');

  function handleNavClick(tab: WorkspaceTab) {
    if (tab !== 'reports') {
      setSelectedReportLearnerId(undefined);
      setSelectedReportWeek(undefined);
      setSelectedReportAttemptId(undefined);
    }
    onSelectTab(tab);
    setMobileMenuOpen(false);
  }

  return (
    <div className={`ms-shell ${sidebarCollapsed ? 'ms-shell--collapsed' : ''}`}>
      <div
        className={`ms-sidebar-backdrop ${mobileMenuOpen ? 'ms-sidebar-backdrop--open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      <aside
        id="ms-educator-sidebar"
        className={`ms-sidebar ${mobileMenuOpen ? 'ms-sidebar--open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="ms-sidebar-top">
          <div className="ms-sidebar-brand">
            <MindSparkWordmark iconOnly={sidebarCollapsed} />
            <button
              type="button"
              className="ms-brand-toggle"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!sidebarCollapsed}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setSidebarCollapsed((prev) => !prev)}
            >
              {sidebarCollapsed ? (
                <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
              ) : (
                <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </div>

          <nav aria-label="Educator workspace">
            <ul className="ms-nav-list">
              <li>
                <button
                  type="button"
                  title="Dashboard"
                  aria-label="Dashboard"
                  className={`ms-nav-btn ${activeTab === 'dashboard' ? 'ms-nav-btn--active' : ''}`}
                  aria-current={activeTab === 'dashboard' ? 'page' : undefined}
                  onClick={() => handleNavClick('dashboard')}
                >
                  <LayoutGrid
                    className="ms-nav-icon"
                    size={20}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  {!sidebarCollapsed && <span>Dashboard</span>}
                </button>
              </li>

              <li>
                <button
                  type="button"
                  title="Schedule"
                  aria-label="Schedule"
                  className={`ms-nav-btn ${activeTab === 'schedule' ? 'ms-nav-btn--active' : ''}`}
                  aria-current={activeTab === 'schedule' ? 'page' : undefined}
                  onClick={() => handleNavClick('schedule')}
                >
                  <Calendar className="ms-nav-icon" size={20} strokeWidth={2} aria-hidden="true" />
                  {!sidebarCollapsed && <span>Schedule</span>}
                </button>
              </li>

              <li>
                <button
                  type="button"
                  title="Learners"
                  aria-label="Learners"
                  className={`ms-nav-btn ${activeTab === 'students' ? 'ms-nav-btn--active' : ''}`}
                  aria-current={activeTab === 'students' ? 'page' : undefined}
                  onClick={() => handleNavClick('students')}
                >
                  <Users className="ms-nav-icon" size={20} strokeWidth={2} aria-hidden="true" />
                  {!sidebarCollapsed && <span>Learners</span>}
                </button>
              </li>

              <li>
                <button
                  type="button"
                  title="Activities"
                  aria-label="Activities"
                  className={`ms-nav-btn ${activeTab === 'activities' ? 'ms-nav-btn--active' : ''}`}
                  aria-current={activeTab === 'activities' ? 'page' : undefined}
                  onClick={() => handleNavClick('activities')}
                >
                  <BookOpen className="ms-nav-icon" size={20} strokeWidth={2} aria-hidden="true" />
                  {!sidebarCollapsed && <span>Activities</span>}
                </button>
              </li>

              <li>
                <button
                  type="button"
                  title="Reports"
                  aria-label="Reports"
                  className={`ms-nav-btn ${activeTab === 'reports' ? 'ms-nav-btn--active' : ''}`}
                  aria-current={activeTab === 'reports' ? 'page' : undefined}
                  onClick={() => handleNavClick('reports')}
                >
                  <FileText className="ms-nav-icon" size={20} strokeWidth={2} aria-hidden="true" />
                  {!sidebarCollapsed && <span>Reports</span>}
                </button>
              </li>

              {user.role === 'ADMIN' && (
                <li>
                  <button
                    type="button"
                    title="Admin & Permissions"
                    aria-label="Admin & Permissions"
                    className={`ms-nav-btn ${activeTab === 'admin' ? 'ms-nav-btn--active' : ''}`}
                    aria-current={activeTab === 'admin' ? 'page' : undefined}
                    onClick={() => handleNavClick('admin')}
                  >
                    <Shield className="ms-nav-icon" size={20} strokeWidth={2} aria-hidden="true" />
                    {!sidebarCollapsed && <span>Admin &amp; Permissions</span>}
                  </button>
                </li>
              )}
            </ul>
          </nav>
        </div>

        <div className="ms-sidebar-bottom">
          {sidebarCollapsed ? (
            <button
              type="button"
              className="ms-sidebar-assign-btn"
              aria-label="Assign activity"
              title="Assign activity"
              onClick={() => {
                setMobileMenuOpen(false);
                setAssignModal({ open: true });
              }}
            >
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          ) : (
            <div className="ms-sidebar-promo">
              <span className="ms-promo-icon" aria-hidden="true">
                <Plus size={18} strokeWidth={2.2} />
              </span>
              <p className="ms-promo-title">Prepare a new learning session</p>
              <button
                type="button"
                className="ms-promo-btn"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAssignModal({ open: true });
                }}
              >
                Assign activity
              </button>
            </div>
          )}

          <div className="ms-sidebar-footer" title="PPDK USM">
            <img
              src="/assets/ppdk-usm-logo.jpg"
              alt=""
              className="ms-sidebar-footer-logo"
              aria-hidden="true"
            />
            {!sidebarCollapsed && <span>PPDK USM</span>}
          </div>

          <div className="ms-sidebar-account" ref={profileMenuRef}>
            <div
              className={`ms-sidebar-account-card ${
                activeTab === 'settings' ? 'ms-sidebar-account-card--active' : ''
              }`}
            >
              <button
                type="button"
                className="ms-sidebar-profile-btn"
                aria-label="Settings"
                title={`${user.fullName} · Profile & Settings`}
                aria-current={activeTab === 'settings' ? 'page' : undefined}
                onClick={() => {
                  setProfileMenuOpen(false);
                  handleNavClick('settings');
                }}
              >
                <span className="ms-sidebar-avatar-wrap" aria-hidden="true">
                  <span className="ms-avatar-circle" style={{ overflow: 'hidden' }}>
                    {user.avatarUrl ? (
                      <img src={user.avatarUrl} alt="" className="ms-avatar-img" />
                    ) : (
                      getInitials(user.fullName)
                    )}
                  </span>
                  {sidebarCollapsed && (
                    <span className="ms-sidebar-avatar-gear">
                      <Settings size={10} strokeWidth={2.4} />
                    </span>
                  )}
                </span>
                {!sidebarCollapsed && (
                  <span className="ms-sidebar-profile-meta">
                    <span className="ms-sidebar-profile-name">{user.fullName}</span>
                    <span className="ms-sidebar-profile-sub">
                      <Settings size={13} strokeWidth={2} aria-hidden="true" />
                      <span>Profile &amp; Settings</span>
                    </span>
                  </span>
                )}
              </button>

              <button
                type="button"
                className="ms-sidebar-account-menu-btn"
                aria-label={`Account menu for ${user.fullName}`}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                title="Account & Sign out"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
              >
                <MoreVertical size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            {profileMenuOpen && (
              <div className="ms-sidebar-account-popover" role="menu">
                <div className="ms-sidebar-account-popover-head">
                  <div style={{ fontWeight: 700, fontSize: '0.9375rem', overflowWrap: 'anywhere' }}>
                    {user.fullName}
                  </div>
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--ink-muted)',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {user.email}
                  </div>
                  <div style={{ marginTop: '6px' }}>
                    <span className="ms-status-badge ms-status-badge--reward">{user.role}</span>
                  </div>
                </div>
                <div className="ms-sidebar-account-popover-actions">
                  <button
                    type="button"
                    role="menuitem"
                    className="btn ms-sidebar-popover-btn"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleNavClick('settings');
                    }}
                  >
                    <Settings size={15} strokeWidth={2} aria-hidden="true" />
                    <span>Profile &amp; Settings</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="btn btn-cancel ms-sidebar-popover-btn"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut size={15} strokeWidth={2} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      <main className="ms-workspace">
        <header className="ms-topbar">
          <div className="ms-topbar-left">
            <button
              type="button"
              className="ms-mobile-menu-btn"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="ms-educator-sidebar"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              <Menu size={22} strokeWidth={2} aria-hidden="true" />
            </button>
            {activeTab === 'settings' ? (
              <GlobalSearchBar
                placeholder="Search settings..."
                ariaLabel="Search settings, learners, activities, notes, and reports"
                value={settingsSearch}
                onValueChange={setSettingsSearch}
                onSelectResult={handleSearchResultSelect}
              />
            ) : (
              <GlobalSearchBar onSelectResult={handleSearchResultSelect} />
            )}
          </div>

          <div className="ms-topbar-right">
            <NotificationBell
              unreadCount={unreadCount}
              onUnreadCountChange={handleUnreadCountChange}
              onNavigateNotification={handleNotificationNavigate}
            />
          </div>
        </header>

        {permissionNotice && (
          <div role="alert" className="ms-alert-error">
            {permissionNotice}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <EducatorDashboard
            user={user}
            data={dashboardData}
            isLoading={isLoading}
            error={error}
            onRetry={() => void loadDashboard()}
            onOpenAssignModal={(studentId, activityId) =>
              setAssignModal({ open: true, studentId, activityId })
            }
            onOpenLearner={(studentId) => {
              onOpenLearner(studentId);
            }}
            onGoToLearners={() => handleNavClick('students')}
            onStartSession={onLaunchLearningSession ? handleStartAssignment : undefined}
          />
        )}

        {activeTab === 'schedule' && (
          <section className="ms-card" aria-label="Session schedule">
            <div className="ms-card-header">
              <h2 className="ms-card-title">Schedule</h2>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setAssignModal({ open: true })}
              >
                Assign activity
              </button>
            </div>
            {!dashboardData || dashboardData.assignments.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
                No scheduled assignments yet. Assign an activity to populate your schedule.
              </p>
            ) : (
              <ul className="ms-next-list">
                {dashboardData.assignments.map((item) => (
                  <li key={item.id} className="ms-next-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>{item.activityTitle}</div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                        {item.studentName} · {item.difficulty} · Assigned{' '}
                        {new Date(item.assignedAt).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {onLaunchLearningSession && (
                        <button
                          type="button"
                          className="btn btn-primary ms-open-btn"
                          onClick={() => handleStartAssignment(item)}
                        >
                          Start
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn ms-open-btn"
                        onClick={() => onOpenLearner(item.studentId)}
                      >
                        Open learner
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeTab === 'students' && renderLearnersView()}

        {activeTab === 'activities' && (
          <ActivitiesCatalogPanel
            activities={dashboardData?.activities ?? []}
            students={dashboardData?.students ?? []}
            assignments={dashboardData?.assignments ?? []}
            isLoading={isLoading}
            error={error}
            onRetry={() => void loadDashboard()}
            onRefresh={() => void loadDashboard()}
            onAssignActivity={(activityId, studentId) =>
              setAssignModal({ open: true, activityId, studentId })
            }
          />
        )}

        {activeTab === 'reports' && (
          <ProgressReportsPanel
            user={user}
            initialStudentId={selectedReportLearnerId}
            initialWeek={selectedReportWeek}
            initialAttemptId={selectedReportAttemptId}
            navigationKey={reportNavKey}
          />
        )}

        {activeTab === 'settings' && (
          <EducatorSettingsPanel
            user={user}
            onUserUpdated={(updatedUser) => onUserUpdated?.(updatedUser)}
            onGoToLearners={() => handleNavClick('students')}
            searchQuery={settingsSearch}
          />
        )}

        {activeTab === 'admin' && user.role === 'ADMIN' && renderAdminView()}

        <footer className="ms-workspace-footer" aria-label="Workspace footer">
          <span>Copyright © 2026 MindSpark · PPDK USM. All rights reserved.</span>
          <div className="ms-workspace-footer-links">
            <a
              className="ms-workspace-footer-link"
              href="#/privacy"
              onClick={(e) => {
                e.preventDefault();
                setFooterLegalDoc('privacy');
              }}
            >
              Privacy Policy
            </a>
            <span className="ms-workspace-footer-sep" aria-hidden="true">
              |
            </span>
            <a
              className="ms-workspace-footer-link"
              href="#/terms"
              onClick={(e) => {
                e.preventDefault();
                setFooterLegalDoc('terms');
              }}
            >
              Terms of Service
            </a>
            <span className="ms-workspace-footer-sep" aria-hidden="true">
              |
            </span>
            <span>PDPA 2024</span>
            <span className="ms-workspace-footer-sep" aria-hidden="true">
              |
            </span>
            <span>Malaysia</span>
          </div>
        </footer>
      </main>

      {assignModal.open && (
        <AssignActivityModal
          students={dashboardData?.students ?? []}
          activities={dashboardData?.activities ?? []}
          initialStudentId={assignModal.studentId}
          initialActivityId={assignModal.activityId}
          onClose={() => setAssignModal({ open: false })}
          onAssigned={() => loadDashboard()}
          onGoToLearners={() => handleNavClick('students')}
        />
      )}

      {footerLegalDoc && (
        <LegalConsentModal doc={footerLegalDoc} onClose={() => setFooterLegalDoc(null)} />
      )}
    </div>
  );
}
