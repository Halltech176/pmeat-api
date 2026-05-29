import { prisma } from '../../database/prisma';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy, toPrismaWhere } from '../../common/repositories/base.repository';
import {
  AssessmentAllowedFilters,
  AssessmentAllowedSortFields,
  AssessmentSearchableFields,
  AssessmentSelectableFields,
  IAssessment,
  CreateAssessmentDto,
  UpdateAssessmentDto,
} from './assessment.dto';

export const AssessmentRepository = {
  async findById(id: string): Promise<IAssessment | null> {
    const record = await prisma.assessment.findFirst({ where: { id, deletedAt: null } });
    return record;
  },

  async findAll(params: Record<string, unknown>) {
    const query = QueryBuilder.build(params, {
      allowedFilterFields: [...AssessmentAllowedFilters],
      allowedSortFields: [...AssessmentAllowedSortFields],
      searchableFields: [...AssessmentSearchableFields],
      allowedSelectFields: [...AssessmentSelectableFields],
      defaultSort: { field: 'createdAt', order: 'desc' },
    });

    const where = toPrismaWhere(query.filter);
    const [data, total] = await Promise.all([
      prisma.assessment.findMany({
        where,
        orderBy: toPrismaOrderBy(query.sort),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.assessment.count({ where }),
    ]);

    return {
      data,
      meta: QueryBuilder.withTotals(query.meta, total),
    };
  },

  async create(dto: CreateAssessmentDto): Promise<IAssessment> {
    const record = await prisma.assessment.create({ data: dto });
    return record;
  },

  async update(
    id: string,
    dto: UpdateAssessmentDto & { deletedAt?: Date | null },
  ): Promise<IAssessment | null> {
    const existing = await prisma.assessment.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!existing) return null;

    const record = await prisma.assessment.update({ where: { id }, data: dto });
    return record;
  },

  softDelete(id: string) {
    return this.update(id, { deletedAt: new Date() });
  },
};
