import { Prisma, RoleName } from '@prisma/client';
import { RECOMMENDATION_SCORE_THRESHOLD } from '../../common/constants/assessment.constants';
import { RoleNames, UserStatus } from '../../common/constants/app.constants';
import { NotFoundError } from '../../common/errors/http.errors';
import { prisma } from '../../database/prisma';
import { ReportRepository } from '../reports/report.repository';
import { serializeReport } from '../reports/report.serializer';

type Scope = { actorId: string; actorRoles?: RoleName[]; regionId?: string | null };
type UserAnalyticsQuery = {
  regionId?: unknown;
  role?: unknown;
  status?: unknown;
  from?: unknown;
  to?: unknown;
};
type AnalyticsOverviewQuery = {
  regionId?: unknown;
  cycleId?: unknown;
  role?: unknown;
  cycleStatus?: unknown;
  participantStatus?: unknown;
  reportStatus?: unknown;
  from?: unknown;
  to?: unknown;
};

const reportableStatuses = [
  UserStatus.ACTIVE,
  UserStatus.PENDING,
  UserStatus.INACTIVE,
  UserStatus.SUSPENDED,
] as const;
const defaultClassificationThresholds = [
  { classification: 'EXCEPTIONAL', minPercent: 90 },
  { classification: 'STRONG', minPercent: 75 },
  { classification: 'DEVELOPING', minPercent: 60 },
  { classification: 'NEEDS_SUPPORT', minPercent: 0 },
] as const;

type SelfAssessmentAttempt = Prisma.AssessmentAttemptGetPayload<{
  include: {
    assessmentCycle: {
      select: {
        id: true;
        name: true;
        status: true;
        startDate: true;
        endDate: true;
        reviewEndDate: true;
        classificationThresholds: true;
      };
    };
    responses: {
      orderBy: { createdAt: 'asc' };
      include: {
        question: {
          include: {
            cycleSection: true;
            options: { orderBy: { order: 'asc' } };
          };
        };
      };
    };
  };
}>;

type SelfAssessmentCompetency = {
  competencyKey: string;
  competencyName: string;
  selfScore: number | null;
  classification: string;
  evidenceCount: number;
  order: number;
};

function userAnalyticsWhere(query: UserAnalyticsQuery): Prisma.UserWhereInput {
  const createdAt =
    typeof query.from === 'string' || typeof query.to === 'string'
      ? {
          ...(typeof query.from === 'string' ? { gte: new Date(query.from) } : {}),
          ...(typeof query.to === 'string' ? { lte: new Date(query.to) } : {}),
        }
      : undefined;
  return {
    deletedAt: null,
    ...(typeof query.regionId === 'string' ? { regionId: query.regionId } : {}),
    ...(typeof query.status === 'string' ? { status: query.status as never } : {}),
    ...(typeof query.role === 'string'
      ? { roles: { some: { role: { name: query.role as RoleName } } } }
      : {}),
    ...(createdAt ? { createdAt } : {}),
  };
}

function cycleDateRange(query: AnalyticsOverviewQuery) {
  return typeof query.from === 'string' || typeof query.to === 'string'
    ? {
        ...(typeof query.from === 'string' ? { gte: new Date(query.from) } : {}),
        ...(typeof query.to === 'string' ? { lte: new Date(query.to) } : {}),
      }
    : undefined;
}

function cycleWhere(query: AnalyticsOverviewQuery): Prisma.AssessmentCycleWhereInput {
  const startDate = cycleDateRange(query);
  return {
    deletedAt: null,
    ...(typeof query.regionId === 'string' ? { regionId: query.regionId } : {}),
    ...(typeof query.cycleId === 'string' ? { id: query.cycleId } : {}),
    ...(typeof query.cycleStatus === 'string' ? { status: query.cycleStatus as never } : {}),
    ...(startDate ? { startDate } : {}),
  };
}

function participantRoleFilter(role: string | undefined): Prisma.AssessmentParticipantWhereInput {
  return role ? { role: role as never } : {};
}

function feedbackStakeholderRoleFilter(role: string | undefined): Prisma.FeedbackRequestWhereInput {
  return role ? { stakeholder: { roles: { some: { role: { name: role as RoleName } } } } } : {};
}

function stakeholderAttemptRoleFilter(
  role: string | undefined,
): Prisma.AssessmentAttemptWhereInput {
  return role ? { user: { roles: { some: { role: { name: role as RoleName } } } } } : {};
}

function selfAttemptRoleFilter(role: string | undefined): Prisma.AssessmentAttemptWhereInput {
  return role === RoleNames.PM ? {} : role ? { id: '__no-match__' } : {};
}

function flowFilters(query: AnalyticsOverviewQuery) {
  const cycleFilter = cycleWhere(query);
  const role = typeof query.role === 'string' ? query.role : undefined;
  return {
    filters: {
      regionId: typeof query.regionId === 'string' ? query.regionId : null,
      cycleId: typeof query.cycleId === 'string' ? query.cycleId : null,
      role: role ?? null,
      cycleStatus: typeof query.cycleStatus === 'string' ? query.cycleStatus : null,
      participantStatus:
        typeof query.participantStatus === 'string' ? query.participantStatus : null,
      reportStatus: typeof query.reportStatus === 'string' ? query.reportStatus : null,
      from: typeof query.from === 'string' ? query.from : null,
      to: typeof query.to === 'string' ? query.to : null,
    },
    cycleFilter,
    role,
  };
}

function round(value: number): number {
  return Number(value.toFixed(2));
}

function average(values: Array<number | null>): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length
    ? round(present.reduce((sum, value) => sum + value, 0) / present.length)
    : null;
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function selfResponseScore(response: SelfAssessmentAttempt['responses'][number]): number | null {
  const question = response.question;
  if (question.questionType === 'RATING' && response.ratingValue !== null) {
    const min = question.minScore ?? 0;
    const max = question.maxScore ?? 0;
    return max > min ? round(((response.ratingValue - min) / (max - min)) * 100) : null;
  }
  if (question.questionType === 'BOOLEAN' && response.booleanValue !== null) {
    return response.booleanValue ? 100 : 0;
  }
  if (question.questionType === 'SINGLE_CHOICE' && response.selectedOptionValue) {
    const selected = question.options.find(
      (option) => option.value === response.selectedOptionValue,
    );
    const max = Math.max(...question.options.map((option) => option.score), 0);
    return selected && max > 0 ? round((selected.score / max) * 100) : null;
  }
  if (question.questionType === 'MULTIPLE_CHOICE' && response.selectedOptionValues.length > 0) {
    const selected = new Set(response.selectedOptionValues);
    const selectedScores = question.options
      .filter((option) => selected.has(option.value))
      .map((option) => option.score);
    const max = Math.max(...question.options.map((option) => option.score), 0);
    return selectedScores.length && max > 0
      ? round(((average(selectedScores) ?? 0) / max) * 100)
      : null;
  }
  return null;
}

function thresholdsFrom(value: unknown) {
  if (!Array.isArray(value)) return [...defaultClassificationThresholds];
  const parsed = value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const source = item as Record<string, unknown>;
      if (
        typeof source.classification !== 'string' ||
        typeof source.minPercent !== 'number' ||
        !defaultClassificationThresholds.some(
          (threshold) => threshold.classification === source.classification,
        )
      ) {
        return null;
      }
      return {
        classification: source.classification,
        minPercent: source.minPercent,
      };
    })
    .filter((item): item is { classification: string; minPercent: number } => Boolean(item))
    .sort((left, right) => right.minPercent - left.minPercent);
  return parsed.length ? parsed : [...defaultClassificationThresholds];
}

function classify(
  score: number | null,
  thresholds: Array<{ classification: string; minPercent: number }>,
) {
  if (score === null) return 'INSUFFICIENT_DATA';
  return (
    thresholds.find((threshold) => score >= threshold.minPercent)?.classification ?? 'NEEDS_SUPPORT'
  );
}

function selfAssessmentCompetencies(attempt: SelfAssessmentAttempt): SelfAssessmentCompetency[] {
  const thresholds = thresholdsFrom(attempt.assessmentCycle.classificationThresholds);
  const grouped = new Map<
    string,
    {
      competencyName: string;
      order: number;
      scores: number[];
      evidenceCount: number;
    }
  >();

  for (const response of attempt.responses) {
    const section = response.question.cycleSection;
    const competencyKey = slug(section.title) || section.id;
    const current = grouped.get(competencyKey) ?? {
      competencyName: section.title,
      order: section.order,
      scores: [],
      evidenceCount: 0,
    };
    const score = selfResponseScore(response);
    if (score !== null) current.scores.push(score);
    const narrative = response.narrativeEvidence ?? response.textValue;
    if (score !== null || narrative) current.evidenceCount += 1;
    grouped.set(competencyKey, current);
  }

  return [...grouped.entries()]
    .map(([competencyKey, item]) => {
      const selfScore = average(item.scores);
      return {
        competencyKey,
        competencyName: item.competencyName,
        selfScore,
        classification: classify(selfScore, thresholds),
        evidenceCount: item.evidenceCount,
        order: item.order,
      };
    })
    .sort((left, right) => left.order - right.order);
}

function resourceMatches(
  resource: Awaited<ReturnType<typeof ReportRepository.activeResources>>[number],
  competencyKey: string | null,
): boolean {
  if (!competencyKey) return false;
  const normalized = competencyKey.toLowerCase();
  return resource.competencyTags.some(
    (tag) => slug(tag) === normalized || tag.toLowerCase() === normalized,
  );
}

export const AnalyticsService = {
  async getUserStatistics(query: UserAnalyticsQuery) {
    const where = userAnalyticsWhere(query);
    const [totalUsers, statusCounts, roleCounts] = await Promise.all([
      prisma.user.count({ where }),
      Promise.all(
        reportableStatuses.map(async (status) => ({
          status,
          count: await prisma.user.count({ where: { ...where, status } }),
        })),
      ),
      Promise.all(
        Object.values(RoleNames).map(async (role) => ({
          role,
          count: await prisma.user.count({
            where: { ...where, roles: { some: { role: { name: role } } } },
          }),
        })),
      ),
    ]);
    return {
      filters: {
        regionId: typeof query.regionId === 'string' ? query.regionId : null,
        role: typeof query.role === 'string' ? query.role : null,
        status: typeof query.status === 'string' ? query.status : null,
        from: typeof query.from === 'string' ? query.from : null,
        to: typeof query.to === 'string' ? query.to : null,
      },
      totalUsers,
      byStatus: Object.fromEntries(statusCounts.map(({ status, count }) => [status, count])),
      byRole: Object.fromEntries(roleCounts.map(({ role, count }) => [role, count])),
    };
  },

  async getPmSelfAssessment(cycleId: string, scope: Scope) {
    const attempt = await prisma.assessmentAttempt.findFirst({
      where: {
        assessmentCycleId: cycleId,
        userId: scope.actorId,
        targetPmId: null,
        audience: 'SELF',
        status: 'SUBMITTED',
      },
      include: {
        assessmentCycle: {
          select: {
            id: true,
            name: true,
            status: true,
            startDate: true,
            endDate: true,
            reviewEndDate: true,
            classificationThresholds: true,
          },
        },
        responses: {
          orderBy: { createdAt: 'asc' },
          include: {
            question: {
              include: {
                cycleSection: true,
                options: { orderBy: { order: 'asc' } },
              },
            },
          },
        },
      },
    });
    if (!attempt) {
      throw NotFoundError('Submitted self-assessment not found for this cycle.');
    }

    const competencies = selfAssessmentCompetencies(attempt);
    const thresholds = thresholdsFrom(attempt.assessmentCycle.classificationThresholds);
    const overallScore = average(competencies.map((item) => item.selfScore));
    const overallClassification = classify(overallScore, thresholds);
    const resources = await ReportRepository.activeResources();
    const recommendations = [...competencies]
      .filter((item) => (item.selfScore ?? 100) < RECOMMENDATION_SCORE_THRESHOLD)
      .sort((left, right) => (left.selfScore ?? 100) - (right.selfScore ?? 100))
      .slice(0, 5)
      .map((item, index) => ({
        title: `Strengthen ${item.competencyName}`,
        rationale: `Your self-assessment currently places ${item.competencyName} in the ${item.classification.toLowerCase().replace(/_/g, ' ')} range.`,
        action: `Choose one concrete behavior to improve ${item.competencyName} before the cycle review closes, and track it in your next partnership interactions.`,
        successMeasure: `Record at least three examples that demonstrate stronger ${item.competencyName}.`,
        competencyKey: item.competencyKey,
        priority: (item.selfScore ?? 100) < 60 ? 'HIGH' : 'MEDIUM',
        order: index + 1,
        resources: resources
          .filter((resource) => resourceMatches(resource, item.competencyKey))
          .slice(0, 3)
          .map((resource, resourceIndex) => ({
            id: resource.id,
            title: resource.title,
            description: resource.description,
            provider: resource.provider,
            url: resource.url,
            resourceType: resource.resourceType,
            order: resourceIndex + 1,
          })),
      }));
    const finalReport = await prisma.assessmentResult.findUnique({
      where: {
        assessmentCycleId_pmId: {
          assessmentCycleId: cycleId,
          pmId: scope.actorId,
        },
      },
      select: {
        id: true,
        status: true,
        generatedAt: true,
      },
    });

    return {
      assessmentCycle: attempt.assessmentCycle,
      attempt: {
        id: attempt.id,
        status: attempt.status,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        responseCount: attempt.responses.length,
      },
      basedOn: ['SELF'],
      isDraftAnalysis: true,
      finalReportAvailable: finalReport?.status === 'COMPLETED',
      finalReport,
      overallScore,
      overallClassification,
      competencies,
      recommendations:
        recommendations.length > 0 || overallScore !== null
          ? recommendations
          : [
              {
                title: 'Build a measurable development plan',
                rationale:
                  'Your self-assessment does not yet contain enough scored evidence for competency-specific prioritization.',
                action:
                  'Define one measurable improvement goal with your supervisor for the current cycle.',
                successMeasure:
                  'Complete and document at least three actions against that goal before the next review.',
                competencyKey: null,
                priority: 'MEDIUM',
                order: 1,
                resources: [],
              },
            ],
    };
  },

  async getAssessmentFlowOverview(query: AnalyticsOverviewQuery, scope: Scope) {
    const { filters, cycleFilter, role } = flowFilters(query);
    const participantScope = { assessmentCycle: cycleFilter, ...participantRoleFilter(role) };
    const feedbackScope = { assessmentCycle: cycleFilter, ...feedbackStakeholderRoleFilter(role) };
    const selfAttemptScope = {
      assessmentCycle: cycleFilter,
      audience: 'SELF' as const,
      ...selfAttemptRoleFilter(role),
    };
    const stakeholderAttemptScope = {
      assessmentCycle: cycleFilter,
      audience: 'STAKEHOLDER' as const,
      ...stakeholderAttemptRoleFilter(role),
    };
    const commentaryScope = {
      assessmentCycle: cycleFilter,
      ...(role === RoleNames.PM ? {} : role ? { id: '__no-match__' } : {}),
    };
    const reportScope = {
      assessmentCycle: cycleFilter,
      ...(role === RoleNames.PM ? {} : role ? { id: '__no-match__' } : {}),
      ...(typeof query.reportStatus === 'string' ? { status: query.reportStatus as never } : {}),
    };

    const [
      totalCycles,
      cyclesByStatus,
      totalParticipants,
      participantsByStatus,
      totalFeedbackRequests,
      feedbackByStatus,
      totalSelfAssessments,
      selfAssessmentsByStatus,
      totalStakeholderAssessments,
      stakeholderAssessmentsByStatus,
      totalCommentaries,
      commentariesByStatus,
      totalReports,
      reportsByStatus,
    ] = await Promise.all([
      prisma.assessmentCycle.count({ where: cycleFilter }),
      prisma.assessmentCycle.groupBy({
        by: ['status'],
        where: cycleFilter,
        _count: { _all: true },
      }),
      prisma.assessmentParticipant.count({
        where: {
          ...participantScope,
          ...(typeof query.participantStatus === 'string'
            ? { status: query.participantStatus as never }
            : {}),
        },
      }),
      prisma.assessmentParticipant.groupBy({
        by: ['status'],
        where: participantScope,
        _count: { _all: true },
      }),
      prisma.feedbackRequest.count({
        where: {
          ...feedbackScope,
          ...(typeof query.participantStatus === 'string'
            ? { status: query.participantStatus as never }
            : {}),
        },
      }),
      prisma.feedbackRequest.groupBy({
        by: ['status'],
        where: feedbackScope,
        _count: { _all: true },
      }),
      prisma.assessmentAttempt.count({
        where: {
          ...selfAttemptScope,
          ...(typeof query.participantStatus === 'string'
            ? { status: query.participantStatus as never }
            : {}),
        },
      }),
      prisma.assessmentAttempt.groupBy({
        by: ['status'],
        where: selfAttemptScope,
        _count: { _all: true },
      }),
      prisma.assessmentAttempt.count({
        where: {
          ...stakeholderAttemptScope,
          ...(typeof query.participantStatus === 'string'
            ? { status: query.participantStatus as never }
            : {}),
        },
      }),
      prisma.assessmentAttempt.groupBy({
        by: ['status'],
        where: stakeholderAttemptScope,
        _count: { _all: true },
      }),
      prisma.supervisorCommentary.count({
        where: {
          ...commentaryScope,
          ...(typeof query.participantStatus === 'string'
            ? { status: query.participantStatus === 'SUBMITTED' ? 'SUBMITTED' : 'PENDING' }
            : {}),
        },
      }),
      prisma.supervisorCommentary.groupBy({
        by: ['status'],
        where: commentaryScope,
        _count: { _all: true },
      }),
      prisma.assessmentResult.count({ where: reportScope }),
      prisma.assessmentResult.groupBy({
        by: ['status'],
        where: {
          assessmentCycle: cycleFilter,
          ...(role === RoleNames.PM ? {} : role ? { id: '__no-match__' } : {}),
        },
        _count: { _all: true },
      }),
    ]);

    return {
      filters,
      cycles: { total: totalCycles, byStatus: cyclesByStatus },
      participants: { total: totalParticipants, byStatus: participantsByStatus },
      feedbackRequests: { total: totalFeedbackRequests, byStatus: feedbackByStatus },
      selfAssessments: { total: totalSelfAssessments, byStatus: selfAssessmentsByStatus },
      stakeholderAssessments: {
        total: totalStakeholderAssessments,
        byStatus: stakeholderAssessmentsByStatus,
      },
      commentaries: { total: totalCommentaries, byStatus: commentariesByStatus },
      reports: { total: totalReports, byStatus: reportsByStatus },
      scope: { regionId: scope.regionId ?? null },
    };
  },

  async getInsightOverview(query: AnalyticsOverviewQuery, scope: Scope) {
    const { filters, cycleFilter, role } = flowFilters(query);
    const resultScope = {
      assessmentCycle: cycleFilter,
      ...(role === RoleNames.PM ? {} : role ? { id: '__no-match__' } : {}),
      ...(typeof query.reportStatus === 'string' ? { status: query.reportStatus as never } : {}),
    };
    const completedResultScope = { ...resultScope, status: 'COMPLETED' as const };

    const [
      resultsByClassification,
      partnershipHealthByClassification,
      insightsByType,
      risksBySeverity,
    ] = await Promise.all([
      prisma.assessmentResult.groupBy({
        by: ['overallClassification'],
        where: completedResultScope,
        _count: { _all: true },
      }),
      prisma.partnershipHealthResult.groupBy({
        by: ['classification'],
        where: { assessmentResult: completedResultScope },
        _count: { _all: true },
      }),
      prisma.assessmentInsight.groupBy({
        by: ['type'],
        where: { assessmentResult: completedResultScope },
        _count: { _all: true },
      }),
      prisma.riskAlert.groupBy({
        by: ['severity'],
        where: { assessmentResult: completedResultScope },
        _count: { _all: true },
      }),
    ]);

    const [
      recommendationsByPriority,
      totalInsights,
      totalRecommendations,
      totalRisks,
      openRiskCount,
    ] = await Promise.all([
      prisma.developmentRecommendation.groupBy({
        by: ['priority'],
        where: { assessmentResult: completedResultScope },
        _count: { _all: true },
      }),
      prisma.assessmentInsight.count({
        where: { assessmentResult: completedResultScope },
      }),
      prisma.developmentRecommendation.count({
        where: { assessmentResult: completedResultScope },
      }),
      prisma.riskAlert.count({
        where: { assessmentResult: completedResultScope },
      }),
      prisma.riskAlert.count({
        where: {
          assessmentResult: completedResultScope,
          acknowledgedAt: null,
        },
      }),
    ]);

    return {
      filters,
      results: {
        totalCompleted: await prisma.assessmentResult.count({ where: completedResultScope }),
        byClassification: resultsByClassification,
      },
      partnershipHealth: {
        total: partnershipHealthByClassification.reduce((sum, item) => sum + item._count._all, 0),
        byClassification: partnershipHealthByClassification,
      },
      insights: {
        total: totalInsights,
        byType: insightsByType,
      },
      recommendations: {
        total: totalRecommendations,
        byPriority: recommendationsByPriority,
      },
      risks: {
        total: totalRisks,
        open: openRiskCount,
        acknowledged: totalRisks - openRiskCount,
        bySeverity: risksBySeverity,
      },
      scope: { regionId: scope.regionId ?? null },
    };
  },

  async getPmOverview(scope: Scope) {
    const latestResult = await prisma.assessmentResult.findFirst({
      where: { pmId: scope.actorId, status: 'COMPLETED' },
      include: {
        assessmentCycle: { select: { id: true, name: true, status: true } },
        pm: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            regionId: true,
            supervisorId: true,
          },
        },
        competencies: { orderBy: { order: 'asc' } },
        insights: { orderBy: { order: 'asc' }, take: 5 },
        recommendations: {
          orderBy: { order: 'asc' },
          take: 5,
          include: { resources: { orderBy: { order: 'asc' } } },
        },
        partnershipHealth: true,
        risks: { orderBy: { severity: 'desc' }, take: 5 },
      },
      orderBy: { generatedAt: 'desc' },
    });
    if (latestResult) {
      return {
        latestResult: serializeReport(latestResult, scope.actorRoles),
        latestSelfAssessment: null,
        resultStatus: 'AVAILABLE',
      };
    }

    const latestSelfAttempt = await prisma.assessmentAttempt.findFirst({
      where: {
        userId: scope.actorId,
        audience: 'SELF',
        targetPmId: null,
        status: 'SUBMITTED',
      },
      select: { assessmentCycleId: true },
      orderBy: { submittedAt: 'desc' },
    });
    if (!latestSelfAttempt) {
      return {
        latestResult: null,
        latestSelfAssessment: null,
        resultStatus: 'NO_SUBMITTED_SELF_ASSESSMENT',
      };
    }

    const [latestSelfAssessment, commentary, pendingResult] = await Promise.all([
      AnalyticsService.getPmSelfAssessment(latestSelfAttempt.assessmentCycleId, scope),
      prisma.supervisorCommentary.findUnique({
        where: {
          assessmentCycleId_pmId: {
            assessmentCycleId: latestSelfAttempt.assessmentCycleId,
            pmId: scope.actorId,
          },
        },
        select: { status: true },
      }),
      prisma.assessmentResult.findUnique({
        where: {
          assessmentCycleId_pmId: {
            assessmentCycleId: latestSelfAttempt.assessmentCycleId,
            pmId: scope.actorId,
          },
        },
        select: { status: true, failureReason: true },
      }),
    ]);

    const resultStatus = pendingResult
      ? pendingResult.status
      : commentary?.status === 'SUBMITTED'
        ? 'READY_FOR_REPORT_GENERATION'
        : 'WAITING_FOR_SUPERVISOR_COMMENTARY';

    return {
      latestResult: null,
      latestSelfAssessment,
      resultStatus,
      resultFailureReason: pendingResult?.failureReason ?? null,
    };
  },

  async getSupervisorPortfolio(scope: Scope) {
    const [resultsByClassification, partnershipHealthByClassification, recentResults] =
      await Promise.all([
        prisma.assessmentResult.groupBy({
          by: ['overallClassification'],
          where: { status: 'COMPLETED', pm: { supervisorId: scope.actorId } },
          _count: { _all: true },
        }),
        prisma.partnershipHealthResult.groupBy({
          by: ['classification'],
          where: { assessmentResult: { pm: { supervisorId: scope.actorId } } },
          _count: { _all: true },
        }),
        prisma.assessmentResult.findMany({
          where: { status: 'COMPLETED', pm: { supervisorId: scope.actorId } },
          select: {
            id: true,
            pmId: true,
            overallClassification: true,
            generatedAt: true,
            pm: { select: { firstName: true, lastName: true } },
            assessmentCycle: { select: { id: true, name: true } },
            partnershipHealth: { select: { classification: true } },
          },
          orderBy: { generatedAt: 'desc' },
          take: 20,
        }),
      ]);
    return { resultsByClassification, partnershipHealthByClassification, recentResults };
  },

  async getAdminOverview(scope: Scope) {
    const regionFilter = scope.regionId ? { regionId: scope.regionId } : {};
    const cycleRegionFilter = scope.regionId ? { regionId: scope.regionId } : {};
    const relatedCycleRegionFilter = scope.regionId
      ? { assessmentCycle: { regionId: scope.regionId } }
      : {};
    const resultCycleRegionFilter = scope.regionId
      ? { assessmentResult: { assessmentCycle: { regionId: scope.regionId } } }
      : {};
    const [
      activeUserCount,
      cyclesByStatus,
      participantsByStatus,
      feedbackByStatus,
      resultsByClassification,
      partnershipHealthByClassification,
      openRisksBySeverity,
    ] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null, status: 'active', ...regionFilter } }),
      prisma.assessmentCycle.groupBy({
        by: ['status'],
        where: cycleRegionFilter,
        _count: { _all: true },
      }),
      prisma.assessmentParticipant.groupBy({
        by: ['status'],
        where: relatedCycleRegionFilter,
        _count: { _all: true },
      }),
      prisma.feedbackRequest.groupBy({
        by: ['status'],
        where: relatedCycleRegionFilter,
        _count: { _all: true },
      }),
      prisma.assessmentResult.groupBy({
        by: ['overallClassification'],
        where: { status: 'COMPLETED', ...relatedCycleRegionFilter },
        _count: { _all: true },
      }),
      prisma.partnershipHealthResult.groupBy({
        by: ['classification'],
        where: resultCycleRegionFilter,
        _count: { _all: true },
      }),
      prisma.riskAlert.groupBy({
        by: ['severity'],
        where: { acknowledgedAt: null, ...resultCycleRegionFilter },
        _count: { _all: true },
      }),
    ]);
    return {
      activeUserCount,
      cyclesByStatus,
      participantsByStatus,
      feedbackByStatus,
      resultsByClassification,
      partnershipHealthByClassification,
      openRisksBySeverity,
    };
  },
};
