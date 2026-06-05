import { Prisma } from '@prisma/client';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy } from '../../common/repositories/base.repository';
import { prisma } from '../../database/prisma';
import {
  AssessmentResponseValueDto,
  IAssessmentAttempt,
  StartAssessmentAttemptDto,
} from './assessment-attempt.dto';

const attemptInclude = {
  user: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      regionId: true,
      supervisorId: true,
      roles: { include: { role: { select: { name: true } } } },
    },
  },
  assessmentCycle: {
    include: {
      assessmentTemplate: {
        include: {
          sections: {
            orderBy: { order: 'asc' },
            include: {
              questions: {
                orderBy: { order: 'asc' },
                include: { options: { orderBy: { order: 'asc' } } },
              },
            },
          },
        },
      },
    },
  },
  responses: {
    orderBy: { createdAt: 'asc' },
    include: {
      question: {
        select: {
          id: true,
          questionText: true,
          questionType: true,
          isRequired: true,
          minScore: true,
          maxScore: true,
        },
      },
    },
  },
} satisfies Prisma.AssessmentAttemptInclude;

type AttemptWhere = Prisma.AssessmentAttemptWhereInput;

function normalizeQuery(params: Record<string, unknown>): Record<string, unknown> {
  return { ...params, order: params.order ?? params.sortOrder };
}

function dateFilter(from?: unknown, to?: unknown): Prisma.DateTimeNullableFilter | undefined {
  const filter: Prisma.DateTimeNullableFilter = {};
  if (typeof from === 'string') filter.gte = new Date(from);
  if (typeof to === 'string') filter.lte = new Date(to);
  return Object.keys(filter).length ? filter : undefined;
}

function buildWhere(params: Record<string, unknown>): AttemptWhere {
  const where: AttemptWhere = {};
  const userWhere: Prisma.UserWhereInput = {};
  if (typeof params.assessmentCycleId === 'string') {
    where.assessmentCycleId = params.assessmentCycleId;
  }
  if (typeof params.userId === 'string') where.userId = params.userId;
  if (typeof params.status === 'string') where.status = params.status as never;
  if (typeof params.regionId === 'string') userWhere.regionId = params.regionId;
  if (typeof params.supervisorId === 'string') userWhere.supervisorId = params.supervisorId;
  if (typeof params.role === 'string') {
    userWhere.roles = { some: { role: { name: params.role as never } } };
  }
  if (Object.keys(userWhere).length > 0) where.user = { is: userWhere };
  const submittedAt = dateFilter(params.submittedFrom, params.submittedTo);
  if (submittedAt) where.submittedAt = submittedAt;
  return where;
}

export const AssessmentAttemptRepository = {
  findCycleById(id: string) {
    return prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: null },
      include: {
        assessmentTemplate: {
          include: {
            sections: {
              include: {
                questions: { include: { options: true } },
              },
            },
          },
        },
      },
    });
  },

  findAttemptByCycleAndUser(assessmentCycleId: string, userId: string) {
    return prisma.assessmentAttempt.findUnique({
      where: { userId_assessmentCycleId: { userId, assessmentCycleId } },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt | null>;
  },

  findById(id: string) {
    return prisma.assessmentAttempt.findUnique({
      where: { id },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt | null>;
  },

  createAttempt(dto: StartAssessmentAttemptDto, userId: string) {
    return prisma.assessmentAttempt.create({
      data: { assessmentCycleId: dto.assessmentCycleId, userId },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt>;
  },

  async upsertResponses(attemptId: string, responses: AssessmentResponseValueDto[]) {
    return prisma.$transaction(async (tx) => {
      for (const response of responses) {
        await tx.assessmentResponse.upsert({
          where: {
            assessmentAttemptId_questionId: {
              assessmentAttemptId: attemptId,
              questionId: response.questionId,
            },
          },
          update: {
            ratingValue: response.ratingValue ?? null,
            textValue: response.textValue ?? null,
            booleanValue: response.booleanValue ?? null,
            selectedOptionValue: response.selectedOptionValue ?? null,
            selectedOptionValues: response.selectedOptionValues ?? [],
          },
          create: {
            assessmentAttemptId: attemptId,
            questionId: response.questionId,
            ratingValue: response.ratingValue ?? null,
            textValue: response.textValue ?? null,
            booleanValue: response.booleanValue ?? null,
            selectedOptionValue: response.selectedOptionValue ?? null,
            selectedOptionValues: response.selectedOptionValues ?? [],
          },
        });
      }

      return tx.assessmentAttempt.findUnique({
        where: { id: attemptId },
        include: attemptInclude,
      }) as Promise<IAssessmentAttempt>;
    });
  },

  submitAttempt(attemptId: string) {
    return prisma.assessmentAttempt.update({
      where: { id: attemptId },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt>;
  },

  async findAll(params: Record<string, unknown>) {
    const normalized = normalizeQuery(params);
    const query = QueryBuilder.build(normalized, {
      allowedFilterFields: [
        'assessmentCycleId',
        'userId',
        'status',
        'role',
        'regionId',
        'submittedFrom',
        'submittedTo',
        'supervisorId',
      ],
      allowedSortFields: ['startedAt', 'submittedAt', 'createdAt', 'updatedAt', 'status'],
      searchableFields: [],
      allowedSelectFields: [],
      defaultSort: { field: 'createdAt', order: 'desc' },
    });
    const where = buildWhere(normalized);

    const [data, total] = await Promise.all([
      prisma.assessmentAttempt.findMany({
        where,
        include: attemptInclude,
        orderBy: toPrismaOrderBy(query.sort),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.assessmentAttempt.count({ where }),
    ]);

    return {
      data: data as IAssessmentAttempt[],
      meta: QueryBuilder.withTotals(query.meta, total),
    };
  },
};

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
