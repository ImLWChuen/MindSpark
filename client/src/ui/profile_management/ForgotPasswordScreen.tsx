import { useState, type FormEvent } from 'react';
import { profileService } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthPanelLayout } from './AuthPanelLayout.js';

interface ForgotPasswordScreenProps {
  onBackToSignIn: () => void;
}

export function ForgotPasswordScreen({ onBackToSignIn }: ForgotPasswordScreenProps) {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await profileService.requestPasswordReset(email.trim());
      setConfirmation(res.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to send recovery request right now.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPanelLayout sectionLabel="Forgot password">
      <h1 className="ms-login-heading">Forgot password?</h1>
      <p className="ms-login-subtitle">
        Enter the email address for your MindSpark account to receive a reset link.
      </p>

      {confirmation ? (
        <div>
          <div role="status" className="ms-alert-success">
            {confirmation}
          </div>
          <button type="button" className="ms-login-submit" onClick={onBackToSignIn}>
            Return to sign in
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="ms-login-field-group">
            <label htmlFor="recovery-email" className="ms-login-label">
              Email
            </label>
            <input
              id="recovery-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your account email"
              className="ms-login-input"
              style={{ paddingLeft: '14px' }}
            />
          </div>

          {error && (
            <div role="alert" className="ms-alert-error">
              {error}
            </div>
          )}

          <button type="submit" disabled={isSubmitting} className="ms-login-submit">
            {isSubmitting ? 'Sending link…' : 'Send reset link'}
          </button>

          <p className="ms-login-register-row">
            <button type="button" className="ms-login-inline-link" onClick={onBackToSignIn}>
              Back to sign in
            </button>
          </p>
        </form>
      )}
    </AuthPanelLayout>
  );
}
