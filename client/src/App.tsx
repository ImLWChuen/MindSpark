import { useEffect, useState } from 'react';
import type { User } from '@shared/models/user.model.js';
import { profileService } from '@service/profile_service/index.js';
import {
  AdminManagementPanel,
  CreateEducatorScreen,
  LoginScreen,
  MindSparkWordmark,
  StudentManagementPanel,
} from '@ui/profile_management/index.js';

function isCreateEducatorRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hash === '#/admin/create-educator' ||
    window.location.pathname === '/admin/create-educator'
  );
}

export function App() {
  const [user, setUser] = useState<User | null>(() => profileService.getCurrentUser());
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
        } else if (user.role !== 'ADMIN') {
          setPermissionNotice('Only centre administrators can create educator accounts.');
          setActiveTab('students');
        } else {
          setPermissionNotice(null);
          setActiveTab('create-educator');
        }
      }
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [user]);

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
    if (window.location.hash === '#/admin/create-educator') {
      window.location.hash = '';
    }
  }

  // Unauthenticated: full-bleed split-screen Login
  if (!user) {
    return (
      <LoginScreen
        permissionNotice={permissionNotice}
        onLoginSuccess={(loggedIn) => {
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
        }}
      />
    );
  }

  // Authenticated Admin on dedicated Create Educator Account route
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
