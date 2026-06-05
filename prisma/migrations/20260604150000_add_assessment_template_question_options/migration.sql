ALTER TYPE "AssessmentQuestionType" ADD VALUE IF NOT EXISTS 'SINGLE_CHOICE';
ALTER TYPE "AssessmentQuestionType" ADD VALUE IF NOT EXISTS 'MULTIPLE_CHOICE';

ALTER TABLE "assessment_template_questions" ADD COLUMN IF NOT EXISTS "narrative_prompt" TEXT;
ALTER TABLE "assessment_template_questions" ADD COLUMN IF NOT EXISTS "requires_narrative" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "assessment_template_question_options" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "question_id" UUID NOT NULL,
  "label" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "assessment_template_question_options_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "assessment_template_question_options_question_id_order_key"
  ON "assessment_template_question_options"("question_id", "order");
CREATE UNIQUE INDEX IF NOT EXISTS "assessment_template_question_options_question_id_value_key"
  ON "assessment_template_question_options"("question_id", "value");
CREATE INDEX IF NOT EXISTS "assessment_template_question_options_question_id_idx"
  ON "assessment_template_question_options"("question_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'assessment_template_question_options_question_id_fkey'
  ) THEN
    ALTER TABLE "assessment_template_question_options"
      ADD CONSTRAINT "assessment_template_question_options_question_id_fkey"
      FOREIGN KEY ("question_id") REFERENCES "assessment_template_questions"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
