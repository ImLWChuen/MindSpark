import { useEffect, useRef, useState } from 'react';
import type { User } from '@shared/models/user.model.js';
import { AUTH_EXPIRED_EVENT } from '@infra/authentication/index.js';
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
  StudentManagementPanel,
  type PublicAuthRoute,
} from '@ui/profile_management/index.js';
import {
  EducatorShell,
  type LaunchLearningSessionPayload,
  type WorkspaceTab,
} from '@ui/educator_dashboard/index.js';
import { LearningPlayer, type LearningCompletionPayload } from '@ui/learning_player/index.js';
import { RewardCelebrationModal, StickerBookModal } from '@ui/rewards_feedback/index.js';

function isCreateEducatorRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hash === '#/admin/create-educator' ||
    window.location.pathname === '/admin/create-educator'
  );
}

function getInitialPublicRoute(): {
  route: PublicAuthRoute | 'reset-password';
  resetToken: string;
} {
  if (typeof window === 'undefined') return { route: 'login', resetToken: '' };
  const hash = window.location.hash;
  if (hash === '#/register') return { route: 'register', resetToken: '' };
  if (hash === '#/forgot-password') return { route: 'forgot-password', resetToken: '' };
  if (hash === '#/terms') return { route: 'terms', resetToken: '' };
  if (hash === '#/privacy') return { route: 'privacy', resetToken: '' };
  if (hash.startsWith('#/reset-password')) {
    const query = hash.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    return { route: 'reset-password', resetToken: params.get('token') ?? '' };
  }
  return { route: 'login', resetToken: '' };
}

export function App() {
  const [user, setUser] = useState<User | null>(() => profileService.getCurrentUser());
  const initialPublic = getInitialPublicRoute();
  const [publicRoute, setPublicRoute] = useState<PublicAuthRoute | 'reset-password'>(
    initialPublic.route,
  );
  const [resetToken, setResetToken] = useState<string>(initialPublic.resetToken);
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
  const [celebrationData, setCelebrationData] = useState<InstantCelebrationData | null>(null);
  const [stickerBookOpen, setStickerBookOpen] = useState<boolean>(false);
  const sessionGenerationRef = useRef<number>(0);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const celebrationContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (playerContainerRef.current) {
      playerContainerRef.current.inert = Boolean(celebrationData || stickerBookOpen);
    }
    if (celebrationContainerRef.current) {
      celebrationContainerRef.current.inert = Boolean(stickerBookOpen);
    }
  }, [celebrationData, stickerBookOpen, activeLearningSession]);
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
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [user]);

  useEffect(() => {
    function handleAuthExpired() {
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
    setUser(null);
    setActiveLearningSession(null);
    setCelebrationData(null);
    setStickerBookOpen(false);
    setPermissionNotice(null);
    setPublicRoute('login');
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
        onNavigate={navigatePublic}
        onLoginSuccess={handleAuthSuccess}
      />
    );
  }

  if (user.role === 'ADMIN' && activeTab === 'create-educator') {
    return <CreateEducatorScreen onDone={closeCreateEducator} />;
  }

  if (activeLearningSession) {
    const currentGeneration = sessionGenerationRef.current;
    const sessionStudent = activeLearningSession.student;

    return (
      <>
        <div ref={playerContainerRef}>
          <LearningPlayer
            student={sessionStudent}
            activity={activeLearningSession.activity}
            difficulty={activeLearningSession.difficulty}
            assignmentId={activeLearningSession.assignmentId}
            onComplete={(payload: LearningCompletionPayload) => {
              // Integration hook for Module 4 (rewards_feedback)
              window.dispatchEvent(
                new CustomEvent('ppdk:learning-attempt-completed', { detail: payload }),
              );
              const celebration = feedbackService.processCompletionOptimistically(
                sessionStudent.id,
                payload,
              );
              // Only update modal state if this session is still the active generation.
              if (celebration && sessionGenerationRef.current === currentGeneration) {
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
        </div>
        {celebrationData && (
          <div ref={celebrationContainerRef}>
            <RewardCelebrationModal
              student={sessionStudent}
              celebration={celebrationData}
              onOpenStickerBook={() => setStickerBookOpen(true)}
              onClose={() => {
                sessionGenerationRef.current += 1;
                setCelebrationData(null);
                setActiveLearningSession(null);
              }}
            />
          </div>
        )}
        {stickerBookOpen && (
          <StickerBookModal
            student={sessionStudent}
            initialSummary={celebrationData?.summary}
            onClose={() => setStickerBookOpen(false)}
          />
        )}
      </>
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
      onLaunchLearningSession={(payload) => {
        sessionGenerationRef.current += 1;
        setCelebrationData(null);
        setStickerBookOpen(false);
        setActiveLearningSession(payload);
      }}
      renderLearnersView={() => <StudentManagementPanel initialStudentId={selectedLearnerId} />}
      renderAdminView={() => <AdminManagementPanel onOpenCreateEducator={openCreateEducator} />}
    />
  );
}
