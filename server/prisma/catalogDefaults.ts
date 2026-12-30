import type { PrismaClient } from '@prisma/client';

export const DEFAULT_CURRICULUM_FRAMEWORK = {
  code: 'PPDK-USM-KSSRPK',
  name: 'PPDK USM Inclusive Special Education Framework (KSSRPK / RPI)',
  description:
    'Structured inclusive learning standards aligned with Malaysian Special Education (KSSRPK) and individualized RPI/IEP milestones.',
};

/**
 * Every built-in activity counts towards exactly one skill in the Skill Mastery Heatmap.
 * Existing databases get the same links from migration 20261230110000_link_all_activities_to_standards.
 */
export const DEFAULT_CURRICULUM_STANDARDS = [
  {
    code: 'LIT-01-PHONICS',
    domain: 'Literacy',
    skill: 'Letter & Sound Recognition',
    description: 'Identify uppercase/lowercase letters and match initial phoneme sounds with visual cues.',
    recommendedTier: 'KINDERGARTEN',
    activityCodes: ['LIT-01', 'EY-LIT-01', 'PRI-LIT-01'],
  },
  {
    code: 'LIT-02-WORDS',
    domain: 'Literacy',
    skill: 'Functional Sight Words & Picture Association',
    description: 'Match everyday objects and symbols to short written words with audio support.',
    recommendedTier: 'PRIMARY',
    activityCodes: ['LIT-02'],
  },
  {
    code: 'NUM-01-COUNT',
    domain: 'Numeracy',
    skill: 'One-to-One Counting & Cardinality',
    description: 'Count familiar objects accurately and select the matching numeral.',
    recommendedTier: 'KINDERGARTEN',
    activityCodes: ['NUM-01', 'EY-NUM-01'],
  },
  {
    code: 'NUM-02-COMPARE',
    domain: 'Numeracy',
    skill: 'Quantity Comparison & Simple Operations',
    description: 'Compare quantities (more/less/equal) and solve everyday functional math prompts.',
    recommendedTier: 'PRIMARY',
    activityCodes: ['NUM-02', 'PRI-NUM-01'],
  },
  {
    code: 'VIS-01-SHAPES',
    domain: 'Visual Perception',
    skill: 'Shape & Color Categorization',
    description: 'Distinguish and pair geometric shapes and colors using non-color cues.',
    recommendedTier: 'KINDERGARTEN',
    activityCodes: ['VIS-01', 'EY-VIS-01'],
  },
  {
    code: 'VIS-02-PATTERNS',
    domain: 'Visual Perception',
    skill: 'Sequencing & Pattern Completion',
    description: 'Recognize multi-step visual patterns and complete logical sequences.',
    recommendedTier: 'TEEN',
    activityCodes: ['EY-NUM-02'],
  },
  {
    code: 'LIT-03-READING',
    domain: 'Literacy',
    skill: 'Reading & Understanding Text',
    description:
      'Understand short stories, build clear sentences, and read everyday signs, labels, and forms.',
    recommendedTier: 'PRIMARY',
    activityCodes: ['PRI-LIT-02', 'PRI-LIT-03', 'SEC-LIT-01'],
  },
  {
    code: 'NUM-03-MONEY-TIME',
    domain: 'Numeracy',
    skill: 'Money, Time & Measurement',
    description:
      'Use ringgit and sen, read clocks, plan time, and compare length, mass, and volume.',
    recommendedTier: 'PRIMARY',
    activityCodes: ['PRI-NUM-02', 'PRI-NUM-03', 'SEC-NUM-01', 'SEC-EF-01'],
  },
  {
    code: 'VIS-03-GROUPING',
    domain: 'Visual Perception',
    skill: 'Grouping Familiar Objects',
    description:
      'Sort everyday objects into groups such as food, animals, and clothes.',
    recommendedTier: 'KINDERGARTEN',
    activityCodes: ['EY-CAT-01'],
  },
  {
    code: 'COM-01-REQUESTS',
    domain: 'Communication',
    skill: 'Requests & Respectful Talk',
    description:
      'Ask for needs with pictures or words, and speak respectfully with peers and co-workers.',
    recommendedTier: null,
    activityCodes: ['EY-COM-01', 'SEC-SEL-01'],
  },
  {
    code: 'SEL-01-FEELINGS',
    domain: 'Social & Emotional',
    skill: 'Feelings & Kind Choices',
    description:
      'Recognise feelings and choose kind, calm responses with others.',
    recommendedTier: null,
    activityCodes: ['VIS-02', 'EY-SEL-01', 'PRI-SEL-01'],
  },
  {
    code: 'LIFE-01-ROUTINES',
    domain: 'Life Skills',
    skill: 'Daily Routines & Home Care',
    description:
      'Follow self-care routines and look after belongings and the home.',
    recommendedTier: null,
    activityCodes: ['EY-LIFE-01', 'SEC-LIFE-01'],
  },
  {
    code: 'LIFE-02-STEPS',
    domain: 'Life Skills',
    skill: 'Following Steps & Work Tasks',
    description:
      'Follow multi-step directions and complete classroom or workplace checklists.',
    recommendedTier: null,
    activityCodes: ['PRI-EF-01', 'SEC-VOC-01'],
  },
  {
    code: 'LIFE-03-SAFETY',
    domain: 'Life Skills',
    skill: 'Community & Online Safety',
    description:
      'Move safely around the community and protect private information online.',
    recommendedTier: 'TEEN',
    activityCodes: ['SEC-COM-01', 'SEC-DIG-01'],
  },
] as const;

export const DEFAULT_REWARD_CATALOG = [
  {
    code: 'FIRST_SPARK_BADGE',
    name: 'First Spark Sticker',
    description: 'Complete your first calm learning session.',
    iconKey: 'star',
    starsRequired: 2,
    tierScope: null,
  },
  {
    code: 'RAINBOW_STICKER_PACK',
    name: 'Nature & Rainbow Sticker Pack',
    description: 'Collect 5 stars across practice sessions.',
    iconKey: 'rainbow',
    starsRequired: 5,
    tierScope: 'KINDERGARTEN',
  },
  {
    code: 'EXPLORER_AVATAR_FRAME',
    name: 'Explorer Avatar Frame',
    description: 'Reach 10 cumulative stars to unlock a custom avatar frame.',
    iconKey: 'compass',
    starsRequired: 10,
    tierScope: 'PRIMARY',
  },
  {
    code: 'CLASS_GARDEN_MILESTONE',
    name: 'Cooperative Class Garden Tile',
    description: 'Contribute 15 stars toward the shared classroom garden display.',
    iconKey: 'sprout',
    starsRequired: 15,
    tierScope: 'PRIMARY',
  },
  {
    code: 'MASTERY_THEME_UNLOCK',
    name: 'Focus Studio Theme Pack',
    description: 'Earn 20 stars to unlock additional calm Teen workspace accents.',
    iconKey: 'palette',
    starsRequired: 20,
    tierScope: 'TEEN',
  },
] as const;

export const DEFAULT_HOME_PRACTICE_ACTIVITIES = [
  {
    code: 'HOME-LIT-LABELS',
    title: 'Everyday Object Picture-Word Walk',
    description:
      'Point to 3 familiar household items together (cup, book, shoe), say the word clearly, and let the learner tap or point to a matching picture card.',
    domain: 'Literacy',
    tierScope: 'KINDERGARTEN',
    estimatedMinutes: 5,
  },
  {
    code: 'HOME-NUM-SNACK-COUNT',
    title: 'Snack & Fruit One-to-One Counting',
    description:
      'Place 3–6 fruit pieces or biscuits on a plate and count each one aloud together, pausing calmly after each item.',
    domain: 'Numeracy',
    tierScope: 'PRIMARY',
    estimatedMinutes: 5,
  },
  {
    code: 'HOME-VIS-SORT-LAUNDRY',
    title: 'Calm Shape & Pair Sorting',
    description:
      'Sort 4–6 familiar items by shape or function (spoons, cups, socks) using simple two-step visual cues.',
    domain: 'Visual Perception',
    tierScope: 'KINDERGARTEN',
    estimatedMinutes: 8,
  },
  {
    code: 'HOME-SEQ-ROUTINE',
    title: 'Three-Step Daily Routine Strip',
    description:
      'Arrange 3 daily routine cards (wash hands → eat snack → read) in sequence and celebrate each completed step.',
    domain: 'Visual Perception',
    tierScope: 'TEEN',
    estimatedMinutes: 10,
  },
] as const;

/**
 * Deterministically and idempotently ensures all non-demo platform catalogs exist.
 * Safe for both local seed and production bootstrap.
 */
export async function ensurePlatformCatalogs(prisma: PrismaClient): Promise<void> {
  await prisma.schoolSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      schoolName: 'PPDK Universiti Sains Malaysia (USM)',
      programmeName: 'MindSpark Inclusive Digital Learning Programme',
      defaultTimezone: 'Asia/Kuala_Lumpur',
      masteredMinPct: 80,
      developingMinPct: 50,
      masteredMinSessions: 2,
      bottleneckThresholdPct: 40,
      groupAMinIndependentPct: 85,
      groupBMinIndependentPct: 60,
    },
  });

  const framework = await prisma.curriculumFramework.upsert({
    where: { code: DEFAULT_CURRICULUM_FRAMEWORK.code },
    update: {},
    create: DEFAULT_CURRICULUM_FRAMEWORK,
  });

  for (const std of DEFAULT_CURRICULUM_STANDARDS) {
    const standard = await prisma.curriculumStandard.upsert({
      where: { code: std.code },
      update: {},
      create: {
        frameworkId: framework.id,
        code: std.code,
        domain: std.domain,
        skill: std.skill,
        description: std.description,
        recommendedTier: std.recommendedTier,
      },
    });

    for (const actCode of std.activityCodes) {
      const activity = await prisma.activity.findUnique({ where: { code: actCode } });
      if (activity) {
        await prisma.activityCurriculumMap.upsert({
          where: {
            activityId_standardId: {
              activityId: activity.id,
              standardId: standard.id,
            },
          },
          update: {},
          create: {
            activityId: activity.id,
            standardId: standard.id,
          },
        });
      }
    }
  }

  for (const reward of DEFAULT_REWARD_CATALOG) {
    await prisma.rewardCatalogItem.upsert({
      where: { code: reward.code },
      update: {},
      create: {
        code: reward.code,
        name: reward.name,
        description: reward.description,
        iconKey: reward.iconKey,
        starsRequired: reward.starsRequired,
        tierScope: reward.tierScope,
      },
    });
  }

  for (const practice of DEFAULT_HOME_PRACTICE_ACTIVITIES) {
    await prisma.homePracticeActivity.upsert({
      where: { code: practice.code },
      update: {},
      create: {
        code: practice.code,
        title: practice.title,
        description: practice.description,
        domain: practice.domain,
        tierScope: practice.tierScope,
        estimatedMinutes: practice.estimatedMinutes,
      },
    });
  }
}
