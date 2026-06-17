ALTER TYPE "AssessmentQuestionType" ADD VALUE IF NOT EXISTS 'LINEAR_SCALE';
ALTER TYPE "AssessmentQuestionType" ADD VALUE IF NOT EXISTS 'DROPDOWN';

ALTER TABLE "assessment_template_questions"
  ADD COLUMN IF NOT EXISTS "min_label" TEXT,
  ADD COLUMN IF NOT EXISTS "max_label" TEXT;

ALTER TABLE "assessment_cycle_questions"
  ADD COLUMN IF NOT EXISTS "min_label" TEXT,
  ADD COLUMN IF NOT EXISTS "max_label" TEXT;
