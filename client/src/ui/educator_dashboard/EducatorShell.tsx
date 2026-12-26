import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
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
import { SectionErrorBoundary } from '@infra/error_handling/index.js';
import { progressService } from '@service/progress_service/index.js';
import { notificationService } from '@service/notification_service/index.js';
import { LegalConsentModal, MindSparkWordmark } from '@ui/profile_management/index.js';
import { AssignActivityModal } from './AssignActivityModal.js';
import { ConnectivityBanner } from './ConnectivityBanner.js';
import { EducatorDashboard } from './EducatorDashboard.js';
import { EducatorSettingsPanel } from './EducatorSettingsPanel.js';
import { GlobalSearchBar } from './GlobalSearchBar.js';
import { NotificationBell } from './NotificationBell.js';
import './EducatorDashboard.css';

const ActivitiesCatalogPanel = lazy(() =>
  import('./ActivitiesCatalogPanel.js').then((m) => ({
    default: m.ActivitiesCatalogPanel,
  })),
);
const ProgressReportsPanel = lazy(() =>
  import('@ui/progress_reports/ProgressReportsPanel.js').then((m) => ({
    default: m.ProgressReportsPanel,
  })),
);

function SectionLoadingFallback({ label }: { label: string }) {
  return (
    <div
      className="ms-card"
      role="status"
      aria-busy="true"
      style={{ padding: '24px', color: 'var(--ink-muted)' }}
    >
      Loading {label}…
    </div>
  );
}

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

  const currentDateLabel = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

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
        <div>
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
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {sidebarCollapsed ? <path d="m9 18 6-6-6-6" /> : <path d="m15 18-6-6 6-6" />}
              </svg>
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
                  <svg
                    className="ms-nav-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="3" width="7" height="9" rx="1.5" />
                    <rect x="14" y="3" width="7" height="5" rx="1.5" />
                    <rect x="14" y="12" width="7" height="9" rx="1.5" />
                    <rect x="3" y="16" width="7" height="5" rx="1.5" />
                  </svg>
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
                  <svg
                    className="ms-nav-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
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
                  <svg
                    className="ms-nav-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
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
                  <svg
                    className="ms-nav-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                  </svg>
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
                  <svg
                    className="ms-nav-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                  </svg>
                  {!sidebarCollapsed && <span>Reports</span>}
                </button>
              </li>

              <li>
                <button
                  type="button"
                  title="Settings"
                  aria-label="Settings"
                  className={`ms-nav-btn ${activeTab === 'settings' ? 'ms-nav-btn--active' : ''}`}
                  aria-current={activeTab === 'settings' ? 'page' : undefined}
                  onClick={() => handleNavClick('settings')}
                >
                  <svg
                    className="ms-nav-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  {!sidebarCollapsed && <span>Settings</span>}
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
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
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
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          ) : (
            <div className="ms-sidebar-promo">
              <span className="ms-promo-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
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
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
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
              <div>
                <h1 className="ms-welcome-title">Welcome back, {user.fullName}</h1>
                <p className="ms-welcome-date">{currentDateLabel}</p>
              </div>
            )}
          </div>

          <div className="ms-topbar-right">
            {activeTab !== 'settings' && (
              <GlobalSearchBar onSelectResult={handleSearchResultSelect} />
            )}

            <NotificationBell
              unreadCount={unreadCount}
              onUnreadCountChange={handleUnreadCountChange}
              onNavigateNotification={handleNotificationNavigate}
            />

            <div className="ms-profile-menu-wrap" ref={profileMenuRef}>
              <button
                type="button"
                className="ms-profile-trigger"
                aria-label={`Account menu for ${user.fullName}`}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
              >
                <span
                  className="ms-avatar-circle"
                  aria-hidden="true"
                  style={{ overflow: 'hidden' }}
                >
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="ms-avatar-img" />
                  ) : (
                    getInitials(user.fullName)
                  )}
                </span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {profileMenuOpen && (
                <div className="ms-profile-dropdown" role="menu">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{user.fullName}</div>
                    <div style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                      {user.email}
                    </div>
                    <div style={{ marginTop: '6px' }}>
                      <span className="ms-status-badge ms-status-badge--reward">{user.role}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="btn"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <ConnectivityBanner />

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
          <SectionErrorBoundary sectionName="Activities Catalogue" resetKey={activeTab}>
            <Suspense fallback={<SectionLoadingFallback label="activities catalogue" />}>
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
            </Suspense>
          </SectionErrorBoundary>
        )}

        {activeTab === 'reports' && (
          <SectionErrorBoundary
            sectionName="Progress Reports"
            resetKey={`${activeTab}-${reportNavKey}`}
          >
            <Suspense fallback={<SectionLoadingFallback label="progress reports" />}>
              <ProgressReportsPanel
                user={user}
                initialStudentId={selectedReportLearnerId}
                initialWeek={selectedReportWeek}
                initialAttemptId={selectedReportAttemptId}
                navigationKey={reportNavKey}
              />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {activeTab === 'settings' && (
          <SectionErrorBoundary sectionName="Settings" resetKey={activeTab}>
            <EducatorSettingsPanel
              user={user}
              onUserUpdated={(updatedUser) => onUserUpdated?.(updatedUser)}
              onGoToLearners={() => handleNavClick('students')}
              searchQuery={settingsSearch}
            />
          </SectionErrorBoundary>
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
