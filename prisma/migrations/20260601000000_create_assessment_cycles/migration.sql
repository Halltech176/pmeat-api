-- CreateEnum
CREATE TYPE "CycleFrequency" AS ENUM ('QUARTERLY', 'ANNUAL', 'SPECIAL');

-- CreateEnum
CREATE TYPE "CyclePeriod" AS ENUM ('Q1', 'Q2', 'Q3', 'Q4', 'ANNUAL', 'SPECIAL');

-- CreateEnum
CREATE TYPE "CycleStatus" AS ENUM ('DRAFT', 'ACTIVE', 'IN_REVIEW', 'CLOSED', 'CANCELLED');

-- CreateTable
CREATE TABLE "assessment_cycles" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "frequency" "CycleFrequency" NOT NULL,
  "period" "CyclePeriod" NOT NULL,
  "year" INTEGER NOT NULL,
  "start_date" TIMESTAMP(3) NOT NULL,
  "end_date" TIMESTAMP(3) NOT NULL,
  "submission_start_date" TIMESTAMP(3) NOT NULL,
  "submission_end_date" TIMESTAMP(3) NOT NULL,
  "review_start_date" TIMESTAMP(3) NOT NULL,
  "review_end_date" TIMESTAMP(3) NOT NULL,
  "status" "CycleStatus" NOT NULL DEFAULT 'DRAFT',
  "region_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),

  CONSTRAINT "assessment_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assessment_cycles_region_id_year_frequency_period_key" ON "assessment_cycles"("region_id", "year", "frequency", "period");

-- CreateIndex
CREATE INDEX "assessment_cycles_region_id_idx" ON "assessment_cycles"("region_id");

-- CreateIndex
CREATE INDEX "assessment_cycles_status_idx" ON "assessment_cycles"("status");

-- CreateIndex
CREATE INDEX "assessment_cycles_frequency_idx" ON "assessment_cycles"("frequency");

-- CreateIndex
CREATE INDEX "assessment_cycles_period_idx" ON "assessment_cycles"("period");

-- CreateIndex
CREATE INDEX "assessment_cycles_year_idx" ON "assessment_cycles"("year");

-- CreateIndex
CREATE INDEX "assessment_cycles_created_by_id_idx" ON "assessment_cycles"("created_by_id");

-- CreateIndex
CREATE INDEX "assessment_cycles_start_date_end_date_idx" ON "assessment_cycles"("start_date", "end_date");

-- CreateIndex
CREATE INDEX "assessment_cycles_submission_start_date_submission_end_date_idx" ON "assessment_cycles"("submission_start_date", "submission_end_date");

-- CreateIndex
CREATE INDEX "assessment_cycles_review_start_date_review_end_date_idx" ON "assessment_cycles"("review_start_date", "review_end_date");

-- CreateIndex
CREATE INDEX "assessment_cycles_deleted_at_idx" ON "assessment_cycles"("deleted_at");

-- AddForeignKey
ALTER TABLE "assessment_cycles" ADD CONSTRAINT "assessment_cycles_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_cycles" ADD CONSTRAINT "assessment_cycles_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
