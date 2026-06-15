DROP INDEX IF EXISTS "assessment_cycles_region_id_status_start_date_end_date_idx";
DROP INDEX IF EXISTS "assessment_cycles_region_id_idx";

ALTER TABLE "assessment_cycles"
  DROP CONSTRAINT IF EXISTS "assessment_cycles_region_id_fkey";

ALTER TABLE "assessment_cycles"
  DROP COLUMN IF EXISTS "region_id";

CREATE INDEX IF NOT EXISTS "assessment_cycles_status_start_date_end_date_idx"
  ON "assessment_cycles"("status", "start_date", "end_date");
