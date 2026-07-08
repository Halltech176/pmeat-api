ALTER TABLE "assessment_cycles"
ADD COLUMN "period" TEXT,
ADD COLUMN "year" INTEGER;

UPDATE "assessment_cycles"
SET
  "period" = CASE
    WHEN "frequency" = 'ANNUAL' THEN 'Year'
    WHEN "frequency" = 'HALF_YEARLY' AND EXTRACT(MONTH FROM "start_date") <= 6 THEN 'H1'
    WHEN "frequency" = 'HALF_YEARLY' AND EXTRACT(MONTH FROM "start_date") > 6 THEN 'H2'
    WHEN EXTRACT(MONTH FROM "start_date") <= 3 THEN 'Q1'
    WHEN EXTRACT(MONTH FROM "start_date") <= 6 THEN 'Q2'
    WHEN EXTRACT(MONTH FROM "start_date") <= 9 THEN 'Q3'
    ELSE 'Q4'
  END,
  "year" = EXTRACT(YEAR FROM "start_date")::INTEGER
WHERE "period" IS NULL OR "year" IS NULL;

ALTER TABLE "assessment_cycles"
ALTER COLUMN "period" SET NOT NULL,
ALTER COLUMN "year" SET NOT NULL;

CREATE INDEX "assessment_cycles_period_idx" ON "assessment_cycles"("period");
CREATE INDEX "assessment_cycles_year_idx" ON "assessment_cycles"("year");
