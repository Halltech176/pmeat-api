DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AssessmentQuestionType') THEN
    CREATE TYPE "AssessmentQuestionType" AS ENUM ('RATING', 'TEXT', 'BOOLEAN');
  END IF;
END $$;

ALTER TABLE "assessment_templates" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "assessment_templates" ADD COLUMN IF NOT EXISTS "created_by_id" UUID;
ALTER TABLE "assessment_templates" ADD COLUMN IF NOT EXISTS "updated_by_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'assessment_templates_name_key'
  ) THEN
    ALTER TABLE "assessment_templates" ADD CONSTRAINT "assessment_templates_name_key" UNIQUE ("name");
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'assessment_templates_created_by_id_fkey'
  ) THEN
    ALTER TABLE "assessment_templates"
      ADD CONSTRAINT "assessment_templates_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'assessment_templates_updated_by_id_fkey'
  ) THEN
    ALTER TABLE "assessment_templates"
      ADD CONSTRAINT "assessment_templates_updated_by_id_fkey"
      FOREIGN KEY ("updated_by_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "assessment_templates_created_by_id_idx" ON "assessment_templates"("created_by_id");
CREATE INDEX IF NOT EXISTS "assessment_templates_updated_by_id_idx" ON "assessment_templates"("updated_by_id");

CREATE TABLE "assessment_template_sections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "template_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "assessment_template_sections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "assessment_template_questions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "section_id" UUID NOT NULL,
  "question_text" TEXT NOT NULL,
  "question_type" "AssessmentQuestionType" NOT NULL,
  "is_required" BOOLEAN NOT NULL DEFAULT true,
  "order" INTEGER NOT NULL,
  "min_score" INTEGER,
  "max_score" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "assessment_template_questions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assessment_template_sections_template_id_order_key" ON "assessment_template_sections"("template_id", "order");
CREATE INDEX "assessment_template_sections_template_id_idx" ON "assessment_template_sections"("template_id");

CREATE UNIQUE INDEX "assessment_template_questions_section_id_order_key" ON "assessment_template_questions"("section_id", "order");
CREATE INDEX "assessment_template_questions_section_id_idx" ON "assessment_template_questions"("section_id");

ALTER TABLE "assessment_template_sections"
  ADD CONSTRAINT "assessment_template_sections_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "assessment_templates"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assessment_template_questions"
  ADD CONSTRAINT "assessment_template_questions_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "assessment_template_sections"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
