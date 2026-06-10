DROP TABLE IF EXISTS "assessment_responses" CASCADE;
DROP TABLE IF EXISTS "assessments" CASCADE;

CREATE TABLE "assessment_cycle_sections" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "cycle_id" UUID NOT NULL,
  "source_section_id" UUID,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_cycle_sections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "assessment_cycle_questions" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "cycle_section_id" UUID NOT NULL,
  "source_question_id" UUID,
  "question_text" TEXT NOT NULL,
  "description" TEXT,
  "help_text" TEXT,
  "narrative_prompt" TEXT,
  "requires_narrative" BOOLEAN NOT NULL DEFAULT true,
  "question_type" "AssessmentQuestionType" NOT NULL,
  "is_required" BOOLEAN NOT NULL DEFAULT true,
  "order" INTEGER NOT NULL,
  "min_score" INTEGER,
  "max_score" INTEGER,
  "is_custom" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_cycle_questions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "assessment_cycle_question_options" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "cycle_question_id" UUID NOT NULL,
  "source_option_id" UUID,
  "label" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_cycle_question_options_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "assessment_responses" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "assessment_attempt_id" UUID NOT NULL,
  "cycle_question_id" UUID NOT NULL,
  "rating_value" INTEGER,
  "text_value" TEXT,
  "boolean_value" BOOLEAN,
  "selected_option_value" TEXT,
  "selected_option_values" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "narrative_evidence" TEXT,
  "ai_validation_status" "AiValidationStatus" NOT NULL DEFAULT 'NOT_RUN',
  "ai_validation_summary" TEXT,
  "ai_follow_up_questions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "ai_follow_up_answers" JSONB,
  "ai_follow_up_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_responses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assessment_cycle_sections_cycle_id_order_key" ON "assessment_cycle_sections"("cycle_id", "order");
CREATE INDEX "assessment_cycle_sections_cycle_id_idx" ON "assessment_cycle_sections"("cycle_id");
CREATE INDEX "assessment_cycle_sections_source_section_id_idx" ON "assessment_cycle_sections"("source_section_id");

CREATE UNIQUE INDEX "assessment_cycle_questions_cycle_section_id_order_key" ON "assessment_cycle_questions"("cycle_section_id", "order");
CREATE INDEX "assessment_cycle_questions_cycle_section_id_idx" ON "assessment_cycle_questions"("cycle_section_id");
CREATE INDEX "assessment_cycle_questions_source_question_id_idx" ON "assessment_cycle_questions"("source_question_id");

CREATE UNIQUE INDEX "assessment_cycle_question_options_cycle_question_id_order_key" ON "assessment_cycle_question_options"("cycle_question_id", "order");
CREATE UNIQUE INDEX "assessment_cycle_question_options_cycle_question_id_value_key" ON "assessment_cycle_question_options"("cycle_question_id", "value");
CREATE INDEX "assessment_cycle_question_options_cycle_question_id_idx" ON "assessment_cycle_question_options"("cycle_question_id");
CREATE INDEX "assessment_cycle_question_options_source_option_id_idx" ON "assessment_cycle_question_options"("source_option_id");

CREATE UNIQUE INDEX "assessment_responses_assessment_attempt_id_cycle_question_id_key" ON "assessment_responses"("assessment_attempt_id", "cycle_question_id");
CREATE INDEX "assessment_responses_assessment_attempt_id_idx" ON "assessment_responses"("assessment_attempt_id");
CREATE INDEX "assessment_responses_cycle_question_id_idx" ON "assessment_responses"("cycle_question_id");

ALTER TABLE "assessment_cycle_sections" ADD CONSTRAINT "assessment_cycle_sections_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "assessment_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_cycle_sections" ADD CONSTRAINT "assessment_cycle_sections_source_section_id_fkey" FOREIGN KEY ("source_section_id") REFERENCES "assessment_template_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "assessment_cycle_questions" ADD CONSTRAINT "assessment_cycle_questions_cycle_section_id_fkey" FOREIGN KEY ("cycle_section_id") REFERENCES "assessment_cycle_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_cycle_questions" ADD CONSTRAINT "assessment_cycle_questions_source_question_id_fkey" FOREIGN KEY ("source_question_id") REFERENCES "assessment_template_questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "assessment_cycle_question_options" ADD CONSTRAINT "assessment_cycle_question_options_cycle_question_id_fkey" FOREIGN KEY ("cycle_question_id") REFERENCES "assessment_cycle_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_cycle_question_options" ADD CONSTRAINT "assessment_cycle_question_options_source_option_id_fkey" FOREIGN KEY ("source_option_id") REFERENCES "assessment_template_question_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "assessment_responses" ADD CONSTRAINT "assessment_responses_assessment_attempt_id_fkey" FOREIGN KEY ("assessment_attempt_id") REFERENCES "assessment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_responses" ADD CONSTRAINT "assessment_responses_cycle_question_id_fkey" FOREIGN KEY ("cycle_question_id") REFERENCES "assessment_cycle_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
