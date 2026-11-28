import { Component, type ErrorInfo, type ReactNode } from 'react';
import { clientLogger } from '../logging_audit/index.js';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class GlobalErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    clientLogger.error('Unhandled UI error', {
      error: error.message,
      componentStack: info.componentStack,
    });
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main
          role="alert"
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#F8FAFC',
            color: '#0F172A',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: '1.75rem', marginBottom: '12px' }}>Something went wrong</h1>
          <p style={{ marginBottom: '20px', maxWidth: '480px' }}>{this.state.errorMessage}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              minHeight: '64px',
              minWidth: '200px',
              fontSize: '1.125rem',
              fontWeight: 700,
              backgroundColor: '#1E3A8A',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '12px',
              cursor: 'pointer',
              padding: '0 24px',
            }}
          >
            Reload App
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}
