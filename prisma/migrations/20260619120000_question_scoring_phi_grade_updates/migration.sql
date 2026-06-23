ALTER TYPE "AssessmentQuestionType" ADD VALUE IF NOT EXISTS 'BEHAVIORAL_SCALE';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AssessmentQuestionScoringMode') THEN
    CREATE TYPE "AssessmentQuestionScoringMode" AS ENUM ('NONE', 'AUTO_BY_POSITION');
  END IF;
END $$;

ALTER TABLE "assessment_templates"
ADD COLUMN IF NOT EXISTS "phi_allocation" JSONB NOT NULL DEFAULT '{"LCI":40,"BA":30,"PM":30}',
ADD COLUMN IF NOT EXISTS "grade_bands" JSONB NOT NULL DEFAULT '[{"minScore":90,"maxScore":100,"grade":"A","label":"Excellent"},{"minScore":80,"maxScore":89.99,"grade":"B","label":"Very Good"},{"minScore":70,"maxScore":79.99,"grade":"C","label":"Good"},{"minScore":60,"maxScore":69.99,"grade":"D","label":"Fair"},{"minScore":0,"maxScore":59.99,"grade":"E","label":"Needs Improvement"}]';

ALTER TABLE "assessment_cycles"
ADD COLUMN IF NOT EXISTS "phi_allocation" JSONB NOT NULL DEFAULT '{"LCI":40,"BA":30,"PM":30}',
ADD COLUMN IF NOT EXISTS "grade_bands" JSONB NOT NULL DEFAULT '[{"minScore":90,"maxScore":100,"grade":"A","label":"Excellent"},{"minScore":80,"maxScore":89.99,"grade":"B","label":"Very Good"},{"minScore":70,"maxScore":79.99,"grade":"C","label":"Good"},{"minScore":60,"maxScore":69.99,"grade":"D","label":"Fair"},{"minScore":0,"maxScore":59.99,"grade":"E","label":"Needs Improvement"}]';

ALTER TABLE "assessment_template_questions"
ADD COLUMN IF NOT EXISTS "scoring_mode" "AssessmentQuestionScoringMode" NOT NULL DEFAULT 'AUTO_BY_POSITION',
ADD COLUMN IF NOT EXISTS "scale_size" INTEGER;

ALTER TABLE "assessment_cycle_questions"
ADD COLUMN IF NOT EXISTS "scoring_mode" "AssessmentQuestionScoringMode" NOT NULL DEFAULT 'AUTO_BY_POSITION',
ADD COLUMN IF NOT EXISTS "scale_size" INTEGER;

ALTER TABLE "assessment_results"
ADD COLUMN IF NOT EXISTS "lci_average_score" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "ba_average_score" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "pm_self_assessment_score" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "final_phi_score" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "final_grade" TEXT,
ADD COLUMN IF NOT EXISTS "final_grade_label" TEXT;
