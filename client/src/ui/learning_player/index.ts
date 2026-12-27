export const UI_LEARNING_PLAYER_PACKAGE = 'ui.learning_player';

export {
  LearningPlayer,
  type LearningCompletionPayload,
  type LearningPlayerProps,
} from './LearningPlayer.js';
export { ActivityQuestionView, type ActivityQuestionViewProps } from './ActivityQuestionView.js';
export { CalmCornerModal, type CalmCornerModalProps } from './CalmCornerModal.js';
export { GlobalPauseOverlay, type GlobalPauseOverlayProps } from './GlobalPauseOverlay.js';
export {
  LearnerQuickEntryModal,
  type LearnerQuickEntryModalProps,
} from './LearnerQuickEntryModal.js';
export { speakPrompt, stopSpeech } from './audioPrompt.js';
export { resolveLearnerTheme, type ResolvedLearnerTheme } from './learnerTheme.js';
