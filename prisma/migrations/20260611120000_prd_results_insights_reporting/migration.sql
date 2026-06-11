-- CreateEnum
CREATE TYPE "CommentaryStatus" AS ENUM ('PENDING', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "AssessmentAudience" AS ENUM ('SELF', 'STAKEHOLDER');

-- CreateEnum
CREATE TYPE "ParticipantStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "ReportGenerationStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ResultClassification" AS ENUM ('EXCEPTIONAL', 'STRONG', 'DEVELOPING', 'NEEDS_SUPPORT', 'INSUFFICIENT_DATA');

-- CreateEnum
CREATE TYPE "InsightType" AS ENUM ('STRENGTH', 'DEVELOPMENT_AREA', 'ALIGNMENT_GAP', 'FEEDBACK_THEME', 'RISK');

-- CreateEnum
CREATE TYPE "RiskSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "RecommendationPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "PartnershipHealthClassification" AS ENUM ('THRIVING', 'STABLE', 'WATCH', 'AT_RISK', 'INSUFFICIENT_DATA');

-- CreateEnum
CREATE TYPE "ExportFormat" AS ENUM ('JSON', 'CSV', 'XLSX', 'PDF');

-- CreateEnum
CREATE TYPE "ExportStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AiValidationStatus" ADD VALUE 'EXHAUSTED_REVIEW_REQUIRED';
ALTER TYPE "AiValidationStatus" ADD VALUE 'FAILED';

-- Development-stage reset: the canonical workflow changes attempt ownership,
-- questionnaire audience, review semantics, and generated-result storage.
DELETE FROM "assessment_responses";
DELETE FROM "assessment_attempts";
DELETE FROM "assessment_cycles";

-- DropForeignKey
ALTER TABLE "assessment_attempts" DROP CONSTRAINT "assessment_attempts_reviewed_by_id_fkey";

-- DropIndex
DROP INDEX "assessment_attempts_review_status_idx";

-- DropIndex
DROP INDEX "assessment_attempts_reviewed_by_id_idx";

-- DropIndex
DROP INDEX "assessment_cycle_sections_cycle_id_order_key";

-- AlterTable
ALTER TABLE "assessment_attempts" DROP COLUMN "review_status",
DROP COLUMN "reviewed_at",
DROP COLUMN "reviewed_by_id",
DROP COLUMN "supervisor_review_notes",
ADD COLUMN     "audience" "AssessmentAudience" NOT NULL,
ADD COLUMN     "feedback_request_id" UUID,
ADD COLUMN     "participant_id" UUID;

-- AlterTable
ALTER TABLE "assessment_cycle_question_options" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_cycle_questions" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_cycle_sections" ADD COLUMN     "audience" "AssessmentAudience" NOT NULL DEFAULT 'SELF',
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_cycles" ADD COLUMN     "review_end_date" TIMESTAMP(3),
ADD COLUMN     "stakeholder_feedback_template_id" UUID;

-- AlterTable
ALTER TABLE "assessment_responses" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "assessment_templates" ADD COLUMN     "classification_thresholds" JSONB NOT NULL DEFAULT '[{"classification":"EXCEPTIONAL","minPercent":90},{"classification":"STRONG","minPercent":75},{"classification":"DEVELOPING","minPercent":60},{"classification":"NEEDS_SUPPORT","minPercent":0}]';

-- AlterTable
ALTER TABLE "notifications" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- DropEnum
DROP TYPE "SupervisorReviewStatus";

-- CreateTable
CREATE TABLE "assessment_participants" (
    "id" UUID NOT NULL,
    "assessment_cycle_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "RoleName" NOT NULL,
    "status" "ParticipantStatus" NOT NULL DEFAULT 'PENDING',
    "included_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),

    CONSTRAINT "assessment_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedback_requests" (
    "id" UUID NOT NULL,
    "assessment_cycle_id" UUID NOT NULL,
    "stakeholder_id" UUID NOT NULL,
    "target_pm_id" UUID NOT NULL,
    "status" "ParticipantStatus" NOT NULL DEFAULT 'PENDING',
    "due_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),

    CONSTRAINT "feedback_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supervisor_commentaries" (
    "id" UUID NOT NULL,
    "assessment_cycle_id" UUID NOT NULL,
    "pm_id" UUID NOT NULL,
    "supervisor_id" UUID NOT NULL,
    "status" "CommentaryStatus" NOT NULL DEFAULT 'PENDING',
    "commentary" TEXT,
    "submitted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supervisor_commentaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_results" (
    "id" UUID NOT NULL,
    "assessment_cycle_id" UUID NOT NULL,
    "pm_id" UUID NOT NULL,
    "status" "ReportGenerationStatus" NOT NULL DEFAULT 'PENDING',
    "overall_score" DOUBLE PRECISION,
    "overall_classification" "ResultClassification" NOT NULL DEFAULT 'INSUFFICIENT_DATA',
    "response_count" INTEGER NOT NULL DEFAULT 0,
    "stakeholder_count" INTEGER NOT NULL DEFAULT 0,
    "source_snapshot" JSONB,
    "executive_summary" TEXT,
    "analysis_model" TEXT,
    "analysis_schema_version" INTEGER NOT NULL DEFAULT 1,
    "generated_at" TIMESTAMP(3),
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competency_results" (
    "id" UUID NOT NULL,
    "assessment_result_id" UUID NOT NULL,
    "competency_key" TEXT NOT NULL,
    "competency_name" TEXT NOT NULL,
    "self_score" DOUBLE PRECISION,
    "stakeholder_score" DOUBLE PRECISION,
    "combined_score" DOUBLE PRECISION,
    "classification" "ResultClassification" NOT NULL,
    "alignment_gap" DOUBLE PRECISION,
    "evidence_count" INTEGER NOT NULL DEFAULT 0,
    "order" INTEGER NOT NULL,

    CONSTRAINT "competency_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_insights" (
    "id" UUID NOT NULL,
    "assessment_result_id" UUID NOT NULL,
    "type" "InsightType" NOT NULL,
    "title" TEXT NOT NULL,
    "narrative" TEXT NOT NULL,
    "competency_key" TEXT,
    "evidence" JSONB NOT NULL,
    "confidence" INTEGER NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "assessment_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "development_recommendations" (
    "id" UUID NOT NULL,
    "assessment_result_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "success_measure" TEXT NOT NULL,
    "target_date" TIMESTAMP(3),
    "competency_key" TEXT,
    "priority" "RecommendationPriority" NOT NULL,
    "order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "development_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommended_learning_resources" (
    "id" UUID NOT NULL,
    "recommendation_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "provider" TEXT NOT NULL,
    "url" TEXT,
    "resource_type" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "recommended_learning_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partnership_health_results" (
    "id" UUID NOT NULL,
    "assessment_result_id" UUID NOT NULL,
    "classification" "PartnershipHealthClassification" NOT NULL,
    "alignment_score" DOUBLE PRECISION,
    "trust_score" DOUBLE PRECISION,
    "execution_score" DOUBLE PRECISION,
    "narrative" TEXT NOT NULL,
    "dimensions" JSONB NOT NULL,

    CONSTRAINT "partnership_health_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_alerts" (
    "id" UUID NOT NULL,
    "assessment_result_id" UUID NOT NULL,
    "severity" "RiskSeverity" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "competency_key" TEXT,
    "evidence" JSONB NOT NULL,
    "acknowledged_at" TIMESTAMP(3),
    "acknowledged_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_exports" (
    "id" UUID NOT NULL,
    "assessment_cycle_id" UUID,
    "assessment_result_id" UUID,
    "requested_by_id" UUID NOT NULL,
    "format" "ExportFormat" NOT NULL,
    "status" "ExportStatus" NOT NULL DEFAULT 'PENDING',
    "filename" TEXT,
    "content_type" TEXT,
    "file_data" BYTEA,
    "failure_reason" TEXT,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assessment_participants_assessment_cycle_id_status_idx" ON "assessment_participants"("assessment_cycle_id", "status");

-- CreateIndex
CREATE INDEX "assessment_participants_user_id_status_idx" ON "assessment_participants"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_participants_assessment_cycle_id_user_id_role_key" ON "assessment_participants"("assessment_cycle_id", "user_id", "role");

-- CreateIndex
CREATE INDEX "feedback_requests_stakeholder_id_status_due_at_idx" ON "feedback_requests"("stakeholder_id", "status", "due_at");

-- CreateIndex
CREATE INDEX "feedback_requests_target_pm_id_status_idx" ON "feedback_requests"("target_pm_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_requests_assessment_cycle_id_stakeholder_id_target_key" ON "feedback_requests"("assessment_cycle_id", "stakeholder_id", "target_pm_id");

-- CreateIndex
CREATE INDEX "supervisor_commentaries_supervisor_id_status_idx" ON "supervisor_commentaries"("supervisor_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "supervisor_commentaries_assessment_cycle_id_pm_id_key" ON "supervisor_commentaries"("assessment_cycle_id", "pm_id");

-- CreateIndex
CREATE INDEX "assessment_results_pm_id_generated_at_idx" ON "assessment_results"("pm_id", "generated_at");

-- CreateIndex
CREATE INDEX "assessment_results_status_idx" ON "assessment_results"("status");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_results_assessment_cycle_id_pm_id_key" ON "assessment_results"("assessment_cycle_id", "pm_id");

-- CreateIndex
CREATE INDEX "competency_results_assessment_result_id_order_idx" ON "competency_results"("assessment_result_id", "order");

-- CreateIndex
CREATE UNIQUE INDEX "competency_results_assessment_result_id_competency_key_key" ON "competency_results"("assessment_result_id", "competency_key");

-- CreateIndex
CREATE INDEX "assessment_insights_assessment_result_id_type_order_idx" ON "assessment_insights"("assessment_result_id", "type", "order");

-- CreateIndex
CREATE INDEX "development_recommendations_assessment_result_id_priority_o_idx" ON "development_recommendations"("assessment_result_id", "priority", "order");

-- CreateIndex
CREATE INDEX "recommended_learning_resources_recommendation_id_order_idx" ON "recommended_learning_resources"("recommendation_id", "order");

-- CreateIndex
CREATE UNIQUE INDEX "partnership_health_results_assessment_result_id_key" ON "partnership_health_results"("assessment_result_id");

-- CreateIndex
CREATE INDEX "risk_alerts_assessment_result_id_severity_idx" ON "risk_alerts"("assessment_result_id", "severity");

-- CreateIndex
CREATE INDEX "risk_alerts_acknowledged_by_id_idx" ON "risk_alerts"("acknowledged_by_id");

-- CreateIndex
CREATE INDEX "report_exports_requested_by_id_status_created_at_idx" ON "report_exports"("requested_by_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "report_exports_assessment_result_id_idx" ON "report_exports"("assessment_result_id");

-- CreateIndex
CREATE INDEX "report_exports_assessment_cycle_id_idx" ON "report_exports"("assessment_cycle_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_attempts_participant_id_key" ON "assessment_attempts"("participant_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_attempts_feedback_request_id_key" ON "assessment_attempts"("feedback_request_id");

-- CreateIndex
CREATE INDEX "assessment_attempts_audience_idx" ON "assessment_attempts"("audience");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_cycle_sections_cycle_id_audience_order_key" ON "assessment_cycle_sections"("cycle_id", "audience", "order");

-- CreateIndex
CREATE INDEX "assessment_cycles_stakeholder_feedback_template_id_idx" ON "assessment_cycles"("stakeholder_feedback_template_id");

-- AddForeignKey
ALTER TABLE "assessment_cycles" ADD CONSTRAINT "assessment_cycles_stakeholder_feedback_template_id_fkey" FOREIGN KEY ("stakeholder_feedback_template_id") REFERENCES "assessment_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "assessment_participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_feedback_request_id_fkey" FOREIGN KEY ("feedback_request_id") REFERENCES "feedback_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_participants" ADD CONSTRAINT "assessment_participants_assessment_cycle_id_fkey" FOREIGN KEY ("assessment_cycle_id") REFERENCES "assessment_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_participants" ADD CONSTRAINT "assessment_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedback_requests" ADD CONSTRAINT "feedback_requests_assessment_cycle_id_fkey" FOREIGN KEY ("assessment_cycle_id") REFERENCES "assessment_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedback_requests" ADD CONSTRAINT "feedback_requests_stakeholder_id_fkey" FOREIGN KEY ("stakeholder_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedback_requests" ADD CONSTRAINT "feedback_requests_target_pm_id_fkey" FOREIGN KEY ("target_pm_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supervisor_commentaries" ADD CONSTRAINT "supervisor_commentaries_assessment_cycle_id_fkey" FOREIGN KEY ("assessment_cycle_id") REFERENCES "assessment_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supervisor_commentaries" ADD CONSTRAINT "supervisor_commentaries_pm_id_fkey" FOREIGN KEY ("pm_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supervisor_commentaries" ADD CONSTRAINT "supervisor_commentaries_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_assessment_cycle_id_fkey" FOREIGN KEY ("assessment_cycle_id") REFERENCES "assessment_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_pm_id_fkey" FOREIGN KEY ("pm_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competency_results" ADD CONSTRAINT "competency_results_assessment_result_id_fkey" FOREIGN KEY ("assessment_result_id") REFERENCES "assessment_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_insights" ADD CONSTRAINT "assessment_insights_assessment_result_id_fkey" FOREIGN KEY ("assessment_result_id") REFERENCES "assessment_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "development_recommendations" ADD CONSTRAINT "development_recommendations_assessment_result_id_fkey" FOREIGN KEY ("assessment_result_id") REFERENCES "assessment_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommended_learning_resources" ADD CONSTRAINT "recommended_learning_resources_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "development_recommendations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partnership_health_results" ADD CONSTRAINT "partnership_health_results_assessment_result_id_fkey" FOREIGN KEY ("assessment_result_id") REFERENCES "assessment_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_alerts" ADD CONSTRAINT "risk_alerts_assessment_result_id_fkey" FOREIGN KEY ("assessment_result_id") REFERENCES "assessment_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_alerts" ADD CONSTRAINT "risk_alerts_acknowledged_by_id_fkey" FOREIGN KEY ("acknowledged_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_assessment_cycle_id_fkey" FOREIGN KEY ("assessment_cycle_id") REFERENCES "assessment_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_assessment_result_id_fkey" FOREIGN KEY ("assessment_result_id") REFERENCES "assessment_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "assessment_attempts_user_id_assessment_cycle_id_target_pm_id_ke" RENAME TO "assessment_attempts_user_id_assessment_cycle_id_target_pm_i_key";

-- RenameIndex
ALTER INDEX "assessment_responses_assessment_attempt_id_cycle_question_id_ke" RENAME TO "assessment_responses_assessment_attempt_id_cycle_question_i_key";
