import { AuthPanelLayout } from './AuthPanelLayout.js';
import { getLegalDocument } from './legalContent.js';

interface LegalPageScreenProps {
  page: 'terms' | 'privacy';
  onBackToSignIn: () => void;
}

export function LegalPageScreen({ page, onBackToSignIn }: LegalPageScreenProps) {
  const document = getLegalDocument(page);

  return (
    <AuthPanelLayout sectionLabel={document.title}>
      <p
        style={{
          margin: '0 0 8px 0',
          fontSize: '0.8125rem',
          fontWeight: 600,
          color: 'var(--ink-muted)',
          textAlign: 'center',
        }}
      >
        {document.effectiveLabel}
      </p>
      <h1 className="ms-login-heading">{document.title}</h1>
      <p className="ms-login-subtitle">MindSpark Digital Learning Platform</p>

      <div style={{ display: 'grid', gap: '12px', fontSize: '0.9375rem', lineHeight: 1.55 }}>
        {document.sections.map((section) => (
          <p key={section.heading} style={{ margin: 0 }}>
            <strong>{section.heading}:</strong> {section.body}
          </p>
        ))}
      </div>

      <button type="button" className="ms-login-submit" onClick={onBackToSignIn}>
        Return to sign in
      </button>
    </AuthPanelLayout>
  );
}
