-- Link all 30 built-in activities to a skill, so every one counts in the Skill Mastery Heatmap.
-- Mirrors DEFAULT_CURRICULUM_STANDARDS in prisma/catalogDefaults.ts, which covers new databases.
-- Safe to run on a database that already has some of these rows.

INSERT INTO "CurriculumFramework" ("id", "code", "name", "description", "updatedAt")
VALUES (gen_random_uuid()::text, 'PPDK-USM-KSSRPK', 'PPDK USM Inclusive Special Education Framework (KSSRPK / RPI)', 'Structured inclusive learning standards aligned with Malaysian Special Education (KSSRPK) and individualized RPI/IEP milestones.', CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "CurriculumStandard" ("id", "frameworkId", "code", "domain", "skill", "description", "recommendedTier", "updatedAt")
SELECT gen_random_uuid()::text, f."id", s.code, s.domain, s.skill, s.description, s.tier, CURRENT_TIMESTAMP
FROM "CurriculumFramework" f
CROSS JOIN (VALUES
  ('LIT-01-PHONICS', 'Literacy', 'Letter & Sound Recognition', 'Identify uppercase/lowercase letters and match initial phoneme sounds with visual cues.', 'KINDERGARTEN'),
  ('LIT-02-WORDS', 'Literacy', 'Functional Sight Words & Picture Association', 'Match everyday objects and symbols to short written words with audio support.', 'PRIMARY'),
  ('NUM-01-COUNT', 'Numeracy', 'One-to-One Counting & Cardinality', 'Count familiar objects accurately and select the matching numeral.', 'KINDERGARTEN'),
  ('NUM-02-COMPARE', 'Numeracy', 'Quantity Comparison & Simple Operations', 'Compare quantities (more/less/equal) and solve everyday functional math prompts.', 'PRIMARY'),
  ('VIS-01-SHAPES', 'Visual Perception', 'Shape & Color Categorization', 'Distinguish and pair geometric shapes and colors using non-color cues.', 'KINDERGARTEN'),
  ('VIS-02-PATTERNS', 'Visual Perception', 'Sequencing & Pattern Completion', 'Recognize multi-step visual patterns and complete logical sequences.', 'TEEN'),
  ('LIT-03-READING', 'Literacy', 'Reading & Understanding Text', 'Understand short stories, build clear sentences, and read everyday signs, labels, and forms.', 'PRIMARY'),
  ('NUM-03-MONEY-TIME', 'Numeracy', 'Money, Time & Measurement', 'Use ringgit and sen, read clocks, plan time, and compare length, mass, and volume.', 'PRIMARY'),
  ('VIS-03-GROUPING', 'Visual Perception', 'Grouping Familiar Objects', 'Sort everyday objects into groups such as food, animals, and clothes.', 'KINDERGARTEN'),
  ('COM-01-REQUESTS', 'Communication', 'Requests & Respectful Talk', 'Ask for needs with pictures or words, and speak respectfully with peers and co-workers.', NULL::text),
  ('SEL-01-FEELINGS', 'Social & Emotional', 'Feelings & Kind Choices', 'Recognise feelings and choose kind, calm responses with others.', NULL::text),
  ('LIFE-01-ROUTINES', 'Life Skills', 'Daily Routines & Home Care', 'Follow self-care routines and look after belongings and the home.', NULL::text),
  ('LIFE-02-STEPS', 'Life Skills', 'Following Steps & Work Tasks', 'Follow multi-step directions and complete classroom or workplace checklists.', NULL::text),
  ('LIFE-03-SAFETY', 'Life Skills', 'Community & Online Safety', 'Move safely around the community and protect private information online.', 'TEEN')
) AS s(code, domain, skill, description, tier)
WHERE f."code" = 'PPDK-USM-KSSRPK'
ON CONFLICT ("code") DO NOTHING;

-- Emotion Recognition was linked to pattern completion by mistake. Links tied to a learner's goal are kept.
DELETE FROM "ActivityCurriculumMap" m
USING "Activity" a, "CurriculumStandard" s
WHERE m."activityId" = a."id" AND m."standardId" = s."id"
  AND a."code" = 'VIS-02' AND s."code" = 'VIS-02-PATTERNS' AND m."iepGoalId" IS NULL;

INSERT INTO "ActivityCurriculumMap" ("id", "activityId", "standardId")
SELECT gen_random_uuid()::text, a."id", s."id"
FROM (VALUES
  ('LIT-01', 'LIT-01-PHONICS'),
  ('EY-LIT-01', 'LIT-01-PHONICS'),
  ('PRI-LIT-01', 'LIT-01-PHONICS'),
  ('LIT-02', 'LIT-02-WORDS'),
  ('NUM-01', 'NUM-01-COUNT'),
  ('EY-NUM-01', 'NUM-01-COUNT'),
  ('NUM-02', 'NUM-02-COMPARE'),
  ('PRI-NUM-01', 'NUM-02-COMPARE'),
  ('VIS-01', 'VIS-01-SHAPES'),
  ('EY-VIS-01', 'VIS-01-SHAPES'),
  ('EY-NUM-02', 'VIS-02-PATTERNS'),
  ('PRI-LIT-02', 'LIT-03-READING'),
  ('PRI-LIT-03', 'LIT-03-READING'),
  ('SEC-LIT-01', 'LIT-03-READING'),
  ('PRI-NUM-02', 'NUM-03-MONEY-TIME'),
  ('PRI-NUM-03', 'NUM-03-MONEY-TIME'),
  ('SEC-NUM-01', 'NUM-03-MONEY-TIME'),
  ('SEC-EF-01', 'NUM-03-MONEY-TIME'),
  ('EY-CAT-01', 'VIS-03-GROUPING'),
  ('EY-COM-01', 'COM-01-REQUESTS'),
  ('SEC-SEL-01', 'COM-01-REQUESTS'),
  ('VIS-02', 'SEL-01-FEELINGS'),
  ('EY-SEL-01', 'SEL-01-FEELINGS'),
  ('PRI-SEL-01', 'SEL-01-FEELINGS'),
  ('EY-LIFE-01', 'LIFE-01-ROUTINES'),
  ('SEC-LIFE-01', 'LIFE-01-ROUTINES'),
  ('PRI-EF-01', 'LIFE-02-STEPS'),
  ('SEC-VOC-01', 'LIFE-02-STEPS'),
  ('SEC-COM-01', 'LIFE-03-SAFETY'),
  ('SEC-DIG-01', 'LIFE-03-SAFETY')
) AS l(activity_code, standard_code)
JOIN "Activity" a ON a."code" = l.activity_code
JOIN "CurriculumStandard" s ON s."code" = l.standard_code
ON CONFLICT ("activityId", "standardId") DO NOTHING;
