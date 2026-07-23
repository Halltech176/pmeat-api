ALTER TABLE "assessment_results"
ADD COLUMN "approved_at" TIMESTAMP(3),
ADD COLUMN "approved_by_id" UUID;

-- Reports generated before this workflow were delivered immediately, so preserve
-- their existing PM visibility when the new approval gate is introduced.
UPDATE "assessment_results"
SET "approved_at" = "generated_at"
WHERE "status" = 'COMPLETED' AND "generated_at" IS NOT NULL;

CREATE INDEX "assessment_results_approved_at_idx"
ON "assessment_results"("approved_at");

ALTER TABLE "assessment_results"
ADD CONSTRAINT "assessment_results_approved_by_id_fkey"
FOREIGN KEY ("approved_by_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
