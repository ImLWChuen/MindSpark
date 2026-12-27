import { PrismaClient } from '@prisma/client';
import { DEFAULT_PREFERENCES } from '../src/shared/models/index.js';
import { ensureDemoAccounts } from '../src/data/database_adapter/seedDemoUsers.js';
import { PREDEFINED_ACTIVITIES } from './predefinedActivities.js';
import { ensurePlatformCatalogs } from './catalogDefaults.js';

const prisma = new PrismaClient();

async function main() {
  const allowDemoInProd =
    process.argv.includes('--allow-demo-seed') || process.env.ALLOW_DEMO_SEED === 'true';
  if (process.env.NODE_ENV === 'production' && !allowDemoInProd) {
    throw new Error(
      'Refusing to run demo seed (`db:seed`) in NODE_ENV=production because it creates fixed-password demo accounts. Use `npm run db:bootstrap:prod` for production provisioning, or pass `--allow-demo-seed` explicitly for a non-production staging environment.',
    );
  }

  const { adminId, aminaId, faridId, teamEducatorIds } = await ensureDemoAccounts(prisma, {
    allowInProduction: allowDemoInProd,
  });
  const admin = { id: adminId, username: 'admin' };
  const educatorAmina = { id: aminaId, username: 'cikgu_amina' };
  const educatorFarid = { id: faridId, username: 'cikgu_farid' };

  // Seed predefined inclusive activities idempotently via upsert
  const createdActivities: Array<{ id: string; code: string }> = [];
  for (const act of PREDEFINED_ACTIVITIES) {
    const progressionJson = JSON.stringify({
      progressionLevels: act.progressionLevels,
      questionsByProgression: act.questionsByProgression,
    });
    const record = await prisma.activity.upsert({
      where: { code: act.code },
      update: {
        title: act.title,
        description: act.description,
        type: act.type,
        supportedDifficulties: JSON.stringify(act.supportedDifficulties),
        estimatedMinutes: act.estimatedMinutes,
        questionsJson: JSON.stringify(act.questionsByDifficulty),
        recommendedTier: act.recommendedTier,
        learningStage: act.learningStage,
        ageRange: act.ageRange,
        subject: act.subject,
        skillCategory: act.skillCategory,
        learningObjectivesJson: JSON.stringify(act.learningObjectives),
        coverImageUrl: act.coverImageUrl,
        progressionJson,
      },
      create: {
        code: act.code,
        title: act.title,
        description: act.description,
        type: act.type,
        supportedDifficulties: JSON.stringify(act.supportedDifficulties),
        estimatedMinutes: act.estimatedMinutes,
        questionsJson: JSON.stringify(act.questionsByDifficulty),
        recommendedTier: act.recommendedTier,
        learningStage: act.learningStage,
        ageRange: act.ageRange,
        subject: act.subject,
        skillCategory: act.skillCategory,
        learningObjectivesJson: JSON.stringify(act.learningObjectives),
        coverImageUrl: act.coverImageUrl,
        progressionJson,
      },
    });
    createdActivities.push({ id: record.id, code: record.code });
  }

  // Ensure DB-backed school settings, curriculum standards, reward catalog, and home-practice catalog
  await ensurePlatformCatalogs(prisma);

  // Deterministic demo learners: NEVER adopt a real learner by displayName and NEVER
  // restore revoked educator grants on reruns when a seed learner already exists.
  const SEED_STUDENTS = [
    {
      id: 'seed-student-aiman',
      displayName: 'Aiman',
      ageGroup: '7-9',
      avatarColor: '#2563EB',
      notes: 'Prefers calm visual feedback; audio prompts enabled.',
      preferences: { ...DEFAULT_PREFERENCES },
      educatorIds: [educatorAmina.id, ...teamEducatorIds],
    },
    {
      id: 'seed-student-meiling',
      displayName: 'Mei Ling',
      ageGroup: '7-9',
      avatarColor: '#0D9488',
      notes: 'Sound-sensitive: audio and celebration sound muted.',
      preferences: {
        ...DEFAULT_PREFERENCES,
        audioEnabled: false,
        celebrationSoundEnabled: false,
        difficulty: 'MEDIUM' as const,
      },
      educatorIds: [educatorAmina.id, ...teamEducatorIds],
    },
    {
      id: 'seed-student-danial',
      displayName: 'Danial',
      ageGroup: '5-6',
      avatarColor: '#D97706',
      notes: 'Responds well to visual matching tasks.',
      preferences: { ...DEFAULT_PREFERENCES },
      educatorIds: [educatorAmina.id, ...teamEducatorIds],
    },
    {
      id: 'seed-student-arif',
      displayName: 'Arif',
      ageGroup: '10-12',
      avatarColor: '#7C3AED',
      notes: 'Enjoys numeracy matching tasks.',
      preferences: { ...DEFAULT_PREFERENCES, difficulty: 'MEDIUM' as const },
      educatorIds: [educatorFarid.id],
    },
    {
      id: 'seed-student-siti',
      displayName: 'Siti',
      ageGroup: '7-9',
      avatarColor: '#DB2777',
      notes: 'Prefers high-contrast shapes and slow pacing.',
      preferences: { ...DEFAULT_PREFERENCES },
      educatorIds: [educatorFarid.id],
    },
  ];

  const existingStudentCount = await prisma.student.count();
  const existingSeedCount = await prisma.student.count({
    where: { id: { in: SEED_STUDENTS.map((s) => s.id) } },
  });

  // Only populate sample learners if the Student table is empty OR deterministic seed learners
  // already exist in this dev/test database. Never inject sample learners into a populated DB.
  const shouldManageSeedStudents = existingStudentCount === 0 || existingSeedCount > 0;
  let aimanSeedOwned = false;
  let createdSeedStudentsCount = 0;

  if (shouldManageSeedStudents) {
    for (const spec of SEED_STUDENTS) {
      const existingById = await prisma.student.findUnique({ where: { id: spec.id } });
      if (existingById) {
        if (spec.id === 'seed-student-aiman') {
          aimanSeedOwned = true;
        }
        // Preserve existing student fields and never restore revoked educatorStudentAccess rows.
        continue;
      }

      await prisma.student.create({
        data: {
          id: spec.id,
          displayName: spec.displayName,
          ageGroup: spec.ageGroup,
          avatarColor: spec.avatarColor,
          notes: spec.notes,
          preferences: { create: spec.preferences },
          educatorAccess: {
            create: Array.from(new Set(spec.educatorIds)).map((educatorId) => ({ educatorId })),
          },
        },
      });
      createdSeedStudentsCount += 1;
      if (spec.id === 'seed-student-aiman') {
        aimanSeedOwned = true;
      }
    }
  }

  // Gate demo history strictly on the deterministic seed-owned Aiman learner ID.
  if (aimanSeedOwned && createdActivities.length >= 3) {
    const aimanId = 'seed-student-aiman';
    const lit01Id = createdActivities[0].id;
    const num01Id = createdActivities[2].id;

    await prisma.assignment.upsert({
      where: { id: 'seed-assignment-aiman-lit01' },
      update: {},
      create: {
        id: 'seed-assignment-aiman-lit01',
        studentId: aimanId,
        activityId: lit01Id,
        assignedByEducatorId: educatorAmina.id,
        difficulty: 'EASY',
        status: 'PENDING',
        queueOrder: 1,
      },
    });

    await prisma.assignment.upsert({
      where: { id: 'seed-assignment-aiman-num01' },
      update: {},
      create: {
        id: 'seed-assignment-aiman-num01',
        studentId: aimanId,
        activityId: num01Id,
        assignedByEducatorId: educatorAmina.id,
        difficulty: 'EASY',
        status: 'PENDING',
        queueOrder: 2,
      },
    });

    const twoDaysAgo = new Date(Date.now() - 86400000 * 2);
    const oneDayAgo = new Date(Date.now() - 86400000);

    const session = await prisma.session.upsert({
      where: { id: 'seed-session-aiman-01' },
      update: {},
      create: {
        id: 'seed-session-aiman-01',
        studentId: aimanId,
        educatorId: educatorAmina.id,
        deviceId: 'ppdk-tablet-01',
        startedAt: twoDaysAgo,
        endedAt: new Date(twoDaysAgo.getTime() + 600000),
      },
    });

    const attempt1 = await prisma.attempt.upsert({
      where: { clientId: 'seed-attempt-aiman-lit01-1' },
      update: {},
      create: {
        id: 'seed-attempt-aiman-lit01-1',
        clientId: 'seed-attempt-aiman-lit01-1',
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
        startedAt: twoDaysAgo,
        completedAt: new Date(twoDaysAgo.getTime() + 180000),
        responses: {
          create: [
            {
              questionId: 'lit01-e-1',
              selectedOptionId: 'opt-apple',
              isCorrect: true,
              retryCount: 0,
              responseTimeMs: 4200,
              answeredAt: new Date(twoDaysAgo.getTime() + 60000),
            },
            {
              questionId: 'lit01-e-2',
              selectedOptionId: 'opt-cat',
              isCorrect: false,
              retryCount: 2,
              responseTimeMs: 5100,
              answeredAt: new Date(twoDaysAgo.getTime() + 120000),
            },
          ],
        },
        rewards: {
          create: {
            id: 'star-claim:seed-attempt-aiman-lit01-1',
            studentId: aimanId,
            rewardType: 'STAR',
            amount: 1,
            status: 'CONFIRMED',
            validatedAt: new Date(twoDaysAgo.getTime() + 180000),
          },
        },
        educatorNotes: {
          create: {
            clientId: 'seed-note-aiman-lit01-1',
            studentId: aimanId,
            educatorId: educatorAmina.id,
            assistanceLevel: 'VERBAL_PROMPT',
            text: 'Needed verbal cue for letter B.',
          },
        },
      },
    });

    const attempt2 = await prisma.attempt.upsert({
      where: { clientId: 'seed-attempt-aiman-lit01-2' },
      update: {},
      create: {
        id: 'seed-attempt-aiman-lit01-2',
        clientId: 'seed-attempt-aiman-lit01-2',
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
        startedAt: oneDayAgo,
        completedAt: new Date(oneDayAgo.getTime() + 120000),
        responses: {
          create: [
            {
              questionId: 'lit01-e-1',
              selectedOptionId: 'opt-apple',
              isCorrect: true,
              retryCount: 0,
              responseTimeMs: 2800,
              answeredAt: new Date(oneDayAgo.getTime() + 40000),
            },
            {
              questionId: 'lit01-e-2',
              selectedOptionId: 'opt-ball2',
              isCorrect: true,
              retryCount: 0,
              responseTimeMs: 3100,
              answeredAt: new Date(oneDayAgo.getTime() + 90000),
            },
          ],
        },
        rewards: {
          create: {
            id: 'star-claim:seed-attempt-aiman-lit01-2',
            studentId: aimanId,
            rewardType: 'STAR',
            amount: 3,
            status: 'CONFIRMED',
            validatedAt: new Date(oneDayAgo.getTime() + 120000),
          },
        },
        educatorNotes: {
          create: {
            clientId: 'seed-note-aiman-lit01-2',
            studentId: aimanId,
            educatorId: educatorAmina.id,
            assistanceLevel: 'INDEPENDENT',
            text: 'Completed independently with strong focus.',
          },
        },
      },
    });

    const existingSeedAudit = await prisma.auditLog.findFirst({
      where: { action: 'SEED_DATABASE', resource: 'SYSTEM' },
    });
    if (!existingSeedAudit) {
      await prisma.auditLog.create({
        data: {
          userId: admin.id,
          action: 'SEED_DATABASE',
          resource: 'SYSTEM',
          details: `Seeded sample learners, 6 activities, and historical attempts (${attempt1.id}, ${attempt2.id}).`,
        },
      });
    }
  }

  console.log('Seed completed (idempotent, dev/test only):', {
    admin: admin.username,
    educators: [educatorAmina.username, educatorFarid.username],
    createdSeedStudentsCount,
    aimanSeedOwned,
    activities: createdActivities.map((a) => a.code),
  });
}

main()
  .catch((err) => {
    console.error('Seed error:', err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
