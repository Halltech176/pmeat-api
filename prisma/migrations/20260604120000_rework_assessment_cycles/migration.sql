-- Add new cycle enum values. Old enum values are intentionally left in place for safe migration.
ALTER TYPE "CycleFrequency" ADD VALUE IF NOT EXISTS 'HALF_YEARLY';
ALTER TYPE "CycleFrequency" ADD VALUE IF NOT EXISTS 'AD_HOC';
ALTER TYPE "CycleStatus" ADD VALUE IF NOT EXISTS 'SCHEDULED';
ALTER TYPE "CycleStatus" ADD VALUE IF NOT EXISTS 'UNDER_REVIEW';
ALTER TYPE "CycleStatus" ADD VALUE IF NOT EXISTS 'COMPLETED';

-- Minimal template entity required by assessment cycles.
CREATE TABLE IF NOT EXISTS "assessment_templates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "assessment_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "assessment_templates_is_active_idx" ON "assessment_templates"("is_active");
CREATE INDEX IF NOT EXISTS "assessment_templates_deleted_at_idx" ON "assessment_templates"("deleted_at");

-- Remove old assessment-cycle indexes and uniqueness tied to period/year/submission/review windows.
DROP INDEX IF EXISTS "assessment_cycles_region_id_year_frequency_period_key";
DROP INDEX IF EXISTS "assessment_cycles_period_idx";
DROP INDEX IF EXISTS "assessment_cycles_year_idx";
DROP INDEX IF EXISTS "assessment_cycles_submission_start_date_submission_end_date_idx";
DROP INDEX IF EXISTS "assessment_cycles_review_start_date_review_end_date_idx";

-- Remove old columns that are no longer part of the cycle concept.
ALTER TABLE "assessment_cycles" DROP COLUMN IF EXISTS "period";
ALTER TABLE "assessment_cycles" DROP COLUMN IF EXISTS "year";
ALTER TABLE "assessment_cycles" DROP COLUMN IF EXISTS "submission_start_date";
ALTER TABLE "assessment_cycles" DROP COLUMN IF EXISTS "submission_end_date";
ALTER TABLE "assessment_cycles" DROP COLUMN IF EXISTS "review_start_date";
ALTER TABLE "assessment_cycles" DROP COLUMN IF EXISTS "review_end_date";

-- Clear old statuses that are no longer represented before changing default/domain behavior.
UPDATE "assessment_cycles" SET "status" = 'UNDER_REVIEW' WHERE "status" = 'IN_REVIEW';
UPDATE "assessment_cycles" SET "status" = 'COMPLETED' WHERE "status" = 'CLOSED';
UPDATE "assessment_cycles" SET "frequency" = 'AD_HOC' WHERE "frequency" = 'SPECIAL';

-- New columns. Existing rows need a placeholder template and default target role to satisfy NOT NULL.
INSERT INTO "assessment_templates" ("name", "is_active", "updated_at")
SELECT 'Default Assessment Template', true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "assessment_templates");

ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "assessment_template_id" UUID;
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "target_roles" "RoleName"[] NOT NULL DEFAULT ARRAY['PM']::"RoleName"[];
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "published_at" TIMESTAMP(3);
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "published_by_id" UUID;
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3);
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "completed_by_id" UUID;
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3);
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "cancelled_by_id" UUID;
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "cancellation_reason" TEXT;
ALTER TABLE "assessment_cycles" ADD COLUMN IF NOT EXISTS "updated_by_id" UUID;

UPDATE "assessment_cycles"
SET "assessment_template_id" = (SELECT "id" FROM "assessment_templates" ORDER BY "created_at" ASC LIMIT 1)
WHERE "assessment_template_id" IS NULL;

ALTER TABLE "assessment_cycles" ALTER COLUMN "assessment_template_id" SET NOT NULL;
ALTER TABLE "assessment_cycles" ALTER COLUMN "target_roles" DROP DEFAULT;

ALTER TABLE "assessment_cycles"
  ADD CONSTRAINT "assessment_cycles_assessment_template_id_fkey"
  FOREIGN KEY ("assessment_template_id") REFERENCES "assessment_templates"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "assessment_cycles"
  ADD CONSTRAINT "assessment_cycles_updated_by_id_fkey"
  FOREIGN KEY ("updated_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "assessment_cycles"
  ADD CONSTRAINT "assessment_cycles_published_by_id_fkey"
  FOREIGN KEY ("published_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "assessment_cycles"
  ADD CONSTRAINT "assessment_cycles_completed_by_id_fkey"
  FOREIGN KEY ("completed_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "assessment_cycles"
  ADD CONSTRAINT "assessment_cycles_cancelled_by_id_fkey"
  FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "assessment_cycles_start_date_idx" ON "assessment_cycles"("start_date");
CREATE INDEX IF NOT EXISTS "assessment_cycles_end_date_idx" ON "assessment_cycles"("end_date");
CREATE INDEX IF NOT EXISTS "assessment_cycles_assessment_template_id_idx" ON "assessment_cycles"("assessment_template_id");
CREATE INDEX IF NOT EXISTS "assessment_cycles_region_id_status_start_date_end_date_idx" ON "assessment_cycles"("region_id", "status", "start_date", "end_date");
