import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ClipboardList,
  Heart,
  Home,
  MessageSquare,
  School,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { apiFetch } from '@infra/authentication/index.js';

export interface EducatorCbrPanelProps {
  studentId: string;
  studentName: string;
  onConsentChanged?: (consent: ConsentDto) => void;
}

interface SourceStats {
  count: number;
  averageAccuracy: number;
  lastAt: string | null;
}

interface SourceBreakdown {
  classroom: SourceStats;
  home: SourceStats;
  combined: SourceStats;
}

interface TokenBoardDto {
  studentId: string;
  goalLabel: string;
  tokensEarned: number;
  targetTokens: number;
  goalsCompletedCount: number;
}

interface ConsentDto {
  consentPhotoUsage: boolean;
  consentHomePractice: boolean;
  consentDataSharing: boolean;
  consentSignedAt: string | null;
}

interface NoteDto {
  id: string;
  authorName?: string;
  educatorName?: string;
  staffTitle?: string | null;
  message: string;
  createdAt: string;
}

export function EducatorCbrPanel({
  studentId,
  studentName,
  onConsentChanged,
}: EducatorCbrPanelProps) {
  const [breakdown, setBreakdown] = useState<SourceBreakdown | null>(null);
  const [tokenBoard, setTokenBoard] = useState<TokenBoardDto | null>(null);
  const [goalDraft, setGoalDraft] = useState('');
  const [praiseDraft, setPraiseDraft] = useState('');
  const [latestPraise, setLatestPraise] = useState<string | null>(null);
  const [consent, setConsent] = useState<ConsentDto | null>(null);
  const [caregiverNotes, setCaregiverNotes] = useState<NoteDto[]>([]);
  const [handoverNotes, setHandoverNotes] = useState<NoteDto[]>([]);
  const [handoverDraft, setHandoverDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failedLoads, setFailedLoads] = useState<{
    breakdown?: boolean;
    consent?: boolean;
    caregiverNotes?: boolean;
  }>({});
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setError(null);
    setLoading(true);
    setFailedLoads({});
    const id = encodeURIComponent(studentId);
    const [bRes, tRes, pRes, cRes, cnRes, hnRes] = await Promise.allSettled([
      apiFetch<SourceBreakdown>(`/cbr/students/${id}/source-breakdown`),
      apiFetch<{ tokenBoard: TokenBoardDto }>(`/rewards/students/${id}/token-board`),
      apiFetch<{ praise: { message: string } | null }>(`/rewards/students/${id}/praise`),
      apiFetch<{ consent: ConsentDto }>(`/cbr/students/${id}/consent`),
      apiFetch<{ notes: NoteDto[] }>(`/cbr/students/${id}/caregiver-notes`),
      apiFetch<{ notes: NoteDto[] }>(`/cbr/students/${id}/handover-notes`),
    ]);

    const nextFailed: { breakdown?: boolean; consent?: boolean; caregiverNotes?: boolean } = {};
    if (bRes.status === 'fulfilled') {
      setBreakdown(bRes.value);
    } else {
      nextFailed.breakdown = true;
    }
    if (tRes.status === 'fulfilled') {
      if (tRes.value?.tokenBoard) setTokenBoard(tRes.value.tokenBoard);
      setGoalDraft(tRes.value?.tokenBoard?.goalLabel ?? '');
    }
    if (pRes.status === 'fulfilled') setLatestPraise(pRes.value.praise?.message ?? null);
    if (cRes.status === 'fulfilled') {
      setConsent(cRes.value.consent);
    } else {
      nextFailed.consent = true;
    }
    if (cnRes.status === 'fulfilled') {
      setCaregiverNotes(Array.isArray(cnRes.value?.notes) ? cnRes.value.notes : []);
    } else {
      nextFailed.caregiverNotes = true;
    }
    if (hnRes.status === 'fulfilled') {
      setHandoverNotes(Array.isArray(hnRes.value?.notes) ? hnRes.value.notes : []);
    }
    setFailedLoads(nextFailed);
    setLoading(false);
  }, [studentId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function saveTokenBoard(patch: Record<string, unknown>, message: string) {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{ tokenBoard: TokenBoardDto }>(
        `/rewards/students/${encodeURIComponent(studentId)}/token-board`,
        { method: 'PUT', body: JSON.stringify(patch) },
      );
      setTokenBoard(res.tokenBoard);
      setGoalDraft(res.tokenBoard.goalLabel);
      setNotice(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update token board.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendPraise(e: FormEvent) {
    e.preventDefault();
    if (!praiseDraft.trim()) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await apiFetch(`/rewards/students/${encodeURIComponent(studentId)}/praise`, {
        method: 'POST',
        body: JSON.stringify({ message: praiseDraft.trim() }),
      });
      setLatestPraise(praiseDraft.trim());
      setPraiseDraft('');
      setNotice(`Sent encouragement note to ${studentName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send encouragement note.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleConsent(key: keyof Omit<ConsentDto, 'consentSignedAt'>) {
    if (!consent) return;
    const nextValue = !consent[key];
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{ consent: ConsentDto }>(
        `/cbr/students/${encodeURIComponent(studentId)}/consent`,
        { method: 'PATCH', body: JSON.stringify({ [key]: nextValue }) },
      );
      setConsent(res.consent);
      onConsentChanged?.(res.consent);
      setNotice('Updated guardian PDPA consent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update consent.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddHandover(e: FormEvent) {
    e.preventDefault();
    if (!handoverDraft.trim()) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{ note: NoteDto }>(
        `/cbr/students/${encodeURIComponent(studentId)}/handover-notes`,
        { method: 'POST', body: JSON.stringify({ message: handoverDraft.trim() }) },
      );
      setHandoverNotes((prev) => [res.note, ...prev]);
      setHandoverDraft('');
      setNotice('Saved shift handover note.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save handover note.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ms-ws-section" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="ms-ws-head-copy">
        <div className="ms-ws-title-row">
          <h3 className="ms-ws-section-title" style={{ margin: 0 }}>
            CBR Centre &amp; Home Bridge
          </h3>
          <span className="ms-ws-meta-tag">Synced to Home View</span>
        </div>
        <p className="ms-ws-desc" style={{ margin: '4px 0 0' }}>
          Manage {studentName}’s classroom vs. home mastery, encouragement, token board, PDPA
          consent, and caregiver/shift handover notes.
        </p>
      </div>

      {/* Classroom vs Home Breakdown */}
      {failedLoads.breakdown && !breakdown && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="ms-ws-desc" style={{ margin: 0, color: '#b91c1c' }}>
            Could not load classroom and home practice summary.
          </span>
          <button
            type="button"
            className="ms-ws-btn ms-ws-btn--subtle"
            disabled={loading}
            onClick={() => void loadAll()}
          >
            Retry
          </button>
        </div>
      )}
      {breakdown && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
          }}
        >
          <div className="ms-ws-card" style={{ padding: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 700,
                fontSize: '0.84rem',
              }}
            >
              <School size={15} aria-hidden="true" />
              Classroom Mastery
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: 4 }}>
              {breakdown?.classroom && breakdown.classroom.count > 0
                ? `${Math.round(breakdown.classroom.averageAccuracy)}%`
                : 'No Data'}
            </div>
            <div className="ms-ws-desc" style={{ fontSize: '0.78rem' }}>
              {breakdown?.classroom?.count ?? 0} classroom attempts
            </div>
          </div>
          <div className="ms-ws-card" style={{ padding: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 700,
                fontSize: '0.84rem',
              }}
            >
              <Home size={15} aria-hidden="true" />
              Home Practice
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: 4 }}>
              {breakdown?.home?.count ?? 0}
            </div>
            <div className="ms-ws-desc" style={{ fontSize: '0.78rem' }}>
              May include caregiver support
            </div>
          </div>
        </div>
      )}

      {/* Teacher Encouragement */}
      <form
        onSubmit={handleSendPraise}
        style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <label
          className="ms-mgmt-label"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Heart size={14} aria-hidden="true" />
          Encouragement Note (shown on Student Home)
        </label>
        {latestPraise && (
          <p className="ms-ws-desc" style={{ margin: 0, fontStyle: 'italic' }}>
            Current: “{latestPraise}”
          </p>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            className="ms-mgmt-input"
            style={{ flex: '1 1 240px' }}
            placeholder="e.g. Great focus today! Keep practising at home."
            value={praiseDraft}
            onChange={(e) => setPraiseDraft(e.target.value)}
            disabled={busy}
          />
          <button type="submit" className="ms-ws-btn ms-ws-btn--primary" disabled={busy}>
            Send Note
          </button>
        </div>
      </form>

      {/* Token Board Controls */}
      {tokenBoard && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span
            className="ms-mgmt-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Trophy size={14} aria-hidden="true" />
            Token Board ({tokenBoard.tokensEarned}/{tokenBoard.targetTokens} earned)
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              className="ms-mgmt-input"
              style={{ flex: '1 1 200px' }}
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              disabled={busy}
            />
            <button
              type="button"
              className="ms-ws-btn ms-ws-btn--subtle"
              disabled={busy}
              onClick={() =>
                void saveTokenBoard({ goalLabel: goalDraft.trim() }, 'Saved token goal.')
              }
            >
              Save Goal
            </button>
            <button
              type="button"
              className="ms-ws-btn ms-ws-btn--primary"
              disabled={busy}
              onClick={() =>
                void saveTokenBoard(
                  { tokensEarned: Math.min(tokenBoard.targetTokens, tokenBoard.tokensEarned + 1) },
                  'Added 1 token.',
                )
              }
            >
              +1 Token
            </button>
            <button
              type="button"
              className="ms-ws-btn ms-ws-btn--subtle"
              disabled={busy}
              onClick={() => void saveTokenBoard({ resetTokens: true }, 'Token board reset.')}
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Guardian PDPA Digital Consent */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span
          className="ms-mgmt-label"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <ShieldCheck size={14} aria-hidden="true" />
          Guardian PDPA Consent
        </span>
        {failedLoads.consent && !consent ? (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="ms-ws-desc" style={{ margin: 0, color: '#b91c1c' }}>
              Could not load guardian consent settings.
            </span>
            <button
              type="button"
              className="ms-ws-btn ms-ws-btn--subtle"
              disabled={loading}
              onClick={() => void loadAll()}
            >
              Retry
            </button>
          </div>
        ) : consent ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}
            >
              <input
                type="checkbox"
                checked={consent.consentPhotoUsage}
                disabled={busy}
                onChange={() => void handleToggleConsent('consentPhotoUsage')}
              />
              Photo / avatar usage
            </label>
            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}
            >
              <input
                type="checkbox"
                checked={consent.consentHomePractice}
                disabled={busy}
                onChange={() => void handleToggleConsent('consentHomePractice')}
              />
              At-home practice access
            </label>
            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}
            >
              <input
                type="checkbox"
                checked={consent.consentDataSharing}
                disabled={busy}
                onChange={() => void handleToggleConsent('consentDataSharing')}
              />
              Centre report sharing
            </label>
          </div>
        ) : (
          <p className="ms-ws-desc" style={{ margin: 0 }}>
            Loading guardian consent settings...
          </p>
        )}
      </div>

      {/* Caregiver Notes from Home */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          className="ms-mgmt-label"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <MessageSquare size={14} aria-hidden="true" />
          Caregiver Notes from Home ({caregiverNotes.length})
        </span>
        {failedLoads.caregiverNotes ? (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="ms-ws-desc" style={{ margin: 0, color: '#b91c1c' }}>
              Could not load caregiver notes.
            </span>
            <button
              type="button"
              className="ms-ws-btn ms-ws-btn--subtle"
              disabled={loading}
              onClick={() => void loadAll()}
            >
              Retry
            </button>
          </div>
        ) : caregiverNotes.length === 0 ? (
          <p className="ms-ws-desc" style={{ margin: 0 }}>
            No notes from home yet.
          </p>
        ) : (
          caregiverNotes.slice(0, 3).map((note) => (
            <div
              key={note.id}
              style={{
                fontSize: '0.86rem',
                padding: '6px 10px',
                borderRadius: 10,
                background: 'var(--ms-surface-muted, #f8fafc)',
              }}
            >
              <strong>{note.authorName}:</strong> {note.message}
            </div>
          ))
        )}
      </div>

      {/* Shift Handover Notes */}
      <form
        onSubmit={handleAddHandover}
        style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <span
          className="ms-mgmt-label"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <ClipboardList size={14} aria-hidden="true" />
          Shift Handover Notes
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            className="ms-mgmt-input"
            style={{ flex: '1 1 240px' }}
            placeholder="e.g. Slept late today; prefers shorter breaks."
            value={handoverDraft}
            onChange={(e) => setHandoverDraft(e.target.value)}
            disabled={busy}
          />
          <button type="submit" className="ms-ws-btn ms-ws-btn--subtle" disabled={busy}>
            Add Handover
          </button>
        </div>
        {handoverNotes.slice(0, 3).map((note) => (
          <div key={note.id} style={{ fontSize: '0.84rem', color: 'var(--ink-muted, #475569)' }}>
            <strong>
              {note.educatorName}
              {note.staffTitle ? ` (${note.staffTitle})` : ''}:
            </strong>{' '}
            {note.message}
          </div>
        ))}
      </form>

      {notice && (
        <p
          role="status"
          style={{ margin: 0, fontSize: '0.85rem', color: '#15803d', fontWeight: 600 }}
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          style={{ margin: 0, fontSize: '0.85rem', color: '#b91c1c', fontWeight: 600 }}
        >
          {error}
        </p>
      )}
    </div>
  );
}
