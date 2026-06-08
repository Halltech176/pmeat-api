/*
  Warnings:

  - The values [SPECIAL] on the enum `CycleFrequency` will be removed. If these variants are still used in the database, this will fail.
  - The values [IN_REVIEW,CLOSED] on the enum `CycleStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "CycleFrequency_new" AS ENUM ('QUARTERLY', 'HALF_YEARLY', 'ANNUAL', 'AD_HOC');
ALTER TABLE "assessment_cycles" ALTER COLUMN "frequency" TYPE "CycleFrequency_new" USING ("frequency"::text::"CycleFrequency_new");
ALTER TYPE "CycleFrequency" RENAME TO "CycleFrequency_old";
ALTER TYPE "CycleFrequency_new" RENAME TO "CycleFrequency";
DROP TYPE "public"."CycleFrequency_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "CycleStatus_new" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'UNDER_REVIEW', 'COMPLETED', 'CANCELLED');
ALTER TABLE "public"."assessment_cycles" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "assessment_cycles" ALTER COLUMN "status" TYPE "CycleStatus_new" USING ("status"::text::"CycleStatus_new");
ALTER TYPE "CycleStatus" RENAME TO "CycleStatus_old";
ALTER TYPE "CycleStatus_new" RENAME TO "CycleStatus";
DROP TYPE "public"."CycleStatus_old";
ALTER TABLE "assessment_cycles" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- DropIndex
DROP INDEX "assessment_cycles_start_date_end_date_idx";

-- AlterTable
ALTER TABLE "assessment_attempts" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_responses" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_template_question_options" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_template_questions" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_template_sections" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_templates" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "pm_assignments" ALTER COLUMN "id" DROP DEFAULT;

-- DropEnum
DROP TYPE "CyclePeriod";
