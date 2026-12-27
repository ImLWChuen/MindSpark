import { useEffect, useState } from 'react';
import { Circle, Lightbulb, Volume2 } from 'lucide-react';
import {
  TIER_EXPERIENCE_CONFIG,
  type ActivityQuestion,
  type ActivityType,
  type DevelopmentalTier,
} from '@shared/models/index.js';
import type { AnswerEvaluation } from '@service/learning_engine/index.js';
import { speakPrompt, stopSpeech } from './audioPrompt.js';

export interface ActivityQuestionViewProps {
  activityType: ActivityType;
  question: ActivityQuestion;
  audioEnabled: boolean;
  disabled: boolean;
  lastEvaluation: AnswerEvaluation | null;
  disabledOptionIds?: string[];
  developmentalTier?: DevelopmentalTier;
  zeroTextMode?: boolean;
  liveTeacherHint?: string | null;
  onSelectOption: (optionId: string, hasOptionAudio?: boolean) => void;
}

const ACTIVITY_TYPE_BADGE: Record<ActivityType, string> = {
  LITERACY: 'Literacy • Match the Letter or Word',
  NUMERACY: 'Numeracy • Count & Compare',
  VISUAL_MATCHING: 'Visual Matching • Pair the Picture',
};

export function ActivityQuestionView({
  activityType,
  question,
  audioEnabled,
  disabled,
  lastEvaluation,
  disabledOptionIds = [],
  developmentalTier = 'PRIMARY',
  zeroTextMode = false,
  liveTeacherHint = null,
  onSelectOption,
}: ActivityQuestionViewProps) {
  const spokenPrompt = question.promptAudioText ?? question.promptText;
  const tierConfig = TIER_EXPERIENCE_CONFIG[developmentalTier];
  const promptWords = question.promptText.split(/\s+/).filter(Boolean);
  const [highlightedWordIdx, setHighlightedWordIdx] = useState<number>(-1);

  useEffect(() => {
    if (audioEnabled) {
      speakPrompt(spokenPrompt, true);
    } else {
      stopSpeech();
    }

    // Synchronized word highlighting for Primary tier while narration is active
    let timer: number | undefined;
    if (audioEnabled && tierConfig.wordHighlightingDefault && promptWords.length > 0) {
      let idx = 0;
      setHighlightedWordIdx(0);
      timer = window.setInterval(() => {
        idx += 1;
        if (idx >= promptWords.length) {
          setHighlightedWordIdx(-1);
          if (timer) window.clearInterval(timer);
        } else {
          setHighlightedWordIdx(idx);
        }
      }, 360);
    } else {
      setHighlightedWordIdx(-1);
    }

    return () => {
      stopSpeech();
      if (timer) window.clearInterval(timer);
    };
  }, [question.id, spokenPrompt, audioEnabled, tierConfig.wordHighlightingDefault]);

  function handleReplayAudio() {
    speakPrompt(spokenPrompt, audioEnabled);
  }

  function handleOptionClick(optionId: string, optionAudio?: string) {
    if (disabled || disabledOptionIds.includes(optionId)) return;
    const hasOptionAudio = Boolean(audioEnabled && optionAudio);
    if (hasOptionAudio && optionAudio) {
      speakPrompt(optionAudio, true, true);
    }
    onSelectOption(optionId, hasOptionAudio);
  }

  const showScaffoldHint = Boolean(
    liveTeacherHint || (lastEvaluation?.showScaffoldedHint && question.hintText),
  );
  const hintCopy = liveTeacherHint || question.hintText || 'Look closely at the picture cue.';

  return (
    <section
      className={`lp-question-stage lp-type-${activityType.toLowerCase()}`}
      aria-label="Learning question"
      data-dev-tier={developmentalTier}
    >
      <div className="lp-question-meta lp-secondary-chrome">
        <span className="lp-type-pill">{ACTIVITY_TYPE_BADGE[activityType]}</span>
        {audioEnabled && (
          <button
            type="button"
            className="btn lp-audio-btn ms-icon-inline"
            onClick={handleReplayAudio}
            aria-label="Replay question audio"
          >
            <Volume2 size={18} strokeWidth={2} aria-hidden="true" />
            <span>Listen Again</span>
          </button>
        )}
      </div>

      {!zeroTextMode ? (
        <>
          <h2 className="lp-prompt-text">{question.promptText}</h2>
          {tierConfig.wordHighlightingDefault && highlightedWordIdx >= 0 && (
            <div
              aria-hidden="true"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: '6px',
                marginBottom: '10px',
                fontSize: '0.95rem',
              }}
            >
              {promptWords.map((word, idx) => (
                <span
                  key={`${word}-${idx}`}
                  className={idx === highlightedWordIdx ? 'lp-word-highlight' : undefined}
                >
                  {word}
                </span>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="lp-prompt-text" style={{ fontSize: '0.95rem', color: 'var(--lp-muted)' }}>
          <span className="pr-sr-only">{question.promptText}</span>
          {audioEnabled && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleReplayAudio}
              aria-label="Replay question audio"
              style={{ minHeight: '64px', minWidth: '64px' }}
            >
              <Volume2 size={24} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {question.promptVisual && (
        <div className={`lp-visual-cue lp-visual-${activityType.toLowerCase()}`} aria-hidden="true">
          {question.promptVisual}
        </div>
      )}

      {showScaffoldHint && (
        <div
          role="note"
          aria-live="polite"
          data-testid="scaffolded-hint-banner"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '12px',
            background: '#E8F9FF',
            border: '1px solid #0066CC',
            color: '#172033',
            marginBottom: '12px',
            fontWeight: 600,
          }}
        >
          <Lightbulb size={18} aria-hidden="true" />
          <span>{liveTeacherHint ? `Teacher hint: ${hintCopy}` : `Helpful hint: ${hintCopy}`}</span>
        </div>
      )}

      <div
        className={`lp-options-grid lp-options-count-${Math.min(question.options.length, 4)}`}
        role="group"
        aria-label="Answer choices"
      >
        {question.options.map((option) => {
          const isSelected = lastEvaluation?.selectedOptionId === option.id;
          const isCorrectChoice =
            lastEvaluation?.shouldAdvance && option.id === question.correctOptionId;
          const isNeutralDisabled = disabledOptionIds.includes(option.id) && !isCorrectChoice;

          let stateClass = '';
          if (isCorrectChoice) {
            stateClass = 'lp-option-correct';
          } else if (isNeutralDisabled) {
            stateClass = 'lp-option-neutral-disabled';
          }

          return (
            <button
              key={option.id}
              type="button"
              className={`lp-option-card ${stateClass}`}
              disabled={disabled || isNeutralDisabled}
              onClick={() => handleOptionClick(option.id, option.audioText)}
              style={{
                minHeight: `${tierConfig.minTouchTargetPx}px`,
                minWidth: `${tierConfig.minTouchTargetPx}px`,
                ...(activityType === 'VISUAL_MATCHING' && option.colorHex
                  ? { borderColor: option.colorHex }
                  : {}),
              }}
              aria-label={zeroTextMode && option.visualSymbol ? option.label : undefined}
              aria-pressed={isSelected}
              aria-disabled={disabled || isNeutralDisabled}
            >
              {option.visualSymbol && (
                <span className="lp-option-symbol" aria-hidden="true">
                  {option.visualSymbol}
                </span>
              )}
              {(!zeroTextMode || !option.visualSymbol) && (
                <span className="lp-option-label">{option.label}</span>
              )}
              {isNeutralDisabled && (
                <span className="lp-option-neutral-badge ms-icon-inline" aria-label="Already tried">
                  <Circle size={12} strokeWidth={2.2} aria-hidden="true" />
                  <span>Tried</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
