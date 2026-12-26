import { Component, type ErrorInfo, type ReactNode } from 'react';
import { clientLogger } from '../logging_audit/index.js';
import { isChunkLoadError } from './index.js';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
  errorRef: string;
}

const CHUNK_RELOAD_KEY = 'ms_chunk_reload_attempted';

function createErrorRef(): string {
  return `ERR-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export class GlobalErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    isChunkError: false,
    errorRef: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected display issue occurred.',
      isChunkError: isChunkLoadError(error),
      errorRef: createErrorRef(),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    clientLogger.error('Unhandled UI error', {
      errorRef: this.state.errorRef,
      error: error.message,
      isChunkError: isChunkLoadError(error),
      componentStack: info.componentStack,
    });

    // After a new Vercel deploy, stale dynamic chunk URLs fail once; reload cleanly at most once.
    if (isChunkLoadError(error) && typeof window !== 'undefined') {
      try {
        if (!window.sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }
  }

  private handleReset = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      errorRef: '',
    });
  };

  private handleReload = (): void => {
    try {
      window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      // Ignore
    }
    window.location.reload();
  };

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
          <div
            style={{
              maxWidth: '500px',
              width: '100%',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '18px',
              padding: '28px 24px',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)',
            }}
          >
            <h1 style={{ fontSize: '1.5rem', margin: '0 0 10px', color: '#0F172A' }}>
              {this.state.isChunkError
                ? 'A new version of MindSpark is ready'
                : 'Something went wrong'}
            </h1>
            <p style={{ margin: '0 0 18px', color: '#475569', lineHeight: 1.55 }}>
              {this.state.isChunkError
                ? 'MindSpark was recently updated. Please reload to load the latest files safely.'
                : this.state.errorMessage}
            </p>
            <div
              style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}
            >
              {!this.state.isChunkError && (
                <button
                  type="button"
                  onClick={this.handleReset}
                  style={{
                    minHeight: '48px',
                    minWidth: '140px',
                    fontSize: '1rem',
                    fontWeight: 600,
                    backgroundColor: '#FFFFFF',
                    color: '#1E3A8A',
                    border: '1.5px solid #CBD5E1',
                    borderRadius: '12px',
                    cursor: 'pointer',
                    padding: '0 20px',
                  }}
                >
                  Try again
                </button>
              )}
              <button
                type="button"
                onClick={this.handleReload}
                style={{
                  minHeight: '48px',
                  minWidth: '160px',
                  fontSize: '1rem',
                  fontWeight: 700,
                  backgroundColor: '#1E3A8A',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '12px',
                  cursor: 'pointer',
                  padding: '0 22px',
                }}
              >
                Reload App
              </button>
            </div>
            {this.state.errorRef && (
              <p style={{ margin: '16px 0 0', fontSize: '0.75rem', color: '#64748B' }}>
                Reference: {this.state.errorRef}
              </p>
            )}
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
