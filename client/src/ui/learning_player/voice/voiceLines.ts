import type { ActivityQuestion } from '@shared/models/index.js';
import { evaluateAnswer } from '@service/learning_engine/evaluator.js';
import { listTutorialVoiceLines } from '../howToPlayScript.js';
import { PRAISE_LINES } from './praiseLines.js';

interface VoicedActivity {
  title: string;
  description: string;
  questionsByDifficulty: Partial<Record<string, ActivityQuestion[]>>;
}

/** What the player can say about a question, taken from the evaluator so the wording matches. */
function listQuestionLines(question: ActivityQuestion): string[] {
  const wrong = question.options.find((o) => o.id !== question.correctOptionId);
  const lines = [
    question.promptAudioText ?? question.promptText,
    ...(question.promptAudioText ? [] : [question.simplifiedPromptText ?? '']),
    ...question.options.map((option) => option.audioText ?? ''),
  ];
  if (wrong) {
    lines.push(
      evaluateAnswer({ ...question, maxRetries: 1 }, wrong.id, 0).feedbackMessage,
      evaluateAnswer({ ...question, maxRetries: 0 }, wrong.id, 0).feedbackMessage,
    );
  }
  return lines;
}

/** Every fixed English line a learner can hear. */
export function listVoiceLines(activities: readonly VoicedActivity[]): string[] {
  const lines = [
    ...listTutorialVoiceLines(),
    ...PRAISE_LINES.en,
    // DEFAULT_EDUCATOR_PRAISE, written out because that service only loads in a browser
    'Keep going at your own pace. You are doing great!',
    'How do you feel after finishing? Choose Happy, Calm, Tired, Frustrated, or Need a break, or skip.',
  ];
  for (const activity of activities) {
    lines.push(`${activity.title}. ${activity.description}`);
    for (const questions of Object.values(activity.questionsByDifficulty)) {
      lines.push(...(questions ?? []).flatMap(listQuestionLines));
    }
  }
  return [...new Set(lines.map((line) => line.trim()).filter(Boolean))];
}
