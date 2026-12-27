import { Component, type ErrorInfo, type ReactNode } from 'react';
import { clientLogger } from '../logging_audit/index.js';
import { forceRefreshForNewBuild, isChunkLoadError } from './index.js';

interface SectionErrorBoundaryProps {
  sectionName: string;
  resetKey?: string | number;
  onReset?: () => void;
  children: ReactNode;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
  errorRef: string;
}

function createSectionRef(): string {
  return `SEC-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

/**
 * Isolates rendering failures within a single module (e.g., Learning Player, Reports, Admin)
 * so the rest of MindSpark stays usable and calm for educators and learners.
 */
export class SectionErrorBoundary extends Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  state: SectionErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    isChunkError: false,
    errorRef: '',
  };

  static getDerivedStateFromError(error: Error): SectionErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unable to display this section right now.',
      isChunkError: isChunkLoadError(error),
      errorRef: createSectionRef(),
    };
  }

  componentDidUpdate(prevProps: SectionErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({
        hasError: false,
        errorMessage: '',
        isChunkError: false,
        errorRef: '',
      });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    clientLogger.error('Section UI error', {
      section: this.props.sectionName,
      errorRef: this.state.errorRef,
      error: error.message,
      componentStack: info.componentStack,
    });
  }

  private handleTryAgain = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      errorRef: '',
    });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <section
        role="alert"
        aria-label={`${this.props.sectionName} error`}
        className="ms-card"
        style={{
          padding: '24px',
          display: 'grid',
          gap: '12px',
          justifyItems: 'start',
        }}
      >
        <h2 className="ms-card-title" style={{ margin: 0 }}>
          {this.state.isChunkError
            ? `Update available for ${this.props.sectionName}`
            : `Unable to load ${this.props.sectionName}`}
        </h2>
        <p style={{ margin: 0, color: 'var(--ink-muted, #475569)', lineHeight: 1.55 }}>
          {this.state.isChunkError
            ? 'A newer build of MindSpark was published. Reload the page to refresh this view.'
            : this.state.errorMessage}
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={this.handleTryAgain}>
            Try again
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void forceRefreshForNewBuild(true);
            }}
          >
            Reload page
          </button>
        </div>
        <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted, #64748B)' }}>
          Reference: {this.state.errorRef}
        </span>
      </section>
    );
  }
}
