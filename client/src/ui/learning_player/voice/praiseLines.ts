import type { AppLocale } from '@shared/i18n/index.js';

/**
 * Said at random after a correct answer. Kept literal on purpose: idioms such as
 * "you're on fire" can confuse or worry learners who take language at face value.
 */
export const PRAISE_LINES: Record<AppLocale, readonly string[]> = {
  en: [
    'Good job!',
    'Amazing!',
    'Well done!',
    'Fantastic!',
    'You did it!',
    'Super work!',
    'Wonderful!',
    'Brilliant!',
    'Great thinking!',
    'I am so proud of you!',
    'You worked hard, and you got it!',
    'Keep going, you are doing great!',
  ],
  ms: [
    'Syabas!',
    'Hebat!',
    'Bagus sekali!',
    'Kamu berjaya!',
    'Kerja yang bagus!',
    'Cemerlang!',
    'Pandai kamu berfikir!',
    'Saya bangga dengan kamu!',
    'Teruskan, kamu memang hebat!',
  ],
};

/**
 * Deals every item once in random order before any repeats, and never deals the same
 * item twice in a row across a reshuffle.
 */
export function createShuffleBag<T>(items: readonly T[], random: () => number = Math.random) {
  let bag: T[] = [];
  let last: T | undefined;
  return function next(): T {
    if (bag.length === 0) {
      bag = [...items];
      for (let i = bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag.length > 1 && bag[bag.length - 1] === last) bag.reverse();
    }
    last = bag.pop() as T;
    return last;
  };
}
