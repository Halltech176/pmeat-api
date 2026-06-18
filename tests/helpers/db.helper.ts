import { prisma } from '../../src/database/prisma';

export async function clearDatabase(): Promise<void> {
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
  await prisma.assessmentCycle.deleteMany();
  await prisma.assessmentTemplateQuestionOption.deleteMany();
  await prisma.assessmentTemplateQuestion.deleteMany();
  await prisma.assessmentTemplateSection.deleteMany();
  await prisma.assessmentTemplate.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.region.deleteMany();
}

export function seedTestRegion() {
  return prisma.region.upsert({
    where: { code: 'AFRICA' },
    update: { name: 'Africa', isDefault: true, status: 'active' },
    create: {
      name: 'Africa',
      code: 'AFRICA',
      isDefault: true,
      status: 'active',
    },
  });
}
