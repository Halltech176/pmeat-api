import { RoleName } from '@prisma/client';
import { RoleNames } from '../../common/constants/app.constants';
import { ForbiddenError } from '../../common/errors/http.errors';
import { prisma } from '../../database/prisma';

type Scope = { actorId: string; actorRoles?: RoleName[]; regionId?: string | null };

async function pmWorkspace(scope: Scope) {
  const [participation, attempts, unreadNotificationCount] = await Promise.all([
    prisma.assessmentParticipant.findMany({
      where: { userId: scope.actorId },
      include: {
        assessmentCycle: {
          select: {
            id: true,
            name: true,
            status: true,
            startDate: true,
            endDate: true,
            reviewEndDate: true,
          },
        },
      },
      orderBy: { includedAt: 'desc' },
      take: 10,
    }),
    prisma.assessmentAttempt.findMany({
      where: { userId: scope.actorId, audience: 'SELF' },
      select: {
        id: true,
        assessmentCycleId: true,
        status: true,
        startedAt: true,
        submittedAt: true,
      },
      orderBy: { startedAt: 'desc' },
      take: 10,
    }),
    prisma.notification.count({ where: { userId: scope.actorId, readAt: null } }),
  ]);
  return { role: RoleNames.PM, participation, attempts, unreadNotificationCount };
}

async function stakeholderWorkspace(scope: Scope) {
  const [pendingFeedbackRequests, completedFeedbackRequestCount, unreadNotificationCount] =
    await Promise.all([
      prisma.feedbackRequest.findMany({
        where: { stakeholderId: scope.actorId, status: { not: 'SUBMITTED' } },
        include: {
          assessmentCycle: {
            select: { id: true, name: true, status: true, startDate: true, endDate: true },
          },
          targetPm: { select: { id: true, firstName: true, lastName: true } },
          attempt: { select: { id: true, status: true, startedAt: true } },
        },
        orderBy: { dueAt: 'asc' },
      }),
      prisma.feedbackRequest.count({
        where: { stakeholderId: scope.actorId, status: 'SUBMITTED' },
      }),
      prisma.notification.count({ where: { userId: scope.actorId, readAt: null } }),
    ]);
  return {
    role: scope.actorRoles?.includes(RoleNames.BA) ? RoleNames.BA : RoleNames.LCI,
    pendingFeedbackRequests,
    completedFeedbackRequestCount,
    unreadNotificationCount,
  };
}

async function supervisorWorkspace(scope: Scope) {
  const [pms, pendingCommentaries, unacknowledgedRisks, unreadNotificationCount] =
    await Promise.all([
      prisma.user.findMany({
        where: { supervisorId: scope.actorId, deletedAt: null },
        select: { id: true, firstName: true, lastName: true, email: true, status: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      prisma.supervisorCommentary.findMany({
        where: { supervisorId: scope.actorId, status: 'PENDING' },
        include: {
          assessmentCycle: { select: { id: true, name: true, reviewEndDate: true } },
          pm: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.riskAlert.findMany({
        where: {
          acknowledgedAt: null,
          assessmentResult: { pm: { supervisorId: scope.actorId } },
        },
        include: {
          assessmentResult: {
            select: {
              id: true,
              pm: { select: { id: true, firstName: true, lastName: true } },
              assessmentCycle: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ severity: 'desc' }, { createdAt: 'desc' }],
        take: 20,
      }),
      prisma.notification.count({ where: { userId: scope.actorId, readAt: null } }),
    ]);
  return {
    role: RoleNames.SUPERVISOR,
    portfolio: { pmCount: pms.length, pms },
    pendingCommentaries,
    unacknowledgedRisks,
    unreadNotificationCount,
  };
}

async function adminWorkspace(scope: Scope) {
  const cycleRegionFilter = scope.regionId ? { assessmentCycle: { regionId: scope.regionId } } : {};
  const resultRegionFilter = scope.regionId
    ? { assessmentResult: { assessmentCycle: { regionId: scope.regionId } } }
    : {};
  const [activeCycles, pendingCommentaryCount, unacknowledgedRiskCount, unreadNotificationCount] =
    await Promise.all([
      prisma.assessmentCycle.findMany({
        where: {
          deletedAt: null,
          status: { in: ['SCHEDULED', 'ACTIVE', 'UNDER_REVIEW'] },
          ...(scope.regionId ? { regionId: scope.regionId } : {}),
        },
        select: {
          id: true,
          name: true,
          status: true,
          startDate: true,
          endDate: true,
          reviewEndDate: true,
        },
        orderBy: { endDate: 'asc' },
        take: 20,
      }),
      prisma.supervisorCommentary.count({
        where: { status: 'PENDING', ...cycleRegionFilter },
      }),
      prisma.riskAlert.count({
        where: { acknowledgedAt: null, ...resultRegionFilter },
      }),
      prisma.notification.count({ where: { userId: scope.actorId, readAt: null } }),
    ]);
  return {
    role: RoleNames.ADMIN,
    activeCycles,
    pendingCommentaryCount,
    unacknowledgedRiskCount,
    unreadNotificationCount,
  };
}

export const WorkspaceService = {
  getForMe(scope: Scope) {
    if (scope.actorRoles?.includes(RoleNames.ADMIN)) return adminWorkspace(scope);
    if (scope.actorRoles?.includes(RoleNames.SUPERVISOR)) return supervisorWorkspace(scope);
    if (scope.actorRoles?.includes(RoleNames.PM)) return pmWorkspace(scope);
    if (scope.actorRoles?.includes(RoleNames.BA) || scope.actorRoles?.includes(RoleNames.LCI)) {
      return stakeholderWorkspace(scope);
    }
    throw ForbiddenError('A workspace is not available for this role.');
  },
};
