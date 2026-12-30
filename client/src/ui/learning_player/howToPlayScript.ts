import type { Activity } from '@shared/models/index.js';
import {
  LESSON_BY_CODE,
  LESSON_BY_TYPE,
  text,
  type DemoQuestion,
  type Lesson,
  type LocalText,
} from './howToPlayLessons.js';

export type { DemoCue, DemoQuestion, LocalText } from './howToPlayLessons.js';

/** What the tutorial needs to know to show the right lesson */
export type TutorialActivity = Pick<Activity, 'code' | 'type' | 'title'>;

/** One moment of the tutorial video. The picture always matches the line being spoken. */
export interface Shot {
  id: string;
  line: LocalText;
  scene: 'TITLE' | 'DEMO';
  /** What to draw attention to while the line plays */
  focus?: 'CUE' | 'ANSWER';
  /** How many pictures have been counted so far */
  counted?: number;
  showOptions?: boolean;
  hand?: boolean;
  answered?: boolean;
  /** Teaching moments that get the learner's extra response time */
  linger?: boolean;
  minMs: number;
}

export interface HowToPlayScript {
  watch: DemoQuestion;
  tryIt: DemoQuestion;
  shots: Shot[];
}

export const INTRO_LINE = text('Hi! Watch me play!', 'Hai! Tengok saya bermain!');
/** Teen screens have no mascot, so nobody introduces themselves */
export const TEEN_INTRO_LINE = text('Here is how to play.', 'Begini cara bermain.');
export const TRY_AGAIN_LINE = text(
  'Good try! Tap the glowing one.',
  'Cubaan yang bagus! Sentuh yang bercahaya.',
);
export const READY_LINE = text("You did it! Now let's play!", 'Kamu berjaya! Jom bermain!');
const YES_LINE = text('Yes!', 'Ya!');

function buildShots({ ask, count = [], think, tap }: Lesson): Shot[] {
  const counted = count.length || undefined;
  return [
    { id: 'intro', line: INTRO_LINE, scene: 'TITLE', minMs: 1400 },
    { id: 'ask', line: ask, scene: 'DEMO', focus: 'CUE', linger: true, minMs: 1800 },
    ...count.map((line, idx): Shot => ({
      id: `count-${idx + 1}`,
      line,
      scene: 'DEMO',
      focus: 'CUE',
      counted: idx + 1,
      minMs: 850,
    })),
    ...(think
      ? [
          {
            id: 'think',
            line: think,
            scene: 'DEMO',
            focus: 'ANSWER',
            showOptions: true,
            minMs: 1500,
          } satisfies Shot,
        ]
      : []),
    {
      id: 'tap',
      line: tap,
      scene: 'DEMO',
      focus: 'ANSWER',
      counted,
      showOptions: true,
      hand: true,
      linger: true,
      minMs: 1500,
    },
    {
      id: 'yes',
      line: YES_LINE,
      scene: 'DEMO',
      counted,
      showOptions: true,
      hand: true,
      answered: true,
      minMs: 1100,
    },
  ];
}

/** The tutorial made for this activity, or a general one for sets educators add themselves. */
export function resolveHowToPlayScript({
  code,
  type,
}: Pick<TutorialActivity, 'code' | 'type'>): HowToPlayScript {
  const lesson = LESSON_BY_CODE[code.trim().toUpperCase()] ?? LESSON_BY_TYPE[type];
  return { watch: lesson.watch, tryIt: lesson.tryIt, shots: buildShots(lesson) };
}

export function buildTryLine({ lead, prompt }: Pick<DemoQuestion, 'lead' | 'prompt'>): LocalText {
  const join = (turn: string, locale: keyof LocalText) =>
    [turn, lead?.[locale], prompt[locale]].filter(Boolean).join(' ');
  return text(join('Now it is your turn!', 'en'), join('Sekarang giliran kamu!', 'ms'));
}

/** Every English line the tutorials can say, so each one gets a recording. */
export function listTutorialVoiceLines(): string[] {
  const lines = [INTRO_LINE, TEEN_INTRO_LINE, TRY_AGAIN_LINE, READY_LINE].map((l) => l.en);
  for (const lesson of [...Object.values(LESSON_BY_CODE), ...Object.values(LESSON_BY_TYPE)]) {
    lines.push(...buildShots(lesson).map((shot) => shot.line.en), buildTryLine(lesson.tryIt).en);
  }
  return [...new Set(lines)];
}
