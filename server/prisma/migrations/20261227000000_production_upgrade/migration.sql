-- Additive Production Engineering Upgrade Migration
-- Preserves all existing tables and rows without destructive alterations.

-- 1. Extend Student with developmental tier, classroom group, and non-email learner quick-entry fields
ALTER TABLE "Student"
  ADD COLUMN IF NOT EXISTS "developmentalTier" TEXT NOT NULL DEFAULT 'PRIMARY',
  ADD COLUMN IF NOT EXISTS "tierOverridden" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "classroomGroup" TEXT,
  ADD COLUMN IF NOT EXISTS "avatarEmoji" TEXT,
  ADD COLUMN IF NOT EXISTS "quickPinHash" TEXT,
  ADD COLUMN IF NOT EXISTS "quickPinType" TEXT,
  ADD COLUMN IF NOT EXISTS "learnerUsername" TEXT,
  ADD COLUMN IF NOT EXISTS "qrLoginTokenHash" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Student_learnerUsername_key" ON "Student"("learnerUsername");
CREATE UNIQUE INDEX IF NOT EXISTS "Student_qrLoginTokenHash_key" ON "Student"("qrLoginTokenHash");
CREATE INDEX IF NOT EXISTS "Student_developmentalTier_isActive_idx" ON "Student"("developmentalTier", "isActive");
CREATE INDEX IF NOT EXISTS "Student_classroomGroup_isActive_idx" ON "Student"("classroomGroup", "isActive");

-- 2. Extend Preference with schema-versioned sensory configuration and educator lock metadata
ALTER TABLE "Preference"
  ADD COLUMN IF NOT EXISTS "sensoryConfigJson" TEXT,
  ADD COLUMN IF NOT EXISTS "sensorySchemaVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "sensoryLocked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sensoryLockedById" TEXT,
  ADD COLUMN IF NOT EXISTS "sensoryLockedAt" TIMESTAMPTZ(3);

-- 3. Extend Activity with optional recommended developmental tier
ALTER TABLE "Activity"
  ADD COLUMN IF NOT EXISTS "recommendedTier" TEXT;

-- 4. Extend Session with live monitor state and Calm Corner / teacher pause tracking
ALTER TABLE "Session"
  ADD COLUMN IF NOT EXISTS "currentActivityId" TEXT,
  ADD COLUMN IF NOT EXISTS "currentCardId" TEXT,
  ADD COLUMN IF NOT EXISTS "currentCardRetries" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "inCalmCorner" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "calmCornerEnteredAt" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "pausedByTeacherAt" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "lastHeartbeatAt" TIMESTAMPTZ(3);

CREATE INDEX IF NOT EXISTS "Session_endedAt_lastHeartbeatAt_idx" ON "Session"("endedAt", "lastHeartbeatAt");

-- 5. Extend Response with separate independence/scaffolding classification
ALTER TABLE "Response"
  ADD COLUMN IF NOT EXISTS "assistanceType" TEXT NOT NULL DEFAULT 'INDEPENDENT',
  ADD COLUMN IF NOT EXISTS "hintUsed" BOOLEAN NOT NULL DEFAULT false;

-- 6. RefreshToken table for rotation and revocation
CREATE TABLE IF NOT EXISTS "RefreshToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "revokedAt" TIMESTAMPTZ(3),
  "replacedBy" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "RefreshToken_userId_expiresAt_idx" ON "RefreshToken"("userId", "expiresAt");
CREATE INDEX IF NOT EXISTS "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

-- 7. StudentTierAudit
CREATE TABLE IF NOT EXISTS "StudentTierAudit" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "previousTier" TEXT,
  "newTier" TEXT NOT NULL,
  "changedById" TEXT NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentTierAudit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentTierAudit_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentTierAudit_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "StudentTierAudit_studentId_createdAt_idx" ON "StudentTierAudit"("studentId", "createdAt");
CREATE INDEX IF NOT EXISTS "StudentTierAudit_changedById_idx" ON "StudentTierAudit"("changedById");

-- 8. SensoryProfileAudit
CREATE TABLE IF NOT EXISTS "SensoryProfileAudit" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previousSnapshotJson" TEXT,
  "nextSnapshotJson" TEXT NOT NULL,
  "locked" BOOLEAN NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SensoryProfileAudit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SensoryProfileAudit_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SensoryProfileAudit_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "SensoryProfileAudit_studentId_createdAt_idx" ON "SensoryProfileAudit"("studentId", "createdAt");
CREATE INDEX IF NOT EXISTS "SensoryProfileAudit_actorId_idx" ON "SensoryProfileAudit"("actorId");

-- 9. Immutable LearningEvent ledger
CREATE TABLE IF NOT EXISTS "LearningEvent" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "idempotencyKey" TEXT,
  "schemaVersion" INTEGER NOT NULL DEFAULT 1,
  "studentId" TEXT NOT NULL,
  "sessionId" TEXT,
  "lessonId" TEXT NOT NULL,
  "cardId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "latencyMs" INTEGER,
  "attemptNumber" INTEGER,
  "clientSeq" INTEGER,
  "deviceId" TEXT,
  "activeSensorySnapshotJson" TEXT NOT NULL,
  "payloadJson" TEXT,
  "occurredAt" TIMESTAMPTZ(3) NOT NULL,
  "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LearningEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LearningEvent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LearningEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "LearningEvent_eventId_key" ON "LearningEvent"("eventId");
CREATE UNIQUE INDEX IF NOT EXISTS "LearningEvent_idempotencyKey_key" ON "LearningEvent"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "LearningEvent_studentId_occurredAt_idx" ON "LearningEvent"("studentId", "occurredAt");
CREATE INDEX IF NOT EXISTS "LearningEvent_sessionId_occurredAt_idx" ON "LearningEvent"("sessionId", "occurredAt");
CREATE INDEX IF NOT EXISTS "LearningEvent_eventType_occurredAt_idx" ON "LearningEvent"("eventType", "occurredAt");
CREATE INDEX IF NOT EXISTS "LearningEvent_studentId_lessonId_occurredAt_idx" ON "LearningEvent"("studentId", "lessonId", "occurredAt");

-- 10. CurriculumFramework, CurriculumStandard, IepGoal, ActivityCurriculumMap
CREATE TABLE IF NOT EXISTS "CurriculumFramework" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CurriculumFramework_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CurriculumFramework_code_key" ON "CurriculumFramework"("code");

CREATE TABLE IF NOT EXISTS "CurriculumStandard" (
  "id" TEXT NOT NULL,
  "frameworkId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "domain" TEXT NOT NULL,
  "skill" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "recommendedTier" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CurriculumStandard_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CurriculumStandard_frameworkId_fkey" FOREIGN KEY ("frameworkId") REFERENCES "CurriculumFramework"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CurriculumStandard_code_key" ON "CurriculumStandard"("code");
CREATE INDEX IF NOT EXISTS "CurriculumStandard_frameworkId_domain_skill_idx" ON "CurriculumStandard"("frameworkId", "domain", "skill");

CREATE TABLE IF NOT EXISTS "IepGoal" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "standardId" TEXT,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "targetMasteryPct" INTEGER NOT NULL DEFAULT 80,
  "targetDate" TIMESTAMPTZ(3),
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IepGoal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "IepGoal_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "IepGoal_standardId_fkey" FOREIGN KEY ("standardId") REFERENCES "CurriculumStandard"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "IepGoal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "IepGoal_studentId_status_idx" ON "IepGoal"("studentId", "status");
CREATE INDEX IF NOT EXISTS "IepGoal_standardId_idx" ON "IepGoal"("standardId");

CREATE TABLE IF NOT EXISTS "ActivityCurriculumMap" (
  "id" TEXT NOT NULL,
  "activityId" TEXT NOT NULL,
  "standardId" TEXT NOT NULL,
  "iepGoalId" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ActivityCurriculumMap_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ActivityCurriculumMap_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ActivityCurriculumMap_standardId_fkey" FOREIGN KEY ("standardId") REFERENCES "CurriculumStandard"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ActivityCurriculumMap_iepGoalId_fkey" FOREIGN KEY ("iepGoalId") REFERENCES "IepGoal"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ActivityCurriculumMap_activityId_standardId_key" ON "ActivityCurriculumMap"("activityId", "standardId");
CREATE INDEX IF NOT EXISTS "ActivityCurriculumMap_standardId_idx" ON "ActivityCurriculumMap"("standardId");
CREATE INDEX IF NOT EXISTS "ActivityCurriculumMap_iepGoalId_idx" ON "ActivityCurriculumMap"("iepGoalId");

-- 11. LessonAsset (Private AAC / Photos / Voiceovers)
CREATE TABLE IF NOT EXISTS "LessonAsset" (
  "id" TEXT NOT NULL,
  "activityId" TEXT,
  "studentId" TEXT,
  "assetType" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "altText" TEXT NOT NULL,
  "aacSymbolCode" TEXT,
  "language" TEXT NOT NULL DEFAULT 'en-MY',
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "storageKey" TEXT NOT NULL,
  "contentBase64" TEXT,
  "uploadedById" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LessonAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LessonAsset_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "LessonAsset_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LessonAsset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "LessonAsset_storageKey_key" ON "LessonAsset"("storageKey");
CREATE INDEX IF NOT EXISTS "LessonAsset_activityId_assetType_idx" ON "LessonAsset"("activityId", "assetType");
CREATE INDEX IF NOT EXISTS "LessonAsset_studentId_assetType_idx" ON "LessonAsset"("studentId", "assetType");
CREATE INDEX IF NOT EXISTS "LessonAsset_uploadedById_createdAt_idx" ON "LessonAsset"("uploadedById", "createdAt");

-- 12. VisualSchedule & VisualScheduleItem
CREATE TABLE IF NOT EXISTS "VisualSchedule" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "studentId" TEXT,
  "classroomGroup" TEXT,
  "scheduledDate" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VisualSchedule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VisualSchedule_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VisualSchedule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "VisualSchedule_studentId_isActive_scheduledDate_idx" ON "VisualSchedule"("studentId", "isActive", "scheduledDate");
CREATE INDEX IF NOT EXISTS "VisualSchedule_classroomGroup_isActive_scheduledDate_idx" ON "VisualSchedule"("classroomGroup", "isActive", "scheduledDate");

CREATE TABLE IF NOT EXISTS "VisualScheduleItem" (
  "id" TEXT NOT NULL,
  "scheduleId" TEXT NOT NULL,
  "activityId" TEXT NOT NULL,
  "difficulty" TEXT NOT NULL DEFAULT 'EASY',
  "sortOrder" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'UPCOMING',
  "completedAt" TIMESTAMPTZ(3),
  CONSTRAINT "VisualScheduleItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VisualScheduleItem_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "VisualSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VisualScheduleItem_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "VisualScheduleItem_scheduleId_sortOrder_idx" ON "VisualScheduleItem"("scheduleId", "sortOrder");

-- 13. ClassroomCommand & ClassroomCommandAck
CREATE TABLE IF NOT EXISTS "ClassroomCommand" (
  "id" TEXT NOT NULL,
  "issuerId" TEXT NOT NULL,
  "commandType" TEXT NOT NULL,
  "targetScope" TEXT NOT NULL,
  "targetStudentId" TEXT,
  "classroomGroup" TEXT,
  "payloadJson" TEXT NOT NULL DEFAULT '{}',
  "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ClassroomCommand_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClassroomCommand_issuerId_fkey" FOREIGN KEY ("issuerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ClassroomCommand_targetStudentId_expiresAt_idx" ON "ClassroomCommand"("targetStudentId", "expiresAt");
CREATE INDEX IF NOT EXISTS "ClassroomCommand_classroomGroup_expiresAt_idx" ON "ClassroomCommand"("classroomGroup", "expiresAt");
CREATE INDEX IF NOT EXISTS "ClassroomCommand_issuerId_issuedAt_idx" ON "ClassroomCommand"("issuerId", "issuedAt");

CREATE TABLE IF NOT EXISTS "ClassroomCommandAck" (
  "id" TEXT NOT NULL,
  "commandId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "latencyMs" INTEGER,
  "acknowledgedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClassroomCommandAck_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClassroomCommandAck_commandId_fkey" FOREIGN KEY ("commandId") REFERENCES "ClassroomCommand"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ClassroomCommandAck_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ClassroomCommandAck_commandId_studentId_key" ON "ClassroomCommandAck"("commandId", "studentId");
CREATE INDEX IF NOT EXISTS "ClassroomCommandAck_studentId_acknowledgedAt_idx" ON "ClassroomCommandAck"("studentId", "acknowledgedAt");

-- 14. DB-backed Reward Catalog, StudentRewardGoal, HomePracticeActivity, SchoolSetting
CREATE TABLE IF NOT EXISTS "RewardCatalogItem" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "iconKey" TEXT NOT NULL,
  "starsRequired" INTEGER NOT NULL,
  "tierScope" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RewardCatalogItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "RewardCatalogItem_code_key" ON "RewardCatalogItem"("code");
CREATE INDEX IF NOT EXISTS "RewardCatalogItem_isActive_starsRequired_idx" ON "RewardCatalogItem"("isActive", "starsRequired");

CREATE TABLE IF NOT EXISTS "StudentRewardGoal" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "catalogItemId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "selectedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "achievedAt" TIMESTAMPTZ(3),
  CONSTRAINT "StudentRewardGoal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentRewardGoal_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentRewardGoal_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "RewardCatalogItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "StudentRewardGoal_studentId_isActive_idx" ON "StudentRewardGoal"("studentId", "isActive");

CREATE TABLE IF NOT EXISTS "HomePracticeActivity" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "domain" TEXT NOT NULL,
  "tierScope" TEXT,
  "estimatedMinutes" INTEGER NOT NULL DEFAULT 10,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HomePracticeActivity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "HomePracticeActivity_code_key" ON "HomePracticeActivity"("code");

CREATE TABLE IF NOT EXISTS "SchoolSetting" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "schoolName" TEXT NOT NULL DEFAULT 'PPDK Universiti Sains Malaysia (USM)',
  "programmeName" TEXT NOT NULL DEFAULT 'MindSpark Inclusive Digital Learning Programme',
  "defaultTimezone" TEXT NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  "masteredMinPct" INTEGER NOT NULL DEFAULT 80,
  "developingMinPct" INTEGER NOT NULL DEFAULT 50,
  "masteredMinSessions" INTEGER NOT NULL DEFAULT 2,
  "bottleneckThresholdPct" INTEGER NOT NULL DEFAULT 40,
  "groupAMinIndependentPct" INTEGER NOT NULL DEFAULT 85,
  "groupBMinIndependentPct" INTEGER NOT NULL DEFAULT 60,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SchoolSetting_pkey" PRIMARY KEY ("id")
);
