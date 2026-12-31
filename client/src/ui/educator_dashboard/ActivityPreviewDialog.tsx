import { useRef, useState } from 'react';
import { Check, Lightbulb, Play } from 'lucide-react';
import {
  getActivityQuestionCount,
  isActivitySummaryOnly,
  LEARNING_STAGE_CONFIG,
  resolveActivityLearningStage,
  type Activity,
  type ActivityQuestion,
  type DifficultyLevel,
} from '@shared/models/index.js';
import { useDialogFocus } from '@ui/motion/index.js';
import {
  ActivityCoverArt,
  isPictureOnlyLabel,
  OptionArtwork,
  PictureLabel,
  PromptVisualStage,
} from '@ui/learning_player/artwork/index.js';
import '@ui/learning_player/LearningPlayer.css';
import { TutorialPreviewDialog } from './TutorialPreviewDialog.js';
import './ActivityPreview.css';

const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};
const DIFFICULTIES = Object.keys(DIFFICULTY_LABELS) as DifficultyLevel[];

function PreviewQuestion({
  activity,
  question,
  number,
}: {
  activity: Activity;
  question: ActivityQuestion;
  number: number;
}) {
  const tier = LEARNING_STAGE_CONFIG[resolveActivityLearningStage(activity)].defaultTier;
  return (
    <li className="ms-prev-question">
      <h3 className="ms-prev-prompt">
        <span className="ms-prev-number">{number}</span>
        <span>{question.promptText}</span>
      </h3>
      {question.promptVisual && (
        <PromptVisualStage
          promptVisual={question.promptVisual}
          activityType={activity.type}
          tier={tier}
          compact
        />
      )}
      <ul className="ms-prev-options">
        {question.options.map((option) => {
          const isCorrect = option.id === question.correctOptionId;
          return (
            <li
              key={option.id}
              className={`ms-prev-option${isCorrect ? ' ms-prev-option--correct' : ''}`}
            >
              {(option.visualSymbol || option.colorHex) && (
                <OptionArtwork
                  visualSymbol={option.visualSymbol}
                  label={option.label}
                  colorHex={option.colorHex}
                  size={84}
                />
              )}
              <span className="ms-prev-option-label">
                {isPictureOnlyLabel(option.label) ? (
                  <PictureLabel label={option.label} size={44} />
                ) : (
                  option.label
                )}
              </span>
              {isCorrect && (
                <span className="ms-prev-answer">
                  <Check size={16} strokeWidth={3} aria-hidden="true" />
                  Answer
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {question.hintText && (
        <p className="ms-prev-hint">
          <Lightbulb size={20} strokeWidth={2.2} aria-hidden="true" />
          <span>
            <strong>Hint:</strong> {question.hintText} (Max retries: {question.maxRetries})
          </span>
        </p>
      )}
    </li>
  );
}

export interface ActivityPreviewDialogProps {
  activity: Activity;
  initialDifficulty: DifficultyLevel;
  isHydrating?: boolean;
  hydrationError?: string | null;
  onRetryHydration?: () => void;
  onClose: () => void;
  onAssign: () => void;
}

export function ActivityPreviewDialog({
  activity,
  initialDifficulty,
  isHydrating = false,
  hydrationError = null,
  onRetryHydration,
  onClose,
  onAssign,
}: ActivityPreviewDialogProps) {
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(initialDifficulty);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ containerRef: dialogRef, onClose });

  const stage = LEARNING_STAGE_CONFIG[resolveActivityLearningStage(activity)];
  const questions = activity.questionsByDifficulty[difficulty] ?? [];

  return (
    <>
      <div
        className="ms-legal-modal-backdrop ms-activity-dialog-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-activity-title"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ms-legal-modal ms-prev-modal" ref={dialogRef} tabIndex={-1}>
          <ActivityCoverArt activity={activity} className="ms-prev-cover" decorative wide />

          <div className="ms-prev-body">
            <span className="ms-cat-code-tag">
              {activity.code} · {stage.label} (Ages {activity.ageRange ?? stage.defaultAgeRange})
            </span>
            <h2 id="preview-activity-title" className="ms-prev-title">
              {activity.title}
            </h2>
            <p className="ms-prev-desc">{activity.description}</p>
            {activity.learningObjectives && activity.learningObjectives.length > 0 && (
              <ul className="ms-prev-objectives">
                {activity.learningObjectives.map((objective) => (
                  <li key={objective}>{objective}</li>
                ))}
              </ul>
            )}

            <div className="ms-prev-tabs" role="group" aria-label="Difficulty">
              {DIFFICULTIES.map((level) => (
                <button
                  key={level}
                  type="button"
                  className={`ms-cat-btn ${
                    difficulty === level ? 'ms-cat-btn--primary' : 'ms-cat-btn--secondary'
                  }`}
                  aria-pressed={difficulty === level}
                  disabled={!activity.supportedDifficulties.includes(level)}
                  onClick={() => setDifficulty(level)}
                >
                  {DIFFICULTY_LABELS[level]} ({getActivityQuestionCount(activity, level)})
                </button>
              ))}
            </div>

            {isHydrating && questions.length === 0 ? (
              <p className="ms-prev-desc" role="status" aria-busy="true">
                Loading activity questions…
              </p>
            ) : (hydrationError || isActivitySummaryOnly(activity)) && questions.length === 0 ? (
              <div
                role="alert"
                className="ms-alert-error"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginTop: '12px',
                }}
              >
                <span>
                  {hydrationError ??
                    'Could not load activity questions. Check your connection and try again.'}
                </span>
                {onRetryHydration && (
                  <button
                    type="button"
                    className="ms-cat-btn ms-cat-btn--secondary"
                    onClick={onRetryHydration}
                  >
                    Retry
                  </button>
                )}
              </div>
            ) : questions.length === 0 ? (
              <p className="ms-prev-desc">
                No questions defined for {DIFFICULTY_LABELS[difficulty]}.
              </p>
            ) : (
              <ol className="ms-prev-questions">
                {questions.map((question, idx) => (
                  <PreviewQuestion
                    key={question.id}
                    activity={activity}
                    question={question}
                    number={idx + 1}
                  />
                ))}
              </ol>
            )}
          </div>

          <div className="ms-prev-footer">
            <button
              type="button"
              className="ms-cat-btn ms-cat-btn--secondary"
              onClick={() => setTutorialOpen(true)}
            >
              <Play size={17} fill="currentColor" aria-hidden="true" />
              <span>Watch tutorial</span>
            </button>
            <span className="ms-prev-footer-gap" />
            <button type="button" className="ms-cat-btn ms-cat-btn--secondary" onClick={onClose}>
              Close
            </button>
            <button type="button" className="ms-cat-btn ms-cat-btn--primary" onClick={onAssign}>
              Assign activity
            </button>
          </div>
        </div>
      </div>
      {tutorialOpen && (
        <TutorialPreviewDialog activity={activity} onClose={() => setTutorialOpen(false)} />
      )}
    </>
  );
}
