import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { User } from '@shared/models/user.model.js';
import { AUTH_EXPIRED_EVENT } from '@infra/authentication/index.js';
import { SectionErrorBoundary } from '@infra/error_handling/index.js';
import { profileService } from '@service/profile_service/index.js';
import { learningEngineService } from '@service/learning_engine/index.js';
import { feedbackService, type InstantCelebrationData } from '@service/feedback_service/index.js';
import {
  AdminManagementPanel,
  CreateEducatorScreen,
  ForgotPasswordScreen,
  LegalPageScreen,
  LoginScreen,
  RegisterEducatorScreen,
  ResetPasswordScreen,
  type PublicAuthRoute,
} from '@ui/profile_management/index.js';
import {
  EducatorShell,
  type LaunchLearningSessionPayload,
  type WorkspaceTab,
} from '@ui/educator_dashboard/index.js';
import type { LearningCompletionPayload } from '@ui/learning_player/index.js';

const StudentManagementPanel = lazy(() =>
  import('@ui/profile_management/StudentManagementPanel.js').then((m) => ({
    default: m.StudentManagementPanel,
  })),
);
const LearningPlayer = lazy(() =>
  import('@ui/learning_player/LearningPlayer.js').then((m) => ({
    default: m.LearningPlayer,
  })),
);
const RewardCelebrationModal = lazy(() =>
  import('@ui/rewards_feedback/RewardCelebrationModal.js').then((m) => ({
    default: m.RewardCelebrationModal,
  })),
);
const StickerBookModal = lazy(() =>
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
} {
  if (typeof window === 'undefined') return { route: 'login', resetToken: '', oauthCode: '' };
  const hash = window.location.hash;
  if (hash === '#/register') return { route: 'register', resetToken: '', oauthCode: '' };
  if (hash === '#/forgot-password') {
    return { route: 'forgot-password', resetToken: '', oauthCode: '' };
  }
  if (hash === '#/terms') return { route: 'terms', resetToken: '', oauthCode: '' };
  if (hash === '#/privacy') return { route: 'privacy', resetToken: '', oauthCode: '' };
  if (hash.startsWith('#/reset-password')) {
    const query = hash.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    return { route: 'reset-password', resetToken: params.get('token') ?? '', oauthCode: '' };
  }
  if (hash.startsWith('#/oauth-callback')) {
    const query = hash.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    return { route: 'oauth-callback', resetToken: '', oauthCode: params.get('code') ?? '' };
  }
  return { route: 'login', resetToken: '', oauthCode: '' };
}

export function App() {
  const [user, setUser] = useState<User | null>(() => profileService.getCurrentUser());
  const initialPublic = getInitialPublicRoute();
  const [publicRoute, setPublicRoute] = useState<
    PublicAuthRoute | 'reset-password' | 'oauth-callback'
  >(initialPublic.route);
  const [resetToken, setResetToken] = useState<string>(initialPublic.resetToken);
  const [oauthCode, setOAuthCode] = useState<string>(initialPublic.oauthCode);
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
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [user]);

  useEffect(() => {
    function handleAuthExpired() {
      sessionGenerationRef.current += 1;
      setUser(null);
      setActiveLearningSession(null);
      setCelebrationData(null);
      setStickerBookOpen(false);
      setPermissionNotice('Your session expired. Please sign in again.');
      setPublicRoute('login');
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
  }, []);

  useEffect(() => {
    if (!user) return;
    const syncOfflineData = async () => {
      await learningEngineService.flushOfflineAttempts();
      await feedbackService.flushOfflineRewards();
    };
    void syncOfflineData();
    window.addEventListener('online', syncOfflineData);
    return () => window.removeEventListener('online', syncOfflineData);
  }, [user]);

  function navigatePublic(route: PublicAuthRoute) {
    setPermissionNotice(null);
    setPublicRoute(route);
    window.location.hash = route === 'login' ? '' : `#/${route}`;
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
    sessionGenerationRef.current += 1;
    setUser(null);
    setSelectedLearnerId(undefined);
    setActiveLearningSession(null);
    setCelebrationData(null);
    setStickerBookOpen(false);
    setPermissionNotice(null);
    setPublicRoute('login');
    try {
      window.sessionStorage.removeItem('ms_chunk_reload_attempted');
    } catch {
      // Ignore storage restriction
    }
    if (window.location.hash === '#/admin/create-educator') {
      window.location.hash = '';
    }
  }

  function handleAuthSuccess(loggedIn: User) {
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

  if (!user) {
    if (publicRoute === 'register') {
      return (
        <RegisterEducatorScreen
          onBackToSignIn={() => navigatePublic('login')}
          onLoginSuccess={handleAuthSuccess}
        />
      );
    }
    if (publicRoute === 'forgot-password') {
      return <ForgotPasswordScreen onBackToSignIn={() => navigatePublic('login')} />;
    }
    if (publicRoute === 'reset-password') {
      return (
        <ResetPasswordScreen token={resetToken} onBackToSignIn={() => navigatePublic('login')} />
      );
    }
    if (publicRoute === 'terms' || publicRoute === 'privacy') {
      return <LegalPageScreen page={publicRoute} onBackToSignIn={() => navigatePublic('login')} />;
    }
    return (
      <LoginScreen
        permissionNotice={permissionNotice}
        initialOAuthCode={publicRoute === 'oauth-callback' ? oauthCode : undefined}
        onOAuthCodeConsumed={() => {
          setOAuthCode('');
          setPublicRoute('login');
          if (window.location.hash.startsWith('#/oauth-callback')) {
            window.location.hash = '';
          }
        }}
        onNavigate={navigatePublic}
        onLoginSuccess={handleAuthSuccess}
      />
    );
  }

  if (user.role === 'ADMIN' && activeTab === 'create-educator') {
    return (
      <SectionErrorBoundary
        sectionName="Create Educator"
        resetKey={activeTab}
        onReset={closeCreateEducator}
      >
        <CreateEducatorScreen onDone={closeCreateEducator} />
      </SectionErrorBoundary>
    );
  }

  if (activeLearningSession) {
    const sessionSnapshot = activeLearningSession;
    const launchGeneration = sessionGenerationRef.current;

    return (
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
            assignmentId={sessionSnapshot.assignmentId}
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
              sessionGenerationRef.current += 1;
              setCelebrationData(null);
              setStickerBookOpen(false);
              setActiveLearningSession(null);
            }}
          />
          {celebrationData && (
            <RewardCelebrationModal
              student={sessionSnapshot.student}
              celebration={celebrationData}
              onOpenStickerBook={() => setStickerBookOpen(true)}
              onClose={() => {
                if (sessionGenerationRef.current === launchGeneration) {
                  sessionGenerationRef.current += 1;
                  setCelebrationData(null);
                  setActiveLearningSession(null);
                }
              }}
            />
          )}
          {stickerBookOpen && (
            <StickerBookModal
              student={sessionSnapshot.student}
              initialSummary={celebrationData?.summary}
              onClose={() => setStickerBookOpen(false)}
            />
          )}
        </Suspense>
      </SectionErrorBoundary>
    );
  }

  const shellTab: WorkspaceTab = activeTab === 'create-educator' ? 'admin' : activeTab;

  return (
    <EducatorShell
      user={user}
      activeTab={shellTab}
      permissionNotice={permissionNotice}
      onSelectTab={(tab) => {
        setPermissionNotice(null);
        setActiveTab(tab);
      }}
      onOpenLearner={(studentId) => {
        setPermissionNotice(null);
        setSelectedLearnerId(studentId);
        setActiveTab('students');
      }}
      onLogout={handleLogout}
      onUserUpdated={(updatedUser) => setUser(updatedUser)}
      onLaunchLearningSession={(session) => {
        sessionGenerationRef.current += 1;
        setCelebrationData(null);
        setStickerBookOpen(false);
        setActiveLearningSession(session);
      }}
      renderLearnersView={() => (
        <SectionErrorBoundary sectionName="Learners" resetKey={selectedLearnerId ?? 'all'}>
          <Suspense fallback={<LazyViewFallback label="learners" />}>
            <StudentManagementPanel initialStudentId={selectedLearnerId} />
          </Suspense>
        </SectionErrorBoundary>
      )}
      renderAdminView={() => (
        <SectionErrorBoundary sectionName="Admin & Permissions" resetKey={activeTab}>
          <AdminManagementPanel onOpenCreateEducator={openCreateEducator} />
        </SectionErrorBoundary>
      )}
    />
  );
}
