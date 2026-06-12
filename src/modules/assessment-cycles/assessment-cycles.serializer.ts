import { IAssessmentCycle } from './assessment-cycles.dto';
import { DEFAULT_NARRATIVE_PROMPT } from '../assessment-templates/assessment-template.dto';

type AssessmentCycleSerializeOptions = {
  includeStructure?: boolean;
};

export function serializeAssessmentCycle(cycle: IAssessmentCycle): Record<string, unknown>;
export function serializeAssessmentCycle(cycle: null): null;
export function serializeAssessmentCycle(
  cycle: IAssessmentCycle | null,
  options?: AssessmentCycleSerializeOptions,
): Record<string, unknown> | null;
export function serializeAssessmentCycle(
  cycle: IAssessmentCycle | null,
  options: AssessmentCycleSerializeOptions = { includeStructure: true },
): Record<string, unknown> | null {
  if (!cycle) return null;
  const summary: Record<string, unknown> = {
    id: cycle.id,
    name: cycle.name,
    description: cycle.description,
    frequency: cycle.frequency,
    creationMode: cycle.creationMode,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    assessmentTemplateId: cycle.assessmentTemplateId,
    stakeholderFeedbackTemplateId: cycle.stakeholderFeedbackTemplateId,
    targetRoles: cycle.targetRoles,
    status: cycle.status,
    publishedAt: cycle.publishedAt,
    reviewEndDate: cycle.reviewEndDate,
    cancellationReason: cycle.cancellationReason,
    createdById: cycle.createdById,
    updatedById: cycle.updatedById,
    publicShareEnabled: cycle.publicShareEnabled ?? false,
    publicSharedAt: cycle.publicSharedAt ?? null,
    createdAt: cycle.createdAt,
    updatedAt: cycle.updatedAt,
  };
  if (!options.includeStructure || !cycle.sections) return summary;
  return {
    ...summary,
    sections: cycle.sections.map((section) => ({
      id: section.id,
      title: section.title,
      description: section.description,
      order: section.order,
      audience: section.audience,
      createdAt: section.createdAt,
      updatedAt: section.updatedAt,
      questions: section.questions.map((question) => ({
        id: question.id,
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
        options: question.options.map((option) => ({
          id: option.id,
          label: option.label,
          value: option.value,
          order: option.order,
        })),
      })),
    })),
  };
}

export function serializeAssessmentCycles(cycles: IAssessmentCycle[]) {
  return cycles.map((cycle) => serializeAssessmentCycle(cycle, { includeStructure: false }));
}

export function serializePublicAssessmentCycle(cycle: IAssessmentCycle): Record<string, unknown> {
  const serialized = serializeAssessmentCycle(cycle);
  const {
    assessmentTemplateId: _assessmentTemplateId,
    stakeholderFeedbackTemplateId: _stakeholderFeedbackTemplateId,
    createdById: _createdById,
    updatedById: _updatedById,
    publicShareEnabled: _publicShareEnabled,
    publicSharedAt: _publicSharedAt,
    ...publicCycle
  } = serialized;
  void _assessmentTemplateId;
  void _stakeholderFeedbackTemplateId;
  void _createdById;
  void _updatedById;
  void _publicShareEnabled;
  void _publicSharedAt;
  return {
    ...publicCycle,
    classificationThresholds: cycle.classificationThresholds,
  };
}
