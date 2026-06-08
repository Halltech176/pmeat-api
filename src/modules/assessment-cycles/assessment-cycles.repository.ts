import { Prisma } from '@prisma/client';
import { RoleName } from '../../common/constants/app.constants';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy, toPrismaWhere } from '../../common/repositories/base.repository';
import { prisma } from '../../database/prisma';
import {
  AssessmentCycleAllowedFilters,
  AssessmentCycleAllowedSortFields,
  AssessmentCycleSearchableFields,
  AssessmentCycleSelectableFields,
  CancelAssessmentCycleDto,
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  IAssessmentTemplate,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';

type CreateCycleData = CreateAssessmentCycleDto & { regionId: string; createdById: string };
type UpdateCycleData = UpdateAssessmentCycleDto & {
  status?: IAssessmentCycle['status'];
  publishedAt?: Date;
  publishedById?: string;
  completedAt?: Date;
  completedById?: string;
  cancelledAt?: Date;
  cancelledById?: string;
  cancellationReason?: string | null;
  updatedById?: string;
  deletedAt?: Date;
};

function normalizeQuery(params: Record<string, unknown>): Record<string, unknown> {
  return {
    ...params,
    order: params.order ?? params.sortOrder,
  };
}

export const AssessmentCycleRepository = {
  async syncPublishedStatuses(now = new Date()): Promise<void> {
    await prisma.$transaction([
      prisma.assessmentCycle.updateMany({
        where: {
          deletedAt: null,
          status: 'UNDER_REVIEW',
          endDate: { lt: now },
        },
        data: { status: 'COMPLETED', completedAt: now },
      }),
      prisma.assessmentCycle.updateMany({
        where: {
          deletedAt: null,
          status: 'SCHEDULED',
          startDate: { lte: now },
          endDate: { gte: now },
        },
        data: { status: 'ACTIVE' },
      }),
      prisma.assessmentCycle.updateMany({
        where: {
          deletedAt: null,
          status: { in: ['SCHEDULED', 'ACTIVE'] },
          endDate: { lt: now },
        },
        data: { status: 'UNDER_REVIEW' },
      }),
    ]);
  },

  findTemplateById(id: string): Promise<IAssessmentTemplate | null> {
    return prisma.assessmentTemplate.findFirst({
      where: { id, deletedAt: null },
      include: { sections: { include: { questions: true } } },
    }) as Promise<IAssessmentTemplate | null>;
  },

  async findById(id: string): Promise<IAssessmentCycle | null> {
    return prisma.assessmentCycle.findFirst({ where: { id, deletedAt: null } });
  },

  async findAll(params: Record<string, unknown>) {
    const query = QueryBuilder.build(normalizeQuery(params), {
      allowedFilterFields: [...AssessmentCycleAllowedFilters],
      allowedSortFields: [...AssessmentCycleAllowedSortFields],
      searchableFields: [...AssessmentCycleSearchableFields],
      allowedSelectFields: [...AssessmentCycleSelectableFields],
      defaultSort: { field: 'createdAt', order: 'desc' },
    });
    const where = toPrismaWhere(query.filter);

    const [data, total] = await Promise.all([
      prisma.assessmentCycle.findMany({
        where,
        orderBy: toPrismaOrderBy(query.sort),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.assessmentCycle.count({ where }),
    ]);

    return { data, meta: QueryBuilder.withTotals(query.meta, total) };
  },

  create(data: CreateCycleData): Promise<IAssessmentCycle> {
    return prisma.assessmentCycle.create({ data: { ...data, status: 'DRAFT' } });
  },

  async update(id: string, data: UpdateCycleData): Promise<IAssessmentCycle | null> {
    const existing = await prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.assessmentCycle.update({ where: { id }, data });
  },

  softDelete(id: string) {
    return this.update(id, { deletedAt: new Date() });
  },

  updateStatus(id: string, status: IAssessmentCycle['status']): Promise<IAssessmentCycle> {
    return prisma.assessmentCycle.update({ where: { id }, data: { status } });
  },

  publish(id: string, publishedById: string, status: IAssessmentCycle['status']) {
    return this.update(id, { status, publishedAt: new Date(), publishedById });
  },

  cancel(id: string, cancelledById: string, dto: CancelAssessmentCycleDto) {
    return this.update(id, {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      cancelledById,
      cancellationReason: dto.cancellationReason ?? null,
    });
  },

  complete(id: string, completedById: string) {
    return this.update(id, {
      status: 'COMPLETED',
      completedAt: new Date(),
      completedById,
    });
  },

  findOverlapping(cycle: {
    id?: string;
    regionId: string;
    assessmentTemplateId: string;
    targetRoles: RoleName[];
    startDate: Date;
    endDate: Date;
  }) {
    return prisma.assessmentCycle.findFirst({
      where: {
        deletedAt: null,
        regionId: cycle.regionId,
        assessmentTemplateId: cycle.assessmentTemplateId,
        status: { in: ['SCHEDULED', 'ACTIVE', 'UNDER_REVIEW'] },
        targetRoles: { hasSome: cycle.targetRoles },
        ...(cycle.id ? { id: { not: cycle.id } } : {}),
        startDate: { lte: cycle.endDate },
        endDate: { gte: cycle.startDate },
      },
    });
  },

  findActiveForUser(user: { regionId: string; roles: RoleName[] }) {
    return prisma.assessmentCycle.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        regionId: user.regionId,
        targetRoles: { hasSome: user.roles },
        startDate: { lte: new Date() },
        endDate: { gte: new Date() },
      },
      orderBy: { startDate: 'desc' },
    });
  },

  findTargetUsers(cycle: Pick<IAssessmentCycle, 'regionId' | 'targetRoles'>) {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        regionId: cycle.regionId,
        roles: { some: { role: { name: { in: cycle.targetRoles } } } },
      },
      select: { id: true, firstName: true, email: true },
      orderBy: { firstName: 'asc' },
    });
  },

  findUsersWithoutAttempt(cycle: Pick<IAssessmentCycle, 'id' | 'regionId' | 'targetRoles'>) {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        regionId: cycle.regionId,
        roles: { some: { role: { name: { in: cycle.targetRoles } } } },
        assessmentAttempts: { none: { assessmentCycleId: cycle.id } },
      },
      select: { id: true, firstName: true, email: true },
      orderBy: { firstName: 'asc' },
    });
  },

  async findPendingFeedbackAssignments(
    cycle: Pick<IAssessmentCycle, 'id' | 'regionId' | 'targetRoles'>,
  ) {
    const assignments = await prisma.pmAssignment.findMany({
      where: {
        pm: { deletedAt: null, status: 'active', regionId: cycle.regionId },
        assignee: {
          deletedAt: null,
          status: 'active',
          regionId: cycle.regionId,
          roles: { some: { role: { name: { in: cycle.targetRoles } } } },
        },
      },
      include: {
        pm: { select: { id: true, firstName: true, lastName: true } },
        assignee: { select: { id: true, firstName: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const attempts = await prisma.assessmentAttempt.findMany({
      where: {
        assessmentCycleId: cycle.id,
        targetPmId: { not: null },
        userId: { in: assignments.map((assignment) => assignment.assigneeId) },
      },
      select: { userId: true, targetPmId: true },
    });
    const completed = new Set(
      attempts.map((attempt) => `${attempt.userId}:${attempt.targetPmId ?? ''}`),
    );
    return assignments.filter(
      (assignment) => !completed.has(`${assignment.assigneeId}:${assignment.pmId}`),
    );
  },

  findActiveCyclesForReminders(now = new Date()) {
    return prisma.assessmentCycle.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        startDate: { lte: now },
        endDate: { gt: now },
      },
      orderBy: { endDate: 'asc' },
    });
  },
};

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
