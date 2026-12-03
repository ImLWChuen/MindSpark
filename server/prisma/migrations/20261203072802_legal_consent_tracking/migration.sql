-- AlterTable
ALTER TABLE "User" ADD COLUMN "legalAcceptedAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "privacyAcceptedVersion" TEXT;
ALTER TABLE "User" ADD COLUMN "termsAcceptedVersion" TEXT;
