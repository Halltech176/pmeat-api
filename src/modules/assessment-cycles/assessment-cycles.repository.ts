import { Prisma } from '@prisma/client';
import { RoleName, RoleNames } from '../../common/constants/app.constants';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy, toPrismaWhere } from '../../common/repositories/base.repository';
import { prisma } from '../../database/prisma';
import {
  AssessableRole,
  AssessmentCycleAllowedFilters,
  AssessmentCycleAllowedSortFields,
  AssessmentCycleSearchableFields,
  AssessmentCycleSelectableFields,
  CreateAssessmentCycleDto,
  CreateAssessmentCycleQuestionDto,
  CreateAssessmentCycleQuestionsDto,
  CreateAssessmentCycleSectionDto,
  CreateAssessmentCycleSectionsDto,
  IAssessmentCycle,
  ImportAssessmentCycleStructureDto,
  IAssessmentTemplate,
  UpdateAssessmentCycleQuestionDto,
  UpdateAssessmentCycleSectionDto,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';
import {
  normalizeQuestionForPersistence,
  QuestionType,
} from '../assessment-templates/assessment-template.dto';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';

type CreateCycleData = CreateAssessmentCycleDto & { createdById: string };
type PersistedCreateCycleData = Omit<CreateCycleData, 'period' | 'year'> & {
  period: string;
  year: number;
};
type UpdateCycleData = UpdateAssessmentCycleDto & {
  status?: IAssessmentCycle['status'];
  publishedAt?: Date;
  publishedById?: string;
  closedAt?: Date;
  closedById?: string;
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

function uniqueRegionIds(regionIds: string[] | undefined): string[] {
  return [...new Set(regionIds ?? [])];
}

function regionIdsFromScope(scope: {
  regionIds?: string[];
  regions?: Array<{ regionId?: string; region?: { id: string } }>;
}): string[] {
  if (scope.regionIds) return uniqueRegionIds(scope.regionIds);
  return uniqueRegionIds(
    scope.regions?.map((entry) => entry.regionId ?? entry.region?.id).filter(Boolean) as string[],
  );
}

function cycleRegionRows(regionIds: string[] | undefined) {
  return uniqueRegionIds(regionIds).map((regionId) => ({ regionId }));
}

function regionScopeForUsers(scope: {
  regionIds?: string[];
  regions?: Array<{ regionId?: string; region?: { id: string } }>;
}): Prisma.UserWhereInput {
  const scopedRegionIds = regionIdsFromScope(scope);
  return scopedRegionIds.length > 0 ? { regionId: { in: scopedRegionIds } } : {};
}

function cycleRegionOverlapWhere(scope: {
  regionIds?: string[];
  regions?: Array<{ regionId?: string; region?: { id: string } }>;
}): Prisma.AssessmentCycleWhereInput {
  const scopedRegionIds = regionIdsFromScope(scope);
  if (scopedRegionIds.length === 0) return {};
  return {
    OR: [{ regions: { none: {} } }, { regions: { some: { regionId: { in: scopedRegionIds } } } }],
  };
}

const cycleStructureInclude = {
  regions: {
    include: {
      region: {
        select: { id: true, name: true, code: true, status: true },
      },
    },
    orderBy: { region: { name: 'asc' } },
  },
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

const cycleRegionInclude = {
  regions: cycleStructureInclude.regions,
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
    scoringMode?: 'NONE' | 'MANUAL';
    trueOptionValue?: string;
    isRequired?: boolean;
    order: number;
    scaleSize?: number | null;
    minScore?: number | null;
    maxScore?: number | null;
    minLabel?: string | null;
    maxLabel?: string | null;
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
  const normalized = normalizeQuestionForPersistence({
    ...question,
    options: question.options ?? [],
  });
  return {
    sourceQuestionId: isCustom ? undefined : question.id,
    questionText: normalized.questionText,
    description: normalized.description,
    helpText: normalized.helpText,
    narrativePrompt:
      normalized.requiresNarrative !== false
        ? (normalized.narrativePrompt ?? DEFAULT_NARRATIVE_PROMPT)
        : normalized.narrativePrompt,
    requiresNarrative: normalized.requiresNarrative ?? true,
    questionType: normalized.questionType,
    scoringMode: normalized.scoringMode,
    trueOptionValue: normalized.trueOptionValue,
    isRequired: normalized.isRequired ?? true,
    order: normalized.order,
    scaleSize: normalized.scaleSize,
    minScore: null,
    maxScore: null,
    minLabel: null,
    maxLabel: null,
    isCustom,
    options: normalized.options.length
      ? {
          create: normalized.options.map((option) => ({
            sourceOptionId: isCustom ? undefined : option.id,
            label: option.label,
            value: option.value!,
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
  targetRole: RoleName,
) {
  return sections.map((section) => ({
    sourceSectionId: section.id,
    title: section.title,
    description: section.description,
    order: section.order,
    audience,
    targetRole,
    questions: {
      create: section.questions.map((question) =>
        questionCreateData(
          {
            ...question,
            requiresNarrative:
              (question as { requiresNarrative?: boolean }).requiresNarrative ??
              targetRole === RoleNames.PM,
          } as never,
          false,
        ),
      ),
    },
  }));
}

function customSectionCreateData(sections: NonNullable<CreateAssessmentCycleDto['sections']>) {
  return sections.flatMap((section) => {
    const requestedTargetRoles: Array<AssessableRole | null> = section.targetRoles?.length
      ? section.targetRoles
      : section.targetRole
        ? [section.targetRole]
        : [section.audience === 'SELF' ? RoleNames.PM : null];
    return requestedTargetRoles.map((targetRole) => ({
      title: section.title,
      description: section.description,
      order: section.order,
      audience: section.audience,
      targetRole,
      questions: {
        create: (section.questions ?? []).map((question) =>
          questionCreateData(
            {
              ...question,
              requiresNarrative:
                question.requiresNarrative ??
                (targetRole ? targetRole === RoleNames.PM : section.audience === 'SELF'),
            } as never,
            true,
          ),
        ),
      },
    }));
  });
}

function cycleSectionsToCustomSections(
  sections: Array<{
    title: string;
    description?: string | null;
    order: number;
    audience: 'SELF' | 'STAKEHOLDER';
    targetRole?: RoleName | null;
    questions: Array<{
      questionText: string;
      description?: string | null;
      helpText?: string | null;
      narrativePrompt?: string | null;
      requiresNarrative?: boolean;
      questionType: QuestionType;
      scoringMode?: 'NONE' | 'MANUAL';
      trueOptionValue?: string | null;
      isRequired: boolean;
      order: number;
      scaleSize?: number | null;
      options: Array<{
        label: string;
        value: string;
        score: number;
        order: number;
      }>;
    }>;
  }>,
): NonNullable<CreateAssessmentCycleDto['sections']> {
  return sections.map((section) => ({
    title: section.title,
    description: section.description,
    order: section.order,
    audience: section.audience,
    ...(section.targetRole ? { targetRole: section.targetRole as AssessableRole } : {}),
    questions: section.questions.map((question) => ({
      questionText: question.questionText,
      description: question.description,
      helpText: question.helpText,
      narrativePrompt: question.narrativePrompt,
      requiresNarrative: question.requiresNarrative,
      questionType: question.questionType,
      scoringMode: question.scoringMode,
      trueOptionValue: question.trueOptionValue ?? undefined,
      isRequired: question.isRequired,
      order: question.order,
      scaleSize: question.scaleSize ?? undefined,
      options: question.options.map((option) => ({
        label: option.label,
        value: option.value,
        score: option.score,
        order: option.order,
      })),
    })),
  }));
}

function singleOrManySections(
  dto: CreateAssessmentCycleSectionsDto,
): CreateAssessmentCycleSectionDto[] {
  return Array.isArray(dto) ? dto : [dto];
}

function singleOrManyQuestions(
  dto: CreateAssessmentCycleQuestionsDto,
): CreateAssessmentCycleQuestionDto[] {
  return Array.isArray(dto) ? dto : [dto];
}

async function loadTemplateDraftSnapshot(
  tx: Prisma.TransactionClient,
  targetRoles: RoleName[],
  requestedRoleTemplateIds: Partial<Record<RoleName, string>>,
) {
  const templateIds = [
    ...new Set(
      targetRoles
        .map((role) => requestedRoleTemplateIds[role])
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const templates = await tx.assessmentTemplate.findMany({
    where: { id: { in: templateIds }, deletedAt: null },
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
  const templatesById = new Map(templates.map((template) => [template.id, template]));
  const thresholdTemplate =
    (requestedRoleTemplateIds.PM && templatesById.get(requestedRoleTemplateIds.PM)) ?? templates[0];
  const copiedSections = targetRoles.flatMap((role) => {
    const templateId = requestedRoleTemplateIds[role];
    const template = templateId ? templatesById.get(templateId) : undefined;
    if (!template) return [];

    if (Array.isArray(template.targetRoles) && template.targetRoles.length > 0) {
      if (!template.targetRoles.includes(role)) {
        throw new Error(
          `Template ${template.id} is not valid for role ${role}. Choose a template whose targetRoles includes ${role}.`,
        );
      }
    }
    return sectionCreateData(
      template.sections as never,
      role === 'PM' ? 'SELF' : 'STAKEHOLDER',
      role,
    );
  });
  return { thresholdTemplate, copiedSections };
}

async function createParticipationSnapshot(
  tx: Prisma.TransactionClient,
  cycleId: string,
): Promise<void> {
  const cycle = await tx.assessmentCycle.findUnique({
    where: { id: cycleId },
    select: {
      id: true,
      targetRoles: true,
      endDate: true,
      regions: { select: { regionId: true } },
    },
  });
  if (!cycle) return;
  const regionIds = cycle.regions.map((region) => region.regionId);
  const userRegionScope = regionScopeForUsers({ regionIds });

  const pms = cycle.targetRoles.includes('PM')
    ? await tx.user.findMany({
        where: {
          deletedAt: null,
          status: { in: ['active', 'pending'] },
          roles: { some: { role: { name: 'PM' } } },
          ...userRegionScope,
        },
        select: {
          id: true,
          supervisorId: true,
          supervisor: { select: { regionId: true } },
        },
      })
    : [];
  const stakeholderRoles = cycle.targetRoles.filter(
    (role): role is 'BA' | 'LCI' => role === 'BA' || role === 'LCI',
  );
  const assignments =
    stakeholderRoles.length > 0
      ? await tx.pmAssignment.findMany({
          where: {
            pm: {
              deletedAt: null,
              status: { in: ['active', 'pending'] },
              ...userRegionScope,
            },
            assignee: {
              deletedAt: null,
              status: { in: ['active', 'pending'] },
              roles: { some: { role: { name: { in: stakeholderRoles } } } },
              ...userRegionScope,
            },
          },
          select: { pmId: true, assigneeId: true },
        })
      : [];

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
        .filter(
          (
            pm,
          ): pm is typeof pm & {
            supervisorId: string;
            supervisor: { regionId: string | null } | null;
          } =>
            Boolean(pm.supervisorId) &&
            (regionIds.length === 0 ||
              Boolean(pm.supervisor?.regionId && regionIds.includes(pm.supervisor.regionId))),
        )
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
}

export const AssessmentCycleRepository = {
  async transitionPublishedStatuses(now = new Date()) {
    const [closedWindows, closed] = await Promise.all([
      prisma.assessmentCycle.findMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          endDate: { lt: now },
          assessmentClosedAt: null,
        },
        include: cycleStructureInclude,
      }),
      prisma.assessmentCycle.findMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          reviewEndDate: { lt: now },
        },
        include: cycleStructureInclude,
      }),
    ]);

    await prisma.$transaction([
      prisma.assessmentCycle.updateMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          reviewEndDate: { lt: now },
        },
        data: { status: 'CLOSED', closedAt: now },
      }),
      prisma.assessmentCycle.updateMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          endDate: { lt: now },
          assessmentClosedAt: null,
        },
        data: { assessmentClosedAt: now },
      }),
    ]);

    return { closedWindows, closed };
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

  async findDeletedById(id: string): Promise<IAssessmentCycle | null> {
    return prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: { not: null } },
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle | null>;
  },

  async findAll(params: Record<string, unknown>) {
    const {
      templateId,
      regionId,
      excludedStatuses,
      participantUserId,
      participantIds,
      targetRoles,
      roleMatch,
      ...queryParams
    } = params;
    const query = QueryBuilder.build(normalizeQuery(queryParams), {
      allowedFilterFields: [...AssessmentCycleAllowedFilters],
      allowedSortFields: [...AssessmentCycleAllowedSortFields],
      searchableFields: [...AssessmentCycleSearchableFields],
      allowedSelectFields: [...AssessmentCycleSelectableFields],
      defaultSort: { field: 'createdAt', order: 'desc' },
    });
    const participantClauses: Prisma.AssessmentCycleWhereInput[] = [];
    if (Array.isArray(participantIds) && participantIds.length > 0) {
      const userIds = participantIds.filter((id): id is string => typeof id === 'string');
      participantClauses.push({
        OR: [
          { participants: { some: { userId: { in: userIds } } } },
          { feedbackRequests: { some: { stakeholderId: { in: userIds } } } },
          { feedbackRequests: { some: { targetPmId: { in: userIds } } } },
        ],
      });
    }
    if (typeof participantUserId === 'string') {
      participantClauses.push({
        OR: [
          { participants: { some: { userId: participantUserId } } },
          { feedbackRequests: { some: { stakeholderId: participantUserId } } },
        ],
      });
    }

    const requestedRoles = Array.isArray(targetRoles)
      ? targetRoles.filter((role): role is RoleName => typeof role === 'string')
      : [];
    const where = {
      ...toPrismaWhere(query.filter),
      deletedAt: null,
      ...(Array.isArray(excludedStatuses) && excludedStatuses.length > 0
        ? {
            status: {
              notIn: excludedStatuses,
            },
          }
        : {}),
      ...(typeof templateId === 'string'
        ? {
            sections: {
              some: { sourceSection: { templateId } },
            },
          }
        : {}),
      ...(typeof regionId === 'string'
        ? {
            regions: {
              some: { regionId },
            },
          }
        : {}),
      ...(requestedRoles.length > 0
        ? {
            targetRoles:
              roleMatch === 'all' ? { hasEvery: requestedRoles } : { hasSome: requestedRoles },
          }
        : {}),
      ...(participantClauses.length > 0 ? { AND: participantClauses } : {}),
    } satisfies Prisma.AssessmentCycleWhereInput;

    const [data, total] = await Promise.all([
      prisma.assessmentCycle.findMany({
        where,
        include: cycleStructureInclude,
        orderBy: toPrismaOrderBy(query.sort),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.assessmentCycle.count({ where }),
    ]);

    return { data, meta: QueryBuilder.withTotals(query.meta, total) };
  },

  async findTrash(params: Record<string, unknown>) {
    const { templateId, regionId, ...queryParams } = params;
    const query = QueryBuilder.build(normalizeQuery(queryParams), {
      allowedFilterFields: [...AssessmentCycleAllowedFilters],
      allowedSortFields: [...AssessmentCycleAllowedSortFields],
      searchableFields: [...AssessmentCycleSearchableFields],
      allowedSelectFields: [...AssessmentCycleSelectableFields],
      defaultSort: { field: 'deletedAt', order: 'desc' },
    });
    const where = {
      ...toPrismaWhere(query.filter),
      deletedAt: { not: null },
      ...(typeof templateId === 'string'
        ? { sections: { some: { sourceSection: { templateId } } } }
        : {}),
      ...(typeof regionId === 'string' ? { regions: { some: { regionId } } } : {}),
    } satisfies Prisma.AssessmentCycleWhereInput;

    const [data, total] = await Promise.all([
      prisma.assessmentCycle.findMany({
        where,
        include: cycleStructureInclude,
        orderBy: toPrismaOrderBy(query.sort),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.assessmentCycle.count({ where }),
    ]);

    return { data, meta: QueryBuilder.withTotals(query.meta, total) };
  },

  async create(data: PersistedCreateCycleData): Promise<IAssessmentCycle> {
    const {
      status = 'DRAFT',
      sections,
      regionIds,
      classificationThresholds,
      phiAllocation,
      gradeBands,
      roleTemplateIds: requestedRoleTemplateIds,
      ...cycleData
    } = data;
    const regions = cycleRegionRows(regionIds);
    const cycleId = await prisma.$transaction(async (tx) => {
      let cycleId: string;
      if (data.creationMode === 'CUSTOM') {
        const cycle = await tx.assessmentCycle.create({
          data: {
            ...cycleData,
            roleTemplateIds: {},
            classificationThresholds: classificationThresholds as Prisma.InputJsonValue | undefined,
            phiAllocation: phiAllocation as Prisma.InputJsonValue | undefined,
            gradeBands: gradeBands as Prisma.InputJsonValue | undefined,
            status,
            regions: regions.length ? { create: regions } : undefined,
            sections: sections?.length ? { create: customSectionCreateData(sections) } : undefined,
          },
          select: { id: true, status: true },
        });
        cycleId = cycle.id;
        if (cycle.status === 'ACTIVE') await createParticipationSnapshot(tx, cycle.id);
      } else {
        const roleTemplateIds: Partial<Record<RoleName, string>> = requestedRoleTemplateIds ?? {};
        const { thresholdTemplate, copiedSections } = await loadTemplateDraftSnapshot(
          tx,
          data.targetRoles ?? [],
          roleTemplateIds,
        );
        const cycle = await tx.assessmentCycle.create({
          data: thresholdTemplate
            ? {
                ...cycleData,
                roleTemplateIds: roleTemplateIds as Prisma.InputJsonValue,
                classificationThresholds:
                  thresholdTemplate.classificationThresholds as Prisma.InputJsonValue,
                phiAllocation: thresholdTemplate.phiAllocation as Prisma.InputJsonValue,
                gradeBands: thresholdTemplate.gradeBands as Prisma.InputJsonValue,
                status,
                regions: regions.length ? { create: regions } : undefined,
                sections: { create: copiedSections },
              }
            : {
                ...cycleData,
                roleTemplateIds: roleTemplateIds as Prisma.InputJsonValue,
                classificationThresholds: classificationThresholds as
                  | Prisma.InputJsonValue
                  | undefined,
                phiAllocation: phiAllocation as Prisma.InputJsonValue | undefined,
                gradeBands: gradeBands as Prisma.InputJsonValue | undefined,
                status,
                regions: regions.length ? { create: regions } : undefined,
              },
          select: { id: true, status: true },
        });
        cycleId = cycle.id;
        if (cycle.status === 'ACTIVE') await createParticipationSnapshot(tx, cycle.id);
      }
      return cycleId;
    });
    return (await this.findById(cycleId)) as IAssessmentCycle;
  },

  async update(id: string, data: UpdateCycleData): Promise<IAssessmentCycle | null> {
    const existing = await prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        creationMode: true,
        status: true,
        targetRoles: true,
        roleTemplateIds: true,
      },
    });
    if (!existing) return null;
    const { regionIds, sections, updatedById, ...cycleData } = data;
    const nextCreationMode = cycleData.creationMode ?? existing.creationMode;
    const cycleId = await prisma.$transaction(async (tx) => {
      if (regionIds) {
        await tx.assessmentCycleRegion.deleteMany({ where: { assessmentCycleId: id } });
      }
      if (
        existing.status === 'DRAFT' &&
        nextCreationMode === 'TEMPLATE_BASED' &&
        (existing.creationMode !== 'TEMPLATE_BASED' ||
          cycleData.creationMode ||
          cycleData.roleTemplateIds ||
          cycleData.targetRoles)
      ) {
        const nextTargetRoles = (cycleData.targetRoles ?? existing.targetRoles) as RoleName[];
        const nextRoleTemplateIds = {
          ...((existing.roleTemplateIds as Partial<Record<RoleName, string>> | null) ?? {}),
          ...((cycleData.roleTemplateIds as Partial<Record<RoleName, string>> | undefined) ?? {}),
        };
        const { thresholdTemplate, copiedSections } = await loadTemplateDraftSnapshot(
          tx,
          nextTargetRoles,
          nextRoleTemplateIds,
        );
        await tx.assessmentCycleSection.deleteMany({ where: { cycleId: id } });
        const thresholdData = thresholdTemplate
          ? {
              classificationThresholds:
                thresholdTemplate.classificationThresholds as Prisma.InputJsonValue,
              phiAllocation: thresholdTemplate.phiAllocation as Prisma.InputJsonValue,
              gradeBands: thresholdTemplate.gradeBands as Prisma.InputJsonValue,
            }
          : {};
        const updated = await tx.assessmentCycle.update({
          where: { id },
          data: {
            ...cycleData,
            updatedBy: updatedById ? { connect: { id: updatedById } } : undefined,
            regions: regionIds ? { create: cycleRegionRows(regionIds) } : undefined,
            roleTemplateIds: nextRoleTemplateIds as Prisma.InputJsonValue,
            ...thresholdData,
            sections: copiedSections.length ? { create: copiedSections } : undefined,
          } as Prisma.AssessmentCycleUpdateInput,
          select: { id: true },
        });
        return updated.id;
      }
      if (existing.status === 'DRAFT' && nextCreationMode === 'CUSTOM') {
        if (sections) {
          await tx.assessmentCycleSection.deleteMany({ where: { cycleId: id } });
        }
        const updated = await tx.assessmentCycle.update({
          where: { id },
          data: {
            ...cycleData,
            updatedBy: updatedById ? { connect: { id: updatedById } } : undefined,
            regions: regionIds ? { create: cycleRegionRows(regionIds) } : undefined,
            roleTemplateIds: {} as Prisma.InputJsonValue,
            sections: sections?.length ? { create: customSectionCreateData(sections) } : undefined,
          } as Prisma.AssessmentCycleUpdateInput,
          select: { id: true },
        });
        return updated.id;
      }
      const updated = await tx.assessmentCycle.update({
        where: { id },
        data: {
          ...cycleData,
          updatedBy: updatedById ? { connect: { id: updatedById } } : undefined,
          regions: regionIds ? { create: cycleRegionRows(regionIds) } : undefined,
        } as Prisma.AssessmentCycleUpdateInput,
        select: { id: true },
      });
      return updated.id;
    });
    return (await this.findById(cycleId)) as IAssessmentCycle;
  },

  async softDelete(id: string): Promise<IAssessmentCycle | null> {
    const updated = await prisma.assessmentCycle.updateMany({
      where: { id, deletedAt: null },
      data: {
        deletedAt: new Date(),
        publicShareEnabled: false,
        publicShareTokenHash: null,
        publicSharedAt: null,
      },
    });
    return updated.count ? this.findDeletedById(id) : null;
  },

  async restore(id: string): Promise<IAssessmentCycle | null> {
    const updated = await prisma.assessmentCycle.updateMany({
      where: { id, deletedAt: { not: null } },
      data: { deletedAt: null },
    });
    return updated.count ? this.findById(id) : null;
  },

  async permanentlyDelete(id: string): Promise<boolean> {
    const deleted = await prisma.assessmentCycle.deleteMany({
      where: { id, deletedAt: { not: null } },
    });
    return deleted.count > 0;
  },

  async restoreMany(ids: string[]) {
    return prisma.$transaction(async (tx) => {
      const cycles = await tx.assessmentCycle.findMany({
        where: { id: { in: ids }, deletedAt: { not: null } },
        select: { id: true, name: true, status: true, deletedAt: true },
      });
      if (cycles.length !== ids.length) return null;
      await tx.assessmentCycle.updateMany({
        where: { id: { in: ids }, deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      return cycles;
    });
  },

  async permanentlyDeleteMany(ids: string[]) {
    return prisma.$transaction(async (tx) => {
      const cycles = await tx.assessmentCycle.findMany({
        where: { id: { in: ids }, deletedAt: { not: null } },
        select: { id: true, name: true, status: true, deletedAt: true },
      });
      if (cycles.length !== ids.length) return null;
      await tx.assessmentCycle.deleteMany({
        where: { id: { in: ids }, deletedAt: { not: null } },
      });
      return cycles;
    });
  },

  async restoreAll() {
    return prisma.$transaction(async (tx) => {
      const cycles = await tx.assessmentCycle.findMany({
        where: { deletedAt: { not: null } },
        select: { id: true, name: true, status: true, deletedAt: true },
      });
      if (cycles.length) {
        await tx.assessmentCycle.updateMany({
          where: { id: { in: cycles.map(({ id }) => id) }, deletedAt: { not: null } },
          data: { deletedAt: null },
        });
      }
      return cycles;
    });
  },

  async clearTrash() {
    return prisma.$transaction(async (tx) => {
      const cycles = await tx.assessmentCycle.findMany({
        where: { deletedAt: { not: null } },
        select: { id: true, name: true, status: true, deletedAt: true },
      });
      if (cycles.length) {
        await tx.assessmentCycle.deleteMany({
          where: { id: { in: cycles.map(({ id }) => id) }, deletedAt: { not: null } },
        });
      }
      return cycles;
    });
  },

  async purgeExpiredTrash(cutoff: Date) {
    return prisma.$transaction(async (tx) => {
      const cycles = await tx.assessmentCycle.findMany({
        where: { deletedAt: { lte: cutoff } },
        select: { id: true, name: true, status: true, deletedAt: true },
      });
      if (cycles.length) {
        await tx.assessmentCycle.deleteMany({
          where: {
            id: { in: cycles.map(({ id }) => id) },
            deletedAt: { lte: cutoff },
          },
        });
      }
      return cycles;
    });
  },

  updateStatus(id: string, status: IAssessmentCycle['status']): Promise<IAssessmentCycle> {
    return prisma.assessmentCycle.update({ where: { id }, data: { status } });
  },

  publish(id: string, publishedById: string, status: IAssessmentCycle['status']) {
    return prisma
      .$transaction(async (tx) => {
        const existing = await tx.assessmentCycle.findFirst({
          where: { id, deletedAt: null },
          select: { id: true, lastPublishedSnapshot: true, status: true },
        });
        if (!existing) return null;

        // If this is a republish (was previously published), check if we should clear data
        if (existing.lastPublishedSnapshot && existing.status === 'DRAFT') {
          // Build current snapshot to compare
          const currentCycle = await tx.assessmentCycle.findFirst({
            where: { id },
            select: {
              startDate: true,
              endDate: true,
              targetRoles: true,
              roleTemplateIds: true,
              sections: {
                select: {
                  id: true,
                  title: true,
                  order: true,
                  audience: true,
                  targetRole: true,
                  questions: {
                    select: {
                      id: true,
                      questionText: true,
                      questionType: true,
                      order: true,
                      options: {
                        select: { id: true, label: true, value: true, score: true, order: true },
                      },
                    },
                  },
                },
              },
            },
          });

          const currentSnapshot = {
            startDate: currentCycle?.startDate.toISOString(),
            endDate: currentCycle?.endDate.toISOString(),
            targetRoles: currentCycle?.targetRoles,
            roleTemplateIds: currentCycle?.roleTemplateIds,
            sections: currentCycle?.sections.map((s) => ({
              title: s.title,
              order: s.order,
              audience: s.audience,
              targetRole: s.targetRole,
              questions: s.questions.map((q) => ({
                questionText: q.questionText,
                questionType: q.questionType,
                order: q.order,
                options: q.options.map((o) => ({
                  label: o.label,
                  value: o.value,
                  score: o.score,
                  order: o.order,
                })),
              })),
            })),
          };

          const previousSnapshot = existing.lastPublishedSnapshot as Record<string, unknown>;
          const snapshotChanged =
            JSON.stringify(currentSnapshot) !== JSON.stringify(previousSnapshot);

          if (snapshotChanged) {
            // Clear all assessment data since structure/configuration changed
            await tx.assessmentResponse.deleteMany({
              where: { question: { cycleSection: { cycleId: id } } },
            });
            await tx.assessmentAttempt.deleteMany({ where: { assessmentCycleId: id } });
            await tx.assessmentResult.deleteMany({ where: { assessmentCycleId: id } });
            await tx.reportExport.deleteMany({ where: { assessmentCycleId: id } });
            await tx.feedbackRequest.deleteMany({ where: { assessmentCycleId: id } });
            await tx.supervisorCommentary.deleteMany({ where: { assessmentCycleId: id } });
            await tx.assessmentParticipant.deleteMany({ where: { assessmentCycleId: id } });
          }
        }

        // Save the snapshot for future comparison
        const currentCycle = await tx.assessmentCycle.findFirst({
          where: { id },
          select: {
            startDate: true,
            endDate: true,
            targetRoles: true,
            roleTemplateIds: true,
            sections: {
              select: {
                id: true,
                title: true,
                order: true,
                audience: true,
                targetRole: true,
                questions: {
                  select: {
                    id: true,
                    questionText: true,
                    questionType: true,
                    order: true,
                    options: {
                      select: { id: true, label: true, value: true, score: true, order: true },
                    },
                  },
                },
              },
            },
          },
        });

        const snapshot = {
          startDate: currentCycle?.startDate.toISOString(),
          endDate: currentCycle?.endDate.toISOString(),
          targetRoles: currentCycle?.targetRoles,
          roleTemplateIds: currentCycle?.roleTemplateIds,
          sections: currentCycle?.sections.map((s) => ({
            title: s.title,
            order: s.order,
            audience: s.audience,
            targetRole: s.targetRole,
            questions: s.questions.map((q) => ({
              questionText: q.questionText,
              questionType: q.questionType,
              order: q.order,
              options: q.options.map((o) => ({
                label: o.label,
                value: o.value,
                score: o.score,
                order: o.order,
              })),
            })),
          })),
        };

        await tx.assessmentCycle.update({
          where: { id },
          data: {
            status,
            publishedAt: new Date(),
            publishedById,
            lastPublishedSnapshot: snapshot as Prisma.InputJsonValue,
          },
          select: { id: true },
        });
        await createParticipationSnapshot(tx, id);
        return id;
      })
      .then((cycleId) => (cycleId ? this.findById(cycleId) : null));
  },

  async countSubmittedAttempts(cycleId: string): Promise<number> {
    return prisma.assessmentAttempt.count({
      where: {
        assessmentCycleId: cycleId,
        status: 'SUBMITTED',
      },
    });
  },

  async withdraw(id: string, withdrawnById: string): Promise<IAssessmentCycle | null> {
    const existing = await prisma.assessmentCycle.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) return null;

    await prisma.$transaction(async (tx) => {
      // Delete assessment responses linked to this cycle's attempts
      await tx.assessmentResponse.deleteMany({
        where: {
          question: {
            cycleSection: { cycleId: id },
          },
        },
      });

      // Delete assessment attempts
      await tx.assessmentAttempt.deleteMany({
        where: { assessmentCycleId: id },
      });

      // Delete assessment results and related data (cascading deletes handle related records)
      await tx.assessmentResult.deleteMany({
        where: { assessmentCycleId: id },
      });

      // Delete report exports
      await tx.reportExport.deleteMany({
        where: { assessmentCycleId: id },
      });

      // Delete feedback requests
      await tx.feedbackRequest.deleteMany({
        where: { assessmentCycleId: id },
      });

      // Delete supervisor commentaries
      await tx.supervisorCommentary.deleteMany({
        where: { assessmentCycleId: id },
      });

      // Delete assessment participants
      await tx.assessmentParticipant.deleteMany({
        where: { assessmentCycleId: id },
      });

      // Revoke public share if enabled and reset to draft
      await tx.assessmentCycle.update({
        where: { id },
        data: {
          status: 'DRAFT',
          publishedAt: null,
          publishedById: null,
          updatedById: withdrawnById,
          publicShareTokenHash: null,
          publicShareEnabled: false,
          publicSharedAt: null,
        },
        select: { id: true },
      });
    });

    return this.findById(id);
  },

  close(id: string, closedById: string) {
    return this.update(id, {
      status: 'CLOSED',
      closedAt: new Date(),
      closedById,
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
        status: { not: 'DRAFT' },
      },
      include: cycleStructureInclude,
    }) as Promise<IAssessmentCycle | null>;
  },

  findOverlapping(cycle: {
    id?: string;
    targetRoles: RoleName[];
    startDate: Date;
    endDate: Date;
    regionIds?: string[];
  }) {
    return prisma.assessmentCycle.findFirst({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        targetRoles: { hasSome: cycle.targetRoles },
        ...(cycle.id ? { id: { not: cycle.id } } : {}),
        startDate: { lte: cycle.endDate },
        endDate: { gte: cycle.startDate },
        ...cycleRegionOverlapWhere(cycle),
      },
    });
  },

  findActiveForUser(user: { id: string; roles: RoleName[] }) {
    return prisma.assessmentCycle.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        OR: [
          { participants: { some: { userId: user.id } } },
          { feedbackRequests: { some: { stakeholderId: user.id } } },
        ],
        startDate: { lte: new Date() },
        endDate: { gte: new Date() },
      },
      include: cycleStructureInclude,
      orderBy: { startDate: 'desc' },
    });
  },

  isUserParticipant(cycleId: string, userId: string) {
    return prisma.assessmentCycle
      .findFirst({
        where: {
          id: cycleId,
          deletedAt: null,
          OR: [
            { participants: { some: { userId } } },
            { feedbackRequests: { some: { stakeholderId: userId } } },
          ],
        },
        select: { id: true },
      })
      .then(Boolean);
  },

  async findUserAssessmentStatuses(cycleIds: string[], userId: string) {
    if (cycleIds.length === 0) return { participants: [], feedbackRequests: [] };
    const [participants, feedbackRequests] = await Promise.all([
      prisma.assessmentParticipant.findMany({
        where: { assessmentCycleId: { in: cycleIds }, userId },
        select: { assessmentCycleId: true, status: true },
      }),
      prisma.feedbackRequest.findMany({
        where: { assessmentCycleId: { in: cycleIds }, stakeholderId: userId },
        select: {
          assessmentCycleId: true,
          status: true,
          targetPmId: true,
          targetPm: { select: { firstName: true, lastName: true } },
        },
        orderBy: [{ assessmentCycleId: 'asc' }, { targetPm: { firstName: 'asc' } }],
      }),
    ]);
    return { participants, feedbackRequests };
  },

  findFeedbackRequestsForCycle(cycleId: string, stakeholderId: string) {
    return prisma.feedbackRequest.findMany({
      where: {
        assessmentCycleId: cycleId,
        stakeholderId,
      },
      include: {
        targetPm: {
          select: {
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
          },
        },
        attempt: {
          select: {
            id: true,
            status: true,
            audience: true,
            startedAt: true,
            submittedAt: true,
            totalScore: true,
            averageScore: true,
            maxScore: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  },

  async ensureParticipationSnapshot(cycleId: string): Promise<void> {
    await prisma.$transaction((tx) => createParticipationSnapshot(tx, cycleId));
  },

  refreshPendingUserInvite(userId: string, inviteToken: string, inviteTokenExpiresAt: Date) {
    return prisma.user.updateMany({
      where: { id: userId, status: 'pending', deletedAt: null },
      data: { inviteToken, inviteTokenExpiresAt },
    });
  },

  findTargetUsers(cycle: Pick<IAssessmentCycle, 'targetRoles'> & { regionIds?: string[] }) {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        status: { in: ['active', 'pending'] },
        roles: { some: { role: { name: { in: cycle.targetRoles } } } },
        ...regionScopeForUsers(cycle),
      },
      select: { id: true, firstName: true, email: true, status: true },
      orderBy: { firstName: 'asc' },
    });
  },

  findTargetUserDiagnostics(
    cycle: Pick<IAssessmentCycle, 'targetRoles'> & { regionIds?: string[] },
  ) {
    return prisma.user.groupBy({
      by: ['status'],
      where: {
        deletedAt: null,
        roles: { some: { role: { name: { in: cycle.targetRoles } } } },
        ...regionScopeForUsers(cycle),
      },
      _count: { _all: true },
    });
  },

  findUsersWithoutAttempt(
    cycle: Pick<IAssessmentCycle, 'id' | 'targetRoles'> & { regionIds?: string[] },
  ) {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        status: { in: ['active', 'pending'] },
        roles: { some: { role: { name: { in: cycle.targetRoles } } } },
        ...regionScopeForUsers(cycle),
        assessmentAttempts: {
          none: {
            assessmentCycleId: cycle.id,
            audience: 'SELF',
            targetPmId: null,
            status: 'SUBMITTED',
          },
        },
      },
      select: { id: true, firstName: true, email: true, status: true },
      orderBy: { firstName: 'asc' },
    });
  },

  async findPendingFeedbackAssignments(
    cycle: Pick<IAssessmentCycle, 'id' | 'targetRoles'> & { regionIds?: string[] },
  ) {
    const userRegionScope = regionScopeForUsers(cycle);
    const assignments = await prisma.pmAssignment.findMany({
      where: {
        pm: {
          deletedAt: null,
          status: { in: ['active', 'pending'] },
          ...userRegionScope,
        },
        assignee: {
          deletedAt: null,
          status: { in: ['active', 'pending'] },
          roles: { some: { role: { name: { in: cycle.targetRoles } } } },
          ...userRegionScope,
        },
      },
      include: {
        pm: { select: { id: true, firstName: true, lastName: true, status: true } },
        assignee: {
          select: {
            id: true,
            firstName: true,
            email: true,
            status: true,
            roles: { select: { role: { select: { name: true } } } },
          },
        },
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
      include: cycleRegionInclude,
      orderBy: { endDate: 'asc' },
    });
  },

  findOverdueDraftCycles(now = new Date()) {
    return prisma.assessmentCycle.findMany({
      where: {
        deletedAt: null,
        status: 'DRAFT',
        startDate: { lte: now },
      },
      orderBy: { startDate: 'asc' },
    });
  },

  hasActiveCycle(now = new Date()) {
    return prisma.assessmentCycle.findFirst({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        startDate: { lte: now },
        endDate: { gte: now },
      },
      select: { id: true },
    });
  },

  findActiveAdmins() {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        roles: { some: { role: { name: 'ADMIN' } } },
      },
      select: { id: true, email: true, firstName: true },
    });
  },

  hasDraftCycleReminderToday(cycleId: string, adminId: string, since: Date) {
    return prisma.notification.findFirst({
      where: {
        userId: adminId,
        type: 'draft_cycle_overdue',
        entityType: 'assessmentCycle',
        entityId: cycleId,
        createdAt: { gte: since },
      },
      select: { id: true },
    });
  },

  async findReviewTransitionRecipients(cycleId: string) {
    const [participants, feedbackRequests, commentaries] = await Promise.all([
      prisma.assessmentParticipant.findMany({
        where: { assessmentCycleId: cycleId },
        select: {
          role: true,
          status: true,
          submittedAt: true,
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      }),
      prisma.feedbackRequest.findMany({
        where: { assessmentCycleId: cycleId },
        select: {
          status: true,
          submittedAt: true,
          stakeholder: { select: { id: true, firstName: true, email: true } },
          targetPm: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      prisma.supervisorCommentary.findMany({
        where: { assessmentCycleId: cycleId },
        select: {
          pm: { select: { id: true, firstName: true, lastName: true } },
          supervisor: { select: { id: true, firstName: true, email: true } },
        },
      }),
    ]);

    return { participants, feedbackRequests, commentaries };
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
      include: {
        cycleSection: { include: { cycle: true } },
        options: { orderBy: { order: 'asc' } },
      },
    });
  },

  async addSection(cycleId: string, dto: CreateAssessmentCycleSectionsDto, actorId: string) {
    await prisma.assessmentCycle.update({
      where: { id: cycleId },
      data: {
        updatedById: actorId,
        sections: {
          create: customSectionCreateData(singleOrManySections(dto)),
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
    const questions = singleOrManyQuestions(dto);
    const defaultRequiresNarrative = section.targetRole
      ? section.targetRole === RoleNames.PM
      : section.audience === 'SELF';
    await prisma.$transaction(async (tx) => {
      for (const question of questions) {
        const normalizedQuestion = normalizeQuestionForPersistence(question);
        await tx.assessmentCycleQuestion.create({
          data: {
            cycleSectionId: sectionId,
            questionText: normalizedQuestion.questionText,
            description: normalizedQuestion.description,
            helpText: normalizedQuestion.helpText,
            narrativePrompt:
              (normalizedQuestion.requiresNarrative ?? defaultRequiresNarrative)
                ? (normalizedQuestion.narrativePrompt ?? DEFAULT_NARRATIVE_PROMPT)
                : normalizedQuestion.narrativePrompt,
            requiresNarrative: normalizedQuestion.requiresNarrative ?? defaultRequiresNarrative,
            questionType: normalizedQuestion.questionType,
            scoringMode: normalizedQuestion.scoringMode,
            trueOptionValue: normalizedQuestion.trueOptionValue,
            isRequired: normalizedQuestion.isRequired,
            order: normalizedQuestion.order,
            scaleSize: normalizedQuestion.scaleSize,
            minScore: null,
            maxScore: null,
            isCustom: true,
            options: {
              create: normalizedQuestion.options.map((option) => ({
                label: option.label,
                value: option.value,
                score: option.score,
                order: option.order,
              })),
            },
          },
        });
      }
      await tx.assessmentCycle.update({
        where: { id: section.cycleId },
        data: { updatedById: actorId },
      });
    });
    return this.findById(section.cycleId);
  },

  async updateQuestion(questionId: string, dto: UpdateAssessmentCycleQuestionDto, actorId: string) {
    const existing = await this.findQuestionById(questionId);
    if (!existing) return null;
    const normalizedQuestion = normalizeQuestionForPersistence({
      questionType: dto.questionType ?? existing.questionType,
      scoringMode: dto.scoringMode ?? existing.scoringMode,
      questionText: dto.questionText ?? existing.questionText,
      description: dto.description ?? existing.description,
      helpText: dto.helpText ?? existing.helpText,
      narrativePrompt: dto.narrativePrompt ?? existing.narrativePrompt,
      requiresNarrative: dto.requiresNarrative ?? existing.requiresNarrative,
      isRequired: dto.isRequired ?? existing.isRequired,
      trueOptionValue: dto.trueOptionValue ?? existing.trueOptionValue ?? undefined,
      order: dto.order ?? existing.order,
      scaleSize: dto.scaleSize ?? existing.scaleSize ?? undefined,
      options: dto.options ?? existing.options,
    });
    await prisma.$transaction(async (tx) => {
      await tx.assessmentCycleQuestion.update({
        where: { id: questionId },
        data: {
          questionText: normalizedQuestion.questionText,
          description: normalizedQuestion.description,
          helpText: normalizedQuestion.helpText,
          narrativePrompt: normalizedQuestion.narrativePrompt,
          requiresNarrative: normalizedQuestion.requiresNarrative,
          questionType: normalizedQuestion.questionType,
          scoringMode: normalizedQuestion.scoringMode,
          trueOptionValue: normalizedQuestion.trueOptionValue,
          isRequired: normalizedQuestion.isRequired,
          order: normalizedQuestion.order,
          scaleSize: normalizedQuestion.scaleSize,
          minScore: null,
          maxScore: null,
        },
      });
      if (dto.options) {
        await tx.assessmentCycleQuestionOption.deleteMany({
          where: { cycleQuestionId: questionId },
        });
        if (normalizedQuestion.options.length > 0) {
          await tx.assessmentCycleQuestionOption.createMany({
            data: normalizedQuestion.options.map((option) => ({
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

  async importRoleStructureFromCycle(
    cycleId: string,
    dto: ImportAssessmentCycleStructureDto,
    actorId: string,
  ) {
    void dto.mode;
    await prisma.$transaction(async (tx) => {
      const source = await tx.assessmentCycle.findFirst({
        where: { id: dto.sourceCycleId, deletedAt: null },
        select: {
          sections: {
            where: { targetRole: dto.targetRole },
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

      const copiedSections = cycleSectionsToCustomSections(source?.sections ?? []);

      await tx.assessmentCycleSection.deleteMany({
        where: { cycleId, targetRole: dto.targetRole },
      });

      if (copiedSections.length > 0) {
        await tx.assessmentCycle.update({
          where: { id: cycleId },
          data: {
            updatedById: actorId,
            sections: {
              create: customSectionCreateData(copiedSections),
            },
          },
        });
        return;
      }

      await tx.assessmentCycle.update({
        where: { id: cycleId },
        data: { updatedById: actorId },
      });
    });

    return this.findById(cycleId);
  },
};

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
