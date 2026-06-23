ALTER TABLE "assessment_template_questions"
ADD COLUMN IF NOT EXISTS "true_option_value" TEXT;

ALTER TABLE "assessment_cycle_questions"
ADD COLUMN IF NOT EXISTS "true_option_value" TEXT;

UPDATE "assessment_template_questions" q
SET "true_option_value" = COALESCE(
  (
    SELECT o."value"
    FROM "assessment_template_question_options" o
    WHERE o."question_id" = q."id" AND lower(o."value") = 'true'
    ORDER BY o."order" ASC
    LIMIT 1
  ),
  (
    SELECT o."value"
    FROM "assessment_template_question_options" o
    WHERE o."question_id" = q."id"
    ORDER BY o."order" DESC
    LIMIT 1
  )
)
WHERE q."question_type" = 'BOOLEAN'
  AND q."true_option_value" IS NULL;

UPDATE "assessment_cycle_questions" q
SET "true_option_value" = COALESCE(
  (
    SELECT o."value"
    FROM "assessment_cycle_question_options" o
    WHERE o."cycle_question_id" = q."id" AND lower(o."value") = 'true'
    ORDER BY o."order" ASC
    LIMIT 1
  ),
  (
    SELECT o."value"
    FROM "assessment_cycle_question_options" o
    WHERE o."cycle_question_id" = q."id"
    ORDER BY o."order" DESC
    LIMIT 1
  )
)
WHERE q."question_type" = 'BOOLEAN'
  AND q."true_option_value" IS NULL;
