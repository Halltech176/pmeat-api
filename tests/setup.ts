import fs from 'fs';
import path from 'path';

const envTestPath = path.resolve(__dirname, '../.env.test');
const envFile = fs.readFileSync(envTestPath, 'utf8');
for (const line of envFile.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const [key, ...valueParts] = trimmed.split('=');
  process.env[key] = valueParts.join('=');
}

let prisma: typeof import('../src/database/prisma').prisma;

async function cleanupDatabase() {
  await prisma.outboxEvent.deleteMany();
  await prisma.reportExport.deleteMany();
  await prisma.riskAlert.deleteMany();
  await prisma.recommendedLearningResource.deleteMany();
  await prisma.developmentRecommendation.deleteMany();
  await prisma.assessmentInsight.deleteMany();
  await prisma.competencyResult.deleteMany();
  await prisma.partnershipHealthResult.deleteMany();
  await prisma.assessmentResult.deleteMany();
  await prisma.supervisorCommentary.deleteMany();
  await prisma.assessmentResponse.deleteMany();
  await prisma.assessmentAttempt.deleteMany();
  await prisma.feedbackRequest.deleteMany();
  await prisma.assessmentParticipant.deleteMany();
  await prisma.learningResource.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.pmAssignment.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.assessmentCycle.deleteMany();
  await prisma.assessmentTemplateQuestionOption.deleteMany();
  await prisma.assessmentTemplateQuestion.deleteMany();
  await prisma.assessmentTemplateSection.deleteMany();
  await prisma.assessmentTemplate.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.region.deleteMany();
}

async function ensureAssessmentSchema() {
  await prisma.$executeRawUnsafe(`
    DO $$
    DECLARE
      scoring_mode_type oid;
    BEGIN
      SELECT oid
      INTO scoring_mode_type
      FROM pg_type
      WHERE typname = 'AssessmentQuestionScoringMode';

      IF scoring_mode_type IS NULL THEN
        CREATE TYPE "AssessmentQuestionScoringMode" AS ENUM ('NONE', 'MANUAL');
      ELSIF EXISTS (
        SELECT 1
        FROM pg_enum
        WHERE enumtypid = scoring_mode_type
          AND enumlabel = 'AUTO_BY_POSITION'
      ) THEN
        ALTER TYPE "AssessmentQuestionScoringMode" RENAME VALUE 'AUTO_BY_POSITION' TO 'MANUAL';
      END IF;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "assessment_templates"
    ADD COLUMN IF NOT EXISTS "phi_allocation" JSONB NOT NULL DEFAULT '{"LCI":40,"BA":30,"PM":30}',
    ADD COLUMN IF NOT EXISTS "grade_bands" JSONB NOT NULL DEFAULT '[{"minScore":90,"maxScore":100,"grade":"A","label":"Excellent"},{"minScore":80,"maxScore":89.99,"grade":"B","label":"Very Good"},{"minScore":70,"maxScore":79.99,"grade":"C","label":"Good"},{"minScore":60,"maxScore":69.99,"grade":"D","label":"Fair"},{"minScore":0,"maxScore":59.99,"grade":"E","label":"Needs Improvement"}]';
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "assessment_cycles"
    ADD COLUMN IF NOT EXISTS "phi_allocation" JSONB NOT NULL DEFAULT '{"LCI":40,"BA":30,"PM":30}',
    ADD COLUMN IF NOT EXISTS "grade_bands" JSONB NOT NULL DEFAULT '[{"minScore":90,"maxScore":100,"grade":"A","label":"Excellent"},{"minScore":80,"maxScore":89.99,"grade":"B","label":"Very Good"},{"minScore":70,"maxScore":79.99,"grade":"C","label":"Good"},{"minScore":60,"maxScore":69.99,"grade":"D","label":"Fair"},{"minScore":0,"maxScore":59.99,"grade":"E","label":"Needs Improvement"}]';
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "assessment_template_questions"
    ADD COLUMN IF NOT EXISTS "scoring_mode" "AssessmentQuestionScoringMode" NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN IF NOT EXISTS "scale_size" INTEGER,
    ADD COLUMN IF NOT EXISTS "true_option_value" TEXT;
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "assessment_cycle_questions"
    ADD COLUMN IF NOT EXISTS "scoring_mode" "AssessmentQuestionScoringMode" NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN IF NOT EXISTS "scale_size" INTEGER,
    ADD COLUMN IF NOT EXISTS "true_option_value" TEXT;
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "assessment_results"
    ADD COLUMN IF NOT EXISTS "lci_average_score" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "ba_average_score" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "pm_self_assessment_score" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "final_phi_score" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "final_grade" TEXT,
    ADD COLUMN IF NOT EXISTS "final_grade_label" TEXT;
  `);
}

beforeAll(async () => {
  ({ prisma } = await import('../src/database/prisma'));
  await prisma.$connect();
  await ensureAssessmentSchema();
  await cleanupDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
  const { disconnectRedis, redisClient } = await import('../src/redis/client');
  if (redisClient.status !== 'wait' && redisClient.status !== 'end') {
    await disconnectRedis();
  }
});

afterEach(async () => {
  await cleanupDatabase();
  const { BackgroundJobService } = await import('@/jobs/background-job.service');
  BackgroundJobService.clearRecordedEvents();
});
