import { IAssessmentAttempt } from './assessment-attempt.dto';
import { serializeUser } from '../users/user.serializer';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';

type AttemptSerializeOptions = {
  includeCycleStructure?: boolean;
  compact?: boolean;
  includeInternal?: boolean;
  includeResponses?: boolean;
};

type AttemptBreakdownExtras = {
  stakeholderAssessments?: unknown[];
  stakeholderSummary?: unknown;
  previousAttempt?: IAssessmentAttempt | null;
  commentaryId?: string | null;
};

type SerializedBreakdownSection = {
  id: unknown;
  title: unknown;
  description: unknown;
  order: unknown;
  audience: unknown;
  targetRole: unknown;
  summary: {
    questionCount: number;
    answeredQuestions: number;
    totalScore: number;
    maxScore: number;
    averageScore: number | null;
  };
  questions: unknown[];
};

type SectionTrend = {
  previousSectionId: string | null;
  previousTitle: string | null;
  previousTotalScore: number | null;
  previousMaxScore: number | null;
  previousAverageScore: number | null;
  previousNormalizedScore: number | null;
  currentTotalScore: number;
  currentMaxScore: number;
  currentAverageScore: number | null;
  currentNormalizedScore: number | null;
  scoreChange: number | null;
  percentageChange: number | null;
  direction: 'INCREASED' | 'DECREASED' | 'UNCHANGED' | 'NEW';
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

function booleanOptionValue(
  question: Record<string, unknown>,
  booleanValue: boolean | null | undefined,
): string | null {
  if (booleanValue === null || booleanValue === undefined) return null;
  const options = Array.isArray(question.options)
    ? (question.options as Array<Record<string, unknown>>)
    : [];
  const trueOptionValue =
    typeof question.trueOptionValue === 'string' ? question.trueOptionValue : null;
  if (!trueOptionValue) return null;
  if (booleanValue) return trueOptionValue;
  const falseOption = options.find((option) => option.value !== trueOptionValue);
  return typeof falseOption?.value === 'string' ? falseOption.value : null;
}

function responseScore(question: Record<string, unknown>, response?: Record<string, unknown>) {
  if (!response) return null;
  if (question.scoringMode === 'NONE') return null;
  const options = Array.isArray(question.options)
    ? (question.options as Array<Record<string, unknown>>)
    : [];
  if (question.questionType === 'RATING') {
    return (
      options.find((option) => option.order === response.ratingValue)?.score ?? response.ratingValue
    );
  }
  if (question.questionType === 'SINGLE_CHOICE' || question.questionType === 'DROPDOWN') {
    return options.find((option) => option.value === response.selectedOptionValue)?.score ?? null;
  }
  if (question.questionType === 'MULTIPLE_CHOICE') {
    const selected = Array.isArray(response.selectedOptionValues)
      ? new Set(response.selectedOptionValues as string[])
      : new Set<string>();
    const scores = options
      .filter((option) => selected.has(String(option.value)))
      .map((option) => Number(option.score ?? 0));
    return scores.length
      ? Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(2))
      : null;
  }
  if (question.questionType === 'BOOLEAN') {
    const selectedValue = booleanOptionValue(
      question,
      response.booleanValue as boolean | undefined,
    );
    return selectedValue
      ? (options.find((option) => option.value === selectedValue)?.score ?? null)
      : null;
  }
  return null;
}

function maxQuestionScore(question: Record<string, unknown>) {
  if (question.scoringMode === 'NONE') return 0;
  const options = Array.isArray(question.options)
    ? (question.options as Array<Record<string, unknown>>)
    : [];
  const scores = options
    .map((option) => Number(option.score))
    .filter((score) => Number.isFinite(score));
  return scores.length ? Math.max(...scores) : 0;
}

function serializeBreakdownQuestion(
  question: Record<string, unknown>,
  response?: Record<string, unknown>,
) {
  const options = Array.isArray(question.options)
    ? question.options.map((option) => {
        const safeOption = option as Record<string, unknown>;
        return {
          id: safeOption.id,
          label: safeOption.label,
          value: safeOption.value,
          order: safeOption.order,
          score: safeOption.score ?? null,
          isSelected:
            safeOption.value === response?.selectedOptionValue ||
            (Array.isArray(response?.selectedOptionValues) &&
              response?.selectedOptionValues.includes(safeOption.value)) ||
            safeOption.value ===
              booleanOptionValue(question, response?.booleanValue as boolean | undefined),
        };
      })
    : [];

  const score = responseScore(question, response);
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
    maxScore: maxQuestionScore(question),
    score,
    options,
    response: response
      ? {
          ...(serializeDetailedResponse(response) as Record<string, unknown>),
          score,
        }
      : null,
  };
}

function serializeBreakdownSections(attempt: IAssessmentAttempt) {
  const responseMap = responseMapByQuestion(attempt);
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
    .map((section) => {
      const safeSection = section as Record<string, unknown>;
      const questions = Array.isArray(safeSection.questions)
        ? safeSection.questions.map((question) =>
            serializeBreakdownQuestion(
              question as Record<string, unknown>,
              responseMap.get(String((question as Record<string, unknown>).id)),
            ),
          )
        : [];
      const answeredQuestions = questions.filter((question) => question.response).length;
      const totalScore = questions.reduce((sum, question) => sum + Number(question.score ?? 0), 0);
      const maxScore = questions.reduce((sum, question) => sum + Number(question.maxScore ?? 0), 0);
      const scoredQuestions = questions.filter((question) => question.score !== null);
      const averageScore = scoredQuestions.length
        ? Number((totalScore / scoredQuestions.length).toFixed(2))
        : null;
      return {
        id: safeSection.id,
        title: safeSection.title,
        description: safeSection.description,
        order: safeSection.order,
        audience: safeSection.audience,
        targetRole: safeSection.targetRole,
        summary: {
          questionCount: questions.length,
          answeredQuestions,
          totalScore,
          maxScore,
          averageScore,
        },
        questions,
      };
    });
}

function serializeCompetencyPerformance(
  sections: Array<{
    id: unknown;
    title: unknown;
    order: unknown;
    summary: {
      questionCount: number;
      answeredQuestions: number;
      totalScore: number;
      maxScore: number;
      averageScore: number | null;
    };
  }>,
) {
  const items = sections.map((section) => {
    const maxScore = Number(section.summary.maxScore ?? 0);
    const totalScore = Number(section.summary.totalScore ?? 0);
    const normalizedScore =
      maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(2)) : null;

    return {
      sectionId: String(section.id),
      title: String(section.title),
      order: Number(section.order),
      questionCount: section.summary.questionCount,
      answeredQuestions: section.summary.answeredQuestions,
      totalScore,
      maxScore,
      averageScore: section.summary.averageScore,
      normalizedScore,
    };
  });

  const scoredItems = items.filter((item) => item.normalizedScore !== null);
  const overallScore = scoredItems.length
    ? Number(
        (
          scoredItems.reduce((sum, item) => sum + Number(item.normalizedScore ?? 0), 0) /
          scoredItems.length
        ).toFixed(2),
      )
    : null;

  return {
    overallScore,
    sections: items,
  };
}

function normalizeSectionTitle(title: unknown): string {
  return String(title ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function buildSectionTrendMap(sections: SerializedBreakdownSection[]) {
  const trendMap = new Map<
    string,
    Omit<
      SectionTrend,
      | 'currentTotalScore'
      | 'currentMaxScore'
      | 'currentAverageScore'
      | 'currentNormalizedScore'
      | 'scoreChange'
      | 'percentageChange'
      | 'direction'
    >
  >();

  for (const section of sections) {
    const maxScore = Number(section.summary.maxScore ?? 0);
    const totalScore = Number(section.summary.totalScore ?? 0);
    const normalizedScore =
      maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(2)) : null;
    trendMap.set(normalizeSectionTitle(section.title), {
      previousSectionId: String(section.id),
      previousTitle: String(section.title),
      previousTotalScore: totalScore,
      previousMaxScore: maxScore,
      previousAverageScore: section.summary.averageScore,
      previousNormalizedScore: normalizedScore,
    });
  }

  return trendMap;
}

function buildSectionTrend(
  currentSection: SerializedBreakdownSection,
  previousByTitle: ReturnType<typeof buildSectionTrendMap>,
): SectionTrend {
  const currentMaxScore = Number(currentSection.summary.maxScore ?? 0);
  const currentTotalScore = Number(currentSection.summary.totalScore ?? 0);
  const currentNormalizedScore =
    currentMaxScore > 0 ? Number(((currentTotalScore / currentMaxScore) * 100).toFixed(2)) : null;
  const previous = previousByTitle.get(normalizeSectionTitle(currentSection.title));

  if (!previous) {
    return {
      previousSectionId: null,
      previousTitle: null,
      previousTotalScore: null,
      previousMaxScore: null,
      previousAverageScore: null,
      previousNormalizedScore: null,
      currentTotalScore,
      currentMaxScore,
      currentAverageScore: currentSection.summary.averageScore,
      currentNormalizedScore,
      scoreChange: null,
      percentageChange: null,
      direction: 'NEW' as const,
    };
  }

  const scoreChange =
    currentNormalizedScore === null || previous.previousNormalizedScore === null
      ? null
      : Number((currentNormalizedScore - previous.previousNormalizedScore).toFixed(2));
  const percentageChange =
    previous.previousNormalizedScore === null ||
    previous.previousNormalizedScore === 0 ||
    scoreChange === null
      ? null
      : Number(((scoreChange / previous.previousNormalizedScore) * 100).toFixed(2));

  return {
    previousSectionId: previous.previousSectionId,
    previousTitle: previous.previousTitle,
    previousTotalScore: previous.previousTotalScore,
    previousMaxScore: previous.previousMaxScore,
    previousAverageScore: previous.previousAverageScore,
    previousNormalizedScore: previous.previousNormalizedScore,
    currentTotalScore,
    currentMaxScore,
    currentAverageScore: currentSection.summary.averageScore,
    currentNormalizedScore,
    scoreChange,
    percentageChange,
    direction:
      scoreChange === null || scoreChange === 0
        ? ('UNCHANGED' as const)
        : scoreChange > 0
          ? ('INCREASED' as const)
          : ('DECREASED' as const),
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

export function serializeAssessmentAttemptResultBreakdown(
  attempt: IAssessmentAttempt,
  extras: AttemptBreakdownExtras = {},
) {
  const subjectPm = attempt.targetPm ?? attempt.user ?? null;
  const sections = serializeBreakdownSections(attempt) as SerializedBreakdownSection[];
  const previousSections = extras.previousAttempt
    ? (serializeBreakdownSections(extras.previousAttempt) as SerializedBreakdownSection[])
    : [];
  const previousSectionsByTitle = buildSectionTrendMap(previousSections);
  const sectionsWithTrend = sections.map((section) => ({
    ...section,
    summary: {
      ...section.summary,
      trend: buildSectionTrend(section, previousSectionsByTitle),
    },
  }));
  const baseCompetencyPerformance = serializeCompetencyPerformance(sectionsWithTrend);
  const currentCompetencyPerformance = {
    overallScore: baseCompetencyPerformance.overallScore,
    sections: baseCompetencyPerformance.sections.map((section) => ({
      ...section,
      trend:
        sectionsWithTrend.find((item) => String(item.id) === section.sectionId)?.summary.trend ??
        null,
    })),
  };

  return {
    id: attempt.id,
    assessmentCycleId: attempt.assessmentCycleId,
    userId: attempt.userId,
    targetPmId: attempt.targetPmId,
    audience: attempt.audience,
    respondentRole: attempt.respondentRole,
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
    progress: serializeProgress(attempt),
    assessor: attempt.user ? serializeUser(attempt.user) : null,
    subjectPm: subjectPm ? serializeUser(subjectPm) : null,
    targetPm: attempt.targetPm ? serializeUser(attempt.targetPm) : null,
    commentaryId: extras.commentaryId ?? null,
    assessmentCycle: serializeAssessmentCycle(
      attempt.assessmentCycle,
      { includeCycleStructure: false },
      attempt.audience,
      attempt.respondentRole,
      responseMapByQuestion(attempt),
    ),
    competencyPerformance: currentCompetencyPerformance,
    previousCycleCompetencyPerformance: extras.previousAttempt
      ? {
          assessmentCycle: serializeAssessmentCycle(
            extras.previousAttempt.assessmentCycle,
            { includeCycleStructure: false },
            extras.previousAttempt.audience,
            extras.previousAttempt.respondentRole,
            responseMapByQuestion(extras.previousAttempt),
          ),
          ...serializeCompetencyPerformance(
            previousSections as Array<{
              id: unknown;
              title: unknown;
              order: unknown;
              summary: {
                questionCount: number;
                answeredQuestions: number;
                totalScore: number;
                maxScore: number;
                averageScore: number | null;
              };
            }>,
          ),
        }
      : null,
    sections: sectionsWithTrend,
    stakeholderAssessments: extras.stakeholderAssessments ?? [],
    stakeholderSummary: extras.stakeholderSummary ?? null,
  };
}
