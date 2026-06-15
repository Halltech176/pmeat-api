ALTER TABLE "assessment_template_questions"
  ADD COLUMN IF NOT EXISTS "true_score" INTEGER,
  ADD COLUMN IF NOT EXISTS "false_score" INTEGER;

ALTER TABLE "assessment_cycle_questions"
  ADD COLUMN IF NOT EXISTS "true_score" INTEGER,
  ADD COLUMN IF NOT EXISTS "false_score" INTEGER;
