CREATE TYPE "AssessmentAttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED');

CREATE TABLE "assessment_attempts" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "assessment_cycle_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "status" "AssessmentAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "submitted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "assessment_attempts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "assessment_responses" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "assessment_attempt_id" UUID NOT NULL,
  "question_id" UUID NOT NULL,
  "rating_value" INTEGER,
  "text_value" TEXT,
  "boolean_value" BOOLEAN,
  "selected_option_value" TEXT,
  "selected_option_values" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "assessment_responses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assessment_attempts_user_id_assessment_cycle_id_key"
  ON "assessment_attempts"("user_id", "assessment_cycle_id");
CREATE INDEX "assessment_attempts_assessment_cycle_id_idx" ON "assessment_attempts"("assessment_cycle_id");
CREATE INDEX "assessment_attempts_user_id_idx" ON "assessment_attempts"("user_id");
CREATE INDEX "assessment_attempts_status_idx" ON "assessment_attempts"("status");
CREATE INDEX "assessment_attempts_submitted_at_idx" ON "assessment_attempts"("submitted_at");

CREATE UNIQUE INDEX "assessment_responses_assessment_attempt_id_question_id_key"
  ON "assessment_responses"("assessment_attempt_id", "question_id");
CREATE INDEX "assessment_responses_assessment_attempt_id_idx" ON "assessment_responses"("assessment_attempt_id");
CREATE INDEX "assessment_responses_question_id_idx" ON "assessment_responses"("question_id");

ALTER TABLE "assessment_attempts"
  ADD CONSTRAINT "assessment_attempts_assessment_cycle_id_fkey"
  FOREIGN KEY ("assessment_cycle_id") REFERENCES "assessment_cycles"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assessment_attempts"
  ADD CONSTRAINT "assessment_attempts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assessment_responses"
  ADD CONSTRAINT "assessment_responses_assessment_attempt_id_fkey"
  FOREIGN KEY ("assessment_attempt_id") REFERENCES "assessment_attempts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assessment_responses"
  ADD CONSTRAINT "assessment_responses_question_id_fkey"
  FOREIGN KEY ("question_id") REFERENCES "assessment_template_questions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
