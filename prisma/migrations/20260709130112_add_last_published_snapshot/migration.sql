/*
  Warnings:

  - The values [TEXT,LINEAR_SCALE,BEHAVIORAL_SCALE] on the enum `AssessmentQuestionType` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "AssessmentQuestionType_new" AS ENUM ('RATING', 'BOOLEAN', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'DROPDOWN');
ALTER TABLE "assessment_template_questions" ALTER COLUMN "question_type" TYPE "AssessmentQuestionType_new" USING ("question_type"::text::"AssessmentQuestionType_new");
ALTER TABLE "assessment_cycle_questions" ALTER COLUMN "question_type" TYPE "AssessmentQuestionType_new" USING ("question_type"::text::"AssessmentQuestionType_new");
ALTER TYPE "AssessmentQuestionType" RENAME TO "AssessmentQuestionType_old";
ALTER TYPE "AssessmentQuestionType_new" RENAME TO "AssessmentQuestionType";
DROP TYPE "public"."AssessmentQuestionType_old";
COMMIT;

-- DropIndex
DROP INDEX "assessment_attempts_respondent_role_idx";

-- DropIndex
DROP INDEX "assessment_templates_target_roles_idx";

-- AlterTable
ALTER TABLE "assessment_cycles" ADD COLUMN     "last_published_snapshot" JSONB;

-- AlterTable
ALTER TABLE "stored_files" ALTER COLUMN "updated_at" DROP DEFAULT;
