import { Prisma } from '@prisma/client';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy, toPrismaWhere } from '../../common/repositories/base.repository';
import { prisma } from '../../database/prisma';
import {
  AssessmentTemplateAllowedFilters,
  AssessmentTemplateAllowedSortFields,
  AssessmentTemplateSearchableFields,
  AssessmentTemplateSelectableFields,
  CreateAssessmentTemplateDto,
  CreateAssessmentTemplateQuestionDto,
  CreateAssessmentTemplateSectionDto,
  IAssessmentTemplate,
  UpdateAssessmentTemplateQuestionDto,
  UpdateAssessmentTemplateSectionDto,
  UpdateAssessmentTemplateDto,
  normalizeQuestionForPersistence,
} from './assessment-template.dto';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';

const templateInclude = {
  sections: {
    orderBy: { order: 'asc' },
    include: {
      questions: {
        orderBy: { order: 'asc' },
        include: { options: { orderBy: { order: 'asc' } } },
      },
    },
  },
} satisfies Prisma.AssessmentTemplateInclude;

type CreateTemplateData = CreateAssessmentTemplateDto & {
  createdById?: string;
  isActive?: boolean;
  status?: 'DRAFT' | 'ACTIVE';
};

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
type UpdateTemplateData = Omit<UpdateAssessmentTemplateDto, 'sections'> & {
  updatedById?: string;
  deletedAt?: Date;
  isActive?: boolean;
  status?: 'DRAFT' | 'ACTIVE';
};
type CreateQuestionsData = {
  questions: CreateAssessmentTemplateQuestionDto[];
  updatedById?: string;
  isActive?: boolean;
};

function questionCreateData(question: CreateAssessmentTemplateQuestionDto) {
  const normalized = normalizeQuestionForPersistence(question);
  return {
    questionText: normalized.questionText,
    description: normalized.description,
    helpText: normalized.helpText,
    narrativePrompt: normalized.requiresNarrative
      ? (normalized.narrativePrompt ?? DEFAULT_NARRATIVE_PROMPT)
      : normalized.narrativePrompt,
    requiresNarrative: normalized.requiresNarrative,
    questionType: normalized.questionType,
    scoringMode: normalized.scoringMode,
    trueOptionValue: normalized.trueOptionValue,
    isRequired: normalized.isRequired,
    order: normalized.order,
    scaleSize: normalized.scaleSize,
    minScore: null,
    maxScore: null,
    minLabel: null,
    maxLabel: null,
    options: {
      create: normalized.options.map((option) => ({
        label: option.label,
        value: option.value!,
        score: option.score,
        order: option.order,
      })),
    },
  };
}

function normalizeQuery(params: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {
    ...params,
    order: params.order ?? params.sortOrder,
  };
  delete normalized.targetRole;
  return normalized;
}

export const AssessmentTemplateRepository = {
  findById(id: string): Promise<IAssessmentTemplate | null> {
    return prisma.assessmentTemplate.findFirst({
      where: { id, deletedAt: null },
      include: templateInclude,
    }) as Promise<IAssessmentTemplate | null>;
  },

  findByName(name: string): Promise<IAssessmentTemplate | null> {
    return prisma.assessmentTemplate.findFirst({
      where: { name, deletedAt: null },
      include: templateInclude,
    }) as Promise<IAssessmentTemplate | null>;
  },

  findBySectionId(sectionId: string): Promise<IAssessmentTemplate | null> {
    return prisma.assessmentTemplate.findFirst({
      where: { deletedAt: null, sections: { some: { id: sectionId } } },
      include: templateInclude,
    }) as Promise<IAssessmentTemplate | null>;
  },

  findByQuestionId(questionId: string): Promise<IAssessmentTemplate | null> {
    return prisma.assessmentTemplate.findFirst({
      where: {
        deletedAt: null,
        sections: { some: { questions: { some: { id: questionId } } } },
      },
      include: templateInclude,
    }) as Promise<IAssessmentTemplate | null>;
  },

  async findAll(params: Record<string, unknown>) {
    const normalized = normalizeQuery(params);
    if (normalized.isActive === 'true') normalized.isActive = true;
    if (normalized.isActive === 'false') normalized.isActive = false;

    const query = QueryBuilder.build(normalized, {
      allowedFilterFields: [...AssessmentTemplateAllowedFilters],
      allowedSortFields: [...AssessmentTemplateAllowedSortFields],
      searchableFields: [...AssessmentTemplateSearchableFields],
      allowedSelectFields: [...AssessmentTemplateSelectableFields],
      defaultSort: { field: 'createdAt', order: 'desc' },
    });
    const where = toPrismaWhere(query.filter) as Prisma.AssessmentTemplateWhereInput;
    if (typeof params.targetRole === 'string') {
      where.targetRoles = { has: params.targetRole as never };
    }

    const [data, total] = await Promise.all([
      prisma.assessmentTemplate.findMany({
        where: { ...where, deletedAt: null },
        include: {
          sections: {
            orderBy: { order: 'asc' },
          },
        },
        orderBy: toPrismaOrderBy(query.sort),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.assessmentTemplate.count({ where: { ...where, deletedAt: null } }),
    ]);

    return {
      data: data as IAssessmentTemplate[],
      meta: QueryBuilder.withTotals(query.meta, total),
    };
  },

  create(data: CreateTemplateData): Promise<IAssessmentTemplate> {
    return prisma
      .$transaction(async (tx) => {
        const template = await tx.assessmentTemplate.create({
          data: {
            name: data.name,
            description: data.description,
            targetRoles: data.targetRoles,
            classificationThresholds: data.classificationThresholds,
            phiAllocation: data.phiAllocation,
            gradeBands: data.gradeBands,
            isActive: data.isActive,
            status: data.status,
            createdById: data.createdById,
            sections: {
              create: (data.sections ?? []).map((section) => ({
                title: section.title,
                description: section.description,
                order: section.order,
                questions: {
                  create: (section.questions ?? []).map(questionCreateData),
                },
              })),
            },
          },
          select: { id: true },
        });
        return template.id;
      })
      .then((id) => this.findById(id) as Promise<IAssessmentTemplate>);
  },

  update(id: string, data: UpdateTemplateData): Promise<IAssessmentTemplate | null> {
    return prisma
      .$transaction(async (tx) => {
        const existing = await tx.assessmentTemplate.findFirst({
          where: { id, deletedAt: null },
          select: { id: true },
        });
        if (!existing) return null;
        const updated = await tx.assessmentTemplate.update({
          where: { id },
          data,
          select: { id: true },
        });
        return updated.id;
      })
      .then((templateId) => {
        if (!templateId) return null;
        // For soft-delete operations, we need to bypass the deletedAt filter
        // to return the template data after marking it as deleted
        const isSoftDelete = data.deletedAt !== undefined;
        if (isSoftDelete) {
          return prisma.assessmentTemplate.findFirst({
            where: { id: templateId },
            include: templateInclude,
          }) as Promise<IAssessmentTemplate | null>;
        }
        return this.findById(templateId) as Promise<IAssessmentTemplate | null>;
      });
  },

  replaceStructure(
    id: string,
    data: Pick<UpdateAssessmentTemplateDto, 'sections'>,
  ): Promise<IAssessmentTemplate | null> {
    return prisma
      .$transaction(async (tx) => {
        const existing = await tx.assessmentTemplate.findFirst({
          where: { id, deletedAt: null },
          select: { id: true },
        });
        if (!existing) return null;

        await tx.assessmentTemplateSection.deleteMany({ where: { templateId: id } });
        await tx.assessmentTemplate.update({
          where: { id },
          data: {
            sections: {
              create: (data.sections ?? []).map((section) => ({
                title: section.title,
                description: section.description,
                order: section.order,
                questions: {
                  create: (section.questions ?? []).map(questionCreateData),
                },
              })),
            },
          },
        });

        return id;
      })
      .then((templateId) => (templateId ? this.findById(templateId) : null));
  },

  updateLockedMetadata(
    id: string,
    data: UpdateAssessmentTemplateDto & { updatedById?: string },
  ): Promise<IAssessmentTemplate | null> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.assessmentTemplate.findFirst({
        where: { id, deletedAt: null },
        select: { id: true },
      });
      if (!existing) return null;

      await tx.assessmentTemplate.update({
        where: { id },
        data: {
          name: data.name,
          description: data.description,
          targetRoles: data.targetRoles,
          classificationThresholds: data.classificationThresholds,
          phiAllocation: data.phiAllocation,
          gradeBands: data.gradeBands,
          updatedById: data.updatedById,
        },
      });

      for (const section of data.sections ?? []) {
        if (!section.id) continue;
        await tx.assessmentTemplateSection.update({
          where: { id: section.id },
          data: {
            title: section.title,
            description: section.description,
          },
        });

        for (const question of section.questions ?? []) {
          if (!question.id) continue;
          await tx.assessmentTemplateQuestion.update({
            where: { id: question.id },
            data: {
              description: question.description,
              helpText: question.helpText,
            },
          });
        }
      }

      return tx.assessmentTemplate.findFirst({
        where: { id, deletedAt: null },
        include: templateInclude,
      }) as Promise<IAssessmentTemplate | null>;
    });
  },

  clone(source: IAssessmentTemplate, name: string, actorId: string): Promise<IAssessmentTemplate> {
    return prisma.assessmentTemplate.create({
      data: {
        name,
        description: source.description,
        targetRoles: source.targetRoles,
        classificationThresholds: source.classificationThresholds as Prisma.InputJsonValue,
        phiAllocation: source.phiAllocation as Prisma.InputJsonValue,
        gradeBands: source.gradeBands as Prisma.InputJsonValue,
        isActive: false,
        status: 'DRAFT',
        createdById: actorId,
        sections: {
          create: source.sections.map((section) => ({
            title: section.title,
            description: section.description,
            order: section.order,
            questions: {
              create: section.questions.map((question) => ({
                questionText: question.questionText,
                description: question.description,
                helpText: question.helpText,
                narrativePrompt: question.narrativePrompt,
                requiresNarrative: question.requiresNarrative,
                questionType: question.questionType,
                scoringMode: question.scoringMode,
                trueOptionValue: question.trueOptionValue,
                isRequired: question.isRequired,
                order: question.order,
                scaleSize: question.scaleSize,
                minScore: null,
                maxScore: null,
                minLabel: null,
                maxLabel: null,
                options: {
                  create: question.options.map((option) => ({
                    label: option.label,
                    value: option.value,
                    score: option.score,
                    order: option.order,
                  })),
                },
              })),
            },
          })),
        },
      },
      include: templateInclude,
    }) as Promise<IAssessmentTemplate>;
  },

  addSection(
    templateId: string,
    data: CreateAssessmentTemplateSectionDto & { updatedById?: string; isActive?: boolean },
  ): Promise<IAssessmentTemplate | null> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.assessmentTemplate.findFirst({
        where: { id: templateId, deletedAt: null },
        select: { id: true },
      });
      if (!existing) return null;

      await tx.assessmentTemplateSection.create({
        data: {
          templateId,
          title: data.title,
          description: data.description,
          order: data.order,
          questions: {
            create: (data.questions ?? []).map(questionCreateData),
          },
        },
      });
      await tx.assessmentTemplate.update({
        where: { id: templateId },
        data: { updatedById: data.updatedById, isActive: data.isActive },
      });

      return tx.assessmentTemplate.findFirst({
        where: { id: templateId, deletedAt: null },
        include: templateInclude,
      }) as Promise<IAssessmentTemplate | null>;
    });
  },

  updateSection(
    sectionId: string,
    data: UpdateAssessmentTemplateSectionDto & { updatedById?: string; isActive?: boolean },
  ): Promise<IAssessmentTemplate | null> {
    return prisma.$transaction(async (tx) => {
      const section = await tx.assessmentTemplateSection.findUnique({
        where: { id: sectionId },
        select: { templateId: true },
      });
      if (!section) return null;

      await tx.assessmentTemplateSection.update({
        where: { id: sectionId },
        data: {
          title: data.title,
          description: data.description,
          order: data.order,
        },
      });
      await tx.assessmentTemplate.update({
        where: { id: section.templateId },
        data: { updatedById: data.updatedById, isActive: data.isActive },
      });

      return tx.assessmentTemplate.findFirst({
        where: { id: section.templateId, deletedAt: null },
        include: templateInclude,
      }) as Promise<IAssessmentTemplate | null>;
    });
  },

  deleteSection(
    sectionId: string,
    updatedById: string,
    isActive: boolean,
  ): Promise<IAssessmentTemplate | null> {
    return prisma.$transaction(async (tx) => {
      const section = await tx.assessmentTemplateSection.findUnique({
        where: { id: sectionId },
        select: { templateId: true },
      });
      if (!section) return null;

      await tx.assessmentTemplateSection.delete({ where: { id: sectionId } });
      await tx.assessmentTemplate.update({
        where: { id: section.templateId },
        data: { updatedById, isActive },
      });

      return tx.assessmentTemplate.findFirst({
        where: { id: section.templateId, deletedAt: null },
        include: templateInclude,
      }) as Promise<IAssessmentTemplate | null>;
    });
  },

  addQuestion(sectionId: string, data: CreateQuestionsData): Promise<IAssessmentTemplate | null> {
    return prisma.$transaction(async (tx) => {
      const section = await tx.assessmentTemplateSection.findUnique({
        where: { id: sectionId },
        select: { templateId: true },
      });
      if (!section) return null;

      for (const question of data.questions) {
        await tx.assessmentTemplateQuestion.create({
          data: { sectionId, ...questionCreateData(question) },
        });
      }
      await tx.assessmentTemplate.update({
        where: { id: section.templateId },
        data: { updatedById: data.updatedById, isActive: data.isActive },
      });

      return tx.assessmentTemplate.findFirst({
        where: { id: section.templateId, deletedAt: null },
        include: templateInclude,
      }) as Promise<IAssessmentTemplate | null>;
    });
  },

  updateQuestion(
    questionId: string,
    data: Omit<
      UpdateAssessmentTemplateQuestionDto,
      'minScore' | 'maxScore' | 'minLabel' | 'maxLabel'
    > & {
      updatedById?: string;
      isActive?: boolean;
      minScore?: number | null;
      maxScore?: number | null;
      minLabel?: string | null;
      maxLabel?: string | null;
    },
  ): Promise<IAssessmentTemplate | null> {
    return prisma.$transaction(async (tx) => {
      const question = await tx.assessmentTemplateQuestion.findUnique({
        where: { id: questionId },
        include: {
          section: { select: { templateId: true } },
          options: { orderBy: { order: 'asc' } },
        },
      });
      if (!question) return null;
      const normalizedQuestion =
        data.options || data.questionType || data.scoringMode || data.scaleSize !== undefined
          ? normalizeQuestionForPersistence({
              questionType: data.questionType ?? question.questionType,
              scoringMode: data.scoringMode ?? question.scoringMode,
              questionText: data.questionText ?? question.questionText,
              description: data.description ?? question.description,
              helpText: data.helpText ?? question.helpText,
              narrativePrompt: data.narrativePrompt ?? question.narrativePrompt,
              requiresNarrative: data.requiresNarrative ?? question.requiresNarrative,
              isRequired: data.isRequired ?? question.isRequired,
              trueOptionValue: data.trueOptionValue ?? question.trueOptionValue ?? undefined,
              order: data.order ?? question.order,
              scaleSize: data.scaleSize ?? question.scaleSize ?? undefined,
              options: data.options ?? question.options,
            })
          : null;

      await tx.assessmentTemplateQuestion.update({
        where: { id: questionId },
        data: {
          questionText: normalizedQuestion?.questionText ?? data.questionText,
          description: normalizedQuestion?.description ?? data.description,
          helpText: normalizedQuestion?.helpText ?? data.helpText,
          narrativePrompt:
            normalizedQuestion?.requiresNarrative === true &&
            normalizedQuestion.narrativePrompt == null
              ? DEFAULT_NARRATIVE_PROMPT
              : (normalizedQuestion?.narrativePrompt ?? data.narrativePrompt),
          requiresNarrative: normalizedQuestion?.requiresNarrative ?? data.requiresNarrative,
          questionType: normalizedQuestion?.questionType ?? data.questionType,
          scoringMode: normalizedQuestion?.scoringMode ?? data.scoringMode,
          trueOptionValue: normalizedQuestion?.trueOptionValue ?? data.trueOptionValue,
          isRequired: normalizedQuestion?.isRequired ?? data.isRequired,
          order: normalizedQuestion?.order ?? data.order,
          scaleSize: normalizedQuestion?.scaleSize ?? (data.scaleSize as number | undefined),
          minScore: null,
          maxScore: null,
          minLabel: null,
          maxLabel: null,
          options: data.options
            ? {
                deleteMany: {},
                create: normalizedQuestion!.options.map((option) => ({
                  label: option.label,
                  value: option.value,
                  score: option.score,
                  order: option.order,
                })),
              }
            : undefined,
        },
      });
      await tx.assessmentTemplate.update({
        where: { id: question.section.templateId },
        data: { updatedById: data.updatedById, isActive: data.isActive },
      });

      return tx.assessmentTemplate.findFirst({
        where: { id: question.section.templateId, deletedAt: null },
        include: templateInclude,
      }) as Promise<IAssessmentTemplate | null>;
    });
  },

  deleteQuestion(
    questionId: string,
    updatedById: string,
    isActive: boolean,
  ): Promise<IAssessmentTemplate | null> {
    return prisma.$transaction(async (tx) => {
      const question = await tx.assessmentTemplateQuestion.findUnique({
        where: { id: questionId },
        include: { section: { select: { templateId: true } } },
      });
      if (!question) return null;

      await tx.assessmentTemplateQuestion.delete({ where: { id: questionId } });
      await tx.assessmentTemplate.update({
        where: { id: question.section.templateId },
        data: { updatedById, isActive },
      });

      return tx.assessmentTemplate.findFirst({
        where: { id: question.section.templateId, deletedAt: null },
        include: templateInclude,
      }) as Promise<IAssessmentTemplate | null>;
    });
  },

  softDelete(id: string) {
    return this.update(id, { deletedAt: new Date() });
  },

  async countCycles(templateId: string): Promise<number> {
    const rows = await prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS count
      FROM "assessment_cycles"
      WHERE "deleted_at" IS NULL
        AND EXISTS (
          SELECT 1
          FROM jsonb_each_text("role_template_ids") AS role_template
          WHERE role_template.value = ${templateId}
        )
    `);
    return Number(rows[0]?.count ?? 0);
  },

  async countActiveOrScheduledCycles(templateId: string): Promise<number> {
    const rows = await prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS count
      FROM "assessment_cycles"
      WHERE "deleted_at" IS NULL
        AND "status" IN ('ACTIVE', 'SCHEDULED')
        AND EXISTS (
          SELECT 1
          FROM jsonb_each_text("role_template_ids") AS role_template
          WHERE role_template.value = ${templateId}
        )
    `);
    return Number(rows[0]?.count ?? 0);
  },
};
