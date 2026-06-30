import { IAssessmentTemplate } from './assessment-template.dto';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';

type AssessmentTemplateSerializeOptions = {
  includeStructure?: boolean;
  includeSectionsWithoutQuestions?: boolean;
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
  if (options.includeSectionsWithoutQuestions) {
    return {
      ...summary,
      sections: template.sections.map((section) => ({
        id: section.id,
        templateId: section.templateId,
        title: section.title,
        description: section.description,
        order: section.order,
        createdAt: section.createdAt,
        updatedAt: section.updatedAt,
      })),
    };
  }
  return {
    ...summary,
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
        scoringMode: question.scoringMode,
        trueOptionValue: question.trueOptionValue,
        isRequired: question.isRequired,
        order: question.order,
        scaleSize: question.scaleSize,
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
    serializeAssessmentTemplate(template, {
      includeStructure: true,
      includeSectionsWithoutQuestions: true,
    }),
  );
}
