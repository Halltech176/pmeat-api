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

beforeAll(async () => {
  ({ prisma } = await import('../src/database/prisma'));
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
  const { disconnectRedis, redisClient } = await import('../src/redis/client');
  if (redisClient.status !== 'wait' && redisClient.status !== 'end') {
    await disconnectRedis();
  }
});

afterEach(async () => {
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
  const { BackgroundJobService } = await import('@/jobs/background-job.service');
  BackgroundJobService.clearRecordedEvents();
});
