-- CreateEnum
CREATE TYPE "StaffTitle" AS ENUM ('TEACHER', 'THERAPIST', 'VOLUNTEER', 'COORDINATOR');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "staffTitle" "StaffTitle";

-- AlterTable
ALTER TABLE "Student"
ADD COLUMN "consentPhotoUsage" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "consentHomePractice" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "consentDataSharing" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "consentSignedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "CaregiverNote" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL DEFAULT 'Parent / Caregiver',
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaregiverNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftHandoverNote" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "educatorId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftHandoverNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CaregiverNote_studentId_createdAt_idx" ON "CaregiverNote"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "ShiftHandoverNote_studentId_createdAt_idx" ON "ShiftHandoverNote"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "ShiftHandoverNote_educatorId_idx" ON "ShiftHandoverNote"("educatorId");

-- AddForeignKey
ALTER TABLE "CaregiverNote" ADD CONSTRAINT "CaregiverNote_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandoverNote" ADD CONSTRAINT "ShiftHandoverNote_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandoverNote" ADD CONSTRAINT "ShiftHandoverNote_educatorId_fkey" FOREIGN KEY ("educatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
