-- Normalize existing BOOLEAN labels while preserving their stable option values.
UPDATE "assessment_template_question_options" AS option
SET "label" =
  UPPER(LEFT(REGEXP_REPLACE(TRIM(option."label"), '[[:punct:][:space:]]+$', '', 'g'), 1)) ||
  SUBSTRING(REGEXP_REPLACE(TRIM(option."label"), '[[:punct:][:space:]]+$', '', 'g') FROM 2)
FROM "assessment_template_questions" AS question
WHERE option."question_id" = question."id"
  AND question."question_type" = 'BOOLEAN'
  AND REGEXP_REPLACE(TRIM(option."label"), '[[:punct:][:space:]]+$', '', 'g') <> '';

UPDATE "assessment_cycle_question_options" AS option
SET "label" =
  UPPER(LEFT(REGEXP_REPLACE(TRIM(option."label"), '[[:punct:][:space:]]+$', '', 'g'), 1)) ||
  SUBSTRING(REGEXP_REPLACE(TRIM(option."label"), '[[:punct:][:space:]]+$', '', 'g') FROM 2)
FROM "assessment_cycle_questions" AS question
WHERE option."cycle_question_id" = question."id"
  AND question."question_type" = 'BOOLEAN'
  AND REGEXP_REPLACE(TRIM(option."label"), '[[:punct:][:space:]]+$', '', 'g') <> '';
