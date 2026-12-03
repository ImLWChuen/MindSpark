import { AuthPanelLayout } from './AuthPanelLayout.js';

interface LegalPageScreenProps {
  page: 'terms' | 'privacy';
  onBackToSignIn: () => void;
}

export function LegalPageScreen({ page, onBackToSignIn }: LegalPageScreenProps) {
  const isTerms = page === 'terms';

  return (
    <AuthPanelLayout sectionLabel={isTerms ? 'Terms of Service' : 'Privacy Policy'}>
      <p
        style={{
          margin: '0 0 8px 0',
          fontSize: '0.8125rem',
          fontWeight: 600,
          color: 'var(--ink-muted)',
          textAlign: 'center',
        }}
      >
        Draft for Project-Owner Review
      </p>
      <h1 className="ms-login-heading">{isTerms ? 'Terms of Service' : 'Privacy Policy'}</h1>
      <p className="ms-login-subtitle">MindSpark Digital Learning Platform</p>

      <div style={{ display: 'grid', gap: '12px', fontSize: '0.9375rem', lineHeight: 1.55 }}>
        {isTerms ? (
          <>
            <p style={{ margin: 0 }}>
              <strong>Authorized Use:</strong> MindSpark is intended for authorized educators and
              administrators supporting learners. Educator accounts are subject to administrator
              approval and assigned student permissions.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Learner Access:</strong> Learners do not create personal email or password
              accounts and use profiles selected by their assigned educator.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Account Security:</strong> Educators are responsible for keeping their sign-in
              credentials confidential and signing out on shared devices.
            </p>
          </>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              <strong>Account Information:</strong> MindSpark stores educator and administrator
              names, usernames, email addresses, and hashed passwords or external sign-in
              identifiers solely for authentication and access control.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Learner Privacy:</strong> Learner profiles exclude email addresses and
              passwords. Learner profiles and learning preferences are accessible only to
              administrators and educators explicitly assigned to those learners.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Audit Records:</strong> Sign-ins, profile updates, and permission changes are
              logged for operational accountability.
            </p>
          </>
        )}
      </div>

      <button type="button" className="ms-login-submit" onClick={onBackToSignIn}>
        Return to sign in
      </button>
    </AuthPanelLayout>
  );
}
