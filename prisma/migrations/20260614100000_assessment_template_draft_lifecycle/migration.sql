CREATE TYPE "AssessmentTemplateStatus" AS ENUM ('DRAFT', 'ACTIVE');

ALTER TABLE "assessment_templates"
  ADD COLUMN "status" "AssessmentTemplateStatus" NOT NULL DEFAULT 'DRAFT';

UPDATE "assessment_templates"
SET "status" = CASE
  WHEN "is_active" = TRUE THEN 'ACTIVE'::"AssessmentTemplateStatus"
  ELSE 'DRAFT'::"AssessmentTemplateStatus"
END;

ALTER TABLE "assessment_templates"
  ALTER COLUMN "is_active" SET DEFAULT FALSE;

CREATE INDEX "assessment_templates_status_idx" ON "assessment_templates"("status");
