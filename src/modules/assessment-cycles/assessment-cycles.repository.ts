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
  CreateAssessmentCycleQuestionDto,
  CreateAssessmentCycleQuestionsDto,
  CreateAssessmentCycleSectionDto,
  IAssessmentCycle,
  IAssessmentTemplate,
  UpdateAssessmentCycleQuestionDto,
  UpdateAssessmentCycleSectionDto,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';
import {
  DEFAULT_NARRATIVE_PROMPT,
  QuestionType,
} from '../assessment-templates/assessment-template.dto';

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

const cycleStructureInclude = {
  sections: {
    orderBy: { order: 'asc' },
    include: {
      questions: {
        orderBy: { order: 'asc' },
        include: { options: { orderBy: { order: 'asc' } } },
      },
    },
  },
} satisfies Prisma.AssessmentCycleInclude;

function questionCreateData(
  question: {
    id?: string;
    questionText: string;
    description?: string | null;
    helpText?: string | null;
    narrativePrompt?: string | null;
    requiresNarrative?: boolean;
    questionType: QuestionType;
    isRequired?: boolean;
    order: number;
    minScore?: number | null;
    maxScore?: number | null;
    options?: Array<{
      id?: string;
      label: string;
      value: string;
      score: number;
      order: number;
    }>;
  },
  isCustom: boolean,
) {
  return {
    sourceQuestionId: isCustom ? undefined : question.id,
    questionText: question.questionText,
    description: question.description,
    helpText: question.helpText,
    narrativePrompt:
      question.requiresNarrative !== false
        ? (question.narrativePrompt ?? DEFAULT_NARRATIVE_PROMPT)
        : question.narrativePrompt,
    requiresNarrative: question.requiresNarrative ?? true,
    questionType: question.questionType,
    isRequired: question.isRequired ?? true,
    order: question.order,
    minScore: question.minScore,
    maxScore: question.maxScore,
    isCustom,
    options: question.options?.length
      ? {
          create: question.options.map((option) => ({
            sourceOptionId: isCustom ? undefined : option.id,
            label: option.label,
            value: option.value,
            score: option.score,
            order: option.order,
          })),
        }
      : undefined,
  };
}

function sectionCreateData(
  sections: Array<{
    id: string;
    title: string;
    description?: string | null;
    order: number;
    questions: Array<Record<string, unknown>>;
  }>,
  audience: 'SELF' | 'STAKEHOLDER',
) {
  return sections.map((section) => ({
    sourceSectionId: section.id,
    title: section.title,
    description: section.description,
    order: section.order,
    audience,
    questions: {
      create: section.questions.map((question) => questionCreateData(question as never, false)),
    },
  }));
}

function customSectionCreateData(sections: NonNullable<CreateAssessmentCycleDto['sections']>) {
  return sections.map((section) => ({
    title: section.title,
    description: section.description,
    order: section.order,
    audience: section.audience,
    questions: {
      create: section.questions.map((question) => questionCreateData(question as never, true)),
    },
  }));
}

function singleOrManyQuestions(
  dto: CreateAssessmentCycleQuestionsDto,
): CreateAssessmentCycleQuestionDto[] {
  return Array.isArray(dto) ? dto : [dto];
}

export const AssessmentCycleRepository = {
  async transitionPublishedStatuses(now = new Date()) {
    const [activated, underReview, completed] = await Promise.all([
      prisma.assessmentCycle.findMany({
        where: {
          deletedAt: null,
          status: 'SCHEDULED',
          startDate: { lte: now },
          endDate: { gte: now },
        },
        include: cycleStructureInclude,
      }),
      prisma.assessmentCycle.findMany({
        where: {
          deletedAt: null,
          status: { in: ['SCHEDULED', 'ACTIVE'] },
          endDate: { lt: now },
        },
        include: cycleStructureInclude,
      }),
      prisma.assessmentCycle.findMany({
        where: {
          deletedAt: null,
          status: 'UNDER_REVIEW',
          reviewEndDate: { lt: now },
        },
        include: cycleStructureInclude,
      }),
    ]);

    await prisma.$transaction([
      prisma.assessmentCycle.updateMany({
        where: {
          deletedAt: null,
          status: 'UNDER_REVIEW',
          reviewEndDate: { lt: now },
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

    return { activated, underReview, completed };
  },

  async syncPublishedStatuses(now = new Date()): Promise<void> {
    await this.transitionPublishedStatuses(now);
  },

  findTemplateById(id: string): Promise<IAssessmentTemplate | null> {
    return prisma.assessmentTemplate.findFirst({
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
    }) as Promise<IAssessmentTemplate | null>;
  },

  async findById(id: string): Promise<IAssessmentCycle | null> {
    return prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: null },
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle | null>;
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

  async create(data: CreateCycleData): Promise<IAssessmentCycle> {
    const { status = 'DRAFT', sections, classificationThresholds, ...cycleData } = data;
    if (data.creationMode === 'CUSTOM') {
      return prisma.assessmentCycle.create({
        data: {
          ...cycleData,
          assessmentTemplateId: null,
          stakeholderFeedbackTemplateId: null,
          classificationThresholds: classificationThresholds as Prisma.InputJsonValue | undefined,
          status,
          sections: sections?.length ? { create: customSectionCreateData(sections) } : undefined,
        },
        include: cycleStructureInclude,
      }) as Promise<IAssessmentCycle>;
    }
    const [template, stakeholderTemplate] = await Promise.all([
      prisma.assessmentTemplate.findFirst({
        where: { id: data.assessmentTemplateId!, deletedAt: null },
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
      }),
      data.stakeholderFeedbackTemplateId
        ? prisma.assessmentTemplate.findFirst({
            where: { id: data.stakeholderFeedbackTemplateId, deletedAt: null },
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
          })
        : Promise.resolve(null),
    ]);
    if (!template) {
      return prisma.assessmentCycle.create({
        data: {
          ...cycleData,
          classificationThresholds: classificationThresholds as Prisma.InputJsonValue | undefined,
          status,
        },
        include: cycleStructureInclude,
      }) as Promise<IAssessmentCycle>;
    }
    return prisma.assessmentCycle.create({
      data: {
        ...cycleData,
        classificationThresholds: template.classificationThresholds as Prisma.InputJsonValue,
        status,
        sections: {
          create: [
            ...sectionCreateData(template.sections as never, 'SELF'),
            ...sectionCreateData((stakeholderTemplate?.sections ?? []) as never, 'STAKEHOLDER'),
          ],
        },
      },
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle>;
  },

  async update(id: string, data: UpdateCycleData): Promise<IAssessmentCycle | null> {
    const existing = await prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.assessmentCycle.update({
      where: { id },
      data,
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle>;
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

  startReview(id: string, updatedById: string) {
    return this.update(id, {
      status: 'UNDER_REVIEW',
      updatedById,
    });
  },

  enablePublicShare(id: string, tokenHash: string) {
    return prisma.assessmentCycle.update({
      where: { id },
      data: {
        publicShareTokenHash: tokenHash,
        publicShareEnabled: true,
        publicSharedAt: new Date(),
      },
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle>;
  },

  revokePublicShare(id: string) {
    return prisma.assessmentCycle.update({
      where: { id },
      data: {
        publicShareTokenHash: null,
        publicShareEnabled: false,
        publicSharedAt: null,
      },
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle>;
  },

  findPublicByTokenHash(tokenHash: string) {
    return prisma.assessmentCycle.findFirst({
      where: {
        publicShareTokenHash: tokenHash,
        publicShareEnabled: true,
        deletedAt: null,
        status: { notIn: ['DRAFT', 'CANCELLED'] },
      },
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle | null>;
  },

  findOverlapping(cycle: {
    id?: string;
    regionId: string;
    assessmentTemplateId?: string | null;
    targetRoles: RoleName[];
    startDate: Date;
    endDate: Date;
  }) {
    return prisma.assessmentCycle.findFirst({
      where: {
        deletedAt: null,
        regionId: cycle.regionId,
        assessmentTemplateId: cycle.assessmentTemplateId ?? null,
        status: { in: ['SCHEDULED', 'ACTIVE', 'UNDER_REVIEW'] },
        targetRoles: { hasSome: cycle.targetRoles },
        ...(cycle.id ? { id: { not: cycle.id } } : {}),
        startDate: { lte: cycle.endDate },
        endDate: { gte: cycle.startDate },
      },
    });
  },

  findActiveForUser(user: { id: string; regionId: string; roles: RoleName[] }) {
    return prisma.assessmentCycle.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        regionId: user.regionId,
        OR: [
          { participants: { some: { userId: user.id } } },
          { feedbackRequests: { some: { stakeholderId: user.id } } },
        ],
        startDate: { lte: new Date() },
        endDate: { gte: new Date() },
      },
      orderBy: { startDate: 'desc' },
    });
  },

  async ensureParticipationSnapshot(cycleId: string): Promise<void> {
    const cycle = await prisma.assessmentCycle.findUnique({
      where: { id: cycleId },
      select: { id: true, regionId: true, targetRoles: true, endDate: true },
    });
    if (!cycle) return;

    const pms = cycle.targetRoles.includes('PM')
      ? await prisma.user.findMany({
          where: {
            deletedAt: null,
            status: 'active',
            regionId: cycle.regionId,
            roles: { some: { role: { name: 'PM' } } },
          },
          select: { id: true, supervisorId: true },
        })
      : [];
    const stakeholderRoles = cycle.targetRoles.filter(
      (role): role is 'BA' | 'LCI' => role === 'BA' || role === 'LCI',
    );
    const assignments =
      stakeholderRoles.length > 0
        ? await prisma.pmAssignment.findMany({
            where: {
              pm: { deletedAt: null, status: 'active', regionId: cycle.regionId },
              assignee: {
                deletedAt: null,
                status: 'active',
                regionId: cycle.regionId,
                roles: { some: { role: { name: { in: stakeholderRoles } } } },
              },
            },
            select: {
              pmId: true,
              assigneeId: true,
              assignee: { select: { roles: { select: { role: { select: { name: true } } } } } },
            },
          })
        : [];

    await prisma.$transaction(async (tx) => {
      if (pms.length > 0) {
        await tx.assessmentParticipant.createMany({
          data: pms.map((pm) => ({
            assessmentCycleId: cycle.id,
            userId: pm.id,
            role: 'PM',
          })),
          skipDuplicates: true,
        });
        await tx.supervisorCommentary.createMany({
          data: pms
            .filter((pm): pm is typeof pm & { supervisorId: string } => Boolean(pm.supervisorId))
            .map((pm) => ({
              assessmentCycleId: cycle.id,
              pmId: pm.id,
              supervisorId: pm.supervisorId,
            })),
          skipDuplicates: true,
        });
      }
      if (assignments.length > 0) {
        await tx.feedbackRequest.createMany({
          data: assignments.map((assignment) => ({
            assessmentCycleId: cycle.id,
            stakeholderId: assignment.assigneeId,
            targetPmId: assignment.pmId,
            dueAt: cycle.endDate,
          })),
          skipDuplicates: true,
        });
      }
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

  findTargetUserDiagnostics(cycle: Pick<IAssessmentCycle, 'regionId' | 'targetRoles'>) {
    return prisma.user.groupBy({
      by: ['status'],
      where: {
        deletedAt: null,
        regionId: cycle.regionId,
        roles: { some: { role: { name: { in: cycle.targetRoles } } } },
      },
      _count: { _all: true },
    });
  },

  findUsersWithoutAttempt(cycle: Pick<IAssessmentCycle, 'id' | 'regionId' | 'targetRoles'>) {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        regionId: cycle.regionId,
        roles: { some: { role: { name: { in: cycle.targetRoles } } } },
        assessmentAttempts: {
          none: {
            assessmentCycleId: cycle.id,
            audience: 'SELF',
            targetPmId: null,
            status: 'SUBMITTED',
          },
        },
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
        status: 'SUBMITTED',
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

  findSectionById(id: string) {
    return prisma.assessmentCycleSection.findUnique({
      where: { id },
      include: { cycle: true },
    });
  },

  findQuestionById(id: string) {
    return prisma.assessmentCycleQuestion.findUnique({
      where: { id },
      include: { cycleSection: { include: { cycle: true } } },
    });
  },

  async addSection(cycleId: string, dto: CreateAssessmentCycleSectionDto, actorId: string) {
    await prisma.assessmentCycle.update({
      where: { id: cycleId },
      data: {
        updatedById: actorId,
        sections: {
          create: {
            title: dto.title,
            description: dto.description,
            order: dto.order,
            audience: dto.audience,
            questions: dto.questions.length
              ? {
                  create: dto.questions.map((question) =>
                    questionCreateData(question as never, true),
                  ),
                }
              : undefined,
          },
        },
      },
    });
    return this.findById(cycleId);
  },

  async updateSection(sectionId: string, dto: UpdateAssessmentCycleSectionDto, actorId: string) {
    const section = await this.findSectionById(sectionId);
    if (!section) return null;
    await prisma.$transaction([
      prisma.assessmentCycleSection.update({
        where: { id: sectionId },
        data: dto,
      }),
      prisma.assessmentCycle.update({
        where: { id: section.cycleId },
        data: { updatedById: actorId },
      }),
    ]);
    return this.findById(section.cycleId);
  },

  async deleteSection(sectionId: string, actorId: string) {
    const section = await this.findSectionById(sectionId);
    if (!section) return null;
    await prisma.$transaction([
      prisma.assessmentCycleSection.delete({ where: { id: sectionId } }),
      prisma.assessmentCycle.update({
        where: { id: section.cycleId },
        data: { updatedById: actorId },
      }),
    ]);
    return this.findById(section.cycleId);
  },

  async addQuestions(sectionId: string, dto: CreateAssessmentCycleQuestionsDto, actorId: string) {
    const section = await this.findSectionById(sectionId);
    if (!section) return null;
    await prisma.$transaction([
      prisma.assessmentCycleQuestion.createMany({
        data: singleOrManyQuestions(dto).map((question) => ({
          cycleSectionId: sectionId,
          questionText: question.questionText,
          description: question.description,
          helpText: question.helpText,
          narrativePrompt: question.requiresNarrative
            ? (question.narrativePrompt ?? DEFAULT_NARRATIVE_PROMPT)
            : question.narrativePrompt,
          requiresNarrative: question.requiresNarrative,
          questionType: question.questionType,
          isRequired: question.isRequired,
          order: question.order,
          minScore: question.minScore,
          maxScore: question.maxScore,
          isCustom: true,
        })),
      }),
      prisma.assessmentCycle.update({
        where: { id: section.cycleId },
        data: { updatedById: actorId },
      }),
    ]);
    const createdQuestions = await prisma.assessmentCycleQuestion.findMany({
      where: {
        cycleSectionId: sectionId,
        order: { in: singleOrManyQuestions(dto).map((question) => question.order) },
      },
      select: { id: true, order: true },
    });
    const idByOrder = new Map(createdQuestions.map((question) => [question.order, question.id]));
    const optionData = singleOrManyQuestions(dto).flatMap((question) => {
      const cycleQuestionId = idByOrder.get(question.order);
      return cycleQuestionId
        ? question.options.map((option) => ({
            cycleQuestionId,
            label: option.label,
            value: option.value,
            score: option.score,
            order: option.order,
          }))
        : [];
    });
    if (optionData.length > 0) {
      await prisma.assessmentCycleQuestionOption.createMany({ data: optionData });
    }
    return this.findById(section.cycleId);
  },

  async updateQuestion(questionId: string, dto: UpdateAssessmentCycleQuestionDto, actorId: string) {
    const existing = await this.findQuestionById(questionId);
    if (!existing) return null;
    const { options, ...questionData } = dto;
    await prisma.$transaction(async (tx) => {
      await tx.assessmentCycleQuestion.update({
        where: { id: questionId },
        data: questionData,
      });
      if (options) {
        await tx.assessmentCycleQuestionOption.deleteMany({
          where: { cycleQuestionId: questionId },
        });
        if (options.length > 0) {
          await tx.assessmentCycleQuestionOption.createMany({
            data: options.map((option) => ({
              cycleQuestionId: questionId,
              label: option.label,
              value: option.value,
              score: option.score,
              order: option.order,
            })),
          });
        }
      }
      await tx.assessmentCycle.update({
        where: { id: existing.cycleSection.cycleId },
        data: { updatedById: actorId },
      });
    });
    return this.findById(existing.cycleSection.cycleId);
  },

  async deleteQuestion(questionId: string, actorId: string) {
    const existing = await this.findQuestionById(questionId);
    if (!existing) return null;
    await prisma.$transaction([
      prisma.assessmentCycleQuestion.delete({ where: { id: questionId } }),
      prisma.assessmentCycle.update({
        where: { id: existing.cycleSection.cycleId },
        data: { updatedById: actorId },
      }),
    ]);
    return this.findById(existing.cycleSection.cycleId);
  },
};

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
