import { resolveActivityLearningStage, type Activity } from '@shared/models/index.js';
import { HowToPlayDialog } from '@ui/learning_player/HowToPlayDialog.js';
import '@ui/learning_player/LearningPlayer.css';

const LEARNER_THEME = {
  'data-sensory-theme': 'soft_cream',
  'data-sensory-font': 'Atkinson',
  'data-dev-tier': 'PRIMARY',
};

/** Lets an educator walk through the exact tutorial a learner will get. Nothing is saved. */
export function TutorialPreviewDialog({
  activity,
  onClose,
}: {
  activity: Activity;
  onClose: () => void;
}) {
  // Teen learners get the calmer version without Sparky, so show the educator the same one
  const isTeen = resolveActivityLearningStage(activity) === 'SECONDARY';
  return (
    <HowToPlayDialog
      heading="Tutorial preview: this is what the learner sees"
      headerAction={
        <button type="button" className="btn" onClick={onClose}>
          Close preview
        </button>
      }
      themeProps={LEARNER_THEME}
      activity={activity}
      tier={isTeen ? 'TEEN' : 'PRIMARY'}
      audioEnabled
      onFinish={onClose}
    />
  );
}
