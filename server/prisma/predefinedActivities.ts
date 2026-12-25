import type {
  ActivityQuestion,
  ActivityType,
  DifficultyLevel,
} from '../src/shared/models/index.js';

export interface PredefinedActivitySpec {
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  supportedDifficulties: DifficultyLevel[];
  estimatedMinutes: number;
  questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]>;
}

export const PREDEFINED_ACTIVITIES: PredefinedActivitySpec[] = [
  {
    code: 'LIT-01',
    title: 'Letter & Picture Match',
    description: 'Match everyday objects and animals to their starting letter.',
    type: 'LITERACY',
    supportedDifficulties: ['EASY', 'MEDIUM', 'HARD'],
    estimatedMinutes: 5,
    questionsByDifficulty: {
      EASY: [
        {
          id: 'lit01-e-1',
          promptText: 'Which picture starts with the letter A?',
          promptAudioText: 'Which picture starts with the letter A?',
          promptVisual: 'A',
          options: [
            { id: 'opt-apple', label: 'Apple', visualSymbol: '🍎', audioText: 'Apple' },
            { id: 'opt-ball', label: 'Ball', visualSymbol: '⚽', audioText: 'Ball' },
          ],
          correctOptionId: 'opt-apple',
          hintText: 'A is for Apple.',
          maxRetries: 2,
        },
        {
          id: 'lit01-e-2',
          promptText: 'Which picture starts with the letter B?',
          promptAudioText: 'Which picture starts with the letter B?',
          promptVisual: 'B',
          options: [
            { id: 'opt-cat', label: 'Cat', visualSymbol: '🐱', audioText: 'Cat' },
            { id: 'opt-ball2', label: 'Ball', visualSymbol: '⚽', audioText: 'Ball' },
          ],
          correctOptionId: 'opt-ball2',
          hintText: 'B is for Ball.',
          maxRetries: 2,
        },
      ],
      MEDIUM: [
        {
          id: 'lit01-m-1',
          promptText: 'Find the word that matches the picture 🐟',
          promptAudioText: 'Find the word that matches the picture of a fish.',
          promptVisual: '🐟',
          options: [
            { id: 'opt-fish', label: 'Fish', audioText: 'Fish' },
            { id: 'opt-frog', label: 'Frog', audioText: 'Frog' },
            { id: 'opt-bird', label: 'Bird', audioText: 'Bird' },
          ],
          correctOptionId: 'opt-fish',
          hintText: 'It swims in water and starts with F.',
          maxRetries: 2,
        },
      ],
      HARD: [
        {
          id: 'lit01-h-1',
          promptText: 'Choose the missing letter: _ A T 🐱',
          promptAudioText: 'Choose the missing letter to spell Cat.',
          promptVisual: '_ A T  🐱',
          options: [
            { id: 'opt-b', label: 'B', audioText: 'B' },
            { id: 'opt-c', label: 'C', audioText: 'C' },
            { id: 'opt-m', label: 'M', audioText: 'M' },
          ],
          correctOptionId: 'opt-c',
          hintText: 'Cat starts with C.',
          maxRetries: 2,
        },
      ],
    },
  },
  {
    code: 'LIT-02',
    title: 'Everyday Action Words',
    description: 'Recognize simple daily action words with clear visual cues.',
    type: 'LITERACY',
    supportedDifficulties: ['EASY', 'MEDIUM', 'HARD'],
    estimatedMinutes: 5,
    questionsByDifficulty: {
      EASY: [
        {
          id: 'lit02-e-1',
          promptText: 'Tap the picture for "Drink"',
          promptAudioText: 'Tap the picture for Drink.',
          promptVisual: 'Drink',
          options: [
            { id: 'opt-drink', label: 'Drink', visualSymbol: '🥤', audioText: 'Drink' },
            { id: 'opt-sleep', label: 'Sleep', visualSymbol: '😴', audioText: 'Sleep' },
          ],
          correctOptionId: 'opt-drink',
          hintText: 'Look for the cup.',
          maxRetries: 2,
        },
      ],
      MEDIUM: [
        {
          id: 'lit02-m-1',
          promptText: 'Which word matches 🏃?',
          promptAudioText: 'Which word matches the running person?',
          promptVisual: '🏃',
          options: [
            { id: 'opt-run', label: 'Run', audioText: 'Run' },
            { id: 'opt-sit', label: 'Sit', audioText: 'Sit' },
            { id: 'opt-eat', label: 'Eat', audioText: 'Eat' },
          ],
          correctOptionId: 'opt-run',
          hintText: 'Moving fast with legs.',
          maxRetries: 2,
        },
      ],
      HARD: [
        {
          id: 'lit02-h-1',
          promptText: 'Complete the sentence: I ___ water. 🥤',
          promptAudioText: 'Complete the sentence: I blank water.',
          promptVisual: '🥤',
          options: [
            { id: 'opt-drink-h', label: 'drink', audioText: 'drink' },
            { id: 'opt-read-h', label: 'read', audioText: 'read' },
            { id: 'opt-jump-h', label: 'jump', audioText: 'jump' },
          ],
          correctOptionId: 'opt-drink-h',
          hintText: 'What do you do with water?',
          maxRetries: 2,
        },
      ],
    },
  },
  {
    code: 'NUM-01',
    title: 'Counting Objects',
    description: 'Count clear visual items and tap the matching number.',
    type: 'NUMERACY',
    supportedDifficulties: ['EASY', 'MEDIUM', 'HARD'],
    estimatedMinutes: 5,
    questionsByDifficulty: {
      EASY: [
        {
          id: 'num01-e-1',
          promptText: 'How many stars do you see?',
          promptAudioText: 'How many stars do you see?',
          promptVisual: '⭐ ⭐',
          options: [
            { id: 'opt-1', label: '1', audioText: 'One' },
            { id: 'opt-2', label: '2', audioText: 'Two' },
            { id: 'opt-3', label: '3', audioText: 'Three' },
          ],
          correctOptionId: 'opt-2',
          hintText: 'Count one, two.',
          maxRetries: 2,
        },
      ],
      MEDIUM: [
        {
          id: 'num01-m-1',
          promptText: 'How many hearts are there?',
          promptAudioText: 'How many hearts are there?',
          promptVisual: '💙 💙 💙 💙 💙',
          options: [
            { id: 'opt-4', label: '4', audioText: 'Four' },
            { id: 'opt-5', label: '5', audioText: 'Five' },
            { id: 'opt-6', label: '6', audioText: 'Six' },
          ],
          correctOptionId: 'opt-5',
          hintText: 'Count carefully from left to right.',
          maxRetries: 2,
        },
      ],
      HARD: [
        {
          id: 'num01-h-1',
          promptText: '2 + 3 = ?',
          promptAudioText: 'What is two plus three?',
          promptVisual: '🍎🍎 + 🍎🍎🍎',
          options: [
            { id: 'opt-4h', label: '4', audioText: 'Four' },
            { id: 'opt-5h', label: '5', audioText: 'Five' },
            { id: 'opt-6h', label: '6', audioText: 'Six' },
          ],
          correctOptionId: 'opt-5h',
          hintText: 'Count all apples together.',
          maxRetries: 2,
        },
      ],
    },
  },
  {
    code: 'NUM-02',
    title: 'More or Less Comparison',
    description: 'Compare two groups of objects to identify which has more.',
    type: 'NUMERACY',
    supportedDifficulties: ['EASY', 'MEDIUM', 'HARD'],
    estimatedMinutes: 5,
    questionsByDifficulty: {
      EASY: [
        {
          id: 'num02-e-1',
          promptText: 'Which group has MORE apples?',
          promptAudioText: 'Which group has more apples?',
          promptVisual: 'Group A vs Group B',
          options: [
            { id: 'opt-ga', label: '🍎', audioText: 'One apple' },
            { id: 'opt-gb', label: '🍎 🍎 🍎', audioText: 'Three apples' },
          ],
          correctOptionId: 'opt-gb',
          hintText: 'Three is more than one.',
          maxRetries: 2,
        },
      ],
      MEDIUM: [
        {
          id: 'num02-m-1',
          promptText: 'Which number is BIGGER?',
          promptAudioText: 'Which number is bigger?',
          promptVisual: '4  or  7',
          options: [
            { id: 'opt-n4', label: '4', audioText: 'Four' },
            { id: 'opt-n7', label: '7', audioText: 'Seven' },
          ],
          correctOptionId: 'opt-n7',
          hintText: '7 comes after 4.',
          maxRetries: 2,
        },
      ],
      HARD: [
        {
          id: 'num02-h-1',
          promptText: '5 - 2 = ?',
          promptAudioText: 'What is five minus two?',
          promptVisual: '⭐⭐⭐⭐⭐ take away 2',
          options: [
            { id: 'opt-2s', label: '2', audioText: 'Two' },
            { id: 'opt-3s', label: '3', audioText: 'Three' },
            { id: 'opt-4s', label: '4', audioText: 'Four' },
          ],
          correctOptionId: 'opt-3s',
          hintText: 'Count the stars left.',
          maxRetries: 2,
        },
      ],
    },
  },
  {
    code: 'VIS-01',
    title: 'Shape & Color Match',
    description: 'Identify and match shapes and colors with high-contrast visuals.',
    type: 'VISUAL_MATCHING',
    supportedDifficulties: ['EASY', 'MEDIUM', 'HARD'],
    estimatedMinutes: 4,
    questionsByDifficulty: {
      EASY: [
        {
          id: 'vis01-e-1',
          promptText: 'Tap the Blue Circle',
          promptAudioText: 'Tap the Blue Circle',
          promptVisual: '🔵',
          options: [
            {
              id: 'opt-blue-circle',
              label: 'Blue Circle',
              visualSymbol: '🔵',
              colorHex: '#2563EB',
            },
            { id: 'opt-red-square', label: 'Red Square', visualSymbol: '🟥', colorHex: '#DC2626' },
          ],
          correctOptionId: 'opt-blue-circle',
          hintText: 'Look for the round blue shape.',
          maxRetries: 2,
        },
      ],
      MEDIUM: [
        {
          id: 'vis01-m-1',
          promptText: 'Which shape matches the Red Square?',
          promptAudioText: 'Which shape matches the Red Square?',
          promptVisual: '🟥',
          options: [
            { id: 'opt-tri', label: 'Triangle', visualSymbol: '🔺' },
            { id: 'opt-sq', label: 'Red Square', visualSymbol: '🟥' },
            { id: 'opt-dia', label: 'Diamond', visualSymbol: '🔷' },
          ],
          correctOptionId: 'opt-sq',
          hintText: 'A square has four equal sides.',
          maxRetries: 2,
        },
      ],
      HARD: [
        {
          id: 'vis01-h-1',
          promptText: 'Find the pattern that comes next: 🔵 🟥 🔵 __',
          promptAudioText: 'Find the shape that comes next: Blue Circle, Red Square, Blue Circle.',
          promptVisual: '🔵 🟥 🔵 ❓',
          options: [
            { id: 'opt-p1', label: 'Blue Circle', visualSymbol: '🔵' },
            { id: 'opt-p2', label: 'Red Square', visualSymbol: '🟥' },
            { id: 'opt-p3', label: 'Green Circle', visualSymbol: '🟢' },
          ],
          correctOptionId: 'opt-p2',
          hintText: 'The pattern alternates: Circle, Square, Circle, Square.',
          maxRetries: 2,
        },
      ],
    },
  },
  {
    code: 'VIS-02',
    title: 'Emotion Recognition',
    description: 'Match facial expressions to simple emotion labels.',
    type: 'VISUAL_MATCHING',
    supportedDifficulties: ['EASY', 'MEDIUM', 'HARD'],
    estimatedMinutes: 4,
    questionsByDifficulty: {
      EASY: [
        {
          id: 'vis02-e-1',
          promptText: 'Tap the HAPPY face',
          promptAudioText: 'Tap the happy face.',
          promptVisual: '😊',
          options: [
            { id: 'opt-happy', label: 'Happy', visualSymbol: '😊', audioText: 'Happy' },
            { id: 'opt-sad', label: 'Sad', visualSymbol: '😢', audioText: 'Sad' },
          ],
          correctOptionId: 'opt-happy',
          hintText: 'Look for the smiling face.',
          maxRetries: 2,
        },
      ],
      MEDIUM: [
        {
          id: 'vis02-m-1',
          promptText: 'How does this person feel? 😢',
          promptAudioText: 'How does this person feel?',
          promptVisual: '😢',
          options: [
            { id: 'opt-happy-m', label: 'Happy', audioText: 'Happy' },
            { id: 'opt-sad-m', label: 'Sad', audioText: 'Sad' },
            { id: 'opt-angry-m', label: 'Angry', audioText: 'Angry' },
          ],
          correctOptionId: 'opt-sad-m',
          hintText: 'There is a tear on the face.',
          maxRetries: 2,
        },
      ],
      HARD: [
        {
          id: 'vis02-h-1',
          promptText: 'Which face shows SURPRISED?',
          promptAudioText: 'Which face shows surprised?',
          promptVisual: '😮',
          options: [
            { id: 'opt-calm', label: 'Calm', visualSymbol: '😌' },
            { id: 'opt-surprised', label: 'Surprised', visualSymbol: '😮' },
            { id: 'opt-sleepy', label: 'Sleepy', visualSymbol: '😴' },
          ],
          correctOptionId: 'opt-surprised',
          hintText: 'Wide eyes and open mouth.',
          maxRetries: 2,
        },
      ],
    },
  },
];
