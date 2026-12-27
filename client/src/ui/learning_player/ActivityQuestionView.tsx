import { useEffect, useMemo, useState } from 'react';
import { Circle, Lightbulb, RotateCcw, Volume2 } from 'lucide-react';
import {
  TIER_EXPERIENCE_CONFIG,
  type ActivityQuestion,
  type ActivityType,
  type DevelopmentalTier,
  type LearnerAccommodations,
} from '@shared/models/index.js';
import type { AnswerEvaluation } from '@service/learning_engine/index.js';
import { speakPrompt, stopSpeech } from './audioPrompt.js';

export interface ActivityQuestionViewProps {
  activityType: ActivityType;
  question: ActivityQuestion;
  audioEnabled: boolean;
  narrationVolume?: number;
  disabled: boolean;
  lastEvaluation: AnswerEvaluation | null;
  disabledOptionIds?: string[];
  developmentalTier?: DevelopmentalTier;
  zeroTextMode?: boolean;
  accommodations?: LearnerAccommodations;
  liveTeacherHint?: string | null;
  onSelectOption: (optionId: string, hasOptionAudio?: boolean) => void;
}

const ACTIVITY_TYPE_BADGE: Record<ActivityType, string> = {
  LITERACY: 'Literacy · Match the Letter or Word',
  NUMERACY: 'Numeracy · Count & Compare',
  VISUAL_MATCHING: 'Visual Matching · Pair the Picture',
};

interface WordSpan {
  word: string;
  start: number;
  end: number;
}

function buildWordSpans(text: string): WordSpan[] {
  const spans: WordSpan[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    spans.push({
      word: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
    match = regex.exec(text);
  }
  return spans;
}

export function ActivityQuestionView({
  activityType,
  question,
  audioEnabled,
  narrationVolume = 80,
  disabled,
  lastEvaluation,
  disabledOptionIds = [],
  developmentalTier = 'PRIMARY',
  zeroTextMode = false,
  accommodations,
  liveTeacherHint = null,
  onSelectOption,
}: ActivityQuestionViewProps) {
  const displayPromptText =
    accommodations?.simplifiedWording && question.simplifiedPromptText
      ? question.simplifiedPromptText
      : question.promptText;
  const spokenPrompt = question.promptAudioText ?? displayPromptText;
  const tierConfig = TIER_EXPERIENCE_CONFIG[developmentalTier];
  const wordSpans = useMemo(() => buildWordSpans(displayPromptText), [displayPromptText]);
  const [highlightedWordIdx, setHighlightedWordIdx] = useState<number>(-1);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [dragHoverDrop, setDragHoverDrop] = useState<boolean>(false);

  const shouldSpeakQuestion = audioEnabled && (accommodations?.spokenInstructions ?? true);

  const visibleOptions = useMemo(() => {
    if (!accommodations?.reducedAnswerChoices || question.options.length <= 2) {
      return question.options;
    }
    const correctOpt = question.options.find((o) => o.id === question.correctOptionId);
    const firstDistractor = question.options.find((o) => o.id !== question.correctOptionId);
    if (!correctOpt || !firstDistractor) return question.options.slice(0, 2);
    // Preserve deterministic original sequence among the two kept options
    return question.options.filter(
      (opt) => opt.id === correctOpt.id || opt.id === firstDistractor.id,
    );
  }, [accommodations?.reducedAnswerChoices, question.correctOptionId, question.options]);

  function triggerPromptSpeech() {
    setPlaybackNotice(null);
    setHighlightedWordIdx(-1);
    const result = speakPrompt(spokenPrompt, true, true, {
      volume: narrationVolume,
      onWordBoundary: (charIndex) => {
        if (!tierConfig.wordHighlightingDefault) return;
        const idx = wordSpans.findIndex((span) => charIndex >= span.start && charIndex < span.end);
        if (idx >= 0) {
          setHighlightedWordIdx(idx);
        }
      },
      onEnd: () => {
        setHighlightedWordIdx(-1);
      },
      onError: () => {
        setHighlightedWordIdx(-1);
        setPlaybackNotice('Spoken audio unavailable right now. Text instructions stay visible.');
      },
    });
    if (
      !result.started &&
      result.reason &&
      result.reason !== 'disabled' &&
      result.reason !== 'empty'
    ) {
      setPlaybackNotice('Spoken audio unavailable right now. Text instructions stay visible.');
    }
  }

  useEffect(() => {
    setHighlightedWordIdx(-1);
    setPlaybackNotice(null);
    if (shouldSpeakQuestion) {
      triggerPromptSpeech();
    } else {
      stopSpeech();
    }
    return () => {
      stopSpeech();
    };
  }, [
    question.id,
    spokenPrompt,
    shouldSpeakQuestion,
    narrationVolume,
    tierConfig.wordHighlightingDefault,
  ]);

  function handleReplayAudio() {
    if (!audioEnabled) return;
    triggerPromptSpeech();
  }

  function handleOptionClick(optionId: string, optionAudio?: string) {
    if (disabled || disabledOptionIds.includes(optionId)) return;
    const hasOptionAudio = Boolean(audioEnabled && optionAudio);
    if (hasOptionAudio && optionAudio) {
      speakPrompt(optionAudio, true, true, { volume: narrationVolume });
    }
    onSelectOption(optionId, hasOptionAudio);
  }

  const showScaffoldHint = Boolean(
    liveTeacherHint || (lastEvaluation?.showScaffoldedHint && question.hintText),
  );
  const hintCopy = liveTeacherHint || question.hintText || 'Look closely at the picture cue.';
  const showRepeatButton = audioEnabled && (accommodations?.repeatInstructions ?? true);
  const allowOptionalDrag =
    !disabled &&
    Boolean(accommodations?.optionalDragInteraction) &&
    !accommodations?.tapOnlyInteraction;

  return (
    <section
      className={`lp-question-stage lp-type-${activityType.toLowerCase()}`}
      aria-label="Learning question"
      data-dev-tier={developmentalTier}
    >
      <div className="lp-question-meta lp-secondary-chrome">
        <span className="lp-type-pill">{ACTIVITY_TYPE_BADGE[activityType]}</span>
        {showRepeatButton && (
          <button
            type="button"
            className="btn lp-audio-btn ms-icon-inline"
            onClick={handleReplayAudio}
            aria-label="Replay question audio"
          >
            <Volume2 size={18} strokeWidth={2} aria-hidden="true" />
            <span>{accommodations?.repeatInstructions ? 'Listen Again' : 'Replay Audio'}</span>
          </button>
        )}
      </div>

      {playbackNotice && (
        <div role="status" className="lp-tts-fallback-note">
          {playbackNotice}
        </div>
      )}

      {!zeroTextMode ? (
        <>
          <h2 className="lp-prompt-text">{displayPromptText}</h2>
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
              {wordSpans.map((span, idx) => (
                <span
                  key={`${span.word}-${idx}`}
                  className={idx === highlightedWordIdx ? 'lp-word-highlight' : undefined}
                >
                  {span.word}
                </span>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="lp-prompt-text" style={{ fontSize: '0.95rem', color: 'var(--lp-muted)' }}>
          <span className="pr-sr-only">{displayPromptText}</span>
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

      {question.promptVisual && accommodations?.visualPrompts !== false && (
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

      {allowOptionalDrag && (
        <div
          className={`lp-drag-drop-zone ${dragHoverDrop ? 'lp-drag-drop-zone--active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragHoverDrop(true);
          }}
          onDragLeave={() => setDragHoverDrop(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragHoverDrop(false);
            const droppedId = e.dataTransfer?.getData('text/plain');
            if (droppedId) {
              const found = visibleOptions.find((o) => o.id === droppedId);
              if (found) handleOptionClick(found.id, found.audioText);
            }
          }}
        >
          <RotateCcw size={15} aria-hidden="true" />
          <span>Tap an answer card below or drag your chosen card here</span>
        </div>
      )}

      <div
        className={`lp-options-grid lp-options-count-${Math.min(visibleOptions.length, 4)}`}
        role="group"
        aria-label="Answer choices"
      >
        {visibleOptions.map((option) => {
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
              draggable={allowOptionalDrag && !isNeutralDisabled}
              onDragStart={(e) => {
                if (!allowOptionalDrag) return;
                e.dataTransfer?.setData('text/plain', option.id);
              }}
              className={`lp-option-card ${stateClass}`}
              disabled={disabled || isNeutralDisabled}
              onClick={() => handleOptionClick(option.id, option.audioText)}
              style={{
                minHeight: `${Math.max(48, tierConfig.minTouchTargetPx)}px`,
                minWidth: `${Math.max(48, tierConfig.minTouchTargetPx)}px`,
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
