import { IAssessmentCycle } from './assessment-cycles.dto';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';
import { assessmentCycleConfig } from '../../config';

type AssessmentCycleSerializeOptions = {
  includeStructure?: boolean;
  includeOptionScores?: boolean;
};

function serializeTargetRoleSummaries(cycle: IAssessmentCycle) {
  return cycle.targetRoles.map((role) => {
    const sectionsForRole = (cycle.sections ?? []).filter((section) => section.targetRole === role);
    return {
      role,
      totalSections: sectionsForRole.length,
      totalQuestions: sectionsForRole.reduce(
        (total, section) => total + section.questions.length,
        0,
      ),
    };
  });
}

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
    period: cycle.period,
    year: cycle.year,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    frontendUrl: cycle.frontendUrl ?? null,
    roleTemplateIds: cycle.roleTemplateIds ?? {},
    regionIds: cycle.regions?.map(({ region }) => region.id) ?? [],
    regions:
      cycle.regions?.map(({ region }) => ({
        id: region.id,
        name: region.name,
        code: region.code,
        status: region.status,
      })) ?? [],
    targetRoles: cycle.targetRoles,
    targetRoleSummaries: serializeTargetRoleSummaries(cycle),
    status: cycle.status,
    myAssessmentStatus: cycle.myAssessmentStatus ?? null,
    publishedAt: cycle.publishedAt,
    closedAt: cycle.closedAt,
    reviewEndDate: cycle.reviewEndDate,
    createdById: cycle.createdById,
    updatedById: cycle.updatedById,
    publicShareEnabled: cycle.publicShareEnabled ?? false,
    publicSharedAt: cycle.publicSharedAt ?? null,
    createdAt: cycle.createdAt,
    updatedAt: cycle.updatedAt,
  };
  if (cycle.deletedAt) {
    const expiresAt = new Date(cycle.deletedAt);
    expiresAt.setUTCDate(expiresAt.getUTCDate() + assessmentCycleConfig.trashRetentionDays);
    const millisecondsRemaining = Math.max(0, expiresAt.getTime() - Date.now());
    summary.deletedAt = cycle.deletedAt;
    summary.expiresAt = expiresAt;
    summary.daysRemaining = Math.ceil(millisecondsRemaining / 86_400_000);
  }
  if (options.includeStructure === false || !cycle.sections) return summary;
  return {
    ...summary,
    sections: cycle.sections.map((section) => ({
      id: section.id,
      title: section.title,
      description: section.description,
      order: section.order,
      audience: section.audience,
      targetRole: section.targetRole,
      targetRoles: section.targetRole ? [section.targetRole] : [],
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
        scoringMode: question.scoringMode,
        trueOptionValue: question.trueOptionValue,
        isRequired: question.isRequired,
        order: question.order,
        scaleSize: question.scaleSize,
        options: question.options.map((option) => ({
          id: option.id,
          label: option.label,
          value: option.value,
          order: option.order,
          ...(options.includeOptionScores ? { score: option.score } : {}),
        })),
      })),
    })),
  };
}

export function serializeAssessmentCycles(
  cycles: IAssessmentCycle[],
  options: AssessmentCycleSerializeOptions = { includeStructure: false },
) {
  return cycles.map((cycle) => serializeAssessmentCycle(cycle, options));
}

export function serializePublicAssessmentCycle(cycle: IAssessmentCycle): Record<string, unknown> {
  const serialized = serializeAssessmentCycle(cycle);
  const {
    createdById: _createdById,
    updatedById: _updatedById,
    publicShareEnabled: _publicShareEnabled,
    publicSharedAt: _publicSharedAt,
    ...publicCycle
  } = serialized;
  void _createdById;
  void _updatedById;
  void _publicShareEnabled;
  void _publicSharedAt;
  return {
    ...publicCycle,
    classificationThresholds: cycle.classificationThresholds,
  };
}
