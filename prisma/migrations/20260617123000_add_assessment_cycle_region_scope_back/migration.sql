CREATE TABLE "assessment_cycle_regions" (
  "assessment_cycle_id" UUID NOT NULL,
  "region_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "assessment_cycle_regions_pkey" PRIMARY KEY ("assessment_cycle_id", "region_id"),
  CONSTRAINT "assessment_cycle_regions_assessment_cycle_id_fkey"
    FOREIGN KEY ("assessment_cycle_id") REFERENCES "assessment_cycles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "assessment_cycle_regions_region_id_fkey"
    FOREIGN KEY ("region_id") REFERENCES "regions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "assessment_cycle_regions_region_id_idx"
  ON "assessment_cycle_regions"("region_id");

CREATE INDEX "assessment_cycle_regions_assessment_cycle_id_idx"
  ON "assessment_cycle_regions"("assessment_cycle_id");
