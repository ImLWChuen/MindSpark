import { useEffect, useState, type FormEvent } from 'react';
import type { OAuthProvidersConfig } from '@shared/types/auth.types.js';
import { educatorFormSchema, profileService } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthPanelLayout } from './AuthPanelLayout.js';

export const REGISTER_HERO_PHOTO_SRC = '/assets/educator-register-session.jpg';

interface RegisterEducatorScreenProps {
  onBackToSignIn: () => void;
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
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
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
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
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function RegisterEducatorScreen({ onBackToSignIn }: RegisterEducatorScreenProps) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [hasOpenedTos, setHasOpenedTos] = useState(false);
  const [hasOpenedPrivacy, setHasOpenedPrivacy] = useState(false);
  const [agreedToLegal, setAgreedToLegal] = useState(false);
  const [activeLegalModal, setActiveLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const [providers, setProviders] = useState<OAuthProvidersConfig | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    profileService
      .getOAuthProviders()
      .then((cfg) => {
        if (active) setProviders(cfg);
      })
      .catch(() => {
        // Provider discovery is optional
      });
    return () => {
      active = false;
    };
  }, []);

  function openLegal(doc: 'terms' | 'privacy') {
    setActiveLegalModal(doc);
    if (doc === 'terms') setHasOpenedTos(true);
    if (doc === 'privacy') setHasOpenedPrivacy(true);
  }

  function handleCheckboxChange() {
    if (!hasOpenedTos) {
      openLegal('terms');
      return;
    }
    if (!hasOpenedPrivacy) {
      openLegal('privacy');
      return;
    }
    setAgreedToLegal((prev) => !prev);
  }

  function handleCloseModalAndContinue() {
    const closingDoc = activeLegalModal;
    setActiveLegalModal(null);
    if (closingDoc === 'terms' && !hasOpenedPrivacy) {
      return;
    }
    if (hasOpenedTos && hasOpenedPrivacy) {
      setAgreedToLegal(true);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting || !agreedToLegal) return;
    setError(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    const parsed = educatorFormSchema.safeParse({
      fullName: fullName.trim(),
      username: username.trim(),
      email: email.trim(),
      password,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your registration details.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await profileService.registerEducator(parsed.data);
      setPendingMessage(res.message);
      setFullName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setAgreedToLegal(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to submit registration right now.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleProviderRegister(provider: 'google' | 'apple') {
    setError(null);
    if (!agreedToLegal) {
      setError('Please read and agree to the Terms of Service & Privacy Policy first.');
      return;
    }
    const isConfigured =
      provider === 'google' ? providers?.google.configured : providers?.apple.configured;
    if (!isConfigured) {
      setError(
        provider === 'google'
          ? 'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to the server environment.'
          : 'Sign in with Apple is not configured yet. Add APPLE_CLIENT_ID to the server environment.',
      );
      return;
    }
    onBackToSignIn();
  }

  return (
    <AuthPanelLayout
      sectionLabel="Create an account"
      mediaPosition="right"
      photoSrc={REGISTER_HERO_PHOTO_SRC}
    >
      <h1 className="ms-login-heading">Create an account</h1>
      <p className="ms-login-subtitle">
        Educator accounts require administrator approval before accessing learner profiles.
      </p>

      {pendingMessage ? (
        <div>
          <div role="status" className="ms-alert-success">
            {pendingMessage}
          </div>
          <button type="button" className="ms-login-submit" onClick={onBackToSignIn}>
            Return to sign in
          </button>
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit}>
            <div className="ms-login-field-group">
              <label htmlFor="pub-reg-fullname" className="ms-login-label">
                Full name
              </label>
              <div className="ms-login-input-wrap">
                <svg
                  className="ms-login-field-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <input
                  id="pub-reg-fullname"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="ms-login-input"
                />
              </div>
            </div>

            <div className="ms-login-field-group">
              <label htmlFor="pub-reg-username" className="ms-login-label">
                Username
              </label>
              <div className="ms-login-input-wrap">
                <svg
                  className="ms-login-field-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" />
                </svg>
                <input
                  id="pub-reg-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Choose a username"
                  className="ms-login-input"
                />
              </div>
            </div>

            <div className="ms-login-field-group">
              <label htmlFor="pub-reg-email" className="ms-login-label">
                Email
              </label>
              <div className="ms-login-input-wrap">
                <svg
                  className="ms-login-field-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <input
                  id="pub-reg-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="ms-login-input"
                />
              </div>
            </div>

            <div className="ms-login-field-group">
              <div className="ms-login-label-row">
                <label htmlFor="pub-reg-password" className="ms-login-label">
                  Password
                </label>
                <span style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                  At least 6 characters
                </span>
              </div>
              <div className="ms-login-input-wrap">
                <svg
                  className="ms-login-field-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  id="pub-reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter a password"
                  className="ms-login-input ms-login-password-input"
                />
                <button
                  type="button"
                  className="ms-login-password-toggle"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
            </div>

            <div className="ms-login-field-group">
              <label htmlFor="pub-reg-confirm-password" className="ms-login-label">
                Confirm password
              </label>
              <div className="ms-login-input-wrap">
                <svg
                  className="ms-login-field-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  id="pub-reg-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="ms-login-input ms-login-password-input"
                />
                <button
                  type="button"
                  className="ms-login-password-toggle"
                  aria-label={
                    showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                  }
                  aria-pressed={showConfirmPassword}
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                >
                  <EyeIcon visible={showConfirmPassword} />
                </button>
              </div>
            </div>

            <div className="ms-checkbox-row">
              <input
                id="reg-agree-legal"
                type="checkbox"
                className="ms-checkbox-input"
                checked={agreedToLegal}
                onChange={handleCheckboxChange}
              />
              <label htmlFor="reg-agree-legal">
                I agree to the{' '}
                <button
                  type="button"
                  className="ms-login-inline-link"
                  onClick={() => openLegal('terms')}
                >
                  Terms of Service
                </button>{' '}
                &amp;{' '}
                <button
                  type="button"
                  className="ms-login-inline-link"
                  onClick={() => openLegal('privacy')}
                >
                  Privacy Policy
                </button>
                .
              </label>
            </div>

            {error && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '16px' }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || !agreedToLegal}
              className="ms-login-submit"
            >
              {isSubmitting ? 'Submitting request…' : 'Request educator account'}
            </button>
          </form>

          <div className="ms-login-divider" aria-hidden="true">
            or
          </div>

          <div className="ms-oauth-stack">
            <button
              type="button"
              disabled={isSubmitting || !agreedToLegal}
              className="ms-oauth-btn ms-oauth-btn--google"
              onClick={() => handleProviderRegister('google')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting || !agreedToLegal}
              className="ms-oauth-btn ms-oauth-btn--apple"
              onClick={() => handleProviderRegister('apple')}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
              </svg>
              <span>Continue with Apple</span>
            </button>
          </div>

          <p className="ms-login-register-row">
            Already have an account?{' '}
            <button type="button" className="ms-login-inline-link" onClick={onBackToSignIn}>
              Sign in
            </button>
          </p>
        </>
      )}

      {activeLegalModal && (
        <div
          className="ms-legal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
        >
          <div className="ms-legal-modal">
            <p
              style={{
                margin: '0 0 6px 0',
                fontSize: '0.8125rem',
                fontWeight: 600,
                color: 'var(--ink-muted)',
              }}
            >
              Draft for Project-Owner Review
            </p>
            <h2 id="legal-modal-title" style={{ margin: '0 0 12px 0', fontSize: '1.5rem' }}>
              {activeLegalModal === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
            </h2>
            <div style={{ display: 'grid', gap: '10px', fontSize: '0.9375rem', lineHeight: 1.55 }}>
              {activeLegalModal === 'terms' ? (
                <>
                  <p style={{ margin: 0 }}>
                    <strong>Authorized Use:</strong> MindSpark is intended for authorized educators
                    and administrators supporting learners. Educator accounts require administrator
                    approval and assigned student permissions.
                  </p>
                  <p style={{ margin: 0 }}>
                    <strong>Learner Access:</strong> Learners do not create personal email or
                    password accounts and use profiles selected by their assigned educator.
                  </p>
                </>
              ) : (
                <>
                  <p style={{ margin: 0 }}>
                    <strong>Account Information:</strong> MindSpark stores educator and
                    administrator names, usernames, email addresses, and hashed passwords or
                    external sign-in identifiers solely for authentication and access control.
                  </p>
                  <p style={{ margin: 0 }}>
                    <strong>Learner Privacy:</strong> Learner profiles exclude email addresses and
                    passwords and are accessible only to assigned educators and administrators.
                  </p>
                </>
              )}
            </div>
            <button type="button" className="ms-login-submit" onClick={handleCloseModalAndContinue}>
              {activeLegalModal === 'terms' && !hasOpenedPrivacy
                ? 'Done reading Terms of Service'
                : 'Done reading'}
            </button>
          </div>
        </div>
      )}
    </AuthPanelLayout>
  );
}
