import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  FileText,
  FolderCog,
  LayoutGrid,
  LogOut,
  Menu,
  PenTool,
  Radio,
  Shield,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import {
  isActivitySummaryOnly,
  type Activity,
  type AssignmentStatus,
  type DifficultyLevel,
  type ProgressionLevel,
  type Student,
  type User,
} from '@shared/models/index.js';
import type {
  DashboardAssignmentItem,
  DashboardSummaryResponse,
} from '@shared/types/dashboard.types.js';
import type { AppNotification } from '@shared/types/notification.types.js';
import type { SearchResultItem } from '@shared/types/search.types.js';
import { lazyWithRecovery, SectionErrorBoundary } from '@infra/error_handling/index.js';
import { activityCatalogService } from '@service/activity_catalog/index.js';
import { progressService } from '@service/progress_service/index.js';
import { notificationService } from '@service/notification_service/index.js';
import { MindSparkWordmark } from '@ui/profile_management/AuthSplitLayout.js';
import { LegalConsentModal } from '@ui/profile_management/LegalConsentModal.js';
import { useCalmMode, useToast } from '@ui/motion/index.js';
import { BoardViewOverlay } from './BoardViewOverlay.js';
import { ClassroomQuickDock } from './ClassroomQuickDock.js';
import { ConnectivityBanner } from './ConnectivityBanner.js';
import { EducatorDashboard } from './EducatorDashboard.js';
import { GlobalSearchBar } from './GlobalSearchBar.js';
import { NotificationBell } from './NotificationBell.js';
import './EducatorDashboard.css';

const AssignActivityModal = lazyWithRecovery(() =>
  import('./AssignActivityModal.js').then((m) => ({
    default: m.AssignActivityModal,
  })),
);
const EducatorSettingsPanel = lazyWithRecovery(() =>
  import('./EducatorSettingsPanel.js').then((m) => ({
    default: m.EducatorSettingsPanel,
  })),
);
const KeyboardShortcutsModal = lazyWithRecovery(() =>
  import('./KeyboardShortcutsModal.js').then((m) => ({
    default: m.KeyboardShortcutsModal,
  })),
);
const SchedulePanel = lazyWithRecovery(() =>
  import('./SchedulePanel.js').then((m) => ({
    default: m.SchedulePanel,
  })),
);

const WhiteboardView = lazyWithRecovery(() =>
  import('@ui/whiteboard/WhiteboardView.js').then((m) => ({
    default: m.WhiteboardView,
  })),
);

const ActivitiesCatalogPanel = lazyWithRecovery(() =>
  import('./ActivitiesCatalogPanel.js').then((m) => ({
    default: m.ActivitiesCatalogPanel,
  })),
);
const ProgressReportsPanel = lazyWithRecovery(() =>
  import('@ui/progress_reports/ProgressReportsPanel.js').then((m) => ({
    default: m.ProgressReportsPanel,
  })),
);
const LiveClassroomMonitor = lazyWithRecovery(() =>
  import('./LiveClassroomMonitor.js').then((m) => ({
    default: m.LiveClassroomMonitor,
  })),
);
const CurriculumAnalyticsView = lazyWithRecovery(() =>
  import('./CurriculumAnalyticsView.js').then((m) => ({
    default: m.CurriculumAnalyticsView,
  })),
);
const BehavioralTelemetryView = lazyWithRecovery(() =>
  import('./BehavioralTelemetryView.js').then((m) => ({
    default: m.BehavioralTelemetryView,
  })),
);
const EducatorOperationsPanel = lazyWithRecovery(() =>
  import('./EducatorOperationsPanel.js').then((m) => ({
    default: m.EducatorOperationsPanel,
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
  | 'dashboard'
  | 'whiteboard'
  | 'monitor'
  | 'analytics'
  | 'operations'
  | 'schedule'
  | 'students'
  | 'activities'
  | 'reports'
  | 'settings'
  | 'admin';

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
  progressionLevel?: ProgressionLevel;
  showTutorial?: boolean;
  assignmentId: string;
  assignmentStatus?: AssignmentStatus;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

const TAB_TITLES: Record<WorkspaceTab, string> = {
  dashboard: 'Dashboard',
  students: 'Learners',
  activities: 'Activities',
  schedule: 'Schedule',
  whiteboard: 'Whiteboard',
  reports: 'Reports',
  monitor: 'Live Monitor',
  analytics: 'Analytics',
  operations: 'Classroom Ops',
  settings: 'Settings',
  admin: 'Admin',
};

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mql = window.matchMedia(query);
    const update = (e?: MediaQueryListEvent) => setMatches(e ? e.matches : mql.matches);
    update();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener('change', update);
    }
    return undefined;
  }, [query]);

  return matches;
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
  const dashboardLoadRef = useRef<{
    userId: string;
    controller: AbortController;
    abortTimer: number | null;
  } | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [liveOpsOpen, setLiveOpsOpen] = useState<boolean>(
    () => activeTab === 'monitor' || activeTab === 'analytics' || activeTab === 'operations',
  );
  const { isCalmMode: classroomCalmMode, toggleCalmMode: handleToggleCalmMode } = useCalmMode();
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [shellBoardViewOpen, setShellBoardViewOpen] = useState<boolean>(false);
  const doneStorageKey = `ms_dashboard_done_${user.id}`;
  const [markedDoneIds, setMarkedDoneIds] = useState<Set<string>>(() => {
    try {
      const raw = globalThis.sessionStorage?.getItem(doneStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return new Set(parsed.filter((v): v is string => typeof v === 'string'));
        }
      }
    } catch {
      // Ignore storage errors
    }
    return new Set();
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const isCompactMobile = useMediaQuery('(max-width: 767px)');
  const isCompactTablet = useMediaQuery('(max-width: 1120px)');
  const { pushUndoToast } = useToast();

  useEffect(() => {
    try {
      const raw = globalThis.sessionStorage?.getItem(doneStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setMarkedDoneIds(new Set(parsed.filter((v): v is string => typeof v === 'string')));
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    setMarkedDoneIds(new Set());
  }, [doneStorageKey]);

  function updateMarkedDoneIds(updater: (prev: Set<string>) => Set<string>) {
    setMarkedDoneIds((prev) => {
      const next = updater(prev);
      try {
        globalThis.sessionStorage?.setItem(doneStorageKey, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function handleToggleMarkDone(item: DashboardAssignmentItem) {
    const isCurrentlyDone = markedDoneIds.has(item.id) || item.status === 'COMPLETED';
    if (isCurrentlyDone && !markedDoneIds.has(item.id)) {
      return;
    }
    const nextDone = !markedDoneIds.has(item.id);
    updateMarkedDoneIds((prev) => {
      const next = new Set(prev);
      if (nextDone) next.add(item.id);
      else next.delete(item.id);
      return next;
    });

    if (nextDone) {
      pushUndoToast({
        title: `Marked "${item.activityTitle}" done for ${item.studentName}`,
        tone: 'success',
        onCommit: () => {},
        onUndo: () => {
          // Runs in EducatorShell so Undo stays connected to live & persisted state across tab changes
          updateMarkedDoneIds((prev) => {
            const next = new Set(prev);
            next.delete(item.id);
            return next;
          });
        },
      });
    }
  }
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
  const launchReqIdRef = useRef<number>(0);

  function handleUnreadCountChange(count: number) {
    unreadCountGenRef.current += 1;
    setUnreadCount(count);
  }

  async function refreshUnreadCount(signal?: AbortSignal) {
    const gen = ++unreadCountGenRef.current;
    try {
      const count = await notificationService.getUnreadCount(signal);
      if (gen === unreadCountGenRef.current) {
        setUnreadCount(count);
      }
    } catch {
      // Non-blocking: ignore notification count fetch failure when offline or unmocked.
    }
  }

  async function loadDashboard(options?: { silent?: boolean; signal?: AbortSignal }) {
    if (!options?.silent) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [summaryResult, unreadResult] = await Promise.allSettled([
        progressService.getDashboardSummary(options?.signal),
        refreshUnreadCount(options?.signal),
      ]);
      if (options?.signal?.aborted) return;
      if (summaryResult.status === 'rejected') throw summaryResult.reason;
      setDashboardData(summaryResult.value);
      if (unreadResult.status === 'rejected' && !options?.silent) {
        // Dashboard remains useful if the independent notification request fails.
      }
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

  // Global keyboard shortcuts (?, Alt+W Whiteboard, Alt+B Board View, Alt+C Calm Mode)
  useEffect(() => {
    function handleGlobalShortcuts(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      if (isEditable) return;

      // Do not trigger workspace shortcuts while another modal dialog is active
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        return;
      }

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'w') {
          e.preventDefault();
          handleNavClick('whiteboard');
        } else if (lower === 'b') {
          e.preventDefault();
          setShellBoardViewOpen((prev) => !prev);
        } else if (lower === 'c') {
          e.preventDefault();
          handleToggleCalmMode();
        }
      }
    }
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, []);

  useEffect(() => {
    launchReqIdRef.current += 1;
    return () => {
      launchReqIdRef.current += 1;
    };
  }, [activeTab, user.id]);

  function handleStartAssignment(item: DashboardAssignmentItem) {
    if (!dashboardData || !onLaunchLearningSession) return;
    const student = dashboardData.students.find((s) => s.id === item.studentId);
    const activity = dashboardData.activities.find((a) => a.id === item.activityId);
    if (!student || !activity) return;

    const launchReqId = ++launchReqIdRef.current;
    setError(null);

    const launchWithActivity = (hydrated: Activity) => {
      onLaunchLearningSession({
        student,
        activity: hydrated,
        difficulty: item.difficulty,
        progressionLevel: item.progressionLevel,
        showTutorial: item.showTutorial,
        assignmentId: item.id,
        assignmentStatus: item.status,
      });
    };

    if (!isActivitySummaryOnly(activity)) {
      launchWithActivity(activity);
      return;
    }

    void activityCatalogService
      .getActivityById(activity.id)
      .then((fullActivity) => {
        if (launchReqIdRef.current !== launchReqId) return;
        setDashboardData((prev) =>
          prev
            ? {
                ...prev,
                activities: prev.activities.map((a) =>
                  a.id === fullActivity.id ? fullActivity : a,
                ),
              }
            : prev,
        );
        launchWithActivity(fullActivity);
      })
      .catch((err) => {
        if (launchReqIdRef.current !== launchReqId) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load activity questions. Check your connection and try again.',
        );
      });
  }

  useEffect(() => {
    let entry = dashboardLoadRef.current;
    if (!entry || entry.userId !== user.id || entry.controller.signal.aborted) {
      if (entry && entry.userId !== user.id) entry.controller.abort();
      entry = { userId: user.id, controller: new AbortController(), abortTimer: null };
      dashboardLoadRef.current = entry;
      void loadDashboard({ signal: entry.controller.signal });
    }
    if (entry.abortTimer !== null) {
      window.clearTimeout(entry.abortTimer);
      entry.abortTimer = null;
    }
    const currentEntry = entry;
    return () => {
      // React StrictMode replays effects synchronously in development. Defer the
      // abort one task so the replayed setup can reuse this same request.
      currentEntry.abortTimer = window.setTimeout(() => {
        if (dashboardLoadRef.current === currentEntry) {
          currentEntry.controller.abort();
          dashboardLoadRef.current = null;
        }
      }, 0);
    };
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

  const isLiveOpsActive =
    activeTab === 'monitor' || activeTab === 'analytics' || activeTab === 'operations';

  useEffect(() => {
    if (isLiveOpsActive) {
      setLiveOpsOpen(true);
    }
  }, [isLiveOpsActive]);

  return (
    <div
      className={`ms-shell ${sidebarCollapsed ? 'ms-shell--collapsed' : ''} ${
        classroomCalmMode ? 'ms-shell--calm' : ''
      }`}
      data-classroom-calm={classroomCalmMode ? 'true' : 'false'}
    >
      <a href="#ms-main-content" className="ms-skip-link">
        Skip to main content
      </a>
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
              <ChevronLeft
                size={16}
                strokeWidth={2}
                aria-hidden="true"
                className={`ms-brand-toggle-chevron ${
                  sidebarCollapsed ? 'ms-brand-toggle-chevron--collapsed' : ''
                }`}
              />
            </button>
            <button
              type="button"
              className="ms-sidebar-mobile-close"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
            >
              <X size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Educator workspace">
            {!sidebarCollapsed && (
              <div className="ms-nav-section-label" aria-hidden="true">
                Workspace
              </div>
            )}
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

              {!sidebarCollapsed && (
                <li className="ms-nav-section-divider" role="presentation" aria-hidden="true">
                  <span className="ms-nav-section-label">Tools &amp; Insights</span>
                </li>
              )}

              <li>
                <button
                  type="button"
                  title="Whiteboard"
                  aria-label="Whiteboard"
                  className={`ms-nav-btn ${activeTab === 'whiteboard' ? 'ms-nav-btn--active' : ''}`}
                  aria-current={activeTab === 'whiteboard' ? 'page' : undefined}
                  onClick={() => handleNavClick('whiteboard')}
                >
                  <PenTool className="ms-nav-icon" size={20} strokeWidth={2} aria-hidden="true" />
                  {!sidebarCollapsed && <span>Whiteboard</span>}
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

              <li className="ms-nav-group">
                <button
                  type="button"
                  title="Live & Ops"
                  aria-label="Live & Ops"
                  aria-expanded={liveOpsOpen}
                  className={`ms-nav-btn ${isLiveOpsActive ? 'ms-nav-btn--active' : ''}`}
                  onClick={() => {
                    if (sidebarCollapsed) {
                      handleNavClick('monitor');
                    } else {
                      setLiveOpsOpen((prev) => !prev);
                    }
                  }}
                >
                  <Radio className="ms-nav-icon" size={20} strokeWidth={2} aria-hidden="true" />
                  {!sidebarCollapsed && (
                    <>
                      <span style={{ flex: 1 }}>Live &amp; Ops</span>
                      <ChevronDown
                        size={16}
                        strokeWidth={2}
                        aria-hidden="true"
                        className={`ms-nav-chevron ${liveOpsOpen ? 'ms-nav-chevron--open' : ''}`}
                      />
                    </>
                  )}
                </button>
                {!sidebarCollapsed && liveOpsOpen && (
                  <ul className="ms-nav-sublist" aria-label="Live and classroom operations">
                    <li>
                      <button
                        type="button"
                        className={`ms-nav-subbtn ${activeTab === 'monitor' ? 'ms-nav-subbtn--active' : ''}`}
                        aria-current={activeTab === 'monitor' ? 'page' : undefined}
                        onClick={() => handleNavClick('monitor')}
                      >
                        <ActivityIcon size={16} strokeWidth={2} aria-hidden="true" />
                        <span>Live Monitor</span>
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        className={`ms-nav-subbtn ${activeTab === 'analytics' ? 'ms-nav-subbtn--active' : ''}`}
                        aria-current={activeTab === 'analytics' ? 'page' : undefined}
                        onClick={() => handleNavClick('analytics')}
                      >
                        <BarChart3 size={16} strokeWidth={2} aria-hidden="true" />
                        <span>Analytics</span>
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        className={`ms-nav-subbtn ${activeTab === 'operations' ? 'ms-nav-subbtn--active' : ''}`}
                        aria-current={activeTab === 'operations' ? 'page' : undefined}
                        onClick={() => handleNavClick('operations')}
                      >
                        <FolderCog size={16} strokeWidth={2} aria-hidden="true" />
                        <span>Classroom Ops</span>
                      </button>
                    </li>
                  </ul>
                )}
              </li>

              {user.role === 'ADMIN' && (
                <>
                  {!sidebarCollapsed && (
                    <li className="ms-nav-section-divider" role="presentation" aria-hidden="true">
                      <span className="ms-nav-section-label">Administration</span>
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      title="Admin & Permissions"
                      aria-label="Admin & Permissions"
                      className={`ms-nav-btn ${activeTab === 'admin' ? 'ms-nav-btn--active' : ''}`}
                      aria-current={activeTab === 'admin' ? 'page' : undefined}
                      onClick={() => handleNavClick('admin')}
                    >
                      <Shield
                        className="ms-nav-icon"
                        size={20}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      {!sidebarCollapsed && <span>Admin &amp; Permissions</span>}
                    </button>
                  </li>
                </>
              )}
            </ul>
          </nav>
        </div>

        <div className="ms-sidebar-bottom">
          <div className="ms-sidebar-account" ref={profileMenuRef}>
            {profileMenuOpen && (
              <div className="ms-sidebar-account-popover" role="menu">
                <div className="ms-sidebar-account-popover-head">
                  <div className="ms-sidebar-popover-name">{user.fullName}</div>
                  <div className="ms-sidebar-popover-email">{user.email}</div>
                </div>
                <div className="ms-sidebar-account-popover-actions">
                  <button
                    type="button"
                    role="menuitem"
                    className="ms-sidebar-popover-item"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleNavClick('settings');
                    }}
                  >
                    <UserIcon size={17} strokeWidth={1.9} aria-hidden="true" />
                    <span>Profile &amp; Settings</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ms-sidebar-popover-item ms-sidebar-popover-item--danger"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut size={17} strokeWidth={1.9} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            )}

            <div
              className={`ms-sidebar-account-pill ${
                activeTab === 'settings' ? 'ms-sidebar-account-pill--active' : ''
              }`}
            >
              <button
                type="button"
                className="ms-sidebar-profile-btn"
                aria-label={`Account menu for ${user.fullName}`}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-current={activeTab === 'settings' ? 'page' : undefined}
                title={`${user.fullName} · ${user.role === 'ADMIN' ? 'Administrator' : 'Educator'}`}
                onClick={() => setProfileMenuOpen((prev) => !prev)}
              >
                <span className="ms-sidebar-avatar-wrap" aria-hidden="true">
                  <span className="ms-avatar-circle" style={{ overflow: 'hidden' }}>
                    {user.avatarUrl ? (
                      <img src={user.avatarUrl} alt="" className="ms-avatar-img" />
                    ) : (
                      getInitials(user.fullName)
                    )}
                  </span>
                </span>
                {!sidebarCollapsed && (
                  <span className="ms-sidebar-profile-meta">
                    <span className="ms-sidebar-profile-name">{user.fullName}</span>
                    <span className="ms-sidebar-profile-sub">
                      {user.role === 'ADMIN' ? 'Administrator' : 'Educator'}
                    </span>
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main id="ms-main-content" tabIndex={-1} className="ms-workspace">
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
            {isCompactTablet && !isCompactMobile && (
              <span className="ms-topbar-context-title">{TAB_TITLES[activeTab]}</span>
            )}
            {activeTab === 'settings' ? (
              <GlobalSearchBar
                placeholder="Search settings…"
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

        <ConnectivityBanner />

        {permissionNotice && (
          <div role="alert" className="ms-alert-error">
            {permissionNotice}
          </div>
        )}

        {error && activeTab !== 'dashboard' && activeTab !== 'activities' && (
          <div
            role="alert"
            className="ms-alert-error"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: '36px', padding: '4px 12px', fontSize: '0.84rem' }}
              onClick={() => setError(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <EducatorDashboard
            user={user}
            data={dashboardData}
            isLoading={isLoading}
            error={error}
            classroomCalmMode={classroomCalmMode}
            markedDoneIds={markedDoneIds}
            onToggleMarkDone={handleToggleMarkDone}
            onToggleCalmMode={handleToggleCalmMode}
            onOpenWhiteboard={() => handleNavClick('whiteboard')}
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

        {activeTab === 'whiteboard' && (
          <SectionErrorBoundary sectionName="Classroom Whiteboard" resetKey={activeTab}>
            <Suspense fallback={<SectionLoadingFallback label="classroom whiteboard" />}>
              <WhiteboardView ownerAccountId={user.id} draftScopeKey="educator" />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {activeTab === 'monitor' && (
          <SectionErrorBoundary sectionName="Live Classroom Monitor" resetKey={activeTab}>
            <Suspense fallback={<SectionLoadingFallback label="live classroom monitor" />}>
              <LiveClassroomMonitor />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {activeTab === 'analytics' && (
          <SectionErrorBoundary sectionName="Analytics and Telemetry" resetKey={activeTab}>
            <Suspense fallback={<SectionLoadingFallback label="curriculum analytics" />}>
              <div className="ms-mgmt-stack">
                <CurriculumAnalyticsView />
                <BehavioralTelemetryView />
              </div>
            </Suspense>
          </SectionErrorBoundary>
        )}

        {activeTab === 'operations' && (
          <SectionErrorBoundary sectionName="Classroom Operations" resetKey={activeTab}>
            <Suspense fallback={<SectionLoadingFallback label="classroom operations" />}>
              <EducatorOperationsPanel />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {activeTab === 'schedule' && (
          <SectionErrorBoundary sectionName="Schedule" resetKey={activeTab}>
            <Suspense fallback={<SectionLoadingFallback label="schedule" />}>
              <SchedulePanel
                assignments={dashboardData?.assignments ?? []}
                students={dashboardData?.students ?? []}
                onAssignActivity={() => setAssignModal({ open: true })}
                onStartAssignment={onLaunchLearningSession ? handleStartAssignment : undefined}
                onOpenLearner={onOpenLearner}
              />
            </Suspense>
          </SectionErrorBoundary>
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
            <Suspense fallback={<SectionLoadingFallback label="settings" />}>
              <EducatorSettingsPanel
                user={user}
                onUserUpdated={(updatedUser) => onUserUpdated?.(updatedUser)}
                onGoToLearners={() => handleNavClick('students')}
                searchQuery={settingsSearch}
              />
            </Suspense>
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
        <Suspense fallback={null}>
          <AssignActivityModal
            students={dashboardData?.students ?? []}
            activities={dashboardData?.activities ?? []}
            initialStudentId={assignModal.studentId}
            initialActivityId={assignModal.activityId}
            onClose={() => setAssignModal({ open: false })}
            onAssigned={() => loadDashboard()}
            onGoToLearners={() => handleNavClick('students')}
          />
        </Suspense>
      )}

      {footerLegalDoc && (
        <LegalConsentModal doc={footerLegalDoc} onClose={() => setFooterLegalDoc(null)} />
      )}

      {shortcutsOpen && (
        <Suspense fallback={null}>
          <KeyboardShortcutsModal onClose={() => setShortcutsOpen(false)} />
        </Suspense>
      )}

      {shellBoardViewOpen && dashboardData && (
        <BoardViewOverlay
          selectedLearner={null}
          queue={dashboardData.assignments
            .filter((a) => a.status !== 'COMPLETED' && !markedDoneIds.has(a.id))
            .sort((a, b) => a.queueOrder - b.queueOrder)}
          studentsById={new Map(dashboardData.students.map((s) => [s.id, s]))}
          classroomCalmMode={classroomCalmMode}
          onStartSession={onLaunchLearningSession ? handleStartAssignment : undefined}
          onOpenWhiteboard={() => handleNavClick('whiteboard')}
          onClose={() => setShellBoardViewOpen(false)}
        />
      )}

      {/* Workspace-wide Apple Liquid Glass Quick Actions Dock (portaled to body for iPadOS fixed stability) */}
      <ClassroomQuickDock
        visible={activeTab !== 'whiteboard' && !mobileMenuOpen}
        classroomCalmMode={classroomCalmMode}
        canBoardView={Boolean(dashboardData)}
        onAssign={() => setAssignModal({ open: true })}
        onWhiteboard={() => handleNavClick('whiteboard')}
        onToggleCalm={handleToggleCalmMode}
        onBoardView={() => setShellBoardViewOpen(true)}
      />

      {/* Native iOS 27 Floating Liquid Glass Bottom Tab Bar on mobile viewports (<=767px) */}
      {isCompactMobile && (
        <nav
          className={`ms-ios-tabbar pr-no-print ${mobileMenuOpen ? 'ms-ios-tabbar--hidden' : ''}`}
          aria-label="Mobile quick navigation"
          aria-hidden={mobileMenuOpen || undefined}
          data-testid="ios-mobile-tabbar"
        >
          {user.role === 'ADMIN' ? (
            <button
              type="button"
              className={`ms-ios-tabbar-btn ${activeTab === 'admin' ? 'ms-ios-tabbar-btn--active' : ''}`}
              aria-current={activeTab === 'admin' ? 'page' : undefined}
              onClick={() => handleNavClick('admin')}
            >
              <Shield size={20} strokeWidth={2} aria-hidden="true" />
              <span>Admin</span>
            </button>
          ) : (
            <button
              type="button"
              className={`ms-ios-tabbar-btn ${activeTab === 'dashboard' ? 'ms-ios-tabbar-btn--active' : ''}`}
              aria-current={activeTab === 'dashboard' ? 'page' : undefined}
              onClick={() => handleNavClick('dashboard')}
            >
              <LayoutGrid size={20} strokeWidth={2} aria-hidden="true" />
              <span>Home</span>
            </button>
          )}
          <button
            type="button"
            className={`ms-ios-tabbar-btn ${activeTab === 'students' ? 'ms-ios-tabbar-btn--active' : ''}`}
            aria-current={activeTab === 'students' ? 'page' : undefined}
            onClick={() => handleNavClick('students')}
          >
            <Users size={20} strokeWidth={2} aria-hidden="true" />
            <span>Learners</span>
          </button>
          <button
            type="button"
            className={`ms-ios-tabbar-btn ${activeTab === 'activities' ? 'ms-ios-tabbar-btn--active' : ''}`}
            aria-current={activeTab === 'activities' ? 'page' : undefined}
            onClick={() => handleNavClick('activities')}
          >
            <BookOpen size={20} strokeWidth={2} aria-hidden="true" />
            <span>Activities</span>
          </button>
          <button
            type="button"
            className={`ms-ios-tabbar-btn ${activeTab === 'reports' ? 'ms-ios-tabbar-btn--active' : ''}`}
            aria-current={activeTab === 'reports' ? 'page' : undefined}
            onClick={() => handleNavClick('reports')}
          >
            <FileText size={20} strokeWidth={2} aria-hidden="true" />
            <span>Reports</span>
          </button>
          <button
            type="button"
            className={`ms-ios-tabbar-btn ${mobileMenuOpen ? 'ms-ios-tabbar-btn--active' : ''}`}
            aria-expanded={mobileMenuOpen}
            aria-controls="ms-educator-sidebar"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            <Menu size={20} strokeWidth={2} aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      )}
    </div>
  );
}
