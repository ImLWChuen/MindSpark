-- CreateEnum
CREATE TYPE "PracticeSource" AS ENUM ('CLASSROOM', 'HOME');

-- AlterTable
ALTER TABLE "Session" ADD COLUMN "source" "PracticeSource" NOT NULL DEFAULT 'CLASSROOM';

-- AlterTable
ALTER TABLE "Attempt" ADD COLUMN "source" "PracticeSource" NOT NULL DEFAULT 'CLASSROOM';

-- CreateTable
CREATE TABLE "StudentTokenBoard" (
    "studentId" TEXT NOT NULL,
    "goalLabel" TEXT NOT NULL DEFAULT '5 minutes free play',
    "tokensEarned" INTEGER NOT NULL DEFAULT 0,
    "targetTokens" INTEGER NOT NULL DEFAULT 5,
    "goalsCompletedCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentTokenBoard_pkey" PRIMARY KEY ("studentId")
);

-- CreateTable
CREATE TABLE "EducatorPraise" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "educatorId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EducatorPraise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearnerMoodCheckIn" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "mood" TEXT NOT NULL,
    "source" "PracticeSource" NOT NULL DEFAULT 'HOME',
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LearnerMoodCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EducatorPraise_studentId_createdAt_idx" ON "EducatorPraise"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "EducatorPraise_educatorId_idx" ON "EducatorPraise"("educatorId");

-- CreateIndex
CREATE INDEX "LearnerMoodCheckIn_studentId_recordedAt_idx" ON "LearnerMoodCheckIn"("studentId", "recordedAt");

-- AddForeignKey
ALTER TABLE "StudentTokenBoard" ADD CONSTRAINT "StudentTokenBoard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EducatorPraise" ADD CONSTRAINT "EducatorPraise_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EducatorPraise" ADD CONSTRAINT "EducatorPraise_educatorId_fkey" FOREIGN KEY ("educatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerMoodCheckIn" ADD CONSTRAINT "LearnerMoodCheckIn_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
