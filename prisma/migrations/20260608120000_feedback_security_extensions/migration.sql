-- CreateEnum
CREATE TYPE "SocialAuthProvider" AS ENUM ('GOOGLE', 'LINKEDIN');

-- CreateEnum
CREATE TYPE "AiValidationStatus" AS ENUM ('NOT_RUN', 'PASSED', 'NEEDS_FOLLOW_UP');

-- CreateEnum
CREATE TYPE "SupervisorReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'CHANGES_REQUESTED');

-- AlterTable
ALTER TABLE "users"
  ADD COLUMN "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "locked_until" TIMESTAMP(3),
  ADD COLUMN "last_failed_login_at" TIMESTAMP(3),
  ADD COLUMN "social_auth_provider" "SocialAuthProvider";

-- AlterTable
ALTER TABLE "assessment_attempts"
  ADD COLUMN "target_pm_id" UUID,
  ADD COLUMN "review_status" "SupervisorReviewStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "reviewed_by_id" UUID,
  ADD COLUMN "supervisor_review_notes" TEXT,
  ADD COLUMN "reviewed_at" TIMESTAMP(3),
  ADD COLUMN "total_score" DOUBLE PRECISION,
  ADD COLUMN "average_score" DOUBLE PRECISION,
  ADD COLUMN "max_score" DOUBLE PRECISION,
  ADD COLUMN "ai_validation_status" "AiValidationStatus" NOT NULL DEFAULT 'NOT_RUN',
  ADD COLUMN "ai_validation_summary" TEXT,
  ADD COLUMN "ai_follow_up_questions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "assessment_responses"
  ADD COLUMN "narrative_evidence" TEXT;

-- DropIndex
DROP INDEX IF EXISTS "assessment_attempts_user_id_assessment_cycle_id_key";

-- CreateIndex
CREATE INDEX "users_locked_until_idx" ON "users"("locked_until");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_attempts_user_id_assessment_cycle_id_target_pm_id_key"
  ON "assessment_attempts"("user_id", "assessment_cycle_id", "target_pm_id");

-- CreateIndex
CREATE INDEX "assessment_attempts_target_pm_id_idx" ON "assessment_attempts"("target_pm_id");

-- CreateIndex
CREATE INDEX "assessment_attempts_reviewed_by_id_idx" ON "assessment_attempts"("reviewed_by_id");

-- CreateIndex
CREATE INDEX "assessment_attempts_review_status_idx" ON "assessment_attempts"("review_status");

-- AddForeignKey
ALTER TABLE "assessment_attempts"
  ADD CONSTRAINT "assessment_attempts_target_pm_id_fkey"
  FOREIGN KEY ("target_pm_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts"
  ADD CONSTRAINT "assessment_attempts_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
