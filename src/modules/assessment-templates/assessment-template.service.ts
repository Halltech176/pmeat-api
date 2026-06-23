import { ConflictError, NotFoundError, UnprocessableError } from '../../common/errors/http.errors';
import {
  assessmentTemplateSectionSchema,
  CreateAssessmentTemplateDto,
  CreateAssessmentTemplateQuestionsDto,
  CreateAssessmentTemplateSectionDto,
  gradeBandsSchema,
  IAssessmentTemplate,
  IAssessmentTemplateQuestion,
  normalizeQuestionForPersistence,
  phiAllocationSchema,
  publishableClassificationThresholdsSchema,
  UpdateAssessmentTemplateQuestionDto,
  UpdateAssessmentTemplateSectionDto,
  UpdateAssessmentTemplateDto,
} from './assessment-template.dto';
import {
  AssessmentTemplateRepository,
  isUniqueConstraintError,
} from './assessment-template.repository';
import { RoleNames, RoleName } from '../../common/constants/app.constants';

const lockedTemplateMessage =
  'This template is already used by one or more assessment cycles. Create a clone to make structural changes.';

async function getExisting(id: string): Promise<IAssessmentTemplate> {
  const template = await AssessmentTemplateRepository.findById(id);
  if (!template) throw NotFoundError('Assessment template not found.');
  return template;
}

async function assertUniqueName(name: string, currentId?: string): Promise<void> {
  const existing = await AssessmentTemplateRepository.findByName(name);
  if (existing && existing.id !== currentId)
    throw ConflictError('Assessment template name already exists.');
}

function splitUpdate(dto: UpdateAssessmentTemplateDto) {
  const { sections, ...details } = dto;
  return { sections, details };
}

function defaultRequiresNarrative(targetRoles: RoleName[]): boolean {
  return targetRoles.includes(RoleNames.PM);
}

function normalizeQuestionNarrative<T extends { requiresNarrative?: boolean }>(
  question: T,
  targetRoles: RoleName[],
): T & { requiresNarrative: boolean } {
  return {
    ...question,
    requiresNarrative: question.requiresNarrative ?? defaultRequiresNarrative(targetRoles),
  };
}

function normalizeSectionNarratives<
  T extends { questions?: Array<{ requiresNarrative?: boolean }> },
>(section: T, targetRoles: RoleName[]) {
  return {
    ...section,
    questions: (section.questions ?? []).map((question) =>
      normalizeQuestionNarrative(question, targetRoles),
    ),
  };
}

function assertSequentialOrders(items: Array<{ order: number }>, message: string): void {
  const sorted = [...items].map((item) => item.order).sort((left, right) => left - right);
  for (const [index, order] of sorted.entries()) {
    if (order !== index + 1) {
      throw UnprocessableError(message);
    }
  }
}

export function isTemplateComplete(template: IAssessmentTemplate): boolean {
  return (
    template.sections.length > 0 &&
    template.sections.every((section) => section.questions.length > 0)
  );
}

function assertComplete(template: IAssessmentTemplate): void {
  if (template.targetRoles.length === 0) {
    throw UnprocessableError(
      'Assessment template must target at least one respondent role before activation.',
    );
  }
  if (!isTemplateComplete(template)) {
    throw UnprocessableError(
      'Assessment template must have at least one section and one question before activation.',
    );
  }
  assertSequentialOrders(
    template.sections,
    'Assessment template section order must be sequential with no gaps before activation.',
  );
  for (const section of template.sections) {
    assertSequentialOrders(
      section.questions,
      'Assessment template question order must be sequential with no gaps before activation.',
    );
  }
  const thresholds = publishableClassificationThresholdsSchema.safeParse(
    template.classificationThresholds,
  );
  if (!thresholds.success) {
    throw UnprocessableError(
      'Assessment template must define four valid classification thresholds before activation.',
      thresholds.error.flatten(),
    );
  }
  if (template.phiAllocation != null) {
    const phiAllocation = phiAllocationSchema.safeParse(template.phiAllocation);
    if (!phiAllocation.success) {
      throw UnprocessableError(
        'Assessment template has an invalid PHI allocation and cannot be activated.',
        phiAllocation.error.flatten(),
      );
    }
  }
  if (template.gradeBands != null) {
    const gradeBands = gradeBandsSchema.safeParse(template.gradeBands);
    if (!gradeBands.success) {
      throw UnprocessableError(
        'Assessment template has invalid grade bands and cannot be activated.',
        gradeBands.error.flatten(),
      );
    }
  }
  const structure = assessmentTemplateSectionSchema
    .array()
    .min(1)
    .safeParse(
      template.sections.map((section) => ({
        id: section.id,
        title: section.title,
        description: section.description,
        order: section.order,
        questions: section.questions.map((question) => ({
          id: question.id,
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
          minScore: question.minScore ?? undefined,
          maxScore: question.maxScore ?? undefined,
          minLabel: question.minLabel ?? undefined,
          maxLabel: question.maxLabel ?? undefined,
          options: question.options.map((option) => ({
            id: option.id,
            label: option.label,
            value: option.value,
            score: option.score,
            order: option.order,
          })),
        })),
      })),
    );
  if (!structure.success) {
    throw UnprocessableError(
      'Assessment template has invalid or incomplete sections/questions and cannot be activated.',
      structure.error.flatten(),
    );
  }
}

function assertUnlocked(cycleCount: number): void {
  if (cycleCount > 0) throw UnprocessableError(lockedTemplateMessage);
}

function assertDraft(template: IAssessmentTemplate): void {
  if (template.status !== 'DRAFT') {
    throw UnprocessableError(
      'Only draft assessment templates can change structure or classification thresholds. Move the template back to draft first.',
    );
  }
}

function sortedIds(items: { id: string }[]): string[] {
  return items.map((item) => item.id).sort();
}

function findQuestion(
  template: IAssessmentTemplate,
  questionId: string,
): IAssessmentTemplateQuestion | undefined {
  for (const section of template.sections) {
    const question = section.questions.find((item) => item.id === questionId);
    if (question) return question;
  }
  return undefined;
}

function assertLockedSectionUpdateAllowed(dto: UpdateAssessmentTemplateSectionDto): void {
  if (dto.order !== undefined) throw UnprocessableError(lockedTemplateMessage);
}

function assertLockedQuestionUpdateAllowed(dto: UpdateAssessmentTemplateQuestionDto): void {
  if (
    dto.questionText !== undefined ||
    dto.questionType !== undefined ||
    dto.scoringMode !== undefined ||
    dto.isRequired !== undefined ||
    dto.requiresNarrative !== undefined ||
    dto.order !== undefined ||
    dto.scaleSize !== undefined ||
    dto.trueOptionValue !== undefined ||
    dto.minScore !== undefined ||
    dto.maxScore !== undefined ||
    dto.options !== undefined
  ) {
    throw UnprocessableError(lockedTemplateMessage);
  }
}

function normalizeQuestionUpdate(
  existing: IAssessmentTemplateQuestion,
  dto: UpdateAssessmentTemplateQuestionDto,
): Omit<UpdateAssessmentTemplateQuestionDto, 'minScore' | 'maxScore'> & {
  scoringMode?: 'NONE' | 'MANUAL';
  trueOptionValue?: string | null;
  scaleSize?: number | null;
  minScore?: number | null;
  maxScore?: number | null;
  minLabel?: string | null;
  maxLabel?: string | null;
} {
  const nextType = dto.questionType ?? existing.questionType;
  const normalized = normalizeQuestionForPersistence({
    questionType: nextType,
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

  return {
    ...dto,
    scoringMode: normalized.scoringMode,
    trueOptionValue: normalized.trueOptionValue,
    scaleSize: normalized.scaleSize,
    minScore: null,
    maxScore: null,
    minLabel: null,
    maxLabel: null,
    options: normalized.options,
  };
}

function sameIds(left: { id: string }[], right: { id: string }[]): boolean {
  const leftIds = sortedIds(left);
  const rightIds = sortedIds(right);
  return leftIds.length === rightIds.length && leftIds.every((id, index) => id === rightIds[index]);
}

function assertNoLockedStructuralChanges(
  existing: IAssessmentTemplate,
  dto: UpdateAssessmentTemplateDto,
): void {
  if (!dto.sections) return;

  const incomingSections = dto.sections;
  if (incomingSections.some((section) => !section.id))
    throw UnprocessableError(lockedTemplateMessage);
  if (!sameIds(existing.sections, incomingSections as { id: string }[])) {
    throw UnprocessableError(lockedTemplateMessage);
  }

  const existingSectionsById = new Map(existing.sections.map((section) => [section.id, section]));
  for (const section of incomingSections) {
    const existingSection = section.id ? existingSectionsById.get(section.id) : undefined;
    if (!existingSection) throw UnprocessableError(lockedTemplateMessage);
    if (section.order !== existingSection.order) throw UnprocessableError(lockedTemplateMessage);

    if ((section.questions ?? []).some((question) => !question.id)) {
      throw UnprocessableError(lockedTemplateMessage);
    }
    if (!sameIds(existingSection.questions, (section.questions ?? []) as { id: string }[])) {
      throw UnprocessableError(lockedTemplateMessage);
    }

    const existingQuestionsById = new Map(
      existingSection.questions.map((question) => [question.id, question]),
    );
    for (const question of section.questions ?? []) {
      const existingQuestion = question.id ? existingQuestionsById.get(question.id) : undefined;
      if (!existingQuestion) throw UnprocessableError(lockedTemplateMessage);
      const nextQuestionType = question.questionType ?? existingQuestion.questionType;
      const nextScoringMode = question.scoringMode ?? existingQuestion.scoringMode;
      const nextTrueOptionValue = question.trueOptionValue ?? existingQuestion.trueOptionValue;
      const nextIsRequired = question.isRequired ?? existingQuestion.isRequired;
      const nextRequiresNarrative =
        question.requiresNarrative ?? existingQuestion.requiresNarrative;
      const nextOrder = question.order ?? existingQuestion.order;
      const nextScaleSize = question.scaleSize ?? existingQuestion.scaleSize;
      if (
        (question.questionText ?? existingQuestion.questionText) !==
          existingQuestion.questionText ||
        nextQuestionType !== existingQuestion.questionType ||
        nextScoringMode !== existingQuestion.scoringMode ||
        (nextTrueOptionValue ?? null) !== (existingQuestion.trueOptionValue ?? null) ||
        nextIsRequired !== existingQuestion.isRequired ||
        nextRequiresNarrative !== existingQuestion.requiresNarrative ||
        nextOrder !== existingQuestion.order ||
        (nextScaleSize ?? null) !== (existingQuestion.scaleSize ?? null) ||
        (question.minScore ?? null) !== (existingQuestion.minScore ?? null) ||
        (question.maxScore ?? null) !== (existingQuestion.maxScore ?? null) ||
        (question.minLabel ?? null) !== (existingQuestion.minLabel ?? null) ||
        (question.maxLabel ?? null) !== (existingQuestion.maxLabel ?? null)
      ) {
        throw UnprocessableError(lockedTemplateMessage);
      }

      if (!sameIds(existingQuestion.options, (question.options ?? []) as { id: string }[])) {
        throw UnprocessableError(lockedTemplateMessage);
      }
      const existingOptionsById = new Map(
        existingQuestion.options.map((option) => [option.id, option]),
      );
      for (const option of question.options ?? []) {
        const existingOption = option.id ? existingOptionsById.get(option.id) : undefined;
        if (
          !existingOption ||
          option.label !== existingOption.label ||
          option.value !== existingOption.value ||
          option.order !== existingOption.order
        ) {
          throw UnprocessableError(lockedTemplateMessage);
        }
      }
    }
  }
}

export const AssessmentTemplateService = {
  getAssessmentTemplates(query: Record<string, unknown>) {
    return AssessmentTemplateRepository.findAll(query);
  },

  getAssessmentTemplateById(id: string) {
    return getExisting(id);
  },

  async createAssessmentTemplate(dto: CreateAssessmentTemplateDto, actorId: string) {
    await assertUniqueName(dto.name);
    const normalized = {
      ...dto,
      sections: (dto.sections ?? []).map((section) =>
        normalizeSectionNarratives(section, dto.targetRoles ?? []),
      ),
    };
    try {
      return await AssessmentTemplateRepository.create({
        ...normalized,
        status: 'DRAFT',
        isActive: false,
        createdById: actorId,
      });
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw ConflictError('Assessment template name already exists.');
      throw error;
    }
  },

  async updateAssessmentTemplate(id: string, dto: UpdateAssessmentTemplateDto, actorId: string) {
    const existing = await getExisting(id);
    if (dto.name) await assertUniqueName(dto.name, id);
    if (dto.sections || dto.classificationThresholds) assertDraft(existing);

    const normalizedDto = dto.sections
      ? {
          ...dto,
          sections: dto.sections.map((section) =>
            normalizeSectionNarratives(
              section,
              (dto.targetRoles ?? existing.targetRoles) as RoleName[],
            ),
          ),
        }
      : dto;
    const { sections, details } = splitUpdate(normalizedDto);
    const cycleCount = sections ? await AssessmentTemplateRepository.countCycles(id) : 0;
    const isLocked = cycleCount > 0;

    if (isLocked) {
      assertNoLockedStructuralChanges(existing, normalizedDto);
      const updated = await AssessmentTemplateRepository.updateLockedMetadata(id, {
        ...normalizedDto,
        updatedById: actorId,
      });
      if (!updated) throw NotFoundError('Assessment template not found.');
      return updated;
    }

    try {
      const updatedDetails = await AssessmentTemplateRepository.update(id, {
        ...details,
        updatedById: actorId,
      });
      if (!updatedDetails) throw NotFoundError('Assessment template not found.');
      if (!sections) return updatedDetails;

      const updatedStructure = await AssessmentTemplateRepository.replaceStructure(id, {
        sections,
      });
      if (!updatedStructure) throw NotFoundError('Assessment template not found.');
      return updatedStructure;
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw ConflictError('Assessment template name already exists.');
      throw error;
    }
  },

  async activateAssessmentTemplate(id: string, actorId: string) {
    const existing = await getExisting(id);
    if (existing.status === 'ACTIVE')
      throw UnprocessableError('Assessment template is already active.');
    assertComplete(existing);
    const updated = await AssessmentTemplateRepository.update(id, {
      isActive: true,
      status: 'ACTIVE',
      updatedById: actorId,
    });
    if (!updated) throw NotFoundError('Assessment template not found.');
    return updated;
  },

  async moveAssessmentTemplateToDraft(id: string, actorId: string) {
    const existing = await getExisting(id);
    if (existing.status === 'DRAFT')
      throw UnprocessableError('Assessment template is already in draft.');

    const activeCycleCount = await AssessmentTemplateRepository.countActiveOrScheduledCycles(id);
    if (activeCycleCount > 0) {
      throw UnprocessableError(
        'Assessment template cannot be deactivated because it is used by an active or scheduled cycle.',
      );
    }

    const updated = await AssessmentTemplateRepository.update(id, {
      isActive: false,
      status: 'DRAFT',
      updatedById: actorId,
    });
    if (!updated) throw NotFoundError('Assessment template not found.');
    return updated;
  },

  async deleteAssessmentTemplate(id: string, actorId: string) {
    const existing = await getExisting(id);
    const cycleCount = await AssessmentTemplateRepository.countCycles(id);
    if (cycleCount > 0) {
      throw UnprocessableError(
        'Assessment template cannot be deleted because it is used by an assessment cycle.',
      );
    }

    const deleted = await AssessmentTemplateRepository.update(id, {
      deletedAt: new Date(),
      updatedById: actorId,
    });
    if (!deleted) throw NotFoundError('Assessment template not found.');
    return { ...deleted, sections: existing.sections };
  },

  async cloneAssessmentTemplate(id: string, actorId: string) {
    const existing = await getExisting(id);
    const baseName = `${existing.name} (Copy)`;
    let nextName = baseName;
    let suffix = 2;
    while (await AssessmentTemplateRepository.findByName(nextName)) {
      nextName = `${baseName} ${suffix}`;
      suffix += 1;
    }

    return AssessmentTemplateRepository.clone(existing, nextName, actorId);
  },

  async addSection(templateId: string, dto: CreateAssessmentTemplateSectionDto, actorId: string) {
    const existing = await getExisting(templateId);
    assertDraft(existing);
    assertUnlocked(await AssessmentTemplateRepository.countCycles(templateId));

    try {
      const updated = await AssessmentTemplateRepository.addSection(templateId, {
        ...normalizeSectionNarratives(dto, existing.targetRoles as RoleName[]),
        updatedById: actorId,
        isActive: false,
      });
      if (!updated) throw NotFoundError('Assessment template not found.');
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw ConflictError('Section order already exists in this template.');
      throw error;
    }
  },

  async updateSection(sectionId: string, dto: UpdateAssessmentTemplateSectionDto, actorId: string) {
    const existing = await AssessmentTemplateRepository.findBySectionId(sectionId);
    if (!existing) throw NotFoundError('Assessment template section not found.');
    assertDraft(existing);
    const cycleCount = await AssessmentTemplateRepository.countCycles(existing.id);
    if (cycleCount > 0) assertLockedSectionUpdateAllowed(dto);

    try {
      const updated = await AssessmentTemplateRepository.updateSection(sectionId, {
        ...dto,
        updatedById: actorId,
        isActive: false,
      });
      if (!updated) throw NotFoundError('Assessment template section not found.');
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw ConflictError('Section order already exists in this template.');
      throw error;
    }
  },

  async deleteSection(sectionId: string, actorId: string) {
    const existing = await AssessmentTemplateRepository.findBySectionId(sectionId);
    if (!existing) throw NotFoundError('Assessment template section not found.');
    assertDraft(existing);
    assertUnlocked(await AssessmentTemplateRepository.countCycles(existing.id));

    const updated = await AssessmentTemplateRepository.deleteSection(sectionId, actorId, false);
    if (!updated) throw NotFoundError('Assessment template section not found.');
    return updated;
  },

  async addQuestion(sectionId: string, dto: CreateAssessmentTemplateQuestionsDto, actorId: string) {
    const existing = await AssessmentTemplateRepository.findBySectionId(sectionId);
    if (!existing) throw NotFoundError('Assessment template section not found.');
    assertDraft(existing);
    assertUnlocked(await AssessmentTemplateRepository.countCycles(existing.id));
    const items = Array.isArray(dto) ? dto : [dto];
    const normalizedItems = items.map((question) =>
      normalizeQuestionNarrative(question, existing.targetRoles as RoleName[]),
    );
    const orders = new Set<number>();
    for (const question of normalizedItems) {
      if (orders.has(question.order))
        throw ConflictError('Question order must be unique within the request.');
      orders.add(question.order);
    }

    try {
      const updated = await AssessmentTemplateRepository.addQuestion(sectionId, {
        questions: normalizedItems,
        updatedById: actorId,
        isActive: false,
      });
      if (!updated) throw NotFoundError('Assessment template section not found.');
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw ConflictError('Question order already exists in this section.');
      throw error;
    }
  },

  async updateQuestion(
    questionId: string,
    dto: UpdateAssessmentTemplateQuestionDto,
    actorId: string,
  ) {
    const existing = await AssessmentTemplateRepository.findByQuestionId(questionId);
    if (!existing) throw NotFoundError('Assessment template question not found.');
    assertDraft(existing);
    const question = findQuestion(existing, questionId);
    if (!question) throw NotFoundError('Assessment template question not found.');

    const cycleCount = await AssessmentTemplateRepository.countCycles(existing.id);
    if (cycleCount > 0) assertLockedQuestionUpdateAllowed(dto);
    const normalized = cycleCount > 0 ? dto : normalizeQuestionUpdate(question, dto);

    try {
      const updated = await AssessmentTemplateRepository.updateQuestion(questionId, {
        ...normalized,
        updatedById: actorId,
        isActive: false,
      });
      if (!updated) throw NotFoundError('Assessment template question not found.');
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw ConflictError('Question order already exists in this section.');
      throw error;
    }
  },

  async deleteQuestion(questionId: string, actorId: string) {
    const existing = await AssessmentTemplateRepository.findByQuestionId(questionId);
    if (!existing) throw NotFoundError('Assessment template question not found.');
    assertDraft(existing);
    assertUnlocked(await AssessmentTemplateRepository.countCycles(existing.id));

    const updated = await AssessmentTemplateRepository.deleteQuestion(questionId, actorId, false);
    if (!updated) throw NotFoundError('Assessment template question not found.');
    return updated;
  },
};
