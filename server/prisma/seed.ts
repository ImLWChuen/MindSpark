import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import {
  DEFAULT_PREFERENCES,
  type ActivityQuestion,
  type ActivityType,
  type DifficultyLevel,
} from '../src/shared/models/index.js';

const prisma = new PrismaClient();

const PREDEFINED_ACTIVITIES: Array<{
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  supportedDifficulties: DifficultyLevel[];
  estimatedMinutes: number;
  questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]>;
}> = [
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
            { id: 'opt-blue-circle', label: 'Blue Circle', visualSymbol: '🔵', colorHex: '#2563EB' },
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
          promptAudioText:
            'Find the shape that comes next: Blue Circle, Red Square, Blue Circle.',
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

async function main() {
  const adminPasswordHash = await bcrypt.hash('admin123', 10);
  const educatorPasswordHash = await bcrypt.hash('educator123', 10);

  const admin = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      email: 'admin@ppdk.usm.my',
      fullName: 'PPDK Administrator',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      isActive: true,
    },
  });

  const educatorAmina = await prisma.user.upsert({
    where: { username: 'cikgu_amina' },
    update: {},
    create: {
      username: 'cikgu_amina',
      email: 'amina@ppdk.usm.my',
      fullName: 'Cikgu Amina',
      passwordHash: educatorPasswordHash,
      role: 'EDUCATOR',
      isActive: true,
    },
  });

  const educatorFarid = await prisma.user.upsert({
    where: { username: 'cikgu_farid' },
    update: {},
    create: {
      username: 'cikgu_farid',
      email: 'farid@ppdk.usm.my',
      fullName: 'Cikgu Farid',
      passwordHash: educatorPasswordHash,
      role: 'EDUCATOR',
      isActive: true,
    },
  });

  // Seed 5 students with different educator assignments
  let aimanId: string;
  const existingStudents = await prisma.student.findMany({ orderBy: { createdAt: 'asc' } });

  if (existingStudents.length === 0) {
    const aiman = await prisma.student.create({
      data: {
        displayName: 'Aiman',
        ageGroup: '7-9',
        avatarColor: '#2563EB',
        notes: 'Prefers calm visual feedback; audio prompts enabled.',
        preferences: { create: { ...DEFAULT_PREFERENCES } },
      },
    });
    const meiLing = await prisma.student.create({
      data: {
        displayName: 'Mei Ling',
        ageGroup: '7-9',
        avatarColor: '#0D9488',
        notes: 'Sound-sensitive: audio and celebration sound muted.',
        preferences: {
          create: {
            ...DEFAULT_PREFERENCES,
            audioEnabled: false,
            celebrationSoundEnabled: false,
            difficulty: 'MEDIUM',
          },
        },
      },
    });
    const danial = await prisma.student.create({
      data: {
        displayName: 'Danial',
        ageGroup: '5-6',
        avatarColor: '#D97706',
        notes: 'Responds well to visual matching tasks.',
        preferences: { create: { ...DEFAULT_PREFERENCES } },
      },
    });
    const arif = await prisma.student.create({
      data: {
        displayName: 'Arif',
        ageGroup: '10-12',
        avatarColor: '#7C3AED',
        notes: 'Enjoys numeracy matching tasks.',
        preferences: { create: { ...DEFAULT_PREFERENCES, difficulty: 'MEDIUM' } },
      },
    });
    const siti = await prisma.student.create({
      data: {
        displayName: 'Siti',
        ageGroup: '7-9',
        avatarColor: '#DB2777',
        notes: 'Prefers high-contrast shapes and slow pacing.',
        preferences: { create: { ...DEFAULT_PREFERENCES } },
      },
    });

    aimanId = aiman.id;

    // Aiman, Mei Ling, Danial -> Cikgu Amina; Arif, Siti -> Cikgu Farid
    await prisma.educatorStudentAccess.createMany({
      data: [
        { educatorId: educatorAmina.id, studentId: aiman.id },
        { educatorId: educatorAmina.id, studentId: meiLing.id },
        { educatorId: educatorAmina.id, studentId: danial.id },
        { educatorId: educatorFarid.id, studentId: arif.id },
        { educatorId: educatorFarid.id, studentId: siti.id },
      ],
    });
  } else {
    aimanId = existingStudents[0].id;
  }

  // Seed 6 predefined activities
  const createdActivities: Array<{ id: string; code: string }> = [];
  for (const act of PREDEFINED_ACTIVITIES) {
    const record = await prisma.activity.upsert({
      where: { code: act.code },
      update: {
        title: act.title,
        description: act.description,
        type: act.type,
        supportedDifficulties: JSON.stringify(act.supportedDifficulties),
        estimatedMinutes: act.estimatedMinutes,
        questionsJson: JSON.stringify(act.questionsByDifficulty),
      },
      create: {
        code: act.code,
        title: act.title,
        description: act.description,
        type: act.type,
        supportedDifficulties: JSON.stringify(act.supportedDifficulties),
        estimatedMinutes: act.estimatedMinutes,
        questionsJson: JSON.stringify(act.questionsByDifficulty),
      },
    });
    createdActivities.push({ id: record.id, code: record.code });
  }

  // Seed initial assignments and historical attempts for Aiman
  const existingAttempts = await prisma.attempt.count();
  if (existingAttempts === 0 && createdActivities.length >= 3) {
    const lit01Id = createdActivities[0].id;
    const num01Id = createdActivities[2].id;

    await prisma.assignment.createMany({
      data: [
        {
          studentId: aimanId,
          activityId: lit01Id,
          assignedByEducatorId: educatorAmina.id,
          difficulty: 'EASY',
          status: 'PENDING',
          queueOrder: 1,
        },
        {
          studentId: aimanId,
          activityId: num01Id,
          assignedByEducatorId: educatorAmina.id,
          difficulty: 'EASY',
          status: 'PENDING',
          queueOrder: 2,
        },
      ],
    });

    const session = await prisma.session.create({
      data: {
        studentId: aimanId,
        educatorId: educatorAmina.id,
        deviceId: 'ppdk-tablet-01',
        startedAt: new Date(Date.now() - 86400000 * 2),
        endedAt: new Date(Date.now() - 86400000 * 2 + 600000),
      },
    });

    // Two historical attempts at LIT-01 EASY for session comparison (UC-14)
    const attempt1 = await prisma.attempt.create({
      data: {
        clientId: crypto.randomUUID(),
        sessionId: session.id,
        studentId: aimanId,
        activityId: lit01Id,
        difficulty: 'EASY',
        status: 'COMPLETED',
        totalQuestions: 2,
        correctCount: 1,
        accuracy: 50,
        retries: 2,
        syncState: 'SYNCED',
        startedAt: new Date(Date.now() - 86400000 * 2),
        completedAt: new Date(Date.now() - 86400000 * 2 + 180000),
        responses: {
          create: [
            {
              questionId: 'lit01-e-1',
              selectedOptionId: 'opt-apple',
              isCorrect: true,
              retryCount: 0,
              responseTimeMs: 4200,
              answeredAt: new Date(Date.now() - 86400000 * 2 + 60000),
            },
            {
              questionId: 'lit01-e-2',
              selectedOptionId: 'opt-cat',
              isCorrect: false,
              retryCount: 2,
              responseTimeMs: 5100,
              answeredAt: new Date(Date.now() - 86400000 * 2 + 120000),
            },
          ],
        },
        rewards: {
          create: {
            studentId: aimanId,
            rewardType: 'STAR',
            amount: 1,
            status: 'CONFIRMED',
            validatedAt: new Date(Date.now() - 86400000 * 2 + 180000),
          },
        },
        educatorNotes: {
          create: {
            studentId: aimanId,
            educatorId: educatorAmina.id,
            assistanceLevel: 'VERBAL_PROMPT',
            text: 'Needed verbal cue for letter B.',
          },
        },
      },
    });

    const attempt2 = await prisma.attempt.create({
      data: {
        clientId: crypto.randomUUID(),
        sessionId: session.id,
        studentId: aimanId,
        activityId: lit01Id,
        difficulty: 'EASY',
        status: 'COMPLETED',
        totalQuestions: 2,
        correctCount: 2,
        accuracy: 100,
        retries: 0,
        syncState: 'SYNCED',
        startedAt: new Date(Date.now() - 86400000),
        completedAt: new Date(Date.now() - 86400000 + 120000),
        responses: {
          create: [
            {
              questionId: 'lit01-e-1',
              selectedOptionId: 'opt-apple',
              isCorrect: true,
              retryCount: 0,
              responseTimeMs: 2800,
              answeredAt: new Date(Date.now() - 86400000 + 40000),
            },
            {
              questionId: 'lit01-e-2',
              selectedOptionId: 'opt-ball2',
              isCorrect: true,
              retryCount: 0,
              responseTimeMs: 3100,
              answeredAt: new Date(Date.now() - 86400000 + 90000),
            },
          ],
        },
        rewards: {
          create: {
            studentId: aimanId,
            rewardType: 'STAR',
            amount: 3,
            status: 'CONFIRMED',
            validatedAt: new Date(Date.now() - 86400000 + 120000),
          },
        },
        educatorNotes: {
          create: {
            studentId: aimanId,
            educatorId: educatorAmina.id,
            assistanceLevel: 'INDEPENDENT',
            text: 'Completed independently with strong focus.',
          },
        },
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'SEED_DATABASE',
        resource: 'SYSTEM',
        details: `Seeded 5 students, 6 activities, and historical attempts (${attempt1.id}, ${attempt2.id}).`,
      },
    });
  }

  console.log('Seed completed:', {
    admin: admin.username,
    educators: [educatorAmina.username, educatorFarid.username],
    studentsCount: 5,
    activities: createdActivities.map((a) => a.code),
  });
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
