import { IAssessmentAttempt } from './assessment-attempt.dto';
import { serializeUser } from '../users/user.serializer';

type AttemptSerializeOptions = {
  includeCycleStructure?: boolean;
  compact?: boolean;
};

function serializeQuestion(question: Record<string, unknown>) {
  return {
    id: question.id,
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
    options: Array.isArray(question.options)
      ? question.options.map((option) => {
          const safeOption = option as Record<string, unknown>;
          return {
            id: safeOption.id,
            label: safeOption.label,
            value: safeOption.value,
            order: safeOption.order,
          };
        })
      : question.options,
  };
}

function serializeAssessmentCycle(cycle: unknown, options: AttemptSerializeOptions) {
  if (!cycle || typeof cycle !== 'object') return cycle;
  const source = cycle as Record<string, unknown>;
  const summary = {
    id: source.id,
    name: source.name,
    status: source.status,
    startDate: source.startDate,
    endDate: source.endDate,
    targetRoles: source.targetRoles,
  };
  if (!options.includeCycleStructure) return summary;
  return {
    ...summary,
    sections: Array.isArray(source.sections)
      ? source.sections.map((section) => {
          const sectionObject = section as Record<string, unknown>;
          return {
            id: sectionObject.id,
            title: sectionObject.title,
            description: sectionObject.description,
            order: sectionObject.order,
            questions: Array.isArray(sectionObject.questions)
              ? sectionObject.questions.map((question) =>
                  serializeQuestion(question as Record<string, unknown>),
                )
              : sectionObject.questions,
          };
        })
      : source.sections,
  };
}

function serializeResponse(response: unknown) {
  if (!response || typeof response !== 'object') return response;
  const source = response as Record<string, unknown>;
  return {
    ...source,
    question: source.question
      ? serializeQuestion(source.question as Record<string, unknown>)
      : source.question,
  };
}

function serializeCompactResponse(response: unknown) {
  if (!response || typeof response !== 'object') return response;
  const source = response as Record<string, unknown>;
  return {
    id: source.id,
    cycleQuestionId: source.cycleQuestionId,
    ratingValue: source.ratingValue,
    textValue: source.textValue,
    booleanValue: source.booleanValue,
    selectedOptionValue: source.selectedOptionValue,
    selectedOptionValues: source.selectedOptionValues,
    narrativeEvidence: source.narrativeEvidence,
    aiValidationStatus: source.aiValidationStatus,
    aiValidationSummary: source.aiValidationSummary,
    aiFollowUps: source.aiFollowUps,
    updatedAt: source.updatedAt,
  };
}

function responseMapByQuestion(attempt: IAssessmentAttempt) {
  return new Map(
    (attempt.responses ?? []).map((response) => [
      response.cycleQuestionId,
      response as unknown as Record<string, unknown>,
    ]),
  );
}

function pendingFollowUp(attempt: IAssessmentAttempt) {
  for (const response of attempt.responses ?? []) {
    const followUps = (response as unknown as Record<string, unknown>).aiFollowUps;
    if (!Array.isArray(followUps)) continue;
    const pending = followUps.find((followUp) => {
      const source = followUp as Record<string, unknown>;
      return source.status === 'PENDING';
    });
    if (pending) return pending as Record<string, unknown>;
  }
  return null;
}

function orderedCycleQuestions(attempt: IAssessmentAttempt): Record<string, unknown>[] {
  const cycle = attempt.assessmentCycle as unknown as Record<string, unknown> | undefined;
  if (!cycle || !Array.isArray(cycle.sections)) return [];
  return cycle.sections.flatMap((section): Record<string, unknown>[] => {
    const safeSection = section as Record<string, unknown>;
    return Array.isArray(safeSection.questions)
      ? safeSection.questions.map((question) => question as Record<string, unknown>)
      : [];
  });
}

function nextCycleQuestion(attempt: IAssessmentAttempt) {
  const responses = responseMapByQuestion(attempt);
  for (const question of orderedCycleQuestions(attempt)) {
    const response = responses.get(String(question.id));
    if (!response) return question;
    if (response.aiValidationStatus !== 'PASSED') return question;
  }
  return null;
}

function serializeNextStep(attempt: IAssessmentAttempt) {
  if (attempt.status === 'SUBMITTED') {
    return { nextAction: 'NONE', nextQuestion: null, canSubmit: false };
  }

  const followUp = pendingFollowUp(attempt);
  if (followUp) {
    const followUpId = String(followUp.id);
    return {
      nextAction: 'ANSWER_AI_FOLLOW_UP',
      nextQuestion: {
        ...followUp,
        answerEndpoint: `/assessment-attempts/${attempt.id}/follow-up-responses/${followUpId}`,
      },
      canSubmit: false,
    };
  }

  const question = nextCycleQuestion(attempt);
  if (question) {
    return {
      nextAction: 'ANSWER_ASSESSMENT_QUESTION',
      nextQuestion: {
        source: 'CYCLE',
        ...serializeQuestion(question),
        answerEndpoint: `/assessment-attempts/${attempt.id}/responses`,
      },
      canSubmit: false,
    };
  }

  return { nextAction: 'SUBMIT', nextQuestion: null, canSubmit: true };
}

function serializeCompactAssessmentAttempt(attempt: IAssessmentAttempt) {
  const nextStep = serializeNextStep(attempt);
  return {
    id: attempt.id,
    assessmentCycleId: attempt.assessmentCycleId,
    userId: attempt.userId,
    targetPmId: attempt.targetPmId,
    status: attempt.status,
    reviewStatus: attempt.reviewStatus,
    totalScore: attempt.totalScore,
    averageScore: attempt.averageScore,
    maxScore: attempt.maxScore,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    updatedAt: attempt.updatedAt,
    ...nextStep,
    responses: attempt.responses?.map(serializeCompactResponse),
  };
}

export function serializeAssessmentAttempt(attempt: IAssessmentAttempt): IAssessmentAttempt;
export function serializeAssessmentAttempt(
  attempt: IAssessmentAttempt,
  options: AttemptSerializeOptions,
): unknown;
export function serializeAssessmentAttempt(attempt: null): null;
export function serializeAssessmentAttempt(
  attempt: IAssessmentAttempt | null,
  options: AttemptSerializeOptions = { includeCycleStructure: true },
): IAssessmentAttempt | unknown | null {
  if (!attempt) return null;
  if (options.compact) return serializeCompactAssessmentAttempt(attempt);
  return {
    ...attempt,
    ...serializeNextStep(attempt),
    user: attempt.user ? (serializeUser(attempt.user) as never) : attempt.user,
    targetPm: attempt.targetPm ? (serializeUser(attempt.targetPm) as never) : attempt.targetPm,
    reviewedBy: attempt.reviewedBy
      ? (serializeUser(attempt.reviewedBy) as never)
      : attempt.reviewedBy,
    assessmentCycle: serializeAssessmentCycle(attempt.assessmentCycle, options) as never,
    responses: attempt.responses?.map((response) => serializeResponse(response) as never),
  };
}

export function serializeAssessmentAttempts(
  attempts: IAssessmentAttempt[],
  options: AttemptSerializeOptions = { includeCycleStructure: false },
): unknown[] {
  return attempts.map((attempt) => serializeAssessmentAttempt(attempt, options));
}
