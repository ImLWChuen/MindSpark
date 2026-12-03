import { useState, type FormEvent } from 'react';
import { profileService } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthPanelLayout } from './AuthPanelLayout.js';

interface ResetPasswordScreenProps {
  token: string;
  onBackToSignIn: () => void;
}

export function ResetPasswordScreen({ token, onBackToSignIn }: ResetPasswordScreenProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await profileService.resetPassword(token, newPassword);
      setSuccessMsg(res.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('This reset link is invalid or has expired.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPanelLayout sectionLabel="Reset password">
      <h1 className="ms-login-heading">Set a new password</h1>
      <p className="ms-login-subtitle">Choose a new password for your MindSpark account.</p>

      {successMsg ? (
        <div>
          <div role="status" className="ms-alert-success">
            {successMsg}
          </div>
          <button type="button" className="ms-login-submit" onClick={onBackToSignIn}>
            Return to sign in
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="ms-login-field-group">
            <label htmlFor="reset-new-password" className="ms-login-label">
              New password
            </label>
            <input
              id="reset-new-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="ms-login-input"
              style={{ paddingLeft: '14px' }}
            />
          </div>

          <div className="ms-login-field-group">
            <label htmlFor="reset-confirm-password" className="ms-login-label">
              Confirm new password
            </label>
            <input
              id="reset-confirm-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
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
            {isSubmitting ? 'Updating password…' : 'Update password'}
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
