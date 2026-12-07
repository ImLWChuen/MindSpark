import { useEffect } from 'react';
import type { ActivityQuestion, ActivityType } from '@shared/models/index.js';
import type { AnswerEvaluation } from '@service/learning_engine/index.js';
import { speakPrompt, stopSpeech } from './audioPrompt.js';

export interface ActivityQuestionViewProps {
    activityType: ActivityType;
    question: ActivityQuestion;
    audioEnabled: boolean;
    disabled: boolean;
    lastEvaluation: AnswerEvaluation | null;
    onSelectOption: (optionId: string) => void;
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
    onSelectOption,
}: ActivityQuestionViewProps) {
    const spokenPrompt = question.promptAudioText ?? question.promptText;

    useEffect(() => {
        if (audioEnabled) {
            speakPrompt(spokenPrompt, true);
        } else {
            stopSpeech();
        }
        return () => {
            stopSpeech();
        };
    }, [question.id, spokenPrompt, audioEnabled]);

    function handleReplayAudio() {
        speakPrompt(spokenPrompt, audioEnabled);
    }

    function handleOptionClick(optionId: string, optionAudio?: string) {
        if (disabled) return;
        if (audioEnabled && optionAudio) {
            speakPrompt(optionAudio, true);
        }
        onSelectOption(optionId);
    }

    return (
        <section
            className={`lp-question-stage lp-type-${activityType.toLowerCase()}`}
            aria-label="Learning question"
        >
            <div className="lp-question-meta">
                <span className="lp-type-pill">{ACTIVITY_TYPE_BADGE[activityType]}</span>
                {audioEnabled && (
                    <button
                        type="button"
                        className="btn lp-audio-btn"
                        onClick={handleReplayAudio}
                        aria-label="Replay question audio"
                    >
                        <span aria-hidden="true">🔊</span>
                        <span>Listen Again</span>
                    </button>
                )}
            </div>

            <h2 className="lp-prompt-text">{question.promptText}</h2>

            {question.promptVisual && (
                <div
                    className={`lp-visual-cue lp-visual-${activityType.toLowerCase()}`}
                    aria-hidden="true"
                >
                    {question.promptVisual}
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
                    const isWrongAttempt = isSelected && lastEvaluation && !lastEvaluation.isCorrect;

                    let stateClass = '';
                    if (isCorrectChoice) {
                        stateClass = 'lp-option-correct';
                    } else if (isWrongAttempt) {
                        stateClass = 'lp-option-retry';
                    }

                    return (
                        <button
                            key={option.id}
                            type="button"
                            className={`lp-option-card ${stateClass}`}
                            disabled={disabled}
                            onClick={() => handleOptionClick(option.id, option.audioText)}
                            style={
                                activityType === 'VISUAL_MATCHING' && option.colorHex
                                    ? { borderColor: option.colorHex }
                                    : undefined
                            }
                            aria-pressed={isSelected}
                        >
                            {option.visualSymbol && (
                                <span className="lp-option-symbol" aria-hidden="true">
                                    {option.visualSymbol}
                                </span>
                            )}
                            <span className="lp-option-label">{option.label}</span>
                        </button>
                    );
                })}
            </div>
        </section>
    );
}