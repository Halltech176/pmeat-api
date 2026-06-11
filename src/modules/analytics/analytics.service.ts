import { RoleName } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { serializeReport } from '../reports/report.serializer';

type Scope = { actorId: string; actorRoles?: RoleName[]; regionId?: string | null };

export const AnalyticsService = {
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
    return { latestResult: latestResult ? serializeReport(latestResult, scope.actorRoles) : null };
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
