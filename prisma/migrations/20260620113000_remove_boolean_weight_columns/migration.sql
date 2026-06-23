ALTER TABLE "assessment_template_questions"
DROP COLUMN IF EXISTS "true_score",
DROP COLUMN IF EXISTS "false_score";

ALTER TABLE "assessment_cycle_questions"
DROP COLUMN IF EXISTS "true_score",
DROP COLUMN IF EXISTS "false_score";
