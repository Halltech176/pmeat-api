import { ConflictError, NotFoundError, UnprocessableError } from '../../common/errors/http.errors';
import {
  CreateAssessmentTemplateDto,
  CreateAssessmentTemplateQuestionsDto,
  CreateAssessmentTemplateSectionDto,
  IAssessmentTemplate,
  IAssessmentTemplateQuestion,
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
  T extends { questions: Array<{ requiresNarrative?: boolean }> },
>(section: T, targetRoles: RoleName[]) {
  return {
    ...section,
    questions: section.questions.map((question) =>
      normalizeQuestionNarrative(question, targetRoles),
    ),
  };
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
  const thresholds = publishableClassificationThresholdsSchema.safeParse(
    template.classificationThresholds,
  );
  if (!thresholds.success) {
    throw UnprocessableError(
      'Assessment template must define four valid classification thresholds before activation.',
      thresholds.error.flatten(),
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
    dto.isRequired !== undefined ||
    dto.requiresNarrative !== undefined ||
    dto.order !== undefined ||
    dto.minScore !== undefined ||
    dto.maxScore !== undefined ||
    dto.trueScore !== undefined ||
    dto.falseScore !== undefined ||
    dto.options !== undefined
  ) {
    throw UnprocessableError(lockedTemplateMessage);
  }
}

function normalizeQuestionUpdate(
  existing: IAssessmentTemplateQuestion,
  dto: UpdateAssessmentTemplateQuestionDto,
): Omit<
  UpdateAssessmentTemplateQuestionDto,
  'minScore' | 'maxScore' | 'trueScore' | 'falseScore'
> & {
  minScore?: number | null;
  maxScore?: number | null;
  minLabel?: string | null;
  maxLabel?: string | null;
  trueScore?: number | null;
  falseScore?: number | null;
} {
  const nextType = dto.questionType ?? existing.questionType;
  const nextMinScore = dto.minScore ?? existing.minScore;
  const nextMaxScore = dto.maxScore ?? existing.maxScore;
  const nextMinLabel = dto.minLabel ?? existing.minLabel;
  const nextMaxLabel = dto.maxLabel ?? existing.maxLabel;
  const nextTrueScore = dto.trueScore ?? existing.trueScore;
  const nextFalseScore = dto.falseScore ?? existing.falseScore;

  if (nextType === 'RATING' || nextType === 'LINEAR_SCALE') {
    if (
      nextMinScore === null ||
      nextMinScore === undefined ||
      nextMaxScore === null ||
      nextMaxScore === undefined
    ) {
      throw UnprocessableError('Scale questions must define minScore and maxScore.');
    }
    if (nextMinScore >= nextMaxScore)
      throw UnprocessableError('minScore must be less than maxScore.');
    if (
      nextType === 'LINEAR_SCALE' &&
      (nextMinLabel === null ||
        nextMinLabel === undefined ||
        nextMaxLabel === null ||
        nextMaxLabel === undefined)
    ) {
      throw UnprocessableError('LINEAR_SCALE questions must define minLabel and maxLabel.');
    }
    return {
      ...dto,
      minScore: nextMinScore,
      maxScore: nextMaxScore,
      minLabel: nextType === 'LINEAR_SCALE' ? nextMinLabel : null,
      maxLabel: nextType === 'LINEAR_SCALE' ? nextMaxLabel : null,
      trueScore: null,
      falseScore: null,
      options: [],
    };
  }

  if (
    dto.minScore !== undefined ||
    dto.maxScore !== undefined ||
    dto.minLabel !== undefined ||
    dto.maxLabel !== undefined
  ) {
    throw UnprocessableError(
      'minScore, maxScore, minLabel, and maxLabel are only allowed for rating or linear-scale questions.',
    );
  }
  if (nextType === 'SINGLE_CHOICE' || nextType === 'MULTIPLE_CHOICE' || nextType === 'DROPDOWN') {
    const nextOptions = dto.options ?? existing.options;
    if (nextOptions.length < 2) {
      throw UnprocessableError('Option questions must define at least two weighted options.');
    }
    return {
      ...dto,
      minScore: null,
      maxScore: null,
      minLabel: null,
      maxLabel: null,
      trueScore: null,
      falseScore: null,
      options: nextOptions,
    };
  }
  if (dto.options && dto.options.length > 0) {
    throw UnprocessableError(
      'Options are only allowed for single-choice or multiple-choice questions.',
    );
  }
  if (nextType === 'BOOLEAN') {
    const hasTrueScore = nextTrueScore !== null && nextTrueScore !== undefined;
    const hasFalseScore = nextFalseScore !== null && nextFalseScore !== undefined;
    if (hasTrueScore !== hasFalseScore) {
      throw UnprocessableError(
        'BOOLEAN questions must define both trueScore and falseScore together.',
      );
    }
    return {
      ...dto,
      minScore: null,
      maxScore: null,
      minLabel: null,
      maxLabel: null,
      trueScore: hasTrueScore ? nextTrueScore : null,
      falseScore: hasFalseScore ? nextFalseScore : null,
      options: [],
    };
  }
  if (dto.questionType)
    return {
      ...dto,
      minScore: null,
      maxScore: null,
      minLabel: null,
      maxLabel: null,
      trueScore: null,
      falseScore: null,
      options: [],
    };
  return { ...dto };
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

    if (section.questions.some((question) => !question.id)) {
      throw UnprocessableError(lockedTemplateMessage);
    }
    if (!sameIds(existingSection.questions, section.questions as { id: string }[])) {
      throw UnprocessableError(lockedTemplateMessage);
    }

    const existingQuestionsById = new Map(
      existingSection.questions.map((question) => [question.id, question]),
    );
    for (const question of section.questions) {
      const existingQuestion = question.id ? existingQuestionsById.get(question.id) : undefined;
      if (!existingQuestion) throw UnprocessableError(lockedTemplateMessage);
      if (
        question.questionText !== existingQuestion.questionText ||
        question.questionType !== existingQuestion.questionType ||
        question.isRequired !== existingQuestion.isRequired ||
        question.requiresNarrative !== existingQuestion.requiresNarrative ||
        question.order !== existingQuestion.order ||
        (question.minScore ?? null) !== (existingQuestion.minScore ?? null) ||
        (question.maxScore ?? null) !== (existingQuestion.maxScore ?? null) ||
        (question.minLabel ?? null) !== (existingQuestion.minLabel ?? null) ||
        (question.maxLabel ?? null) !== (existingQuestion.maxLabel ?? null) ||
        (question.trueScore ?? null) !== (existingQuestion.trueScore ?? null) ||
        (question.falseScore ?? null) !== (existingQuestion.falseScore ?? null)
      ) {
        throw UnprocessableError(lockedTemplateMessage);
      }

      if (!sameIds(existingQuestion.options, question.options as { id: string }[])) {
        throw UnprocessableError(lockedTemplateMessage);
      }
      const existingOptionsById = new Map(
        existingQuestion.options.map((option) => [option.id, option]),
      );
      for (const option of question.options) {
        const existingOption = option.id ? existingOptionsById.get(option.id) : undefined;
        if (
          !existingOption ||
          option.label !== existingOption.label ||
          option.value !== existingOption.value ||
          option.score !== existingOption.score ||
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
      sections: dto.sections.map((section) => normalizeSectionNarratives(section, dto.targetRoles)),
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
