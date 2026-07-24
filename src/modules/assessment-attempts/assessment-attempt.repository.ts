import { Prisma } from '@prisma/client';
import { RoleName } from '../../common/constants/app.constants';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy } from '../../common/repositories/base.repository';
import { prisma } from '../../database/prisma';
import {
  AssessmentResponseValueDto,
  IAssessmentAttempt,
  StartAssessmentAttemptDto,
} from './assessment-attempt.dto';

const attemptUserSelect = {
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
      status: true,
    },
  },
  supervisorId: true,
  roles: { include: { role: { select: { name: true } } } },
} satisfies Prisma.UserSelect;

const attemptInclude = {
  user: { select: attemptUserSelect },
  targetPm: { select: attemptUserSelect },
  assessmentCycle: {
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
  responses: {
    orderBy: { createdAt: 'asc' },
    include: {
      question: {
        select: {
          id: true,
          cycleSection: {
            select: {
              id: true,
              title: true,
              order: true,
            },
          },
          questionText: true,
          questionType: true,
          scoringMode: true,
          trueOptionValue: true,
          isRequired: true,
          requiresNarrative: true,
          scaleSize: true,
          minScore: true,
          maxScore: true,
          minLabel: true,
          maxLabel: true,
          options: { select: { id: true, value: true, label: true, order: true, score: true } },
        },
      },
    },
  },
} satisfies Prisma.AssessmentAttemptInclude;

const cycleRosterAttemptInclude = {
  include: attemptInclude,
} satisfies Prisma.AssessmentAttemptDefaultArgs;

const cycleRosterInclude = {
  sections: {
    orderBy: { order: 'asc' as const },
    include: {
      questions: {
        orderBy: { order: 'asc' as const },
        include: { options: { orderBy: { order: 'asc' as const } } },
      },
    },
  },
  regions: { include: { region: true } },
  participants: {
    include: {
      user: { select: attemptUserSelect },
      attempt: cycleRosterAttemptInclude,
    },
    orderBy: { includedAt: 'asc' as const },
  },
  feedbackRequests: {
    include: {
      stakeholder: { select: attemptUserSelect },
      targetPm: { select: attemptUserSelect },
      attempt: cycleRosterAttemptInclude,
    },
    orderBy: { createdAt: 'asc' as const },
  },
  supervisorCommentaries: {
    select: {
      id: true,
      pmId: true,
      supervisorId: true,
      status: true,
      commentary: true,
    },
  },
} satisfies Prisma.AssessmentCycleInclude;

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
  const andWhere: Prisma.AssessmentAttemptWhereInput[] = [];
  if (typeof params.assessmentCycleId === 'string') {
    where.assessmentCycleId = params.assessmentCycleId;
  }
  if (typeof params.userId === 'string') where.userId = params.userId;
  if (typeof params.targetPmId === 'string') where.targetPmId = params.targetPmId;
  if (typeof params.status === 'string') where.status = params.status as never;
  if (typeof params.audience === 'string') where.audience = params.audience as never;
  if (typeof params.role === 'string') {
    userWhere.roles = { some: { role: { name: params.role as never } } };
  }
  if (Object.keys(userWhere).length > 0) where.user = { is: userWhere };
  if (typeof params.supervisorId === 'string') {
    andWhere.push({
      OR: [
        { user: { is: { supervisorId: params.supervisorId } } },
        { targetPm: { is: { supervisorId: params.supervisorId } } },
      ],
    });
  }
  if (typeof params.regionId === 'string') {
    andWhere.push({
      OR: [
        { user: { is: { regionId: params.regionId } } },
        { targetPm: { is: { regionId: params.regionId } } },
      ],
    });
  }
  const submittedAt = dateFilter(params.submittedFrom, params.submittedTo);
  if (submittedAt) where.submittedAt = submittedAt;
  if (andWhere.length > 0) where.AND = andWhere;
  return where;
}

export const AssessmentAttemptRepository = {
  findCycleById(id: string) {
    return prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: null },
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
    });
  },

  findAttemptByCycleAndUser(assessmentCycleId: string, userId: string) {
    return prisma.assessmentAttempt.findFirst({
      where: { userId, assessmentCycleId, targetPmId: null },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt | null>;
  },

  findAttemptByCycleUserAndTarget(
    assessmentCycleId: string,
    userId: string,
    targetPmId?: string | null,
  ) {
    return prisma.assessmentAttempt.findFirst({
      where: { userId, assessmentCycleId, targetPmId: targetPmId ?? null },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt | null>;
  },

  findParticipant(assessmentCycleId: string, userId: string) {
    return prisma.assessmentParticipant.findFirst({
      where: { assessmentCycleId, userId, role: 'PM' },
    });
  },

  findFeedbackRequest(assessmentCycleId: string, stakeholderId: string, targetPmId: string) {
    return prisma.feedbackRequest.findUnique({
      where: {
        assessmentCycleId_stakeholderId_targetPmId: {
          assessmentCycleId,
          stakeholderId,
          targetPmId,
        },
      },
    });
  },

  findById(id: string) {
    return prisma.assessmentAttempt.findUnique({
      where: { id },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt | null>;
  },

  findLatestPreviousComparableAttempt(params: {
    currentAttemptId: string;
    currentCycleId: string;
    subjectPmId: string;
    audience: 'SELF' | 'STAKEHOLDER';
    respondentRole?: RoleName | null;
  }) {
    return prisma.assessmentAttempt.findFirst({
      where: {
        id: { not: params.currentAttemptId },
        assessmentCycleId: { not: params.currentCycleId },
        audience: params.audience,
        respondentRole: params.respondentRole ?? undefined,
        status: 'SUBMITTED',
        ...(params.audience === 'SELF'
          ? {
              userId: params.subjectPmId,
              targetPmId: null,
            }
          : {
              targetPmId: params.subjectPmId,
            }),
      },
      include: attemptInclude,
      orderBy: [
        { assessmentCycle: { endDate: 'desc' } },
        { submittedAt: 'desc' },
        { createdAt: 'desc' },
      ],
    }) as Promise<IAssessmentAttempt | null>;
  },

  createAttemptAndMarkStarted(
    dto: StartAssessmentAttemptDto,
    userId: string,
    ownership: {
      audience: 'SELF' | 'STAKEHOLDER';
      respondentRole: RoleName;
      participantId?: string;
      feedbackRequestId?: string;
    },
  ) {
    return prisma
      .$transaction(async (tx) => {
        const startedAt = new Date();
        const attempt = await tx.assessmentAttempt.create({
          data: {
            assessmentCycleId: dto.assessmentCycleId,
            userId,
            targetPmId: dto.targetPmId,
            ...ownership,
          },
          select: { id: true },
        });
        if (ownership.participantId) {
          await tx.assessmentParticipant.update({
            where: { id: ownership.participantId },
            data: { status: 'IN_PROGRESS', startedAt },
          });
        }
        if (ownership.feedbackRequestId) {
          await tx.feedbackRequest.update({
            where: { id: ownership.feedbackRequestId },
            data: { status: 'IN_PROGRESS', startedAt },
          });
        }
        return attempt.id;
      })
      .then((attemptId) => this.findById(attemptId) as Promise<IAssessmentAttempt>);
  },

  async upsertResponse(
    attemptId: string,
    response: AssessmentResponseValueDto,
    ai: {
      aiValidationStatus: 'NOT_RUN' | 'PASSED' | 'NEEDS_FOLLOW_UP' | 'EXHAUSTED_REVIEW_REQUIRED';
      aiValidationSummary: string | null;
      aiFollowUps: unknown;
    },
  ) {
    await prisma.assessmentResponse.upsert({
      where: {
        assessmentAttemptId_cycleQuestionId: {
          assessmentAttemptId: attemptId,
          cycleQuestionId: response.cycleQuestionId,
        },
      },
      update: {
        ratingValue: response.ratingValue ?? null,
        textValue: null,
        booleanValue: response.booleanValue ?? null,
        selectedOptionValue: response.selectedOptionValue ?? null,
        selectedOptionValues: response.selectedOptionValues ?? [],
        narrativeEvidence: response.narrativeEvidence ?? null,
        ...ai,
        aiFollowUps: ai.aiFollowUps as never,
      },
      create: {
        assessmentAttemptId: attemptId,
        cycleQuestionId: response.cycleQuestionId,
        ratingValue: response.ratingValue ?? null,
        textValue: null,
        booleanValue: response.booleanValue ?? null,
        selectedOptionValue: response.selectedOptionValue ?? null,
        selectedOptionValues: response.selectedOptionValues ?? [],
        narrativeEvidence: response.narrativeEvidence ?? null,
        ...ai,
        aiFollowUps: ai.aiFollowUps as never,
      },
    });

    return prisma.assessmentAttempt.findUnique({
      where: { id: attemptId },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt>;
  },

  async updateResponseAiValidation(
    attemptId: string,
    responseId: string,
    ai: {
      aiValidationStatus: 'PASSED' | 'NEEDS_FOLLOW_UP' | 'EXHAUSTED_REVIEW_REQUIRED';
      aiValidationSummary: string;
      aiFollowUps: unknown;
    },
  ) {
    await prisma.assessmentResponse.update({
      where: { id: responseId },
      data: {
        aiValidationStatus: ai.aiValidationStatus,
        aiValidationSummary: ai.aiValidationSummary,
        aiFollowUps: ai.aiFollowUps as never,
      },
    });

    return prisma.assessmentAttempt.findUnique({
      where: { id: attemptId },
      include: attemptInclude,
    }) as Promise<IAssessmentAttempt>;
  },

  submitAttemptAndMarkOwnership(
    attemptId: string,
    score: {
      totalScore: number;
      averageScore: number;
      maxScore: number;
      aiValidationStatus: 'NOT_RUN' | 'PASSED' | 'NEEDS_FOLLOW_UP';
      aiValidationSummary: string | null;
      aiFollowUpQuestions: string[];
    },
  ) {
    return prisma
      .$transaction(async (tx) => {
        const submittedAt = new Date();
        const claimed = await tx.assessmentAttempt.updateMany({
          where: { id: attemptId, status: 'IN_PROGRESS' },
          data: { status: 'SUBMITTED', submittedAt, ...score },
        });
        if (claimed.count === 0) return null;
        const attempt = await tx.assessmentAttempt.findUniqueOrThrow({
          where: { id: attemptId },
          select: { id: true, participantId: true, feedbackRequestId: true },
        });
        if (attempt.participantId) {
          await tx.assessmentParticipant.update({
            where: { id: attempt.participantId },
            data: { status: 'SUBMITTED', submittedAt },
          });
        }
        if (attempt.feedbackRequestId) {
          await tx.feedbackRequest.update({
            where: { id: attempt.feedbackRequestId },
            data: { status: 'SUBMITTED', submittedAt },
          });
        }
        return attempt.id;
      })
      .then((id) => (id ? this.findById(id) : null) as Promise<IAssessmentAttempt | null>);
  },

  findSubmittedFeedbackByCycle(assessmentCycleId: string) {
    return prisma.assessmentAttempt.findMany({
      where: { assessmentCycleId, status: 'SUBMITTED' },
      select: {
        id: true,
        assessmentCycleId: true,
        audience: true,
        userId: true,
        targetPmId: true,
        totalScore: true,
        averageScore: true,
        maxScore: true,
        user: { select: attemptUserSelect },
        targetPm: { select: attemptUserSelect },
      },
      orderBy: { submittedAt: 'desc' },
    });
  },

  async resolveCycleId(id: string): Promise<string | null> {
    const cycle = await prisma.assessmentCycle.findUnique({
      where: { id },
      select: { id: true },
    });
    if (cycle) return cycle.id;
    const attempt = await prisma.assessmentAttempt.findUnique({
      where: { id },
      select: { assessmentCycleId: true },
    });
    return attempt?.assessmentCycleId ?? null;
  },

  findProgressAttemptsByCycle(assessmentCycleId: string) {
    return prisma.assessmentAttempt.findMany({
      where: { assessmentCycleId },
      select: {
        id: true,
        status: true,
        audience: true,
        userId: true,
        targetPmId: true,
        user: { select: { supervisorId: true } },
        targetPm: { select: { supervisorId: true } },
      },
    });
  },

  findCycleRoster(assessmentCycleId: string) {
    return prisma.assessmentCycle.findUnique({
      where: { id: assessmentCycleId },
      include: cycleRosterInclude,
    });
  },

  findCycleReportRosters(params: Record<string, unknown>, supervisorId?: string) {
    const status: Prisma.AssessmentCycleWhereInput['status'] =
      params.status === 'ACTIVE'
        ? 'ACTIVE'
        : params.status === 'CLOSED'
          ? 'CLOSED'
          : { in: ['ACTIVE', 'CLOSED'] };
    return prisma.assessmentCycle.findMany({
      where: {
        deletedAt: null,
        status,
        ...(typeof params.search === 'string' && params.search
          ? { name: { contains: params.search, mode: 'insensitive' } }
          : {}),
        ...(typeof params.regionId === 'string'
          ? {
              OR: [{ regions: { none: {} } }, { regions: { some: { regionId: params.regionId } } }],
            }
          : {}),
        ...(supervisorId
          ? {
              AND: [
                {
                  OR: [
                    { participants: { some: { user: { supervisorId } } } },
                    { feedbackRequests: { some: { targetPm: { supervisorId } } } },
                  ],
                },
              ],
            }
          : {}),
      },
      include: cycleRosterInclude,
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
    });
  },

  async findAll(params: Record<string, unknown>) {
    const normalized = normalizeQuery(params);
    const query = QueryBuilder.build(normalized, {
      allowedFilterFields: [
        'assessmentCycleId',
        'userId',
        'targetPmId',
        'status',
        'audience',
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
