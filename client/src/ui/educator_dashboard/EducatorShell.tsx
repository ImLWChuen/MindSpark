import { useEffect, useState, type ReactNode } from 'react';
import type { User } from '@shared/models/user.model.js';
import type { DashboardSummaryResponse } from '@shared/types/dashboard.types.js';
import { progressService } from '@service/progress_service/index.js';
import { MindSparkWordmark } from '@ui/profile_management/index.js';
import { AssignActivityModal } from './AssignActivityModal.js';
import { ActivitiesCatalogPanel } from './ActivitiesCatalogPanel.js';
import { EducatorDashboard } from './EducatorDashboard.js';
import { EducatorSettingsPanel } from './EducatorSettingsPanel.js';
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
}: EducatorShellProps) {
  const [dashboardData, setDashboardData] = useState<DashboardSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [notificationsRead, setNotificationsRead] = useState<boolean>(false);
  const [topbarSearch, setTopbarSearch] = useState<string>('');
  const [assignModal, setAssignModal] = useState<{
    open: boolean;
    studentId?: string;
    activityId?: string;
  }>({ open: false });

  async function loadDashboard() {
    setIsLoading(true);
    setError(null);
    try {
      const summary = await progressService.getDashboardSummary();
      setDashboardData(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, [user.id]);

  const [settingsSearch, setSettingsSearch] = useState('');

  const searchPlaceholderByTab: Record<WorkspaceTab, string> = {
    dashboard: 'Search learners, activities, or schedule...',
    schedule: 'Search scheduled activities...',
    students: 'Search assigned learners...',
    activities: 'Search activity catalogue...',
    reports: 'Search student reports...',
    settings: 'Search settings...',
    admin: 'Search educators or permissions...',
  };

  const activeSearchValue = activeTab === 'settings' ? settingsSearch : topbarSearch;
  function handleTopbarSearchChange(value: string) {
    if (activeTab === 'settings') {
      setSettingsSearch(value);
    } else {
      setTopbarSearch(value);
    }
  }

  const notifications = [
    ...(dashboardData?.recentActivity?.slice(0, 3).map((attempt) => ({
      id: `att-${attempt.id}`,
      title: `${attempt.studentName} ${attempt.status === 'COMPLETED' ? 'completed' : 'worked on'} ${attempt.activityTitle}`,
      detail: `${Math.round(attempt.accuracy)}% accuracy`,
      studentId: attempt.studentId,
    })) ?? []),
    ...(dashboardData?.assignments
      ?.filter((a) => a.status === 'PENDING')
      .slice(0, 2)
      .map((a) => ({
        id: `asg-${a.id}`,
        title: `Queued for ${a.studentName}: ${a.activityTitle}`,
        detail: `${a.difficulty} difficulty • Pending`,
        studentId: a.studentId,
      })) ?? []),
  ];
  const unreadCount = notificationsRead ? 0 : notifications.length;

  function handleNavClick(tab: WorkspaceTab) {
    onSelectTab(tab);
    setMobileMenuOpen(false);
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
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
            <div className="ms-topbar-search">
              <svg
                className="ms-topbar-search-icon"
                width="16"
                height="16"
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
                className="ms-topbar-search-input"
                placeholder={searchPlaceholderByTab[activeTab]}
                aria-label={searchPlaceholderByTab[activeTab].replace('...', '')}
                value={activeSearchValue}
                onChange={(e) => handleTopbarSearchChange(e.target.value)}
              />
            </div>
          </div>

          <div className="ms-topbar-actions">
            <div className="ms-notif-menu-wrap">
              <button
                type="button"
                className="ms-notif-trigger"
                aria-label={
                  unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
                }
                aria-expanded={notificationsOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setNotificationsOpen((prev) => !prev);
                  setProfileMenuOpen(false);
                }}
              >
                <svg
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
                  <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                  <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                </svg>
                {unreadCount > 0 && (
                  <span className="ms-notif-badge" aria-hidden="true">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="ms-notif-dropdown" role="menu" aria-label="Notifications">
                  <div className="ms-notif-dropdown-head">
                    <span className="ms-notif-dropdown-title">Notifications</span>
                    {notifications.length > 0 && !notificationsRead && (
                      <button
                        type="button"
                        className="ms-link-btn"
                        style={{ fontSize: '0.78rem', padding: '2px 4px' }}
                        onClick={() => setNotificationsRead(true)}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="ms-notif-empty">You&apos;re all caught up.</p>
                  ) : (
                    <ul className="ms-notif-list">
                      {notifications.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            role="menuitem"
                            className="ms-notif-item"
                            onClick={() => {
                              setNotificationsOpen(false);
                              setNotificationsRead(true);
                              onOpenLearner(item.studentId);
                            }}
                          >
                            <span className="ms-notif-item-title">{item.title}</span>
                            <span className="ms-notif-item-detail">{item.detail}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="ms-profile-menu-wrap">
              <button
                type="button"
                className="ms-profile-trigger"
                aria-label={`Account menu for ${user.fullName}`}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setProfileMenuOpen((prev) => !prev);
                  setNotificationsOpen(false);
                }}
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
                    className="btn btn-cancel ms-signout-btn"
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
                    <button
                      type="button"
                      className="btn ms-open-btn"
                      onClick={() => onOpenLearner(item.studentId)}
                    >
                      Open learner
                    </button>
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
            isLoading={isLoading}
            error={error}
            onRetry={() => void loadDashboard()}
            onAssignActivity={(activityId) => setAssignModal({ open: true, activityId })}
          />
        )}

        {activeTab === 'reports' && (
          <section className="ms-card" aria-label="Progress reports">
            <div className="ms-card-header">
              <h2 className="ms-card-title">Reports</h2>
              <span className="ms-card-meta">Past 7 days summary</span>
            </div>
            <div style={{ display: 'grid', gap: '12px' }}>
              <p style={{ margin: 0 }}>
                <strong>Completed sessions:</strong>{' '}
                {dashboardData?.dailySessions.totalCompleted ?? 0} across{' '}
                {dashboardData?.weeklySummary.activeLearnersCount ?? 0} learners.
              </p>
              {!dashboardData || dashboardData.recentActivity.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
                  No completed session records yet.
                </p>
              ) : (
                <ul className="ms-recent-list">
                  {dashboardData.recentActivity.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="ms-recent-item"
                        onClick={() => onOpenLearner(item.studentId)}
                      >
                        <div>
                          <div style={{ fontWeight: 600 }}>{item.studentName}</div>
                          <div style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                            {item.activityTitle} · {item.difficulty}
                          </div>
                        </div>
                        <div style={{ fontWeight: 600 }}>
                          {Math.round(item.accuracy)}% ({item.correctCount}/{item.totalQuestions})
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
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
            <a className="ms-workspace-footer-link" href="#/legal/privacy">
              Privacy Policy
            </a>
            <span className="ms-workspace-footer-sep" aria-hidden="true">
              |
            </span>
            <a className="ms-workspace-footer-link" href="#/legal/terms">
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
    </div>
  );
}
