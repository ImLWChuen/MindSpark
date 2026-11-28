import { useState, type FormEvent } from 'react';
import type { User } from '@shared/models/user.model.js';
import { profileService } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const user = await profileService.login(username.trim(), password);
      onLoginSuccess(user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please check your connection.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Educator Login"
      style={{
        width: '100%',
        maxWidth: '460px',
        backgroundColor: '#FFFFFF',
        border: '2px solid #CBD5E1',
        borderRadius: '16px',
        padding: '32px',
        boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
        textAlign: 'left',
      }}
    >
      <h2 style={{ fontSize: '1.5rem', marginTop: 0, marginBottom: '8px', color: '#0F172A' }}>
        Educator &amp; Admin Sign In
      </h2>
      <p style={{ fontSize: '1rem', color: '#334155', marginTop: 0, marginBottom: '24px' }}>
        Learners do not need an account. Educators sign in to manage sessions.
      </p>

      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '16px' }}>
          <label
            htmlFor="username"
            style={{ display: 'block', fontWeight: 700, marginBottom: '8px', color: '#0F172A' }}
          >
            Username
          </label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. cikgu_amina"
            style={{
              width: '100%',
              minHeight: '56px',
              padding: '12px 16px',
              fontSize: '1.125rem',
              border: '2px solid #64748B',
              borderRadius: '10px',
              boxSizing: 'border-box',
              color: '#0F172A',
              backgroundColor: '#FFFFFF',
            }}
          />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label
            htmlFor="password"
            style={{ display: 'block', fontWeight: 700, marginBottom: '8px', color: '#0F172A' }}
          >
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            style={{
              width: '100%',
              minHeight: '56px',
              padding: '12px 16px',
              fontSize: '1.125rem',
              border: '2px solid #64748B',
              borderRadius: '10px',
              boxSizing: 'border-box',
              color: '#0F172A',
              backgroundColor: '#FFFFFF',
            }}
          />
        </div>

        {error && (
          <div
            role="alert"
            style={{
              backgroundColor: '#FEF2F2',
              border: '2px solid #DC2626',
              color: '#991B1B',
              padding: '12px 16px',
              borderRadius: '10px',
              marginBottom: '20px',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          style={{
            width: '100%',
            minHeight: '64px',
            fontSize: '1.25rem',
            fontWeight: 700,
            backgroundColor: isSubmitting ? '#64748B' : '#1E3A8A',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: '12px',
            cursor: isSubmitting ? 'not-allowed' : 'pointer',
          }}
        >
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </section>
  );
}
