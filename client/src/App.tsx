import { useEffect, useState } from 'react';
import type { User } from '@shared/models/user.model.js';
import { profileService } from '@service/profile_service/index.js';
import {
  AdminManagementPanel,
  CreateEducatorScreen,
  ForgotPasswordScreen,
  LegalPageScreen,
  LoginScreen,
  MindSparkWordmark,
  RegisterEducatorScreen,
  ResetPasswordScreen,
  StudentManagementPanel,
  type PublicAuthRoute,
} from '@ui/profile_management/index.js';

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
  const [activeTab, setActiveTab] = useState<'students' | 'admin' | 'create-educator'>(() => {
    const current = profileService.getCurrentUser();
    if (isCreateEducatorRoute() && current?.role === 'ADMIN') {
      return 'create-educator';
    }
    return current?.role === 'ADMIN' ? 'admin' : 'students';
  });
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
          setActiveTab('students');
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
      setActiveTab('students');
    } else {
      setPermissionNotice(null);
      setActiveTab(loggedIn.role === 'ADMIN' ? 'admin' : 'students');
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

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        backgroundColor: 'var(--canvas)',
        color: 'var(--ink)',
        fontFamily: 'var(--font-ui)',
        padding: '24px',
      }}
    >
      <header
        style={{
          width: '100%',
          maxWidth: '1080px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <MindSparkWordmark />

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600 }}>
            {user.fullName} ({user.role})
          </span>
          {user.role === 'ADMIN' && (
            <>
              <button
                type="button"
                className={`btn ${activeTab === 'students' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setPermissionNotice(null);
                  setActiveTab('students');
                }}
              >
                Students
              </button>
              <button
                type="button"
                className={`btn ${activeTab === 'admin' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setPermissionNotice(null);
                  setActiveTab('admin');
                }}
              >
                Admin &amp; Permissions
              </button>
            </>
          )}
          <button type="button" className="btn" onClick={handleLogout}>
            Sign out
          </button>
        </div>
      </header>

      <div style={{ width: '100%', maxWidth: '1080px', display: 'grid', gap: '16px' }}>
        {permissionNotice && (
          <div role="alert" className="ms-alert-error">
            {permissionNotice}
          </div>
        )}

        {user.role === 'ADMIN' && activeTab === 'admin' ? (
          <AdminManagementPanel onOpenCreateEducator={openCreateEducator} />
        ) : (
          <StudentManagementPanel />
        )}
      </div>
    </main>
  );
}
