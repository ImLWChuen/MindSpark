import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Home, School } from 'lucide-react';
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
    <>
      {/* Section: Centre & Home Bridge */}
      <div className="ms-ws-section">
        <h3 className="ms-ws-section-title">Centre &amp; Home Bridge</h3>
        <div className="ms-ws-group-card">
          {/* Classroom vs Home Breakdown */}
          {(breakdown || failedLoads.breakdown) && (
            <div className="ms-ws-panel-row">
              <div className="ms-ws-setting-copy">
                <span className="ms-ws-setting-name">Practice Summary</span>
                <span className="ms-ws-setting-desc">
                  Separate tracking for supervised classroom sessions and home practice for{' '}
                  {studentName}.
                </span>
              </div>

              {failedLoads.breakdown && !breakdown ? (
                <div role="alert" className="ms-ws-inline-banner ms-ws-inline-banner--error">
                  <span>Could not load classroom and home practice summary.</span>
                  <button
                    type="button"
                    className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                    disabled={loading}
                    onClick={() => void loadAll()}
                  >
                    Retry
                  </button>
                </div>
              ) : (
                breakdown && (
                  <div className="ms-ws-cbr-stats">
                    <div className="ms-ws-cbr-stat">
                      <span className="ms-ws-cbr-stat-head">
                        <School size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Classroom Mastery</span>
                      </span>
                      <span className="ms-ws-cbr-stat-val">
                        {breakdown.classroom && breakdown.classroom.count > 0
                          ? `${Math.round(breakdown.classroom.averageAccuracy)}%`
                          : 'No Data'}
                      </span>
                      <span className="ms-ws-setting-desc">
                        {breakdown.classroom?.count ?? 0} classroom attempts
                      </span>
                    </div>
                    <div className="ms-ws-cbr-stat">
                      <span className="ms-ws-cbr-stat-head">
                        <Home size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Home Practice</span>
                      </span>
                      <span className="ms-ws-cbr-stat-val">{breakdown.home?.count ?? 0}</span>
                      <span className="ms-ws-setting-desc">May include caregiver support</span>
                    </div>
                  </div>
                )
              )}
            </div>
          )}

          {/* Teacher Encouragement */}
          <form onSubmit={handleSendPraise} className="ms-ws-panel-row">
            <div className="ms-ws-setting-copy">
              <label htmlFor={`cbr-praise-${studentId}`} className="ms-ws-setting-name">
                Encouragement Note
              </label>
              <span className="ms-ws-setting-desc">
                {latestPraise
                  ? `Shown on ${studentName}'s home screen. Current note: "${latestPraise}"`
                  : `Shown directly on ${studentName}'s home screen.`}
              </span>
            </div>
            <div className="ms-ws-inline-row">
              <input
                id={`cbr-praise-${studentId}`}
                type="text"
                className="ms-ws-input ms-ws-inline-input"
                placeholder="e.g. Great focus today! Keep practising at home."
                value={praiseDraft}
                onChange={(e) => setPraiseDraft(e.target.value)}
                disabled={busy}
              />
              <button
                type="submit"
                className="ms-ws-btn ms-ws-btn--primary ms-ws-btn--compact"
                disabled={busy || !praiseDraft.trim()}
              >
                Send Note
              </button>
            </div>
          </form>

          {/* Token Board Controls */}
          {tokenBoard && (
            <div className="ms-ws-panel-row">
              <div className="ms-ws-setting-copy">
                <label htmlFor={`cbr-goal-${studentId}`} className="ms-ws-setting-name">
                  Token Board
                </label>
                <span className="ms-ws-setting-desc">
                  {tokenBoard.tokensEarned} of {tokenBoard.targetTokens} tokens earned toward the
                  reward goal.
                </span>
              </div>
              <div className="ms-ws-inline-row">
                <input
                  id={`cbr-goal-${studentId}`}
                  type="text"
                  className="ms-ws-input ms-ws-inline-input"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                  disabled={busy || !goalDraft.trim()}
                  onClick={() =>
                    void saveTokenBoard({ goalLabel: goalDraft.trim() }, 'Saved token goal.')
                  }
                >
                  Save Goal
                </button>
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--primary ms-ws-btn--compact"
                  disabled={busy}
                  onClick={() =>
                    void saveTokenBoard(
                      {
                        tokensEarned: Math.min(
                          tokenBoard.targetTokens,
                          tokenBoard.tokensEarned + 1,
                        ),
                      },
                      'Added 1 token.',
                    )
                  }
                >
                  +1 Token
                </button>
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                  disabled={busy}
                  onClick={() => void saveTokenBoard({ resetTokens: true }, 'Token board reset.')}
                >
                  Reset
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Section: Guardian PDPA Consent (matches Learning & Feedback switch rows) */}
      <div className="ms-ws-section">
        <h3 className="ms-ws-section-title">Guardian PDPA Consent</h3>
        <div className="ms-ws-group-card">
          {failedLoads.consent && !consent ? (
            <div className="ms-ws-panel-row">
              <div role="alert" className="ms-ws-inline-banner ms-ws-inline-banner--error">
                <span>Could not load guardian consent settings.</span>
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                  disabled={loading}
                  onClick={() => void loadAll()}
                >
                  Retry
                </button>
              </div>
            </div>
          ) : consent ? (
            <>
              <div className="ms-ws-setting-row">
                <div className="ms-ws-setting-copy">
                  <span className="ms-ws-setting-name">Photo &amp; Avatar Usage</span>
                  <span className="ms-ws-setting-desc">
                    Allows uploading a custom profile photo for {studentName}.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={consent.consentPhotoUsage}
                  aria-label="Photo and avatar usage consent"
                  disabled={busy}
                  className="ms-ws-switch-btn"
                  onClick={() => void handleToggleConsent('consentPhotoUsage')}
                >
                  <span
                    className={`ms-switch-track ${
                      consent.consentPhotoUsage ? 'ms-switch-track--on' : ''
                    }`}
                    aria-hidden="true"
                  >
                    <span className="ms-switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="ms-ws-setting-row">
                <div className="ms-ws-setting-copy">
                  <span className="ms-ws-setting-name">At-Home Practice Access</span>
                  <span className="ms-ws-setting-desc">
                    Allows PIN and QR sign-in for supervised learning at home.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={consent.consentHomePractice}
                  aria-label="At-home practice access consent"
                  disabled={busy}
                  className="ms-ws-switch-btn"
                  onClick={() => void handleToggleConsent('consentHomePractice')}
                >
                  <span
                    className={`ms-switch-track ${
                      consent.consentHomePractice ? 'ms-switch-track--on' : ''
                    }`}
                    aria-hidden="true"
                  >
                    <span className="ms-switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="ms-ws-setting-row">
                <div className="ms-ws-setting-copy">
                  <span className="ms-ws-setting-name">Centre Report Sharing</span>
                  <span className="ms-ws-setting-desc">
                    Allows exporting and sharing PDF progress reports with guardians.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={consent.consentDataSharing}
                  aria-label="Centre report sharing consent"
                  disabled={busy}
                  className="ms-ws-switch-btn"
                  onClick={() => void handleToggleConsent('consentDataSharing')}
                >
                  <span
                    className={`ms-switch-track ${
                      consent.consentDataSharing ? 'ms-switch-track--on' : ''
                    }`}
                    aria-hidden="true"
                  >
                    <span className="ms-switch-thumb" />
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="ms-ws-panel-row">
              <span className="ms-ws-setting-desc">Loading guardian consent settings...</span>
            </div>
          )}
        </div>
      </div>

      {/* Section: Caregiver & Shift Notes */}
      <div className="ms-ws-section">
        <h3 className="ms-ws-section-title">Caregiver &amp; Shift Notes</h3>
        <div className="ms-ws-group-card">
          {/* Caregiver Notes from Home */}
          <div className="ms-ws-panel-row">
            <div className="ms-ws-setting-copy">
              <span className="ms-ws-setting-name">
                Caregiver Notes from Home ({caregiverNotes.length})
              </span>
              <span className="ms-ws-setting-desc">
                Recent updates submitted by family members from the learner portal.
              </span>
            </div>

            {failedLoads.caregiverNotes ? (
              <div role="alert" className="ms-ws-inline-banner ms-ws-inline-banner--error">
                <span>Could not load caregiver notes.</span>
                <button
                  type="button"
                  className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                  disabled={loading}
                  onClick={() => void loadAll()}
                >
                  Retry
                </button>
              </div>
            ) : caregiverNotes.length === 0 ? (
              <span className="ms-ws-setting-desc">No notes from home yet.</span>
            ) : (
              <div className="ms-ws-note-list">
                {caregiverNotes.slice(0, 3).map((note) => (
                  <div key={note.id} className="ms-ws-note-item">
                    <strong>{note.authorName}:</strong> {note.message}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Shift Handover Notes */}
          <form onSubmit={handleAddHandover} className="ms-ws-panel-row">
            <div className="ms-ws-setting-copy">
              <label htmlFor={`cbr-handover-${studentId}`} className="ms-ws-setting-name">
                Shift Handover Notes
              </label>
              <span className="ms-ws-setting-desc">
                Internal notes shared between educators across centre shifts.
              </span>
            </div>

            <div className="ms-ws-inline-row">
              <input
                id={`cbr-handover-${studentId}`}
                type="text"
                className="ms-ws-input ms-ws-inline-input"
                placeholder="e.g. Slept late today, prefers shorter breaks."
                value={handoverDraft}
                onChange={(e) => setHandoverDraft(e.target.value)}
                disabled={busy}
              />
              <button
                type="submit"
                className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                disabled={busy || !handoverDraft.trim()}
              >
                Add Handover
              </button>
            </div>

            {handoverNotes.length > 0 && (
              <div className="ms-ws-note-list">
                {handoverNotes.slice(0, 3).map((note) => (
                  <div key={note.id} className="ms-ws-note-item">
                    <strong>
                      {note.educatorName}
                      {note.staffTitle ? ` (${note.staffTitle})` : ''}:
                    </strong>{' '}
                    {note.message}
                  </div>
                ))}
              </div>
            )}
          </form>

          {(notice || error) && (
            <div className="ms-ws-panel-row">
              {notice && (
                <div role="status" className="ms-ws-inline-banner ms-ws-inline-banner--success">
                  <span>{notice}</span>
                </div>
              )}
              {error && (
                <div role="alert" className="ms-ws-inline-banner ms-ws-inline-banner--error">
                  <span>{error}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
