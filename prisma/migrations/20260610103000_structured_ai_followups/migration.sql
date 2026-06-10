ALTER TABLE "assessment_responses" DROP COLUMN IF EXISTS "ai_follow_up_questions";
ALTER TABLE "assessment_responses" DROP COLUMN IF EXISTS "ai_follow_up_answers";
ALTER TABLE "assessment_responses" DROP COLUMN IF EXISTS "ai_follow_up_count";
ALTER TABLE "assessment_responses" ADD COLUMN "ai_follow_ups" JSONB NOT NULL DEFAULT '[]'::jsonb;
