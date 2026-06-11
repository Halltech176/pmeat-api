CREATE TYPE "CycleCreationMode" AS ENUM ('TEMPLATE_BASED', 'CUSTOM');

ALTER TABLE "assessment_cycles"
ADD COLUMN "creation_mode" "CycleCreationMode" NOT NULL DEFAULT 'TEMPLATE_BASED',
ADD COLUMN "classification_thresholds" JSONB NOT NULL DEFAULT '[{"classification":"EXCEPTIONAL","minPercent":90},{"classification":"STRONG","minPercent":75},{"classification":"DEVELOPING","minPercent":60},{"classification":"NEEDS_SUPPORT","minPercent":0}]',
ALTER COLUMN "assessment_template_id" DROP NOT NULL;

UPDATE "assessment_cycles" AS cycle
SET "classification_thresholds" = template."classification_thresholds"
FROM "assessment_templates" AS template
WHERE cycle."assessment_template_id" = template."id";
