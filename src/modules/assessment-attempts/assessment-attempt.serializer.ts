import { IAssessmentAttempt } from './assessment-attempt.dto';
import { serializeUser } from '../users/user.serializer';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';

type AttemptSerializeOptions = {
  includeCycleStructure?: boolean;
  compact?: boolean;
  includeInternal?: boolean;
  includeResponses?: boolean;
};

function serializeQuestion(question: Record<string, unknown>) {
  return {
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

function responseIsComplete(
  response: Record<string, unknown> | undefined,
  audience?: 'SELF' | 'STAKEHOLDER',
) {
  if (!response) return false;
  if (audience === 'STAKEHOLDER') return true;
  return (
    response.aiValidationStatus === 'PASSED' ||
    response.aiValidationStatus === 'EXHAUSTED_REVIEW_REQUIRED'
  );
}

function serializeAssessmentCycle(
  cycle: unknown,
  options: AttemptSerializeOptions,
  audience?: 'SELF' | 'STAKEHOLDER',
  respondentRole?: string | null,
  responses?: Map<string, Record<string, unknown>>,
) {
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
      ? source.sections
          .filter((section) => {
            const sectionObject = section as Record<string, unknown>;
            const audienceMatches = !audience || (sectionObject.audience ?? 'SELF') === audience;
            const roleMatches =
              !sectionObject.targetRole ||
              !respondentRole ||
              sectionObject.targetRole === respondentRole;
            return audienceMatches && roleMatches;
          })
          .map((section) => {
            const sectionObject = section as Record<string, unknown>;
            return {
              id: sectionObject.id,
              title: sectionObject.title,
              description: sectionObject.description,
              order: sectionObject.order,
              audience: sectionObject.audience,
              targetRole: sectionObject.targetRole,
              questions: Array.isArray(sectionObject.questions)
                ? sectionObject.questions.map((question) => {
                    const serializedQuestion = serializeQuestion(
                      question as Record<string, unknown>,
                    );
                    const response = responses?.get(String(serializedQuestion.id));
                    return {
                      ...serializedQuestion,
                      isAnswered: Boolean(response),
                      isComplete: responseIsComplete(response, audience),
                      requiresFollowUp: responseHasPendingFollowUp(response),
                      aiValidationStatus: response?.aiValidationStatus ?? null,
                      response: response ? serializeResponse(response) : null,
                    };
                  })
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
    id: source.id,
    cycleQuestionId: source.cycleQuestionId,
    ratingValue: source.ratingValue,
    textValue: source.textValue,
    booleanValue: source.booleanValue,
    selectedOptionValue: source.selectedOptionValue,
    selectedOptionValues: source.selectedOptionValues,
    narrativeEvidence: source.narrativeEvidence,
    updatedAt: source.updatedAt,
  };
}

function serializeDetailedResponse(response: unknown) {
  if (!response || typeof response !== 'object') return response;
  const source = response as Record<string, unknown>;
  return {
    ...(serializeResponse(source) as Record<string, unknown>),
    aiValidationStatus: source.aiValidationStatus,
    aiValidationSummary: source.aiValidationSummary,
    aiFollowUps: source.aiFollowUps,
  };
}

function totalQuestionsForAttempt(attempt: IAssessmentAttempt): number {
  return orderedCycleQuestions(attempt).length;
}

function answeredQuestionsForAttempt(attempt: IAssessmentAttempt): number {
  return attempt.responses?.length ?? 0;
}

function pendingFollowUpCount(attempt: IAssessmentAttempt): number {
  return (attempt.responses ?? []).filter((response) =>
    responseHasPendingFollowUp(response as unknown as Record<string, unknown>),
  ).length;
}

function serializeProgress(attempt: IAssessmentAttempt) {
  const totalQuestions = totalQuestionsForAttempt(attempt);
  const answeredQuestions = answeredQuestionsForAttempt(attempt);
  const completionPercentage =
    totalQuestions > 0 ? Number(((answeredQuestions / totalQuestions) * 100).toFixed(2)) : 0;

  return {
    totalQuestions,
    answeredQuestions,
    remainingQuestions: Math.max(totalQuestions - answeredQuestions, 0),
    completionPercentage,
    pendingFollowUpCount: pendingFollowUpCount(attempt),
  };
}

function responseHasPendingFollowUp(response?: Record<string, unknown>) {
  if (!response || !Array.isArray(response.aiFollowUps)) return false;
  return response.aiFollowUps.some((followUp) => {
    const source = followUp as Record<string, unknown>;
    return source.status === 'PENDING';
  });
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

function firstIncompleteQuestion(attempt: IAssessmentAttempt) {
  const responses = responseMapByQuestion(attempt);
  for (const question of orderedCycleQuestions(attempt)) {
    const response = responses.get(String(question.id));
    if (!responseIsComplete(response, attempt.audience)) {
      return question;
    }
  }
  return null;
}

function orderedCycleQuestions(attempt: IAssessmentAttempt): Record<string, unknown>[] {
  const cycle = attempt.assessmentCycle as unknown as Record<string, unknown> | undefined;
  if (!cycle || !Array.isArray(cycle.sections)) return [];
  return cycle.sections
    .filter((section) => {
      const safeSection = section as Record<string, unknown>;
      return (
        (safeSection.audience ?? 'SELF') === attempt.audience &&
        (!safeSection.targetRole ||
          !attempt.respondentRole ||
          safeSection.targetRole === attempt.respondentRole)
      );
    })
    .flatMap((section): Record<string, unknown>[] => {
      const safeSection = section as Record<string, unknown>;
      return Array.isArray(safeSection.questions)
        ? safeSection.questions.map((question) => question as Record<string, unknown>)
        : [];
    });
}

function nextCycleQuestion(attempt: IAssessmentAttempt) {
  return firstIncompleteQuestion(attempt);
}

function serializeNavigationState(attempt: IAssessmentAttempt) {
  const followUp = pendingFollowUp(attempt);
  const incompleteQuestion = firstIncompleteQuestion(attempt);
  return {
    pendingFollowUpId: followUp ? String(followUp.id) : null,
    pendingFollowUpQuestionId: followUp ? String(followUp.parentCycleQuestionId) : null,
    firstIncompleteQuestionId: incompleteQuestion ? String(incompleteQuestion.id) : null,
    canNavigateFreely: attempt.status === 'IN_PROGRESS',
  };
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
        id: followUp.id,
        order: followUp.order,
        source: 'AI',
        questionText: followUp.questionText,
        questionType: followUp.questionType,
        isRequired: followUp.isRequired,
        parentCycleQuestionId: followUp.parentCycleQuestionId,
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
    targetPmId: attempt.targetPmId,
    audience: attempt.audience,
    respondentRole: attempt.respondentRole,
    status: attempt.status,
    submittedAt: attempt.submittedAt,
    updatedAt: attempt.updatedAt,
    navigation: serializeNavigationState(attempt),
    ...nextStep,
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
  if (options.includeInternal) {
    const progress = serializeProgress(attempt);
    return {
      id: attempt.id,
      assessmentCycleId: attempt.assessmentCycleId,
      userId: attempt.userId,
      targetPmId: attempt.targetPmId,
      audience: attempt.audience,
      respondentRole: attempt.respondentRole,
      participantId: attempt.participantId,
      feedbackRequestId: attempt.feedbackRequestId,
      status: attempt.status,
      totalScore: attempt.totalScore,
      averageScore: attempt.averageScore,
      maxScore: attempt.maxScore,
      aiValidationStatus: attempt.aiValidationStatus,
      aiValidationSummary: attempt.aiValidationSummary,
      aiFollowUpQuestions: attempt.aiFollowUpQuestions,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      createdAt: attempt.createdAt,
      updatedAt: attempt.updatedAt,
      navigation: serializeNavigationState(attempt),
      ...serializeNextStep(attempt),
      progress,
      user: attempt.user ? (serializeUser(attempt.user) as never) : attempt.user,
      targetPm: attempt.targetPm ? (serializeUser(attempt.targetPm) as never) : attempt.targetPm,
      assessmentCycle: serializeAssessmentCycle(
        attempt.assessmentCycle,
        options,
        attempt.audience,
        attempt.respondentRole,
        responseMapByQuestion(attempt),
      ) as never,
      responses: options.includeResponses
        ? attempt.responses?.map((response) => serializeDetailedResponse(response) as never)
        : undefined,
    };
  }
  return {
    id: attempt.id,
    assessmentCycleId: attempt.assessmentCycleId,
    targetPmId: attempt.targetPmId,
    audience: attempt.audience,
    respondentRole: attempt.respondentRole,
    status: attempt.status,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    updatedAt: attempt.updatedAt,
    navigation: serializeNavigationState(attempt),
    ...serializeNextStep(attempt),
    targetPm: attempt.targetPm ? (serializeUser(attempt.targetPm) as never) : attempt.targetPm,
    assessmentCycle: serializeAssessmentCycle(
      attempt.assessmentCycle,
      options,
      attempt.audience,
      attempt.respondentRole,
      responseMapByQuestion(attempt),
    ) as never,
  };
}

export function serializeAssessmentAttempts(
  attempts: IAssessmentAttempt[],
  options: AttemptSerializeOptions = { includeCycleStructure: false },
): unknown[] {
  return attempts.map((attempt) => serializeAssessmentAttempt(attempt, options));
}
