/**
 * client/src/ui/learning_player
 * Responsibility: Distraction-free, high-contrast touch learning player (>=64px targets,
 * no flashing, mutable audio/animation) for completing assigned activities (UC-10).
 */
export const UI_LEARNING_PLAYER_PACKAGE = 'ui.learning_player';

export {
    LearningPlayer,
    type LearningCompletionPayload,
    type LearningPlayerProps,
} from './LearningPlayer.js';
export {
    ActivityQuestionView,
    type ActivityQuestionViewProps,
} from './ActivityQuestionView.js';