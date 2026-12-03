import { getLegalDocument } from './legalContent.js';

interface LegalConsentModalProps {
  doc: 'terms' | 'privacy';
  onClose: () => void;
}

export function LegalConsentModal({ doc, onClose }: LegalConsentModalProps) {
  const document = getLegalDocument(doc);

  return (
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
          {document.effectiveLabel}
        </p>
        <h2 id="legal-modal-title" style={{ margin: '0 0 12px 0', fontSize: '1.5rem' }}>
          {document.title}
        </h2>
        <div style={{ display: 'grid', gap: '10px', fontSize: '0.9375rem', lineHeight: 1.55 }}>
          {document.sections.map((section) => (
            <p key={section.heading} style={{ margin: 0 }}>
              <strong>{section.heading}:</strong> {section.body}
            </p>
          ))}
        </div>
        <button type="button" className="ms-login-submit" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
