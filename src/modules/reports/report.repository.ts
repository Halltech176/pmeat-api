import {
  InsightType,
  PartnershipHealthClassification,
  Prisma,
  RecommendationPriority,
  ResultClassification,
  RiskSeverity,
} from '@prisma/client';
import { PaginationUtil } from '../../common/query/query.builder';
import { prisma } from '../../database/prisma';
import {
  CreateLearningResourceDto,
  UpdateLearningResourceDto,
  UpdateRecommendationDto,
  UpdateRecommendedResourceDto,
} from './report.dto';
import { AuditJobData } from '../../jobs/job.types';

export const reportInclude = {
  assessmentCycle: {
    select: {
      id: true,
      name: true,
      frequency: true,
      period: true,
      year: true,
      startDate: true,
      endDate: true,
      reviewEndDate: true,
      status: true,
      classificationThresholds: true,
      phiAllocation: true,
      gradeBands: true,
    },
  },
  pm: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      regionId: true,
      region: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
      supervisorId: true,
      supervisor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  },
  competencies: { orderBy: { order: 'asc' } },
  insights: { orderBy: { order: 'asc' } },
  recommendations: {
    orderBy: { order: 'asc' },
    include: { resources: { orderBy: { order: 'asc' } } },
  },
  partnershipHealth: true,
  risks: { orderBy: [{ severity: 'desc' }, { createdAt: 'asc' }] },
} satisfies Prisma.AssessmentResultInclude;

const commentaryParticipantUserSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  roles: { select: { role: { select: { name: true } } } },
} satisfies Prisma.UserSelect;

export const ReportRepository = {
  sourceBundle(assessmentCycleId: string, pmId: string) {
    return prisma.assessmentCycle.findUnique({
      where: { id: assessmentCycleId },
      include: {
        attempts: {
          where: {
            status: 'SUBMITTED',
            OR: [
              { audience: 'SELF', userId: pmId, targetPmId: null },
              { audience: 'STAKEHOLDER', targetPmId: pmId },
            ],
          },
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                roles: { select: { role: { select: { name: true } } } },
              },
            },
            responses: {
              include: {
                question: {
                  include: {
                    cycleSection: true,
                    options: { orderBy: { order: 'asc' } },
                  },
                },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { submittedAt: 'asc' },
        },
        supervisorCommentaries: {
          where: { pmId },
          include: {
            supervisor: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
        },
      },
    });
  },

  findPm(pmId: string) {
    return prisma.user.findUnique({
      where: { id: pmId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        supervisorId: true,
        regionId: true,
        roles: { select: { role: { select: { name: true } } } },
      },
    });
  },

  createPending(assessmentCycleId: string, pmId: string) {
    return prisma.assessmentResult.create({
      data: { assessmentCycleId, pmId, status: 'PROCESSING' },
    });
  },

  retryFailed(id: string) {
    return prisma.assessmentResult.update({
      where: { id },
      data: {
        status: 'PROCESSING',
        failureReason: null,
      },
    });
  },

  markFailed(id: string, failureReason: string) {
    return prisma.assessmentResult.update({
      where: { id },
      data: { status: 'FAILED', failureReason: failureReason.slice(0, 2000) },
    });
  },

  async replaceGenerated(
    id: string,
    data: {
      overallScore: number | null;
      overallClassification: ResultClassification;
      lciAverageScore: number | null;
      baAverageScore: number | null;
      pmSelfAssessmentScore: number | null;
      finalPhiScore: number | null;
      finalGrade: string | null;
      finalGradeLabel: string | null;
      responseCount: number;
      stakeholderCount: number;
      sourceSnapshot: Prisma.InputJsonValue;
      executiveSummary: string;
      analysisModel: string;
      competencies: Array<{
        competencyKey: string;
        competencyName: string;
        selfScore: number | null;
        lciScore: number | null;
        baScore: number | null;
        stakeholderScore: number | null;
        combinedScore: number | null;
        classification: ResultClassification;
        alignmentGap: number | null;
        evidenceCount: number;
        order: number;
      }>;

      insights: Array<{
        type: InsightType;
        title: string;
        narrative: string;
        competencyKey: string | null;
        evidence: Prisma.InputJsonValue;
        confidence: number;
        order: number;
      }>;
      recommendations: Array<{
        title: string;
        rationale: string;
        action: string;
        successMeasure: string;
        competencyKey: string | null;
        priority: RecommendationPriority;
        order: number;
        resources: Array<{
          sourceResourceId: string;
          title: string;
          description: string | null;
          provider: string;
          url: string;
          resourceType: string;
          order: number;
        }>;
      }>;
      partnershipHealth: {
        classification: PartnershipHealthClassification;
        alignmentScore: number | null;
        trustScore: number | null;
        executionScore: number | null;
        narrative: string;
        dimensions: Prisma.InputJsonValue;
      };
      risks: Array<{
        severity: RiskSeverity;
        title: string;
        description: string;
        competencyKey: string | null;
        evidence: Prisma.InputJsonValue;
      }>;
      audit?: AuditJobData;
    },
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.competencyResult.deleteMany({ where: { assessmentResultId: id } });
      await tx.assessmentInsight.deleteMany({ where: { assessmentResultId: id } });
      await tx.developmentRecommendation.deleteMany({ where: { assessmentResultId: id } });
      await tx.partnershipHealthResult.deleteMany({ where: { assessmentResultId: id } });
      await tx.riskAlert.deleteMany({ where: { assessmentResultId: id } });

      await tx.assessmentResult.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          overallScore: data.overallScore,
          overallClassification: data.overallClassification,
          lciAverageScore: data.lciAverageScore,
          baAverageScore: data.baAverageScore,
          pmSelfAssessmentScore: data.pmSelfAssessmentScore,
          finalPhiScore: data.finalPhiScore,
          finalGrade: data.finalGrade,
          finalGradeLabel: data.finalGradeLabel,
          responseCount: data.responseCount,
          stakeholderCount: data.stakeholderCount,
          sourceSnapshot: data.sourceSnapshot,
          executiveSummary: data.executiveSummary,
          analysisModel: data.analysisModel,
          analysisSchemaVersion: 1,
          generatedAt: new Date(),
          failureReason: null,
          competencies: { create: data.competencies },
          insights: { create: data.insights },
          recommendations: {
            create: data.recommendations.map(({ resources, ...recommendation }) => ({
              ...recommendation,
              resources: { create: resources },
            })),
          },
          partnershipHealth: { create: data.partnershipHealth },
          risks: { create: data.risks },
        },
      });
      const deliveryEvents: Prisma.OutboxEventCreateManyInput[] = [];
      if (data.audit) {
        deliveryEvents.push({
          type: 'AUDIT_LOG_DELIVERY',
          aggregateType: 'REPORT_GENERATED',
          aggregateId: id,
          payload: data.audit as unknown as Prisma.InputJsonValue,
        });
      }
      if (deliveryEvents.length) {
        await tx.outboxEvent.createMany({ data: deliveryEvents });
      }
      return tx.assessmentResult.findUnique({ where: { id }, include: reportInclude });
    });
  },

  async approve(id: string, approvedById: string, audit?: AuditJobData) {
    return prisma.$transaction(async (tx) => {
      await tx.assessmentResult.update({
        where: { id },
        data: { approvedAt: new Date(), approvedById },
      });
      const events: Prisma.OutboxEventCreateManyInput[] = [
        {
          type: 'REPORT_READY_EMAIL',
          aggregateType: 'AssessmentResult',
          aggregateId: id,
          payload: { reportId: id },
        },
        {
          type: 'REPORT_READY_NOTIFICATION',
          aggregateType: 'AssessmentResult',
          aggregateId: id,
          payload: { reportId: id },
        },
        {
          type: 'REPORT_SUPERVISOR_CONFIRMATION',
          aggregateType: 'AssessmentResult',
          aggregateId: id,
          payload: { reportId: id },
        },
      ];
      if (audit) {
        events.push({
          type: 'AUDIT_LOG_DELIVERY',
          aggregateType: 'REPORT_APPROVED',
          aggregateId: id,
          payload: audit as unknown as Prisma.InputJsonValue,
        });
      }
      await tx.outboxEvent.createMany({ data: events });
      return tx.assessmentResult.findUnique({ where: { id }, include: reportInclude });
    });
  },

  findById(id: string) {
    return prisma.assessmentResult.findUnique({ where: { id }, include: reportInclude });
  },

  findByCycleAndPm(assessmentCycleId: string, pmId: string) {
    return prisma.assessmentResult.findUnique({
      where: { assessmentCycleId_pmId: { assessmentCycleId, pmId } },
      include: reportInclude,
    });
  },

  async list(
    query: Record<string, unknown>,
    scope: { pmId?: string; supervisorId?: string; approvedOnly?: boolean },
  ) {
    const { skip, limit, page } = PaginationUtil.compute(
      query.page as string | undefined,
      query.limit as string | undefined,
    );
    const where: Prisma.AssessmentResultWhereInput = {
      ...(typeof query.assessmentCycleId === 'string'
        ? { assessmentCycleId: query.assessmentCycleId }
        : {}),
      ...(typeof query.pmId === 'string' ? { pmId: query.pmId } : {}),
      ...(typeof query.status === 'string' ? { status: query.status as never } : {}),
      ...(scope.pmId ? { pmId: scope.pmId } : {}),
      ...(scope.supervisorId ? { pm: { supervisorId: scope.supervisorId } } : {}),
      ...(scope.approvedOnly ? { approvedAt: { not: null } } : {}),
    };
    const sortBy = typeof query.sortBy === 'string' ? query.sortBy : 'generatedAt';
    const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
    const [data, total] = await Promise.all([
      prisma.assessmentResult.findMany({
        where,
        include: reportInclude,
        orderBy: { [sortBy]: sortOrder },
        skip,
        take: limit,
      }),
      prisma.assessmentResult.count({ where }),
    ]);
    return { data, meta: PaginationUtil.buildMeta(total, page, limit) };
  },

  findCommentary(id: string) {
    return prisma.supervisorCommentary.findUnique({
      where: { id },
      include: {
        assessmentCycle: { select: { id: true, name: true, status: true, reviewEndDate: true } },
        pm: { select: { id: true, firstName: true, lastName: true, supervisorId: true } },
        supervisor: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  },

  saveCommentary(id: string, commentary: string, submit: boolean) {
    return prisma.supervisorCommentary.update({
      where: { id },
      data: {
        commentary,
        status: submit ? 'SUBMITTED' : 'PENDING',
        submittedAt: submit ? new Date() : null,
      },
      include: {
        assessmentCycle: { select: { id: true, name: true, status: true, reviewEndDate: true } },
        pm: { select: { id: true, firstName: true, lastName: true, supervisorId: true } },
        supervisor: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  },

  findRecommendation(id: string) {
    return prisma.developmentRecommendation.findUnique({
      where: { id },
      include: {
        assessmentResult: {
          select: { id: true, pmId: true, status: true, approvedAt: true },
        },
      },
    });
  },

  updateRecommendation(id: string, data: UpdateRecommendationDto) {
    return prisma.developmentRecommendation.update({
      where: { id },
      data,
      include: { resources: { orderBy: { order: 'asc' } } },
    });
  },

  findRecommendedResource(id: string) {
    return prisma.recommendedLearningResource.findUnique({
      where: { id },
      include: {
        recommendation: {
          include: {
            assessmentResult: {
              select: { id: true, pmId: true, status: true, approvedAt: true },
            },
          },
        },
      },
    });
  },

  updateRecommendedResource(id: string, data: UpdateRecommendedResourceDto) {
    return prisma.recommendedLearningResource.update({ where: { id }, data });
  },

  async listCommentaries(query: Record<string, unknown>, scope: { supervisorId?: string }) {
    const { skip, limit, page } = PaginationUtil.compute(
      query.page as string | undefined,
      query.limit as string | undefined,
    );
    const where: Prisma.SupervisorCommentaryWhereInput = {
      ...(typeof query.assessmentCycleId === 'string'
        ? { assessmentCycleId: query.assessmentCycleId }
        : {}),
      ...(typeof query.pmId === 'string' ? { pmId: query.pmId } : {}),
      ...(typeof query.status === 'string' ? { status: query.status as never } : {}),
      ...(scope.supervisorId ? { supervisorId: scope.supervisorId } : {}),
    };
    const [data, total] = await Promise.all([
      prisma.supervisorCommentary.findMany({
        where,
        include: {
          assessmentCycle: { select: { id: true, name: true, status: true, reviewEndDate: true } },
          pm: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.supervisorCommentary.count({ where }),
    ]);
    return { data, meta: PaginationUtil.buildMeta(total, page, limit) };
  },

  async commentaryParticipants(assessmentCycleId: string, pmId: string) {
    const [pmSelfAssessment, stakeholderAttempts] = await Promise.all([
      prisma.assessmentAttempt.findFirst({
        where: {
          assessmentCycleId,
          userId: pmId,
          targetPmId: null,
          audience: 'SELF',
          status: 'SUBMITTED',
        },
        select: {
          id: true,
          submittedAt: true,
          user: { select: commentaryParticipantUserSelect },
        },
      }),
      prisma.assessmentAttempt.findMany({
        where: {
          assessmentCycleId,
          targetPmId: pmId,
          audience: 'STAKEHOLDER',
          status: 'SUBMITTED',
        },
        select: {
          id: true,
          submittedAt: true,
          user: { select: commentaryParticipantUserSelect },
        },
        orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    return {
      pmSelfAssessment,
      stakeholderAttempts,
    };
  },

  findCycleCommentaries(assessmentCycleId: string) {
    return prisma.supervisorCommentary.findMany({
      where: { assessmentCycleId },
      select: {
        id: true,
        pmId: true,
        supervisorId: true,
      },
    });
  },

  activeResources() {
    return prisma.learningResource.findMany({
      where: { isActive: true },
      orderBy: [{ provider: 'asc' }, { title: 'asc' }],
    });
  },

  async listResources(query: Record<string, unknown>) {
    const { skip, limit, page } = PaginationUtil.compute(
      query.page as string | undefined,
      query.limit as string | undefined,
    );
    const where: Prisma.LearningResourceWhereInput = {
      ...(query.isActive ? { isActive: query.isActive === 'true' } : {}),
      ...(typeof query.provider === 'string'
        ? { provider: { contains: query.provider, mode: 'insensitive' } }
        : {}),
      ...(typeof query.competency === 'string'
        ? { competencyTags: { has: query.competency } }
        : {}),
      ...(typeof query.search === 'string'
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      prisma.learningResource.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.learningResource.count({ where }),
    ]);
    return { data, meta: PaginationUtil.buildMeta(total, page, limit) };
  },

  createResource(
    data: Omit<CreateLearningResourceDto, 'url' | 'storedFileId'> & {
      url: string;
      storedFileId?: string | null;
    },
    createdById: string,
  ) {
    return prisma.learningResource.create({ data: { ...data, createdById } });
  },

  updateResource(
    id: string,
    data: Omit<UpdateLearningResourceDto, 'url' | 'storedFileId'> & {
      url?: string;
      storedFileId?: string | null;
    },
  ) {
    return prisma.learningResource.update({ where: { id }, data });
  },

  deleteResource(id: string) {
    return prisma.learningResource.delete({ where: { id } });
  },

  acknowledgeRisk(id: string, acknowledgedById: string) {
    return prisma.riskAlert.update({
      where: { id },
      data: { acknowledgedById, acknowledgedAt: new Date() },
    });
  },

  findRisk(id: string) {
    return prisma.riskAlert.findUnique({
      where: { id },
      select: { id: true, assessmentResultId: true },
    });
  },
};
