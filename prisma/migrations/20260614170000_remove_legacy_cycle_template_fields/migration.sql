UPDATE "assessment_cycles"
SET "role_template_ids" =
  jsonb_strip_nulls(
    jsonb_build_object(
      'PM', "assessment_template_id",
      'BA', "stakeholder_feedback_template_id",
      'LCI', "stakeholder_feedback_template_id"
    )
  ) || COALESCE("role_template_ids", '{}'::jsonb)
WHERE "assessment_template_id" IS NOT NULL
   OR "stakeholder_feedback_template_id" IS NOT NULL;

DROP INDEX IF EXISTS "assessment_cycles_assessment_template_id_idx";
DROP INDEX IF EXISTS "assessment_cycles_stakeholder_feedback_template_id_idx";

ALTER TABLE "assessment_cycles"
  DROP CONSTRAINT IF EXISTS "assessment_cycles_assessment_template_id_fkey",
  DROP CONSTRAINT IF EXISTS "assessment_cycles_stakeholder_feedback_template_id_fkey",
  DROP COLUMN IF EXISTS "assessment_template_id",
  DROP COLUMN IF EXISTS "stakeholder_feedback_template_id";
