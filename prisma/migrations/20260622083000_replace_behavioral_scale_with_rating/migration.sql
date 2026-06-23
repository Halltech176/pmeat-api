UPDATE "assessment_template_questions"
SET "question_type" = 'RATING'
WHERE "question_type" = 'BEHAVIORAL_SCALE';

UPDATE "assessment_cycle_questions"
SET "question_type" = 'RATING'
WHERE "question_type" = 'BEHAVIORAL_SCALE';
