ALTER TABLE "assessment_templates"
  ADD COLUMN IF NOT EXISTS "target_roles" "RoleName"[] NOT NULL DEFAULT ARRAY[]::"RoleName"[];

ALTER TABLE "assessment_cycles"
  ADD COLUMN IF NOT EXISTS "role_template_ids" JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "assessment_cycle_sections"
  ADD COLUMN IF NOT EXISTS "target_role" "RoleName";

ALTER TABLE "assessment_attempts"
  ADD COLUMN IF NOT EXISTS "respondent_role" "RoleName";

UPDATE "assessment_cycle_sections"
SET "target_role" = CASE
  WHEN "audience" = 'SELF' THEN 'PM'::"RoleName"
  ELSE NULL
END;

UPDATE "assessment_attempts"
SET "respondent_role" = CASE
  WHEN "audience" = 'SELF' THEN 'PM'::"RoleName"
  ELSE NULL
END;

CREATE INDEX IF NOT EXISTS "assessment_templates_target_roles_idx"
  ON "assessment_templates" USING GIN ("target_roles");

DROP INDEX IF EXISTS "assessment_cycle_sections_cycle_id_audience_order_key";

CREATE UNIQUE INDEX IF NOT EXISTS "assessment_cycle_sections_cycle_id_target_role_order_key"
  ON "assessment_cycle_sections"("cycle_id", "target_role", "order");

CREATE INDEX IF NOT EXISTS "assessment_cycle_sections_target_role_idx"
  ON "assessment_cycle_sections"("target_role");

CREATE INDEX IF NOT EXISTS "assessment_attempts_respondent_role_idx"
  ON "assessment_attempts"("respondent_role");
