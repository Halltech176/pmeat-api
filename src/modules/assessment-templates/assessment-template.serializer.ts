import { IAssessmentTemplate } from './assessment-template.dto';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';

type AssessmentTemplateSerializeOptions = {
  includeStructure?: boolean;
};

export function serializeAssessmentTemplate(
  template: IAssessmentTemplate,
  options: AssessmentTemplateSerializeOptions = { includeStructure: true },
) {
  const summary = {
    id: template.id,
    name: template.name,
    description: template.description,
    targetRoles: template.targetRoles,
    status: template.status,
    isActive: template.isActive,
    createdById: template.createdById,
    updatedById: template.updatedById,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
  if (!options.includeStructure) return summary;
  return {
    ...summary,
    classificationThresholds: template.classificationThresholds,
    sections: template.sections.map((section) => ({
      id: section.id,
      templateId: section.templateId,
      title: section.title,
      description: section.description,
      order: section.order,
      createdAt: section.createdAt,
      updatedAt: section.updatedAt,
      questions: section.questions.map((question) => ({
        id: question.id,
        sectionId: question.sectionId,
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
        minLabel: question.minLabel,
        maxLabel: question.maxLabel,
        options: question.options.map((option) => ({
          id: option.id,
          questionId: option.questionId,
          label: option.label,
          value: option.value,
          score: option.score,
          order: option.order,
          createdAt: option.createdAt,
          updatedAt: option.updatedAt,
        })),
        createdAt: question.createdAt,
        updatedAt: question.updatedAt,
      })),
    })),
  };
}

export function serializeAssessmentTemplates(templates: IAssessmentTemplate[]) {
  return templates.map((template) =>
    serializeAssessmentTemplate(template, { includeStructure: false }),
  );
}
