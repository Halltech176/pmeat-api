import { Prisma } from '@prisma/client';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy, toPrismaWhere } from '../../common/repositories/base.repository';
import { prisma } from '../../database/prisma';
import {
  AssessmentCycleAllowedFilters,
  AssessmentCycleAllowedSortFields,
  AssessmentCycleSearchableFields,
  AssessmentCycleSelectableFields,
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';

type CreateCycleData = CreateAssessmentCycleDto & { createdById: string };
type UpdateCycleData = UpdateAssessmentCycleDto & {
  status?: IAssessmentCycle['status'];
  deletedAt?: Date;
};

function normalizeQuery(params: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...params };
  delete rest.period;
  return {
    ...rest,
    order: params.order ?? params.sortOrder,
  };
}

export const AssessmentCycleRepository = {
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
    if (typeof params.period === 'string') query.filter.period = params.period;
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

  findOverlapping(regionId: string, startDate: Date, endDate: Date, excludeId?: string) {
    return prisma.assessmentCycle.findFirst({
      where: {
        regionId,
        deletedAt: null,
        status: { in: ['ACTIVE', 'IN_REVIEW'] },
        ...(excludeId ? { id: { not: excludeId } } : {}),
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
    });
  },

  findCurrentActive(regionId: string): Promise<IAssessmentCycle | null> {
    return prisma.assessmentCycle.findFirst({
      where: { regionId, status: 'ACTIVE', deletedAt: null },
      orderBy: { startDate: 'desc' },
    });
  },

  findCurrentInReview(regionId: string): Promise<IAssessmentCycle | null> {
    return prisma.assessmentCycle.findFirst({
      where: { regionId, status: 'IN_REVIEW', deletedAt: null },
      orderBy: { startDate: 'desc' },
    });
  },
};

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
