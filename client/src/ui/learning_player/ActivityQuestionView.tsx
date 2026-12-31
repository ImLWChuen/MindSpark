import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  Circle,
  Lightbulb,
  RotateCcw,
  Shapes,
  Volume2,
} from 'lucide-react';
import {
  TIER_EXPERIENCE_CONFIG,
  type ActivityQuestion,
  type ActivityType,
  type DevelopmentalTier,
  type LearnerAccommodations,
} from '@shared/models/index.js';
import type { AnswerEvaluation } from '@service/learning_engine/index.js';
import {
  isPictureOnlyLabel,
  OptionArtwork,
  PictureLabel,
  PromptVisualStage,
} from './artwork/index.js';
import { speakPrompt, stopSpeech } from './audioPrompt.js';

export interface ActivityQuestionViewProps {
  activityType: ActivityType;
  question: ActivityQuestion;
  audioEnabled: boolean;
  /** When false (e.g. Calm Mode active without Audio Required), suppresses automatic playback on load while keeping Listen Again active. */
  autoPlayAudio?: boolean;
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

const ACTIVITY_TYPE_META: Record<ActivityType, { label: string; category: string }> = {
  LITERACY: { label: 'Literacy', category: 'Match the Letter or Word' },
  NUMERACY: { label: 'Numeracy', category: 'Count and Compare' },
  VISUAL_MATCHING: { label: 'Visual Matching', category: 'Pair the Picture' },
};

function CategoryIcon({ type }: { type: ActivityType }) {
  if (type === 'LITERACY') return <BookOpen size={15} strokeWidth={2.2} aria-hidden="true" />;
  if (type === 'NUMERACY') return <Calculator size={15} strokeWidth={2.2} aria-hidden="true" />;
  return <Shapes size={15} strokeWidth={2.2} aria-hidden="true" />;
}

interface WordSpan {
  word: string;
  start: number;
  end: number;
  speakable: boolean;
}

function buildWordSpans(text: string): WordSpan[] {
  const spans: WordSpan[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    const word = match[0];
    const core = word.replace(/^["“”'‘’([{]+/, '').replace(/[.,!?;:"“”'‘’)\]}]+$/, '');
    const speakable = Boolean(core) && !/^[-–—|•·/]+$/.test(core);
    spans.push({
      word,
      start: match.index,
      end: match.index + word.length,
      speakable,
    });
    match = regex.exec(text);
  }
  return spans;
}

function resolveWordSpanIndex(
  spans: WordSpan[],
  charIndex: number,
  spokenText: string,
  displayText: string,
): number {
  if (spans.length === 0) return -1;
  // When spoken audio text differs from visible text (e.g. simplified wording or custom promptAudioText),
  // map spoken progress proportionally across the visible speakable words.
  if (spokenText.trim() !== displayText.trim() && spokenText.length > 0) {
    const speakableIndices = spans
      .map((s, idx) => (s.speakable ? idx : -1))
      .filter((idx) => idx >= 0);
    if (speakableIndices.length === 0) return -1;
    const ratio = Math.max(0, Math.min(0.999999, charIndex / spokenText.length));
    return speakableIndices[Math.floor(ratio * speakableIndices.length)];
  }

  // Exact match on speakable token
  const exact = spans.findIndex(
    (span) => span.speakable && charIndex >= span.start && charIndex < span.end,
  );
  if (exact >= 0) return exact;

  // If boundary landed on whitespace or a bare separator like "-", snap to the nearest speakable word
  const nextSpeakable = spans.findIndex((span) => span.speakable && span.start >= charIndex);
  if (nextSpeakable >= 0) return nextSpeakable;

  for (let i = spans.length - 1; i >= 0; i -= 1) {
    if (spans[i].speakable) return i;
  }
  return -1;
}

export function ActivityQuestionView({
  activityType,
  question,
  audioEnabled,
  autoPlayAudio = true,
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
  // Follow-along highlight bar tracks the exact spoken transcript so highlighted words never
  // diverge in vocabulary or punctuation/emoji count from the recorded audio clip.
  const wordSpans = useMemo(() => buildWordSpans(spokenPrompt), [spokenPrompt]);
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
        const idx = resolveWordSpanIndex(wordSpans, charIndex, spokenPrompt, spokenPrompt);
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
    if (shouldSpeakQuestion && autoPlayAudio) {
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
    autoPlayAudio,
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
  const typeMeta = ACTIVITY_TYPE_META[activityType];

  return (
    <section
      className={`lp-question-stage lp-type-${activityType.toLowerCase()}`}
      aria-label="Learning question"
      data-dev-tier={developmentalTier}
    >
      <div className="lp-question-meta lp-secondary-chrome">
        <span className="lp-type-pill ms-icon-inline">
          <CategoryIcon type={activityType} />
          <span>
            {typeMeta.label} · {typeMeta.category}
          </span>
        </span>
        {showRepeatButton && (
          <button
            type="button"
            className="btn lp-audio-btn ms-icon-inline"
            onClick={handleReplayAudio}
            aria-label="Replay question audio"
          >
            <Volume2 size={24} strokeWidth={2.4} aria-hidden="true" />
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
            <div className="lp-word-sync-bar" aria-hidden="true">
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
        <div className="lp-prompt-text lp-zero-text-prompt">
          <span className="lp-sr-only">{displayPromptText}</span>
          {audioEnabled && (
            <button
              type="button"
              className="btn btn-primary lp-zero-text-audio-btn"
              onClick={handleReplayAudio}
              aria-label="Replay question audio"
            >
              <Volume2 size={28} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {question.promptVisual && accommodations?.visualPrompts !== false && (
        <PromptVisualStage
          promptVisual={question.promptVisual}
          activityType={activityType}
          tier={developmentalTier}
        />
      )}

      {showScaffoldHint && (
        <div
          role="note"
          aria-live="polite"
          data-testid="scaffolded-hint-banner"
          className="lp-hint-banner"
        >
          <span className="lp-hint-icon" aria-hidden="true">
            <Lightbulb size={26} strokeWidth={2.4} />
          </span>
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
          } else if (isSelected) {
            stateClass = 'lp-option-selected';
          }

          const hasIllustration = Boolean(option.visualSymbol || option.colorHex);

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
              }}
              aria-label={zeroTextMode && option.visualSymbol ? option.label : undefined}
              aria-pressed={isSelected}
              aria-disabled={disabled || isNeutralDisabled}
            >
              {hasIllustration && (
                <span className="lp-option-artwork-wrap" aria-hidden="true">
                  <OptionArtwork
                    visualSymbol={option.visualSymbol}
                    label={option.label}
                    colorHex={option.colorHex}
                    size={
                      developmentalTier === 'KINDERGARTEN'
                        ? 132
                        : developmentalTier === 'TEEN'
                          ? 88
                          : 116
                    }
                  />
                </span>
              )}

              {(!zeroTextMode || !option.visualSymbol) && (
                <span className="lp-option-label">
                  {isPictureOnlyLabel(option.label) ? (
                    <PictureLabel label={option.label} />
                  ) : (
                    option.label
                  )}
                </span>
              )}

              {isCorrectChoice && (
                <span className="lp-option-status-badge lp-option-status-badge--correct ms-icon-inline">
                  <CheckCircle2 size={14} strokeWidth={2.4} aria-hidden="true" />
                  <span>Correct</span>
                </span>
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
