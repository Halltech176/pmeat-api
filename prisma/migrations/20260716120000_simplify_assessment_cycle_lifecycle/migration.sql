-- Preserve terminal history while simplifying the public lifecycle to DRAFT -> ACTIVE -> CLOSED.
ALTER TABLE "assessment_cycles" RENAME COLUMN "completed_at" TO "closed_at";
ALTER TABLE "assessment_cycles" RENAME COLUMN "completed_by_id" TO "closed_by_id";
ALTER TABLE "assessment_cycles" ADD COLUMN "assessment_closed_at" TIMESTAMP(3);

-- Cancelled and scheduled cycles are drafts in the simplified lifecycle.
-- Remove lifecycle metadata that would incorrectly make those drafts look published or terminal.
UPDATE "assessment_cycles"
SET "published_at" = NULL,
    "published_by_id" = NULL,
    "closed_at" = NULL,
    "closed_by_id" = NULL,
    "cancelled_at" = NULL,
    "cancelled_by_id" = NULL,
    "cancellation_reason" = NULL
WHERE "status"::text IN ('CANCELLED', 'SCHEDULED');

-- Date-only values arrive at midnight. Treat assessment and review end dates as inclusive days.
UPDATE "assessment_cycles"
SET "end_date" = DATE_TRUNC('day', "end_date") + INTERVAL '1 day' - INTERVAL '1 millisecond'
WHERE "end_date" = DATE_TRUNC('day', "end_date");

UPDATE "assessment_cycles"
SET "review_end_date" = DATE_TRUNC('day', "review_end_date") + INTERVAL '1 day' - INTERVAL '1 millisecond'
WHERE "review_end_date" IS NOT NULL
  AND "review_end_date" = DATE_TRUNC('day', "review_end_date");

ALTER TYPE "CycleStatus" RENAME TO "CycleStatus_old";
CREATE TYPE "CycleStatus" AS ENUM ('DRAFT', 'ACTIVE', 'CLOSED');
ALTER TABLE "assessment_cycles" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "assessment_cycles"
  ALTER COLUMN "status" TYPE "CycleStatus"
  USING (
    CASE "status"::text
      WHEN 'SCHEDULED' THEN 'DRAFT'
      WHEN 'UNDER_REVIEW' THEN 'ACTIVE'
      WHEN 'COMPLETED' THEN 'CLOSED'
      WHEN 'CANCELLED' THEN 'DRAFT'
      ELSE "status"::text
    END
  )::"CycleStatus";
ALTER TABLE "assessment_cycles" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
DROP TYPE "CycleStatus_old";

-- Previously scheduled cycles were published early; return them to a genuine draft state.
UPDATE "assessment_cycles"
SET "published_at" = NULL, "published_by_id" = NULL
WHERE "status" = 'DRAFT' AND "start_date" > NOW();

-- Keep the best existing PM self-attempt if legacy nullable uniqueness allowed duplicates.
WITH ranked_self_attempts AS (
  SELECT "id",
         ROW_NUMBER() OVER (
           PARTITION BY "user_id", "assessment_cycle_id"
           ORDER BY CASE WHEN "status" = 'SUBMITTED' THEN 0 ELSE 1 END,
                    "created_at" ASC,
                    "id" ASC
         ) AS row_number
  FROM "assessment_attempts"
  WHERE "target_pm_id" IS NULL
)
DELETE FROM "assessment_attempts"
WHERE "id" IN (
  SELECT "id" FROM ranked_self_attempts WHERE row_number > 1
);

CREATE UNIQUE INDEX "assessment_attempts_one_self_attempt_per_cycle_user_idx"
  ON "assessment_attempts"("user_id", "assessment_cycle_id")
  WHERE "target_pm_id" IS NULL;
