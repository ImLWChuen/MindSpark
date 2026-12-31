import { Suspense, useEffect, useRef, useState } from 'react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import { AUTH_EXPIRED_EVENT, LEARNER_AUTH_EXPIRED_EVENT } from '@infra/authentication/index.js';
import { lazyWithRecovery, SectionErrorBoundary } from '@infra/error_handling/index.js';
import { learnerAuthService } from '@service/learner_auth/index.js';
import { profileService } from '@service/profile_service/index.js';
import { learningEngineService } from '@service/learning_engine/index.js';
import { feedbackService, type InstantCelebrationData } from '@service/feedback_service/index.js';
import { offlineSyncManager } from '@service/sync_manager/index.js';
import { LoginScreen, type PublicAuthRoute } from '@ui/profile_management/LoginScreen.js';
import {
  EducatorShell,
  type LaunchLearningSessionPayload,
  type WorkspaceTab,
} from '@ui/educator_dashboard/index.js';
import type { LearningCompletionPayload } from '@ui/learning_player/index.js';
import {
  CalmModeProvider,
  startMindSparkViewTransition,
  ToastProvider,
  useCalmMode,
} from '@ui/motion/index.js';

const AdminManagementPanel = lazyWithRecovery(() =>
  import('@ui/profile_management/AdminManagementPanel.js').then((m) => ({
    default: m.AdminManagementPanel,
  })),
);
const CreateEducatorScreen = lazyWithRecovery(() =>
  import('@ui/profile_management/CreateEducatorScreen.js').then((m) => ({
    default: m.CreateEducatorScreen,
  })),
);
const RegisterEducatorScreen = lazyWithRecovery(() =>
  import('@ui/profile_management/RegisterEducatorScreen.js').then((m) => ({
    default: m.RegisterEducatorScreen,
  })),
);
const ForgotPasswordScreen = lazyWithRecovery(() =>
  import('@ui/profile_management/ForgotPasswordScreen.js').then((m) => ({
    default: m.ForgotPasswordScreen,
  })),
);
const ResetPasswordScreen = lazyWithRecovery(() =>
  import('@ui/profile_management/ResetPasswordScreen.js').then((m) => ({
    default: m.ResetPasswordScreen,
  })),
);
const createLegalPageScreen = () =>
  lazyWithRecovery(() =>
    import('@ui/profile_management/LegalPageScreen.js').then((m) => ({
      default: m.LegalPageScreen,
    })),
  );

const LearnerHomeShell = lazyWithRecovery(() =>
  import('@ui/learner_home/LearnerHomeShell.js').then((m) => ({
    default: m.LearnerHomeShell,
  })),
);
const LearnerLoginScreen = lazyWithRecovery(() =>
  import('@ui/learner_home/LearnerLoginScreen.js').then((m) => ({
    default: m.LearnerLoginScreen,
  })),
);
const StudentManagementPanel = lazyWithRecovery(() =>
  import('@ui/profile_management/StudentManagementPanel.js').then((m) => ({
    default: m.StudentManagementPanel,
  })),
);
const LearningPlayer = lazyWithRecovery(() =>
  import('@ui/learning_player/LearningPlayer.js').then((m) => ({
    default: m.LearningPlayer,
  })),
);
const RewardCelebrationModal = lazyWithRecovery(() =>
  import('@ui/rewards_feedback/RewardCelebrationModal.js').then((m) => ({
    default: m.RewardCelebrationModal,
  })),
);
const StickerBookModal = lazyWithRecovery(() =>
  import('@ui/rewards_feedback/StickerBookModal.js').then((m) => ({
    default: m.StickerBookModal,
  })),
);

function LazyViewFallback({ label }: { label: string }) {
  return (
    <div
      className="ms-card"
      role="status"
      aria-busy="true"
      style={{ padding: '24px', textAlign: 'center', color: 'var(--ink-muted, #475569)' }}
    >
      Loading {label}…
    </div>
  );
}

function isCreateEducatorRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hash === '#/admin/create-educator' ||
    window.location.pathname === '/admin/create-educator'
  );
}

function getInitialPublicRoute(): {
  route: PublicAuthRoute | 'reset-password' | 'oauth-callback';
  resetToken: string;
  oauthCode: string;
  learnerQrToken: string;
  staffQrToken: string;
} {
  if (typeof window === 'undefined') {
    return {
      route: 'login',
      resetToken: '',
      oauthCode: '',
      learnerQrToken: '',
      staffQrToken: '',
    };
  }
  const hash = window.location.hash;
  if (hash === '#/register') {
    return {
      route: 'register',
      resetToken: '',
      oauthCode: '',
      learnerQrToken: '',
      staffQrToken: '',
    };
  }
  if (hash === '#/forgot-password') {
    return {
      route: 'forgot-password',
      resetToken: '',
      oauthCode: '',
      learnerQrToken: '',
      staffQrToken: '',
    };
  }
  if (hash === '#/terms') {
    return {
      route: 'terms',
      resetToken: '',
      oauthCode: '',
      learnerQrToken: '',
      staffQrToken: '',
    };
  }
  if (hash === '#/privacy') {
    return {
      route: 'privacy',
      resetToken: '',
      oauthCode: '',
      learnerQrToken: '',
      staffQrToken: '',
    };
  }
  if (hash.startsWith('#/learner-login')) {
    const query = hash.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    return {
      route: 'learner-login',
      resetToken: '',
      oauthCode: '',
      learnerQrToken: params.get('qr') ?? '',
      staffQrToken: '',
    };
  }
  if (hash.startsWith('#/staff-login') || hash.includes('staffQr=')) {
    const query = hash.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    return {
      route: 'login',
      resetToken: '',
      oauthCode: '',
      learnerQrToken: '',
      staffQrToken: params.get('staffQr') ?? params.get('qr') ?? '',
    };
  }
  if (hash.startsWith('#/reset-password')) {
    const query = hash.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    return {
      route: 'reset-password',
      resetToken: params.get('token') ?? '',
      oauthCode: '',
      learnerQrToken: '',
      staffQrToken: '',
    };
  }
  if (hash.startsWith('#/oauth-callback')) {
    const query = hash.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    return {
      route: 'oauth-callback',
      resetToken: '',
      oauthCode: params.get('code') ?? '',
      learnerQrToken: '',
      staffQrToken: '',
    };
  }
  return { route: 'login', resetToken: '', oauthCode: '', learnerQrToken: '', staffQrToken: '' };
}

function clearSharedDeviceSessionDrafts(preserveAccountId?: string): void {
  try {
    if (!preserveAccountId) {
      window.sessionStorage.removeItem('ms_chunk_reload_attempted');
    }
    window.sessionStorage.removeItem('ms_whiteboard_draft_v1');
    for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = window.sessionStorage.key(i);
      if (!key) continue;
      if (key.startsWith('ms_whiteboard_draft_v1:')) {
        if (!preserveAccountId || !key.startsWith(`ms_whiteboard_draft_v1:${preserveAccountId}:`)) {
          window.sessionStorage.removeItem(key);
        }
      } else if (key.startsWith('ms_dashboard_done_')) {
        if (!preserveAccountId || key !== `ms_dashboard_done_${preserveAccountId}`) {
          window.sessionStorage.removeItem(key);
        }
      }
    }
  } catch {
    // Ignore storage restriction
  }
}

function clearLearnerWhiteboardDraft(
  ownerAccountId: string,
  studentId: string,
  activityId: string,
): void {
  try {
    window.sessionStorage.removeItem(
      `ms_whiteboard_draft_v1:${ownerAccountId}:learner:${studentId}:${activityId}`,
    );
  } catch {
    // Ignore storage restriction
  }
}

function AppShell() {
  const { setActiveLearnerId } = useCalmMode();
  const [user, setUser] = useState<User | null>(() => profileService.getCurrentUser());
  const [learnerSession, setLearnerSession] = useState<Student | null>(() =>
    profileService.getCurrentUser() ? null : learnerAuthService.getCurrentLearner(),
  );
  const initialPublic = getInitialPublicRoute();
  const [publicRoute, setPublicRoute] = useState<
    PublicAuthRoute | 'reset-password' | 'oauth-callback'
  >(initialPublic.route);
  const [LegalPageComponent, setLegalPageComponent] = useState(() => createLegalPageScreen());
  const [resetToken, setResetToken] = useState<string>(initialPublic.resetToken);
  const [oauthCode, setOAuthCode] = useState<string>(initialPublic.oauthCode);
  const [learnerQrToken, setLearnerQrToken] = useState<string>(initialPublic.learnerQrToken);
  const [staffQrToken, setStaffQrToken] = useState<string>(initialPublic.staffQrToken);
  const [activeTab, setActiveTab] = useState<WorkspaceTab | 'create-educator'>(() => {
    const current = profileService.getCurrentUser();
    if (isCreateEducatorRoute() && current?.role === 'ADMIN') {
      return 'create-educator';
    }
    return current?.role === 'ADMIN' ? 'admin' : 'dashboard';
  });
  const [selectedLearnerId, setSelectedLearnerId] = useState<string | undefined>(undefined);
  const [activeLearningSession, setActiveLearningSession] =
    useState<LaunchLearningSessionPayload | null>(null);
  const sessionGenerationRef = useRef<number>(0);
  const [celebrationData, setCelebrationData] = useState<InstantCelebrationData | null>(null);
  const [stickerBookOpen, setStickerBookOpen] = useState<boolean>(false);

  const boundLearnerId = activeLearningSession?.student.id ?? learnerSession?.id ?? null;
  useEffect(() => {
    setActiveLearnerId(boundLearnerId);
  }, [boundLearnerId, setActiveLearnerId]);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(() => {
    const current = profileService.getCurrentUser();
    if (isCreateEducatorRoute() && (!current || current.role !== 'ADMIN')) {
      return 'Administrator sign-in is required to create educator accounts.';
    }
    return null;
  });

  useEffect(() => {
    function handleHashChange() {
      if (isCreateEducatorRoute()) {
        if (!user) {
          setPermissionNotice('Administrator sign-in is required to create educator accounts.');
          setPublicRoute('login');
        } else if (user.role !== 'ADMIN') {
          setPermissionNotice('Only centre administrators can create educator accounts.');
          setActiveTab('dashboard');
        } else {
          setPermissionNotice(null);
          setActiveTab('create-educator');
        }
        return;
      }

      const next = getInitialPublicRoute();
      setPublicRoute(next.route);
      setResetToken(next.resetToken);
      setOAuthCode(next.oauthCode);
      setLearnerQrToken(next.learnerQrToken);
      setStaffQrToken(next.staffQrToken);
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [user]);

  useEffect(() => {
    function handleAuthExpired() {
      sessionGenerationRef.current += 1;
      learnerAuthService.logout();
      clearSharedDeviceSessionDrafts();
      setUser(null);
      setLearnerSession(null);
      setActiveLearningSession(null);
      setCelebrationData(null);
      setStickerBookOpen(false);
      setPermissionNotice('Your session expired. Please sign in again.');
      setPublicRoute('login');
    }
    function handleLearnerAuthExpired() {
      sessionGenerationRef.current += 1;
      profileService.logout();
      clearSharedDeviceSessionDrafts();
      setUser(null);
      setLearnerSession(null);
      setActiveLearningSession(null);
      setCelebrationData(null);
      setStickerBookOpen(false);
      setPermissionNotice('Your practice session expired. Please sign in again.');
      setPublicRoute('login');
      window.location.hash = '';
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    window.addEventListener(LEARNER_AUTH_EXPIRED_EVENT, handleLearnerAuthExpired);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
      window.removeEventListener(LEARNER_AUTH_EXPIRED_EVENT, handleLearnerAuthExpired);
    };
  }, []);

  useEffect(() => {
    // Enforce account isolation on tab reload after cross-tab sign-out or account switch
    if (user) {
      clearSharedDeviceSessionDrafts(user.id);
      const syncOfflineData = async () => {
        await learningEngineService.flushOfflineAttempts();
        await feedbackService.flushOfflineRewards();
        await offlineSyncManager.flushPendingEvents(user.id);
      };
      void syncOfflineData();
      const unbindLifecycle = offlineSyncManager.bindBrowserLifecycle(() => user.id);
      const handleVisibilityOrPageHide = () => {
        if (document.visibilityState === 'visible') {
          void syncOfflineData();
        }
      };
      window.addEventListener('online', syncOfflineData);
      document.addEventListener('visibilitychange', handleVisibilityOrPageHide);
      return () => {
        unbindLifecycle();
        window.removeEventListener('online', syncOfflineData);
        document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      };
    }
    if (learnerSession) {
      clearSharedDeviceSessionDrafts(learnerSession.id);
      const syncLearnerOffline = async () => {
        await learningEngineService.flushOfflineAttempts(learnerSession.id);
        await feedbackService.flushOfflineRewards();
      };
      void syncLearnerOffline();
      const unbindLifecycle = offlineSyncManager.bindBrowserLifecycle(() => learnerSession.id);
      const handleLearnerVisibility = () => {
        if (document.visibilityState === 'visible') {
          void syncLearnerOffline();
        }
      };
      window.addEventListener('online', syncLearnerOffline);
      document.addEventListener('visibilitychange', handleLearnerVisibility);
      return () => {
        unbindLifecycle();
        window.removeEventListener('online', syncLearnerOffline);
        document.removeEventListener('visibilitychange', handleLearnerVisibility);
      };
    }
    clearSharedDeviceSessionDrafts();
    return undefined;
  }, [user, learnerSession]);

  function navigatePublic(route: PublicAuthRoute) {
    startMindSparkViewTransition(() => {
      setPermissionNotice(null);
      setPublicRoute(route);
      window.location.hash = route === 'login' ? '' : `#/${route}`;
    });
  }

  function openCreateEducator() {
    if (user?.role !== 'ADMIN') {
      setPermissionNotice('Only centre administrators can create educator accounts.');
      return;
    }
    setPermissionNotice(null);
    window.location.hash = '#/admin/create-educator';
    setActiveTab('create-educator');
  }

  function closeCreateEducator() {
    if (window.location.hash === '#/admin/create-educator') {
      window.location.hash = '';
    }
    setActiveTab('admin');
  }

  function handleLogout() {
    profileService.logout();
    learnerAuthService.logout();
    sessionGenerationRef.current += 1;
    setUser(null);
    setLearnerSession(null);
    setSelectedLearnerId(undefined);
    setActiveLearningSession(null);
    setCelebrationData(null);
    setStickerBookOpen(false);
    setPermissionNotice(null);
    setPublicRoute('login');
    clearSharedDeviceSessionDrafts();
    if (window.location.hash === '#/admin/create-educator') {
      window.location.hash = '';
    }
  }

  function handleLearnerLogout() {
    learnerAuthService.logout();
    sessionGenerationRef.current += 1;
    setLearnerSession(null);
    setActiveLearningSession(null);
    setCelebrationData(null);
    setStickerBookOpen(false);
    setPermissionNotice(null);
    setLearnerQrToken('');
    setPublicRoute('login');
    clearSharedDeviceSessionDrafts();
    window.location.hash = '';
  }

  function handleAuthSuccess(loggedIn: User) {
    learnerAuthService.logout();
    setLearnerSession(null);
    sessionGenerationRef.current += 1;
    clearSharedDeviceSessionDrafts(loggedIn.id);
    setUser(loggedIn);
    if (isCreateEducatorRoute() && loggedIn.role === 'ADMIN') {
      setPermissionNotice(null);
      setActiveTab('create-educator');
    } else if (isCreateEducatorRoute() && loggedIn.role !== 'ADMIN') {
      setPermissionNotice('Only centre administrators can create educator accounts.');
      setActiveTab('dashboard');
    } else {
      setPermissionNotice(null);
      setActiveTab(loggedIn.role === 'ADMIN' ? 'admin' : 'dashboard');
    }
  }

  function handleLearnerAuthSuccess(student: Student) {
    profileService.logout();
    setUser(null);
    sessionGenerationRef.current += 1;
    clearSharedDeviceSessionDrafts(student.id);
    setLearnerSession(student);
    setLearnerQrToken('');
    setPermissionNotice(null);
    if (window.location.hash.startsWith('#/learner-login')) {
      window.location.hash = '';
    }
  }

  let content: JSX.Element;
  const activeOwnerId = user?.id ?? learnerSession?.id ?? '';

  if (!user && !learnerSession) {
    if (publicRoute === 'learner-login') {
      content = (
        <Suspense fallback={<LazyViewFallback label="student sign-in" />}>
          <LearnerLoginScreen
            initialQrToken={learnerQrToken || undefined}
            permissionNotice={permissionNotice}
            onLoginSuccess={handleLearnerAuthSuccess}
            onStaffLoginSuccess={handleAuthSuccess}
            onBackToEducatorLogin={() => navigatePublic('login')}
          />
        </Suspense>
      );
    } else if (publicRoute === 'register') {
      content = (
        <Suspense fallback={<LazyViewFallback label="registration" />}>
          <RegisterEducatorScreen
            onBackToSignIn={() => navigatePublic('login')}
            onLoginSuccess={handleAuthSuccess}
          />
        </Suspense>
      );
    } else if (publicRoute === 'forgot-password') {
      content = (
        <Suspense fallback={<LazyViewFallback label="password recovery" />}>
          <ForgotPasswordScreen onBackToSignIn={() => navigatePublic('login')} />
        </Suspense>
      );
    } else if (publicRoute === 'reset-password') {
      content = (
        <Suspense fallback={<LazyViewFallback label="password reset" />}>
          <ResetPasswordScreen token={resetToken} onBackToSignIn={() => navigatePublic('login')} />
        </Suspense>
      );
    } else if (publicRoute === 'terms' || publicRoute === 'privacy') {
      content = (
        <SectionErrorBoundary
          sectionName="Legal notice"
          resetKey={publicRoute}
          onReset={() => {
            setLegalPageComponent(() => createLegalPageScreen());
            navigatePublic('login');
          }}
        >
          <Suspense fallback={<LazyViewFallback label="legal notice" />}>
            <LegalPageComponent page={publicRoute} onBackToSignIn={() => navigatePublic('login')} />
          </Suspense>
        </SectionErrorBoundary>
      );
    } else {
      content = (
        <LoginScreen
          permissionNotice={permissionNotice}
          initialOAuthCode={publicRoute === 'oauth-callback' ? oauthCode : undefined}
          initialStaffQrToken={staffQrToken || undefined}
          onOAuthCodeConsumed={() => {
            setOAuthCode('');
            setPublicRoute('login');
            if (window.location.hash.startsWith('#/oauth-callback')) {
              window.location.hash = '';
            }
          }}
          onStaffQrTokenConsumed={() => {
            setStaffQrToken('');
            if (
              window.location.hash.includes('staffQr=') ||
              window.location.hash.startsWith('#/staff-login')
            ) {
              window.location.hash = '';
            }
          }}
          onNavigate={navigatePublic}
          onLoginSuccess={handleAuthSuccess}
          onLearnerLoginSuccess={handleLearnerAuthSuccess}
        />
      );
    }
  } else if (user?.role === 'ADMIN' && activeTab === 'create-educator') {
    content = (
      <SectionErrorBoundary
        sectionName="Create Educator"
        resetKey={activeTab}
        onReset={closeCreateEducator}
      >
        <Suspense fallback={<LazyViewFallback label="educator creation" />}>
          <CreateEducatorScreen onDone={closeCreateEducator} />
        </Suspense>
      </SectionErrorBoundary>
    );
  } else if (activeLearningSession) {
    const sessionSnapshot = activeLearningSession;
    const launchGeneration = sessionGenerationRef.current;

    content = (
      <SectionErrorBoundary
        sectionName="Learning Session"
        resetKey={sessionSnapshot.assignmentId}
        onReset={() => {
          sessionGenerationRef.current += 1;
          setCelebrationData(null);
          setStickerBookOpen(false);
          setActiveLearningSession(null);
        }}
      >
        <Suspense fallback={<LazyViewFallback label="learning session" />}>
          <LearningPlayer
            student={sessionSnapshot.student}
            activity={sessionSnapshot.activity}
            difficulty={sessionSnapshot.difficulty}
            progressionLevel={sessionSnapshot.progressionLevel}
            showTutorial={sessionSnapshot.showTutorial ?? false}
            assignmentId={sessionSnapshot.assignmentId}
            ownerAccountId={activeOwnerId}
            initialAssignmentStatus={sessionSnapshot.assignmentStatus}
            onComplete={(payload: LearningCompletionPayload) => {
              // Always persist completion rewards even if the learner navigated back while saving
              window.dispatchEvent(
                new CustomEvent('ppdk:learning-attempt-completed', { detail: payload }),
              );
              const celebration = feedbackService.processCompletionOptimistically(
                sessionSnapshot.student.id,
                payload,
              );
              // Only present the celebration modal if this exact launch generation is still active
              if (sessionGenerationRef.current !== launchGeneration) {
                return;
              }
              if (celebration) {
                setCelebrationData(celebration);
              }
            }}
            onExit={() => {
              clearLearnerWhiteboardDraft(
                activeOwnerId,
                sessionSnapshot.student.id,
                sessionSnapshot.activity.id,
              );
              startMindSparkViewTransition(() => {
                sessionGenerationRef.current += 1;
                setCelebrationData(null);
                setStickerBookOpen(false);
                setActiveLearningSession(null);
              });
            }}
          />
          {celebrationData && (
            <RewardCelebrationModal
              student={sessionSnapshot.student}
              celebration={celebrationData}
              onOpenStickerBook={() => setStickerBookOpen(true)}
              onClose={() => {
                if (sessionGenerationRef.current === launchGeneration) {
                  startMindSparkViewTransition(() => {
                    sessionGenerationRef.current += 1;
                    setCelebrationData(null);
                    setActiveLearningSession(null);
                  });
                }
              }}
            />
          )}
          {stickerBookOpen && (
            <StickerBookModal
              student={sessionSnapshot.student}
              initialSummary={celebrationData?.summary}
              canEditPraise={Boolean(user)}
              onClose={() => setStickerBookOpen(false)}
            />
          )}
        </Suspense>
      </SectionErrorBoundary>
    );
  } else if (!user && learnerSession) {
    content = (
      <SectionErrorBoundary sectionName="Student Home" resetKey={learnerSession.id}>
        <Suspense fallback={<LazyViewFallback label="your activities" />}>
          <LearnerHomeShell
            student={learnerSession}
            onStudentUpdated={(updated) => setLearnerSession(updated)}
            onLaunchActivity={(payload) => {
              startMindSparkViewTransition(() => {
                sessionGenerationRef.current += 1;
                setCelebrationData(null);
                setStickerBookOpen(false);
                setActiveLearningSession({
                  student: payload.student,
                  activity: payload.activity,
                  difficulty: payload.difficulty,
                  progressionLevel: payload.progressionLevel,
                  showTutorial: payload.showTutorial,
                  assignmentId: payload.assignmentId,
                  assignmentStatus: payload.assignmentStatus,
                });
              });
            }}
            onLogout={handleLearnerLogout}
          />
        </Suspense>
      </SectionErrorBoundary>
    );
  } else if (user) {
    const shellTab: WorkspaceTab = activeTab === 'create-educator' ? 'admin' : activeTab;

    content = (
      <EducatorShell
        user={user}
        activeTab={shellTab}
        permissionNotice={permissionNotice}
        onSelectTab={(tab) => {
          startMindSparkViewTransition(() => {
            setPermissionNotice(null);
            setActiveTab(tab);
          });
        }}
        onOpenLearner={(studentId) => {
          startMindSparkViewTransition(() => {
            setPermissionNotice(null);
            setSelectedLearnerId(studentId);
            setActiveTab('students');
          });
        }}
        onLogout={handleLogout}
        onUserUpdated={(updatedUser) => setUser(updatedUser)}
        onLaunchLearningSession={(session) => {
          startMindSparkViewTransition(() => {
            sessionGenerationRef.current += 1;
            setCelebrationData(null);
            setStickerBookOpen(false);
            setActiveLearningSession(session);
          });
        }}
        renderLearnersView={() => (
          <SectionErrorBoundary sectionName="Learners" resetKey={selectedLearnerId ?? 'all'}>
            <Suspense fallback={<LazyViewFallback label="learners" />}>
              <StudentManagementPanel initialStudentId={selectedLearnerId} userRole={user.role} />
            </Suspense>
          </SectionErrorBoundary>
        )}
        renderAdminView={() => (
          <SectionErrorBoundary sectionName="Admin & Permissions" resetKey={activeTab}>
            <Suspense fallback={<LazyViewFallback label="administration" />}>
              <AdminManagementPanel onOpenCreateEducator={openCreateEducator} />
            </Suspense>
          </SectionErrorBoundary>
        )}
      />
    );
  } else {
    content = (
      <Suspense fallback={<LazyViewFallback label="student sign-in" />}>
        <LearnerLoginScreen
          onLoginSuccess={handleLearnerAuthSuccess}
          onBackToEducatorLogin={() => navigatePublic('login')}
        />
      </Suspense>
    );
  }

  return <ToastProvider>{content}</ToastProvider>;
}

export function App() {
  return (
    <CalmModeProvider>
      <AppShell />
    </CalmModeProvider>
  );
}
