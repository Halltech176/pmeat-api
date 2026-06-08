-- AlterTable
ALTER TABLE "assessment_responses"
  ADD COLUMN "ai_validation_status" "AiValidationStatus" NOT NULL DEFAULT 'NOT_RUN',
  ADD COLUMN "ai_validation_summary" TEXT,
  ADD COLUMN "ai_follow_up_questions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "ai_follow_up_answers" JSONB,
  ADD COLUMN "ai_follow_up_count" INTEGER NOT NULL DEFAULT 0;
