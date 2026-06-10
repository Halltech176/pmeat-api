import { IAssessmentCycle } from './assessment-cycles.dto';

export type SerializedAssessmentCycle = Omit<
  IAssessmentCycle,
  | 'regionId'
  | 'deletedAt'
  | 'cancelledAt'
  | 'cancelledById'
  | 'completedAt'
  | 'completedById'
  | 'publishedById'
>;

export function serializeAssessmentCycle(cycle: IAssessmentCycle): SerializedAssessmentCycle;
export function serializeAssessmentCycle(cycle: null): null;
export function serializeAssessmentCycle(cycle: IAssessmentCycle | null): SerializedAssessmentCycle | null;
export function serializeAssessmentCycle(
  cycle: IAssessmentCycle | null,
): SerializedAssessmentCycle | null {
  if (!cycle) return null;
  const rest: Partial<IAssessmentCycle> = { ...cycle };
  if (cycle.sections) {
    (rest as Record<string, unknown>).sections = cycle.sections.map((section) => ({
      id: section.id,
      cycleId: section.cycleId,
      title: section.title,
      description: section.description,
      order: section.order,
      createdAt: section.createdAt,
      updatedAt: section.updatedAt,
      questions: section.questions.map((question) => ({
        id: question.id,
        cycleSectionId: question.cycleSectionId,
        questionText: question.questionText,
        description: question.description,
        helpText: question.helpText,
        narrativePrompt: question.narrativePrompt,
        requiresNarrative: question.requiresNarrative,
        questionType: question.questionType,
        isRequired: question.isRequired,
        order: question.order,
        minScore: question.minScore,
        maxScore: question.maxScore,
        isCustom: question.isCustom,
        createdAt: question.createdAt,
        updatedAt: question.updatedAt,
        options: question.options.map((option) => ({
          id: option.id,
          cycleQuestionId: option.cycleQuestionId,
          label: option.label,
          value: option.value,
          order: option.order,
          createdAt: option.createdAt,
          updatedAt: option.updatedAt,
        })),
      })),
    }));
  }
  delete rest.regionId;
  delete rest.deletedAt;
  delete rest.cancelledAt;
  delete rest.cancelledById;
  delete rest.completedAt;
  delete rest.completedById;
  delete rest.publishedById;
  return rest as SerializedAssessmentCycle;
}

export function serializeAssessmentCycles(cycles: IAssessmentCycle[]): SerializedAssessmentCycle[] {
  return cycles.map((cycle) => serializeAssessmentCycle(cycle));
}
