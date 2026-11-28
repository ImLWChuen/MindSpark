import { useState } from 'react';
import type { User } from '@shared/models/user.model.js';
import { profileService } from '@service/profile_service/index.js';
import {
  AdminManagementPanel,
  LoginScreen,
  StudentManagementPanel,
} from '@ui/profile_management/index.js';

export function App() {
  const [user, setUser] = useState<User | null>(() => profileService.getCurrentUser());
  const [activeTab, setActiveTab] = useState<'students' | 'admin'>('students');

  function handleLogout() {
    profileService.logout();
    setUser(null);
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        color: '#0F172A',
        fontFamily: 'system-ui, -apple-system, sans-serif',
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
        <h1 style={{ fontSize: '1.75rem', margin: 0 }}>PPDK Digital Learning Platform</h1>

        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700 }}>
              {user.fullName} ({user.role})
            </span>
            {user.role === 'ADMIN' && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('students')}
                  style={{
                    minHeight: '64px',
                    padding: '0 18px',
                    borderRadius: '10px',
                    border: '2px solid #1E3A8A',
                    backgroundColor: activeTab === 'students' ? '#1E3A8A' : '#FFFFFF',
                    color: activeTab === 'students' ? '#FFFFFF' : '#1E3A8A',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Students
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  style={{
                    minHeight: '64px',
                    padding: '0 18px',
                    borderRadius: '10px',
                    border: '2px solid #1E3A8A',
                    backgroundColor: activeTab === 'admin' ? '#1E3A8A' : '#FFFFFF',
                    color: activeTab === 'admin' ? '#FFFFFF' : '#1E3A8A',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Admin &amp; Permissions
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleLogout}
              style={{
                minHeight: '64px',
                padding: '0 20px',
                fontSize: '1rem',
                fontWeight: 700,
                backgroundColor: '#334155',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '10px',
                cursor: 'pointer',
              }}
            >
              Sign Out
            </button>
          </div>
        )}
      </header>

      <div style={{ width: '100%', maxWidth: '1080px', display: 'flex', justifyContent: 'center' }}>
        {!user ? (
          <LoginScreen
            onLoginSuccess={(loggedIn) => {
              setUser(loggedIn);
              setActiveTab(loggedIn.role === 'ADMIN' ? 'admin' : 'students');
            }}
          />
        ) : user.role === 'ADMIN' && activeTab === 'admin' ? (
          <AdminManagementPanel />
        ) : (
          <StudentManagementPanel />
        )}
      </div>
    </main>
  );
}
