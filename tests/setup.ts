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
  const tables = (
    await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
      `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename <> '_prisma_migrations'`,
    )
  )
    .map(({ tablename }) => `"${tablename}"`)
    .join(', ');

  if (!tables) return;

  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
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
    ADD COLUMN IF NOT EXISTS "grade_bands" JSONB NOT NULL DEFAULT '[{"minScore":90,"maxScore":100,"grade":"A","label":"Excellent"},{"minScore":80,"maxScore":89.99,"grade":"B","label":"Very Good"},{"minScore":70,"maxScore":79.99,"grade":"C","label":"Good"},{"minScore":60,"maxScore":69.99,"grade":"D","label":"Fair"},{"minScore":0,"maxScore":59.99,"grade":"E","label":"Needs Improvement"}]',
    ADD COLUMN IF NOT EXISTS "period" TEXT,
    ADD COLUMN IF NOT EXISTS "year" INTEGER,
    ADD COLUMN IF NOT EXISTS "last_published_snapshot" JSONB;
  `);
  await prisma.$executeRawUnsafe(`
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
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "assessment_cycles"
    ALTER COLUMN "period" SET NOT NULL,
    ALTER COLUMN "year" SET NOT NULL;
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
    ADD COLUMN IF NOT EXISTS "final_grade_label" TEXT,
    ADD COLUMN IF NOT EXISTS "approved_at" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "approved_by_id" UUID;
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "assessment_results_approved_at_idx"
    ON "assessment_results"("approved_at");
  `);
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'assessment_results_approved_by_id_fkey'
      ) THEN
        ALTER TABLE "assessment_results"
        ADD CONSTRAINT "assessment_results_approved_by_id_fkey"
        FOREIGN KEY ("approved_by_id") REFERENCES "users"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
      END IF;
    END $$;
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE "competency_results"
    ADD COLUMN IF NOT EXISTS "lci_score" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "ba_score" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "stakeholder_score" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "combined_score" DOUBLE PRECISION;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "stored_files" (
      "id" UUID NOT NULL,
      "category" TEXT NOT NULL,
      "provider" TEXT NOT NULL,
      "key" TEXT NOT NULL,
      "url" TEXT NOT NULL,
      "original_name" TEXT NOT NULL,
      "content_type" TEXT NOT NULL,
      "size" INTEGER NOT NULL,
      "uploaded_by_id" UUID,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "stored_files_key_key"
    ON "stored_files"("key");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "stored_files_category_created_at_idx"
    ON "stored_files"("category", "created_at");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "stored_files_uploaded_by_id_created_at_idx"
    ON "stored_files"("uploaded_by_id", "created_at");
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "learning_resources"
    ADD COLUMN IF NOT EXISTS "stored_file_id" UUID;
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "learning_resources_stored_file_id_idx"
    ON "learning_resources"("stored_file_id");
  `);
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'learning_resources_stored_file_id_fkey'
      ) THEN
        ALTER TABLE "learning_resources"
        ADD CONSTRAINT "learning_resources_stored_file_id_fkey"
        FOREIGN KEY ("stored_file_id") REFERENCES "stored_files"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
      END IF;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'stored_files_uploaded_by_id_fkey'
      ) THEN
        ALTER TABLE "stored_files"
        ADD CONSTRAINT "stored_files_uploaded_by_id_fkey"
        FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
      END IF;
    END $$;
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "report_exports"
    ADD COLUMN IF NOT EXISTS "stored_file_id" UUID;
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "report_exports_stored_file_id_idx"
    ON "report_exports"("stored_file_id");
  `);
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'report_exports_stored_file_id_fkey'
      ) THEN
        ALTER TABLE "report_exports"
        ADD CONSTRAINT "report_exports_stored_file_id_fkey"
        FOREIGN KEY ("stored_file_id") REFERENCES "stored_files"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
      END IF;
    END $$;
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
