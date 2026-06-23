DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_type
    WHERE typname = 'AssessmentQuestionScoringMode'
  ) AND EXISTS (
    SELECT 1
    FROM pg_enum
    WHERE enumtypid = '"AssessmentQuestionScoringMode"'::regtype
      AND enumlabel = 'AUTO_BY_POSITION'
  ) THEN
    ALTER TYPE "AssessmentQuestionScoringMode" RENAME VALUE 'AUTO_BY_POSITION' TO 'MANUAL';
  END IF;
END $$;

ALTER TABLE "assessment_template_questions"
ALTER COLUMN "scoring_mode" SET DEFAULT 'MANUAL';

ALTER TABLE "assessment_cycle_questions"
ALTER COLUMN "scoring_mode" SET DEFAULT 'MANUAL';
