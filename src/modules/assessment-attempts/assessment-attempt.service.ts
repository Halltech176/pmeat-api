import { randomUUID } from 'crypto';
import { RoleName, RoleNames } from '../../common/constants/app.constants';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../common/errors/http.errors';
import { aiConfig, appConfig } from '../../config';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { UserPolicy } from '../users/user.policy';
import { UserRepository } from '../users/user.repository';
import {
  AnswerAiFollowUpDto,
  AssessmentResponseValueDto,
  IAssessmentAttempt,
  IAssessmentAttemptResponse,
  ParticipationStatus,
  SaveAssessmentResponsesDto,
  StartAssessmentAttemptDto,
} from './assessment-attempt.dto';
import {
  AssessmentAttemptRepository,
  isUniqueConstraintError,
} from './assessment-attempt.repository';
import { AiFollowUpQuestion, AssessmentAttemptAiService } from './assessment-attempt.ai';

const stakeholderRoles = new Set<string>([RoleNames.BA, RoleNames.LCI]);
const progressRoles = new Set<string>([RoleNames.ADMIN, RoleNames.SUPERVISOR]);

type ActorScope = {
  actorId: string;
  actorRoles?: RoleName[];
};

type Question = {
  id: string;
  questionText: string;
  questionType: string;
  scoringMode?: 'NONE' | 'MANUAL';
  trueOptionValue?: string | null;
  isRequired: boolean;
  scaleSize?: number | null;
  minScore?: number | null;
  maxScore?: number | null;
  requiresNarrative?: boolean;
  options?: Array<{ value: string; score?: number | null; order?: number }>;
};

type CycleWithStructure = {
  id: string;
  status: string;
  startDate: Date;
  endDate: Date;
  frontendUrl?: string | null;
  targetRoles: RoleName[];
  sections?: Array<{
    audience?: 'SELF' | 'STAKEHOLDER';
    targetRole?: RoleName | null;
    questions: Question[];
  }>;
};

function nowInWindow(cycle: Pick<CycleWithStructure, 'startDate' | 'endDate'>): boolean {
  const now = new Date();
  return cycle.startDate <= now && cycle.endDate >= now;
}

function assertCycleCanAcceptResponses(cycle: CycleWithStructure): void {
  if (cycle.status !== 'ACTIVE') throw UnprocessableError('Assessment cycle is not active.');
  if (!nowInWindow(cycle)) throw UnprocessableError('Assessment submission period has ended.');
}

function assertEligible(
  cycle: CycleWithStructure,
  scope: ActorScope,
  audience: 'SELF' | 'STAKEHOLDER',
  respondentRole: RoleName,
): void {
  assertCycleCanAcceptResponses(cycle);
  if (!scope.actorRoles?.some((role) => cycle.targetRoles.includes(role))) {
    throw ForbiddenError('You are not eligible to take this assessment.');
  }
  const sections = cycle.sections?.filter(
    (section) =>
      (section.audience ?? 'SELF') === audience &&
      (!section.targetRole || section.targetRole === respondentRole),
  );
  if (!sections?.length || sections.some((section) => section.questions.length === 0)) {
    throw NotFoundError('Assessment cycle questionnaire not found.');
  }
}

function questionsForAudience(
  cycle: CycleWithStructure,
  audience: 'SELF' | 'STAKEHOLDER',
  respondentRole?: RoleName | null,
): Question[] {
  return (
    cycle.sections
      ?.filter(
        (section) =>
          (section.audience ?? 'SELF') === audience &&
          (!section.targetRole || !respondentRole || section.targetRole === respondentRole),
      )
      .flatMap((section) => section.questions) ?? []
  );
}

function questionsById(
  cycle: CycleWithStructure,
  audience: 'SELF' | 'STAKEHOLDER',
  respondentRole?: RoleName | null,
): Map<string, Question> {
  const questions = questionsForAudience(cycle, audience, respondentRole);
  return new Map(questions.map((question) => [question.id, question]));
}

function orderedQuestions(
  cycle: CycleWithStructure,
  audience: 'SELF' | 'STAKEHOLDER',
  respondentRole?: RoleName | null,
): Question[] {
  return questionsForAudience(cycle, audience, respondentRole);
}

function providedValues(response: AssessmentResponseValueDto): string[] {
  return [
    response.ratingValue !== undefined ? 'ratingValue' : '',
    response.booleanValue !== undefined ? 'booleanValue' : '',
    response.selectedOptionValue !== undefined ? 'selectedOptionValue' : '',
    response.selectedOptionValues !== undefined ? 'selectedOptionValues' : '',
  ].filter(Boolean);
}

function canonicalQuestionType(question: Pick<Question, 'questionType'>): string {
  return question.questionType;
}

const responseFieldByQuestionType: Record<string, string> = {
  RATING: 'ratingValue',
  BOOLEAN: 'booleanValue',
  SINGLE_CHOICE: 'selectedOptionValue',
  MULTIPLE_CHOICE: 'selectedOptionValues',
  DROPDOWN: 'selectedOptionValue',
};

function assertExpectedValue(response: AssessmentResponseValueDto, question: Question): void {
  const provided = providedValues(response);
  const questionType = canonicalQuestionType(question);
  const expected = responseFieldByQuestionType[questionType];
  const unexpected = provided.filter((field) => field !== expected);
  if (provided.length === 1 && provided[0] === expected) return;

  const message =
    unexpected.length > 0
      ? `This ${questionType} question accepts only ${expected}; remove ${unexpected.join(', ')}.`
      : `This ${questionType} question requires ${expected}.`;
  throw UnprocessableError(message, {
    questionType,
    expectedField: expected,
    providedFields: provided,
    unexpectedFields: unexpected,
  });
}

function assertOptionExists(question: Question, value: string): void {
  if (!question.options?.some((option) => option.value === value)) {
    throw UnprocessableError('Invalid response type for question.');
  }
}

function validateResponseForQuestion(
  response: AssessmentResponseValueDto,
  question: Question,
): void {
  const questionType = canonicalQuestionType(question);
  assertExpectedValue(response, question);
  if (questionType === 'RATING') {
    const ratingValue = response.ratingValue;
    if (ratingValue === undefined) {
      throw UnprocessableError(`This ${questionType} question requires ratingValue.`);
    }
    const min = 1;
    const max = question.scaleSize ?? question.options?.length ?? 0;
    if (ratingValue < min || ratingValue > max) {
      throw UnprocessableError('Rating value is outside the allowed range.');
    }
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  if (questionType === 'BOOLEAN') {
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  if (questionType === 'SINGLE_CHOICE' || questionType === 'DROPDOWN') {
    if (!response.selectedOptionValue) {
      throw UnprocessableError(
        `selectedOptionValue cannot be empty for a ${questionType} question.`,
      );
    }
    assertOptionExists(question, response.selectedOptionValue);
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  if (questionType === 'MULTIPLE_CHOICE') {
    if (!response.selectedOptionValues?.length) {
      throw UnprocessableError(
        'selectedOptionValues must contain at least one value for a MULTIPLE_CHOICE question.',
      );
    }
    for (const value of response.selectedOptionValues) assertOptionExists(question, value);
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  throw UnprocessableError('Invalid response type for question.');
}

function ensureQuestionBelongsToCycle(
  response: AssessmentResponseValueDto,
  questionMap: Map<string, Question>,
): Question {
  const question = questionMap.get(response.cycleQuestionId);
  if (!question) throw UnprocessableError('Question does not belong to this assessment cycle.');
  return question;
}

function responseToValueDto(response: {
  cycleQuestionId: string;
  ratingValue?: number | null;
  booleanValue?: boolean | null;
  selectedOptionValue?: string | null;
  selectedOptionValues?: string[];
  narrativeEvidence?: string | null;
}): AssessmentResponseValueDto | null {
  if (response.ratingValue !== null && response.ratingValue !== undefined) {
    return {
      cycleQuestionId: response.cycleQuestionId,
      ratingValue: response.ratingValue,
      narrativeEvidence: response.narrativeEvidence ?? undefined,
    };
  }
  if (response.booleanValue !== null && response.booleanValue !== undefined) {
    return {
      cycleQuestionId: response.cycleQuestionId,
      booleanValue: response.booleanValue,
      narrativeEvidence: response.narrativeEvidence ?? undefined,
    };
  }
  if (response.selectedOptionValue) {
    return {
      cycleQuestionId: response.cycleQuestionId,
      selectedOptionValue: response.selectedOptionValue,
      narrativeEvidence: response.narrativeEvidence ?? undefined,
    };
  }
  if (response.selectedOptionValues?.length) {
    return {
      cycleQuestionId: response.cycleQuestionId,
      selectedOptionValues: response.selectedOptionValues,
      narrativeEvidence: response.narrativeEvidence ?? undefined,
    };
  }
  return null;
}

function assertAttemptOwner(attempt: IAssessmentAttempt, actorId: string): void {
  if (attempt.userId !== actorId) throw NotFoundError('Assessment attempt not found.');
}

function assertCanReadAttempt(attempt: IAssessmentAttempt, scope: ActorScope): void {
  if (attempt.userId === scope.actorId) return;
  if (scope.actorRoles?.includes(RoleNames.ADMIN)) return;
  if (
    scope.actorRoles?.includes(RoleNames.SUPERVISOR) &&
    (attempt.user?.supervisorId === scope.actorId ||
      attempt.targetPm?.supervisorId === scope.actorId)
  ) {
    return;
  }
  throw NotFoundError('Assessment attempt not found.');
}

function scopedListQuery(
  query: Record<string, unknown>,
  scope: ActorScope,
): Record<string, unknown> {
  if (UserPolicy.isAdmin({ actorId: scope.actorId, actorRoles: scope.actorRoles })) return query;
  if (scope.actorRoles?.includes(RoleNames.SUPERVISOR)) {
    return { ...query, supervisorId: scope.actorId };
  }
  return { ...query, userId: scope.actorId };
}

function resolveAudience(
  cycle: CycleWithStructure,
  dto: StartAssessmentAttemptDto,
  scope: ActorScope,
): 'SELF' | 'STAKEHOLDER' {
  if (dto.targetPmId) {
    const canGiveFeedback = scope.actorRoles?.some(
      (role) => stakeholderRoles.has(role) && cycle.targetRoles.includes(role),
    );
    if (!canGiveFeedback) {
      throw UnprocessableError('targetPmId is only allowed for BA or LCI feedback.');
    }
    return 'STAKEHOLDER';
  }
  if (scope.actorRoles?.includes(RoleNames.PM) && cycle.targetRoles.includes(RoleNames.PM)) {
    return 'SELF';
  }
  if (
    scope.actorRoles?.some((role) => stakeholderRoles.has(role) && cycle.targetRoles.includes(role))
  ) {
    throw UnprocessableError('targetPmId is required for BA or LCI feedback.');
  }
  throw ForbiddenError('You are not eligible to take this assessment.');
}

function resolveRespondentRole(
  cycle: CycleWithStructure,
  scope: ActorScope,
  audience: 'SELF' | 'STAKEHOLDER',
): RoleName {
  if (audience === 'SELF') return RoleNames.PM;
  const role = scope.actorRoles?.find(
    (candidate) => stakeholderRoles.has(candidate) && cycle.targetRoles.includes(candidate),
  );
  if (!role) throw ForbiddenError('You are not eligible to take this assessment.');
  return role;
}

async function assertTargetPmEligible(
  dto: StartAssessmentAttemptDto,
  scope: ActorScope,
  audience: 'SELF' | 'STAKEHOLDER',
) {
  if (audience !== 'STAKEHOLDER') return;
  if (!dto.targetPmId) throw UnprocessableError('targetPmId is required for stakeholder feedback.');
  const pm = await UserRepository.findById(dto.targetPmId);
  if (!pm) throw NotFoundError('Target PM not found.');
  UserPolicy.assertIsPm(pm, 'targetPmId must belong to a PM user');
  const assignment = await UserRepository.findPmAssignment(dto.targetPmId, scope.actorId);
  if (!assignment) {
    throw ForbiddenError('You can only submit feedback for PMs assigned to you.');
  }
}

function booleanOptionValue(question: Question, value: boolean): string | null {
  const options = question.options ?? [];
  const trueOptionValue = question.trueOptionValue;
  if (!trueOptionValue) return null;
  if (value) return trueOptionValue;
  return options.find((option) => option.value !== trueOptionValue)?.value ?? null;
}

function scoreByOptionValue(question: Question, value: string): number | null {
  return question.options?.find((option) => option.value === value)?.score ?? null;
}

function scoreForResponse(response: AssessmentResponseValueDto, question: Question): number | null {
  const questionType = canonicalQuestionType(question);
  if (question.scoringMode === 'NONE') return null;
  if (questionType === 'RATING') {
    if (response.ratingValue === null || response.ratingValue === undefined) return null;
    return (
      question.options?.find((option) => option.order === response.ratingValue)?.score ??
      response.ratingValue
    );
  }
  if (questionType === 'SINGLE_CHOICE' || questionType === 'DROPDOWN') {
    return response.selectedOptionValue
      ? scoreByOptionValue(question, response.selectedOptionValue)
      : null;
  }
  if (questionType === 'MULTIPLE_CHOICE') {
    const selected = new Set(response.selectedOptionValues ?? []);
    const scores =
      question.options
        ?.filter((option) => selected.has(option.value))
        .map((option) => option.score ?? 0) ?? [];
    return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  }
  if (questionType === 'BOOLEAN' && response.booleanValue !== undefined) {
    const optionValue = booleanOptionValue(question, response.booleanValue);
    return optionValue ? scoreByOptionValue(question, optionValue) : null;
  }
  return null;
}

function maxScoreForQuestion(question: Question): number {
  if (question.scoringMode === 'NONE') return 0;
  if (question.options?.length) {
    return Math.max(...question.options.map((option) => option.score ?? 0));
  }
  return 0;
}

function normalizeSingleResponse(dto: SaveAssessmentResponsesDto): AssessmentResponseValueDto {
  return dto.response ?? dto.responses?.[0] ?? ({} as AssessmentResponseValueDto);
}

function responseValueFromSavedResponse(
  response: IAssessmentAttemptResponse,
): AssessmentResponseValueDto {
  return {
    cycleQuestionId: response.cycleQuestionId,
    ratingValue: response.ratingValue ?? undefined,
    booleanValue: response.booleanValue ?? undefined,
    selectedOptionValue: response.selectedOptionValue ?? undefined,
    selectedOptionValues: response.selectedOptionValues,
    narrativeEvidence: response.narrativeEvidence ?? undefined,
  };
}

function existingResponsesByQuestion(attempt: IAssessmentAttempt) {
  return new Map((attempt.responses ?? []).map((response) => [response.cycleQuestionId, response]));
}

function aiFollowUpsFrom(response?: Pick<IAssessmentAttemptResponse, 'aiFollowUps'> | null) {
  return Array.isArray(response?.aiFollowUps) ? (response.aiFollowUps as AiFollowUpQuestion[]) : [];
}

function pendingAiFollowUp(response?: Pick<IAssessmentAttemptResponse, 'aiFollowUps'> | null) {
  return aiFollowUpsFrom(response).find((followUp) => followUp.status === 'PENDING') ?? null;
}

function nextMainQuestion(attempt: IAssessmentAttempt, cycle: CycleWithStructure): Question | null {
  const responseMap = existingResponsesByQuestion(attempt);
  for (const question of orderedQuestions(cycle, attempt.audience, attempt.respondentRole)) {
    const response = responseMap.get(question.id);
    if (!response) return question;
    if (
      response.aiValidationStatus !== 'PASSED' &&
      response.aiValidationStatus !== 'EXHAUSTED_REVIEW_REQUIRED'
    ) {
      return question;
    }
  }
  return null;
}

function normalizeSelectedOptionValues(values?: string[]): string[] {
  return [...(values ?? [])].sort();
}

function sameResponseValue(
  existing: IAssessmentAttemptResponse | undefined,
  incoming: AssessmentResponseValueDto,
): boolean {
  if (!existing) return false;
  return (
    existing.cycleQuestionId === incoming.cycleQuestionId &&
    (existing.ratingValue ?? undefined) === incoming.ratingValue &&
    (existing.booleanValue ?? undefined) === incoming.booleanValue &&
    (existing.selectedOptionValue ?? undefined) === incoming.selectedOptionValue &&
    JSON.stringify(normalizeSelectedOptionValues(existing.selectedOptionValues)) ===
      JSON.stringify(normalizeSelectedOptionValues(incoming.selectedOptionValues)) &&
    (existing.narrativeEvidence?.trim() ?? undefined) === incoming.narrativeEvidence?.trim()
  );
}

function reusableAiValidationStatus(
  status: IAssessmentAttemptResponse['aiValidationStatus'] | undefined,
): 'NOT_RUN' | 'PASSED' | 'NEEDS_FOLLOW_UP' | 'EXHAUSTED_REVIEW_REQUIRED' {
  if (
    status === 'PASSED' ||
    status === 'NEEDS_FOLLOW_UP' ||
    status === 'EXHAUSTED_REVIEW_REQUIRED'
  ) {
    return status;
  }
  return 'NOT_RUN';
}

function createAiFollowUp(
  question: Question,
  existingCount: number,
  questionText: string,
): AiFollowUpQuestion {
  return {
    id: randomUUID(),
    source: 'AI',
    parentCycleQuestionId: question.id,
    questionText,
    questionType: 'TEXT',
    isRequired: true,
    order: existingCount + 1,
    status: 'PENDING',
    textValue: null,
    createdAt: new Date().toISOString(),
    answeredAt: null,
  };
}

async function buildSubmissionScore(
  responses: AssessmentResponseValueDto[],
  questionMap: Map<string, Question>,
  isStakeholder: boolean,
) {
  let totalScore = 0;
  let maxScore = 0;
  for (const response of responses) {
    const question = questionMap.get(response.cycleQuestionId);
    if (!question) continue;
    const score = scoreForResponse(response, question);
    if (score === null) continue;
    totalScore += score;
    maxScore += maxScoreForQuestion(question);
  }
  const averageScore = maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(2)) : 0;
  const recommendation = isStakeholder
    ? {
        aiValidationStatus: 'PASSED' as const,
        aiValidationSummary: 'Stakeholder feedback submitted without AI validation.',
        aiFollowUpQuestions: [],
      }
    : await AssessmentAttemptAiService.recommendForSubmission({
        score: { totalScore, averageScore, maxScore, isStakeholder },
        responses: responses.map((response) => {
          const question = questionMap.get(response.cycleQuestionId);
          return {
            cycleQuestionId: response.cycleQuestionId,
            questionText: question?.questionText ?? '',
            questionType: question?.questionType ?? '',
            answer: response,
          };
        }),
      });

  return {
    totalScore,
    averageScore,
    maxScore,
    ...recommendation,
  };
}

type SubmittedFeedbackRow = Awaited<
  ReturnType<typeof AssessmentAttemptRepository.findSubmittedFeedbackByCycle>
>[number];
type ProgressAttemptRow = Awaited<
  ReturnType<typeof AssessmentAttemptRepository.findProgressAttemptsByCycle>
>[number];
type CycleRoster = Awaited<ReturnType<typeof AssessmentAttemptRepository.findCycleRoster>>;

type CycleRosterEntry = {
  sourceType: 'PARTICIPANT' | 'FEEDBACK_REQUEST';
  sourceId: string;
  progressStatus: ParticipationStatus;
  audience: 'SELF' | 'STAKEHOLDER';
  respondentRole: RoleName;
  startedAt: Date | null;
  submittedAt: Date | null;
  user: unknown;
  targetPm: unknown | null;
  attempt: IAssessmentAttempt | null;
  commentaryId: string | null;
  commentaryStatus: 'PENDING' | 'SUBMITTED' | null;
  hasCommentary: boolean;
};

function userFullName(user?: { firstName?: string; lastName?: string } | null): string {
  return [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'there';
}

function canReadReports(scope: ActorScope): boolean {
  return Boolean(scope.actorRoles?.some((role) => progressRoles.has(role)));
}

function aggregateFeedbackRows(rows: SubmittedFeedbackRow[], scope: ActorScope) {
  const grouped = new Map<
    string,
    {
      targetPmId: string;
      targetPmName: string;
      selfAssessmentSubmitted: boolean;
      selfAssessmentScore: number | null;
      submittedFeedbackCount: number;
      totalScore: number;
      maxScore: number;
      averageScoreTotal: number;
    }
  >();

  for (const row of rows) {
    const pm = row.targetPm ?? row.user;
    const targetPmId = row.targetPmId ?? row.userId;
    if (scope.actorRoles?.includes(RoleNames.SUPERVISOR) && pm.supervisorId !== scope.actorId) {
      continue;
    }
    const current = grouped.get(targetPmId) ?? {
      targetPmId,
      targetPmName: userFullName(pm),
      selfAssessmentSubmitted: false,
      selfAssessmentScore: null,
      submittedFeedbackCount: 0,
      totalScore: 0,
      maxScore: 0,
      averageScoreTotal: 0,
    };
    if (row.audience === 'SELF') {
      current.selfAssessmentSubmitted = true;
      current.selfAssessmentScore = row.averageScore;
      grouped.set(targetPmId, current);
      continue;
    }
    current.submittedFeedbackCount += 1;
    current.totalScore += row.totalScore ?? 0;
    current.maxScore += row.maxScore ?? 0;
    current.averageScoreTotal += row.averageScore ?? 0;
    grouped.set(targetPmId, current);
  }

  return [...grouped.values()].map((row) => ({
    targetPmId: row.targetPmId,
    targetPmName: row.targetPmName,
    selfAssessmentSubmitted: row.selfAssessmentSubmitted,
    selfAssessmentScore: row.selfAssessmentScore,
    submittedFeedbackCount: row.submittedFeedbackCount,
    stakeholderAverageScore:
      row.submittedFeedbackCount > 0
        ? Number((row.averageScoreTotal / row.submittedFeedbackCount).toFixed(2))
        : null,
    averageScore:
      row.submittedFeedbackCount > 0
        ? Number((row.averageScoreTotal / row.submittedFeedbackCount).toFixed(2))
        : null,
    totalScore: row.totalScore,
    maxScore: row.maxScore,
  }));
}

function summarizeProgressRows(rows: ProgressAttemptRow[], scope: ActorScope) {
  const counts = new Map<string, { status: string; audience: string; count: number }>();
  let totalAttempts = 0;
  for (const row of rows) {
    const supervisorId = row.targetPm?.supervisorId ?? row.user?.supervisorId ?? null;
    if (scope.actorRoles?.includes(RoleNames.SUPERVISOR) && supervisorId !== scope.actorId) {
      continue;
    }
    totalAttempts += 1;
    const key = `${row.status}:${row.audience}`;
    const current = counts.get(key) ?? {
      status: row.status,
      audience: row.audience,
      count: 0,
    };
    current.count += 1;
    counts.set(key, current);
  }
  return { totalAttempts, breakdown: [...counts.values()] };
}

function questionCountFor(
  cycle: CycleWithStructure,
  audience: 'SELF' | 'STAKEHOLDER',
  respondentRole: RoleName,
): number {
  return orderedQuestions(cycle, audience, respondentRole).length;
}

function serializeRosterAttemptProgress(
  attempt: IAssessmentAttempt | null,
  totalQuestions: number,
): {
  totalQuestions: number;
  answeredQuestions: number;
  remainingQuestions: number;
  completionPercentage: number;
  pendingFollowUpCount: number;
} {
  const answeredQuestions = attempt?.responses?.length ?? 0;
  const pendingFollowUpCount =
    attempt?.responses?.filter((response) =>
      aiFollowUpsFrom(response).some((followUp) => followUp.status === 'PENDING'),
    ).length ?? 0;
  const completionPercentage =
    totalQuestions > 0 ? Number(((answeredQuestions / totalQuestions) * 100).toFixed(2)) : 0;

  return {
    totalQuestions,
    answeredQuestions,
    remainingQuestions: Math.max(totalQuestions - answeredQuestions, 0),
    completionPercentage,
    pendingFollowUpCount,
  };
}

function matchesSearch(
  query: Record<string, unknown>,
  values: Array<string | null | undefined>,
): boolean {
  if (typeof query.search !== 'string' || !query.search.trim()) return true;
  const term = query.search.trim().toLowerCase();
  return values.some((value) => value?.toLowerCase().includes(term));
}

function filterRosterEntry(
  entry: CycleRosterEntry,
  query: Record<string, unknown>,
  scope: ActorScope,
): boolean {
  const targetPm = entry.targetPm as {
    id?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    supervisorId?: string | null;
  } | null;
  const user = entry.user as {
    id?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    supervisorId?: string | null;
  } | null;

  if (
    scope.actorRoles?.includes(RoleNames.SUPERVISOR) &&
    targetPm?.supervisorId !== scope.actorId &&
    user?.supervisorId !== scope.actorId
  ) {
    return false;
  }
  if (typeof query.progressStatus === 'string' && entry.progressStatus !== query.progressStatus) {
    return false;
  }
  if (typeof query.status === 'string' && entry.attempt?.status !== query.status) return false;
  if (typeof query.audience === 'string' && entry.audience !== query.audience) return false;
  const requestedRole =
    typeof query.role === 'string'
      ? query.role
      : typeof query.respondentRole === 'string'
        ? query.respondentRole
        : null;
  if (requestedRole && entry.respondentRole !== requestedRole) return false;
  if (typeof query.targetPmId === 'string' && targetPm?.id !== query.targetPmId) return false;
  if (typeof query.userId === 'string' && user?.id !== query.userId) return false;

  return matchesSearch(query, [
    userFullName(user),
    user?.email,
    userFullName(targetPm),
    targetPm?.email,
  ]);
}

function paginate<T>(items: T[], query: Record<string, unknown>) {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 20);
  const safePage = Number.isFinite(page) && page > 0 ? page : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? limit : 20;
  const skip = (safePage - 1) * safeLimit;
  const paged = items.slice(skip, skip + safeLimit);

  return {
    data: paged,
    meta: {
      page: safePage,
      limit: safeLimit,
      skip,
      total: items.length,
      totalPages: Math.max(Math.ceil(items.length / safeLimit), 1),
      hasNextPage: skip + safeLimit < items.length,
      hasPrevPage: safePage > 1,
    },
  };
}

function buildCycleRosterEntries(
  cycle: NonNullable<CycleRoster>,
  query: Record<string, unknown>,
  scope: ActorScope,
): Array<Record<string, unknown>> {
  const cycleShape = cycle as unknown as CycleWithStructure;
  const commentaryByPmId = new Map(
    (cycle.supervisorCommentaries ?? [])
      .filter(
        (commentary) =>
          scope.actorRoles?.includes(RoleNames.ADMIN) || commentary.supervisorId === scope.actorId,
      )
      .map(
        (commentary) =>
          [
            commentary.pmId,
            {
              id: commentary.id,
              status: commentary.status,
              hasCommentary: Boolean(commentary.commentary?.trim()),
            },
          ] as const,
      ),
  );
  const participantEntries: CycleRosterEntry[] = (cycle.participants ?? []).map((participant) => {
    const commentary = commentaryByPmId.get(participant.userId);
    return {
      sourceType: 'PARTICIPANT',
      sourceId: participant.id,
      progressStatus: participant.status as ParticipationStatus,
      audience: 'SELF',
      respondentRole: participant.role,
      startedAt: participant.startedAt,
      submittedAt: participant.submittedAt,
      user: participant.user,
      targetPm: participant.user,
      attempt: (participant.attempt as IAssessmentAttempt | null) ?? null,
      commentaryId: commentary?.id ?? null,
      commentaryStatus: commentary?.status ?? null,
      hasCommentary: commentary?.hasCommentary ?? false,
    };
  });
  const feedbackEntries: CycleRosterEntry[] = (cycle.feedbackRequests ?? []).map((request) => {
    const commentary = commentaryByPmId.get(request.targetPmId);
    return {
      sourceType: 'FEEDBACK_REQUEST',
      sourceId: request.id,
      progressStatus: request.status as ParticipationStatus,
      audience: 'STAKEHOLDER',
      respondentRole:
        (request.attempt?.respondentRole as RoleName | null) ??
        (request.stakeholder.roles?.[0]?.role.name as RoleName | undefined) ??
        RoleNames.BA,
      startedAt: request.startedAt,
      submittedAt: request.submittedAt,
      user: request.stakeholder,
      targetPm: request.targetPm,
      attempt: (request.attempt as IAssessmentAttempt | null) ?? null,
      commentaryId: commentary?.id ?? null,
      commentaryStatus: commentary?.status ?? null,
      hasCommentary: commentary?.hasCommentary ?? false,
    };
  });

  return [...participantEntries, ...feedbackEntries]
    .filter((entry) => filterRosterEntry(entry, query, scope))
    .map((entry) => {
      const attempt = entry.attempt;
      const totalQuestions = questionCountFor(cycleShape, entry.audience, entry.respondentRole);
      return {
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        progressStatus: entry.progressStatus,
        audience: entry.audience,
        respondentRole: entry.respondentRole,
        startedAt: entry.startedAt,
        submittedAt: entry.submittedAt,
        user: entry.user,
        targetPm: entry.targetPm,
        commentaryId: entry.commentaryId,
        commentaryStatus: entry.commentaryStatus,
        hasCommentary: entry.hasCommentary,
        attemptId: attempt?.id ?? null,
        attemptStatus: attempt?.status ?? null,
        totalScore: attempt?.totalScore ?? null,
        averageScore: attempt?.averageScore ?? null,
        maxScore: attempt?.maxScore ?? null,
        progress: serializeRosterAttemptProgress(attempt, totalQuestions),
      };
    })
    .sort((left, right) => {
      const leftDate = String(left.startedAt ?? left.submittedAt ?? '');
      const rightDate = String(right.startedAt ?? right.submittedAt ?? '');
      return rightDate.localeCompare(leftDate);
    });
}

function summarizeCycleRosterEntries(entries: Array<Record<string, unknown>>) {
  const baseSummary = {
    assigned: 0,
    completed: 0,
    inProgress: 0,
    notStarted: 0,
  };
  const summaryByRole: Record<'PM' | 'BA' | 'LCI', typeof baseSummary> = {
    PM: { ...baseSummary },
    BA: { ...baseSummary },
    LCI: { ...baseSummary },
  };
  const overall = { ...baseSummary };

  for (const entry of entries) {
    const role = entry.respondentRole;
    const progressStatus = entry.progressStatus;
    if (role !== RoleNames.PM && role !== RoleNames.BA && role !== RoleNames.LCI) continue;

    const bucket = summaryByRole[role];
    bucket.assigned += 1;
    overall.assigned += 1;

    if (progressStatus === 'SUBMITTED') {
      bucket.completed += 1;
      overall.completed += 1;
    } else if (progressStatus === 'IN_PROGRESS') {
      bucket.inProgress += 1;
      overall.inProgress += 1;
    } else if (progressStatus === 'PENDING') {
      bucket.notStarted += 1;
      overall.notStarted += 1;
    }
  }

  return {
    overall,
    roles: summaryByRole,
  };
}

function percentage(completed: number, expected: number): number {
  return expected > 0 ? Number(((completed / expected) * 100).toFixed(2)) : 0;
}

function reportAssessmentMetrics(summary: {
  assigned: number;
  completed: number;
  inProgress: number;
  notStarted: number;
}) {
  return {
    expected: summary.assigned,
    completed: summary.completed,
    pending: summary.inProgress + summary.notStarted,
    inProgress: summary.inProgress,
    notStarted: summary.notStarted,
    completionPercentage: percentage(summary.completed, summary.assigned),
  };
}

function reportQuestionMetrics(
  entries: Array<Record<string, unknown>>,
  role?: 'PM' | 'BA' | 'LCI',
) {
  const selected = role ? entries.filter((entry) => entry.respondentRole === role) : entries;
  const totals = selected.reduce<{ expected: number; answered: number; unanswered: number }>(
    (result, entry) => {
      const progress = entry.progress as
        | {
            totalQuestions?: number;
            answeredQuestions?: number;
            remainingQuestions?: number;
          }
        | undefined;
      result.expected += progress?.totalQuestions ?? 0;
      result.answered += progress?.answeredQuestions ?? 0;
      result.unanswered += progress?.remainingQuestions ?? 0;
      return result;
    },
    { expected: 0, answered: 0, unanswered: 0 },
  );
  return {
    ...totals,
    completionPercentage: percentage(totals.answered, totals.expected),
  };
}

function reportCommentaryMetrics(entries: Array<Record<string, unknown>>) {
  const pmIds = new Set<string>();
  const pmIdsWithCommentary = new Set<string>();
  for (const entry of entries) {
    const targetPm = entry.targetPm as { id?: string } | null;
    if (!targetPm?.id) continue;
    pmIds.add(targetPm.id);
    if (entry.hasCommentary) pmIdsWithCommentary.add(targetPm.id);
  }
  return {
    hasAnyCommentary: pmIdsWithCommentary.size > 0,
    pmsWithCommentary: pmIdsWithCommentary.size,
    pmsWithoutCommentary: Math.max(pmIds.size - pmIdsWithCommentary.size, 0),
  };
}

function assessmentReportStats(entries: Array<Record<string, unknown>>) {
  const summary = summarizeCycleRosterEntries(entries);
  return {
    assessments: reportAssessmentMetrics(summary.overall),
    questions: reportQuestionMetrics(entries),
    roles: {
      PM: {
        assessments: reportAssessmentMetrics(summary.roles.PM),
        questions: reportQuestionMetrics(entries, RoleNames.PM),
      },
      BA: {
        assessments: reportAssessmentMetrics(summary.roles.BA),
        questions: reportQuestionMetrics(entries, RoleNames.BA),
      },
      LCI: {
        assessments: reportAssessmentMetrics(summary.roles.LCI),
        questions: reportQuestionMetrics(entries, RoleNames.LCI),
      },
    },
    commentaries: reportCommentaryMetrics(entries),
  };
}

function combineCycleReportEntries(
  cycles: Array<{ entries: Array<Record<string, unknown>> }>,
): Array<Record<string, unknown>> {
  return cycles.flatMap((cycle) => cycle.entries);
}

function cycleReportRecord(
  cycle: NonNullable<CycleRoster>,
  entries: Array<Record<string, unknown>>,
) {
  const stats = assessmentReportStats(entries);
  return {
    id: cycle.id,
    name: cycle.name,
    description: cycle.description,
    status: cycle.status,
    frequency: cycle.frequency,
    period: cycle.period,
    year: cycle.year,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    closedAt: cycle.closedAt,
    targetRoles: cycle.targetRoles,
    stakeholderRoles: ([RoleNames.BA, RoleNames.LCI] as const).filter(
      (role) => stats.roles[role].assessments.expected > 0,
    ),
    regions: cycle.regions.map(({ region }) => ({
      id: region.id,
      name: region.name,
      code: region.code,
    })),
    ...stats,
    links: {
      cycle: `${appConfig.apiPrefix}/assessment-cycles/${cycle.id}`,
      report: `${appConfig.apiPrefix}/assessment-attempts/reports/${cycle.id}`,
      reportStats: `${appConfig.apiPrefix}/assessment-attempts/reports/${cycle.id}/stats`,
      aggregation: `${appConfig.apiPrefix}/assessment-attempts/cycle/${cycle.id}/aggregation`,
    },
  };
}

function reportEntriesForQuery(
  cycle: NonNullable<CycleRoster>,
  query: Record<string, unknown>,
  scope: ActorScope,
) {
  return buildCycleRosterEntries(cycle, query, scope).filter((entry) => {
    if (typeof query.regionId !== 'string') return true;
    const targetPm = entry.targetPm as { regionId?: string | null } | null;
    return targetPm?.regionId === query.regionId;
  });
}

async function cycleReportRows(query: Record<string, unknown>, scope: ActorScope) {
  const isAdmin = Boolean(scope.actorRoles?.includes(RoleNames.ADMIN));
  const cycles = await AssessmentAttemptRepository.findCycleReportRosters(
    query,
    isAdmin ? undefined : scope.actorId,
  );
  return cycles
    .map((cycle) => {
      const entries = reportEntriesForQuery(
        cycle,
        typeof query.role === 'string'
          ? { role: query.role, regionId: query.regionId }
          : { regionId: query.regionId },
        scope,
      );
      return { cycle, entries };
    })
    .filter(({ entries }) => typeof query.role !== 'string' || entries.length > 0);
}

async function singleCycleReport(
  assessmentCycleId: string,
  query: Record<string, unknown>,
  scope: ActorScope,
) {
  const cycle = await AssessmentAttemptRepository.findCycleRoster(assessmentCycleId);
  if (!cycle) throw NotFoundError('Assessment cycle not found.');
  if (
    !scope.actorRoles?.includes(RoleNames.ADMIN) &&
    buildCycleRosterEntries(cycle, {}, scope).length === 0
  ) {
    throw ForbiddenError('Cannot access this assessment cycle report.');
  }
  return { cycle, entries: reportEntriesForQuery(cycle, query, scope) };
}

async function emitAttemptEvent(
  event:
    | 'ASSESSMENT_ATTEMPT_STARTED'
    | 'ASSESSMENT_ATTEMPT_UPDATED'
    | 'ASSESSMENT_ATTEMPT_SUBMITTED',
  attempt: IAssessmentAttempt,
  scope: ActorScope,
  newValue?: unknown,
): Promise<void> {
  await BackgroundJobService.emit(JobEvents[event], {
    actorId: scope.actorId,
    actorRole: scope.actorRoles?.[0],
    userId: attempt.userId,
    entityId: attempt.id,
    newValue,
    metadata: {
      assessmentCycleId: attempt.assessmentCycleId,
      targetPmId: attempt.targetPmId,
      status: attempt.status,
      audience: attempt.audience,
    },
  });
}

export const AssessmentAttemptService = {
  async startAssessmentAttempt(dto: StartAssessmentAttemptDto, scope: ActorScope) {
    const cycle = await AssessmentAttemptRepository.findCycleById(dto.assessmentCycleId);
    if (!cycle) throw NotFoundError('Assessment cycle not found.');
    const audience = resolveAudience(cycle as CycleWithStructure, dto, scope);
    const respondentRole = resolveRespondentRole(cycle as CycleWithStructure, scope, audience);
    assertEligible(cycle as CycleWithStructure, scope, audience, respondentRole);
    await assertTargetPmEligible(dto, scope, audience);
    const ownership =
      audience === 'STAKEHOLDER'
        ? await AssessmentAttemptRepository.findFeedbackRequest(
            dto.assessmentCycleId,
            scope.actorId,
            dto.targetPmId!,
          )
        : await AssessmentAttemptRepository.findParticipant(dto.assessmentCycleId, scope.actorId);
    if (!ownership) {
      throw ForbiddenError('You were not included when this assessment cycle was launched.');
    }
    const attemptOwnership: {
      audience: 'SELF' | 'STAKEHOLDER';
      respondentRole: RoleName;
      participantId?: string;
      feedbackRequestId?: string;
    } =
      audience === 'STAKEHOLDER'
        ? {
            audience,
            respondentRole,
            feedbackRequestId: ownership.id,
          }
        : {
            audience,
            respondentRole,
            participantId: ownership.id,
          };

    const existing = await AssessmentAttemptRepository.findAttemptByCycleUserAndTarget(
      dto.assessmentCycleId,
      scope.actorId,
      dto.targetPmId,
    );
    if (existing?.status === 'SUBMITTED') {
      throw ConflictError('Assessment attempt already submitted.');
    }
    if (existing) return existing;

    try {
      const created = await AssessmentAttemptRepository.createAttemptAndMarkStarted(
        dto,
        scope.actorId,
        attemptOwnership,
      );
      await emitAttemptEvent('ASSESSMENT_ATTEMPT_STARTED', created, scope, {
        assessmentCycleId: dto.assessmentCycleId,
        targetPmId: dto.targetPmId,
      });
      return created;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const duplicate = await AssessmentAttemptRepository.findAttemptByCycleUserAndTarget(
          dto.assessmentCycleId,
          scope.actorId,
          dto.targetPmId,
        );
        if (duplicate?.status === 'SUBMITTED') {
          throw ConflictError('Assessment attempt already submitted.');
        }
        if (duplicate) return duplicate;
      }
      throw error;
    }
  },

  async getMyAttempts(query: Record<string, unknown>, scope: ActorScope) {
    return AssessmentAttemptRepository.findAll({ ...query, userId: scope.actorId });
  },

  async getMyAttemptById(id: string, scope: ActorScope) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt) throw NotFoundError('Assessment attempt not found.');
    assertAttemptOwner(attempt, scope.actorId);
    return attempt;
  },

  async saveResponses(id: string, dto: SaveAssessmentResponsesDto, scope: ActorScope) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt?.assessmentCycle) throw NotFoundError('Assessment attempt not found.');
    assertAttemptOwner(attempt, scope.actorId);
    if (attempt.status !== 'IN_PROGRESS') {
      throw UnprocessableError('You cannot update a submitted assessment.');
    }
    assertCycleCanAcceptResponses(attempt.assessmentCycle as CycleWithStructure);

    const response = normalizeSingleResponse(dto);
    const questionMap = questionsById(
      attempt.assessmentCycle as CycleWithStructure,
      attempt.audience,
      attempt.respondentRole,
    );
    const question = ensureQuestionBelongsToCycle(response, questionMap);
    validateResponseForQuestion(response, question);

    const existing = existingResponsesByQuestion(attempt).get(response.cycleQuestionId);
    const unchangedResponse = sameResponseValue(existing, response);
    const reuseExistingAiState =
      attempt.audience !== 'STAKEHOLDER' && unchangedResponse && Boolean(existing);
    const currentFollowUps =
      attempt.audience === 'STAKEHOLDER'
        ? []
        : reuseExistingAiState
          ? aiFollowUpsFrom(existing).slice(0, aiConfig.maxFollowUps)
          : existing?.aiValidationStatus === 'EXHAUSTED_REVIEW_REQUIRED'
            ? aiFollowUpsFrom(existing).slice(0, aiConfig.maxFollowUps)
            : [];
    const aiValidation =
      attempt.audience === 'STAKEHOLDER'
        ? {
            aiValidationStatus: 'PASSED' as const,
            aiValidationSummary: 'AI validation is not required for stakeholder feedback.',
            confidenceScore: 100,
            discrepancyScore: 0,
            evidenceQuality: 'ADEQUATE' as const,
            reasonCode: 'CONSISTENT' as const,
            expectedEvidence: null,
            followUpQuestion: null,
          }
        : reuseExistingAiState
          ? {
              aiValidationStatus: reusableAiValidationStatus(existing?.aiValidationStatus),
              aiValidationSummary: existing?.aiValidationSummary ?? null,
              confidenceScore: null,
              discrepancyScore: null,
              evidenceQuality: null,
              reasonCode: null,
              expectedEvidence: null,
              followUpQuestion: null,
            }
          : await AssessmentAttemptAiService.validateQuestion({
              response,
              question,
              followUps: currentFollowUps,
              maxFollowUps: aiConfig.maxFollowUps,
            });
    const aiFollowUps = reuseExistingAiState
      ? currentFollowUps
      : aiValidation.aiValidationStatus === 'NEEDS_FOLLOW_UP' && aiValidation.followUpQuestion
        ? [
            ...currentFollowUps,
            createAiFollowUp(question, currentFollowUps.length, aiValidation.followUpQuestion),
          ]
        : currentFollowUps;
    const nextFollowUpQuestion = pendingAiFollowUp({ aiFollowUps });
    const updated = await AssessmentAttemptRepository.upsertResponse(id, response, {
      aiValidationStatus: aiValidation.aiValidationStatus,
      aiValidationSummary: aiValidation.aiValidationSummary,
      aiFollowUps,
    });
    const nextQuestion = updated?.assessmentCycle
      ? nextMainQuestion(updated, updated.assessmentCycle as CycleWithStructure)
      : null;
    await emitAttemptEvent('ASSESSMENT_ATTEMPT_UPDATED', updated, scope, {
      cycleQuestionId: response.cycleQuestionId,
      aiValidationStatus: aiValidation.aiValidationStatus,
      confidenceScore: aiValidation.confidenceScore,
      discrepancyScore: aiValidation.discrepancyScore,
      evidenceQuality: aiValidation.evidenceQuality,
      reasonCode: aiValidation.reasonCode,
      nextFollowUpQuestion,
      nextCycleQuestionId: nextQuestion?.id ?? null,
    });
    return updated;
  },

  async answerAiFollowUp(
    id: string,
    followUpId: string,
    dto: AnswerAiFollowUpDto,
    scope: ActorScope,
  ) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt?.assessmentCycle) throw NotFoundError('Assessment attempt not found.');
    assertAttemptOwner(attempt, scope.actorId);
    if (attempt.status !== 'IN_PROGRESS') {
      throw UnprocessableError('You cannot update a submitted assessment.');
    }
    assertCycleCanAcceptResponses(attempt.assessmentCycle as CycleWithStructure);

    const response = (attempt.responses ?? []).find((item) =>
      aiFollowUpsFrom(item).some((followUp) => followUp.id === followUpId),
    );
    if (!response) throw NotFoundError('AI follow-up question not found.');
    const followUps = aiFollowUpsFrom(response);
    const followUp = followUps.find((item) => item.id === followUpId);
    if (!followUp) throw NotFoundError('AI follow-up question not found.');
    if (followUp.status === 'ANSWERED') {
      throw UnprocessableError('AI follow-up question has already been answered.');
    }

    if (attempt.audience !== 'SELF') {
      throw NotFoundError('AI follow-up question not found.');
    }
    const questionMap = questionsById(
      attempt.assessmentCycle as CycleWithStructure,
      'SELF',
      attempt.respondentRole,
    );
    const question = questionMap.get(response.cycleQuestionId);
    if (!question) throw NotFoundError('Assessment question not found for AI follow-up.');

    const answeredFollowUps = followUps.map((item) =>
      item.id === followUpId
        ? {
            ...item,
            status: 'ANSWERED' as const,
            textValue: dto.textValue,
            answeredAt: new Date().toISOString(),
          }
        : item,
    );
    const aiValidation = await AssessmentAttemptAiService.validateQuestion({
      response: responseValueFromSavedResponse(response),
      question,
      followUps: answeredFollowUps.slice(0, aiConfig.maxFollowUps),
      maxFollowUps: aiConfig.maxFollowUps,
    });
    const currentFollowUps = answeredFollowUps.slice(0, aiConfig.maxFollowUps);
    const aiFollowUps =
      aiValidation.aiValidationStatus === 'NEEDS_FOLLOW_UP' && aiValidation.followUpQuestion
        ? [
            ...currentFollowUps,
            createAiFollowUp(question, currentFollowUps.length, aiValidation.followUpQuestion),
          ]
        : currentFollowUps;
    const nextFollowUpQuestion = pendingAiFollowUp({ aiFollowUps });
    const updated = await AssessmentAttemptRepository.updateResponseAiValidation(id, response.id, {
      aiValidationStatus: aiValidation.aiValidationStatus,
      aiValidationSummary: aiValidation.aiValidationSummary,
      aiFollowUps,
    });
    const nextQuestion = updated?.assessmentCycle
      ? nextMainQuestion(updated, updated.assessmentCycle as CycleWithStructure)
      : null;
    await emitAttemptEvent('ASSESSMENT_ATTEMPT_UPDATED', updated, scope, {
      cycleQuestionId: response.cycleQuestionId,
      aiValidationStatus: aiValidation.aiValidationStatus,
      confidenceScore: aiValidation.confidenceScore,
      discrepancyScore: aiValidation.discrepancyScore,
      evidenceQuality: aiValidation.evidenceQuality,
      reasonCode: aiValidation.reasonCode,
      answeredFollowUpId: followUpId,
      nextFollowUpQuestion,
      nextCycleQuestionId: nextQuestion?.id ?? null,
    });
    return updated;
  },

  async submitAttempt(id: string, scope: ActorScope) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt?.assessmentCycle) throw NotFoundError('Assessment attempt not found.');
    assertAttemptOwner(attempt, scope.actorId);
    if (attempt.status !== 'IN_PROGRESS') {
      throw ConflictError('Assessment attempt already submitted.');
    }
    assertCycleCanAcceptResponses(attempt.assessmentCycle as CycleWithStructure);

    const questionMap = questionsById(
      attempt.assessmentCycle as CycleWithStructure,
      attempt.audience,
      attempt.respondentRole,
    );
    const responseMap = new Map(
      (attempt.responses ?? []).map((response) => [response.cycleQuestionId, response]),
    );
    const missing: Array<{ id: string; questionText: string }> = [];

    for (const question of questionMap.values()) {
      const existing = responseMap.get(question.id);
      if (!existing) {
        if (question.isRequired)
          missing.push({ id: question.id, questionText: question.questionText });
        continue;
      }
      if (
        existing.aiValidationStatus !== 'PASSED' &&
        existing.aiValidationStatus !== 'EXHAUSTED_REVIEW_REQUIRED'
      ) {
        missing.push({ id: question.id, questionText: question.questionText });
        continue;
      }
      const valueDto = responseToValueDto(existing);
      if (!valueDto) {
        if (question.isRequired)
          missing.push({ id: question.id, questionText: question.questionText });
        continue;
      }
      validateResponseForQuestion(valueDto, question);
    }

    if (missing.length > 0) {
      throw UnprocessableError('Required questions are missing.', { missingQuestions: missing });
    }

    const responses = (attempt.responses ?? [])
      .map(responseToValueDto)
      .filter(Boolean) as AssessmentResponseValueDto[];
    const score = await buildSubmissionScore(
      responses,
      questionMap,
      attempt.audience === 'STAKEHOLDER',
    );

    const submitted = await AssessmentAttemptRepository.submitAttemptAndMarkOwnership(id, score);
    if (!submitted) throw ConflictError('Assessment attempt already submitted.');
    await BackgroundJobService.emit(JobEvents.SEND_EMAIL, {
      userId: submitted.userId,
      email: submitted.user?.email,
      firstName: submitted.user?.firstName,
      metadata: {
        email: {
          type: 'assessment_submitted',
          to: submitted.user?.email,
          firstName: submitted.user?.firstName ?? 'there',
          cycleName: submitted.assessmentCycle?.name,
          submissionDate: submitted.submittedAt?.toISOString().slice(0, 10),
          pmName: userFullName(submitted.targetPm),
          roleLabel: submitted.respondentRole ?? submitted.audience,
        },
      },
    });
    await emitAttemptEvent('ASSESSMENT_ATTEMPT_SUBMITTED', submitted, scope, score);
    return submitted;
  },

  async getAssessmentAttempts(query: Record<string, unknown>, scope: ActorScope) {
    return AssessmentAttemptRepository.findAll(scopedListQuery(query, scope));
  },

  async getAssessmentAttemptById(id: string, scope: ActorScope) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt) throw NotFoundError('Assessment attempt not found.');
    assertCanReadAttempt(attempt, scope);
    return attempt;
  },

  async getAssessmentAttemptResultBreakdown(id: string, scope: ActorScope) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt) throw NotFoundError('Assessment attempt not found.');
    assertCanReadAttempt(attempt, scope);

    const subjectPmId = attempt.targetPmId ?? attempt.userId;
    const [cycle, previousAttempt] = await Promise.all([
      AssessmentAttemptRepository.findCycleRoster(attempt.assessmentCycleId),
      AssessmentAttemptRepository.findLatestPreviousComparableAttempt({
        currentAttemptId: attempt.id,
        currentCycleId: attempt.assessmentCycleId,
        subjectPmId,
        audience: attempt.audience,
        respondentRole: attempt.respondentRole,
      }),
    ]);
    if (!cycle) {
      return {
        attempt,
        stakeholderAssessments: [],
        stakeholderSummary: null,
        previousAttempt,
        commentaryId: null,
      };
    }

    const stakeholderAssessments = buildCycleRosterEntries(
      cycle,
      {
        audience: 'STAKEHOLDER',
        targetPmId: subjectPmId,
      },
      scope,
    );
    const commentaryId =
      cycle.supervisorCommentaries
        ?.filter(
          (commentary) =>
            commentary.pmId === subjectPmId &&
            (scope.actorRoles?.includes(RoleNames.ADMIN) ||
              commentary.supervisorId === scope.actorId),
        )
        .map((commentary) => commentary.id)[0] ?? null;

    return {
      attempt,
      stakeholderAssessments,
      stakeholderSummary: summarizeCycleRosterEntries(stakeholderAssessments),
      previousAttempt,
      commentaryId,
    };
  },

  async getFeedbackAggregation(assessmentCycleId: string, scope: ActorScope) {
    if (!canReadReports(scope)) throw ForbiddenError('Cannot access feedback aggregation.');
    const resolvedCycleId = await AssessmentAttemptRepository.resolveCycleId(assessmentCycleId);
    if (!resolvedCycleId) throw NotFoundError('Assessment cycle or attempt not found.');
    const rows = await AssessmentAttemptRepository.findSubmittedFeedbackByCycle(resolvedCycleId);
    return aggregateFeedbackRows(rows, scope);
  },

  async getCycleProgress(assessmentCycleId: string, scope: ActorScope) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access cycle progress.');
    }
    const rows = await AssessmentAttemptRepository.findProgressAttemptsByCycle(assessmentCycleId);
    return summarizeProgressRows(rows, scope);
  },

  async getAssessmentCycleReports(query: Record<string, unknown>, scope: ActorScope) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access assessment cycle reports.');
    }
    const rows = await cycleReportRows(query, scope);
    const reports = rows.map(({ cycle, entries }) => cycleReportRecord(cycle, entries));
    return paginate(reports, query);
  },

  async getAssessmentCycleReportStats(query: Record<string, unknown>, scope: ActorScope) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access assessment cycle report statistics.');
    }
    const rows = await cycleReportRows(query, scope);
    const overallStats = assessmentReportStats(combineCycleReportEntries(rows));
    const byStatus = {
      ACTIVE: rows.filter(({ cycle }) => cycle.status === 'ACTIVE').length,
      CLOSED: rows.filter(({ cycle }) => cycle.status === 'CLOSED').length,
    };
    return {
      filters: {
        status: typeof query.status === 'string' ? query.status : null,
        regionId: typeof query.regionId === 'string' ? query.regionId : null,
        role: typeof query.role === 'string' ? query.role : null,
        search: typeof query.search === 'string' ? query.search : null,
      },
      cycles: {
        total: rows.length,
        active: byStatus.ACTIVE,
        closed: byStatus.CLOSED,
        byStatus,
      },
      ...overallStats,
    };
  },

  async getAssessmentCycleReportDetails(
    assessmentCycleId: string,
    query: Record<string, unknown>,
    scope: ActorScope,
  ) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access assessment cycle report details.');
    }
    const { cycle, entries } = await singleCycleReport(assessmentCycleId, query, scope);
    const paged = paginate(entries, query);
    return {
      data: {
        ...cycleReportRecord(cycle, entries),
        entries: paged.data,
      },
      meta: paged.meta,
    };
  },

  async getAssessmentCycleReportDetailsStats(
    assessmentCycleId: string,
    query: Record<string, unknown>,
    scope: ActorScope,
  ) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access assessment cycle report statistics.');
    }
    const { cycle, entries } = await singleCycleReport(assessmentCycleId, query, scope);
    const report = cycleReportRecord(cycle, entries);
    return {
      cycle: {
        id: report.id,
        name: report.name,
        status: report.status,
        targetRoles: report.targetRoles,
        stakeholderRoles: report.stakeholderRoles,
      },
      assessments: report.assessments,
      questions: report.questions,
      roles: report.roles,
      commentaries: report.commentaries,
    };
  },

  async getCycleSummary(
    assessmentCycleId: string,
    query: Record<string, unknown>,
    scope: ActorScope,
  ) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access cycle summary.');
    }
    const cycle = await AssessmentAttemptRepository.findCycleRoster(assessmentCycleId);
    if (!cycle) throw NotFoundError('Assessment cycle not found.');

    const entries = buildCycleRosterEntries(cycle, query, scope);
    return {
      filters: {
        audience: typeof query.audience === 'string' ? query.audience : null,
        role:
          typeof query.role === 'string'
            ? query.role
            : typeof query.respondentRole === 'string'
              ? query.respondentRole
              : null,
        targetPmId: typeof query.targetPmId === 'string' ? query.targetPmId : null,
        userId: typeof query.userId === 'string' ? query.userId : null,
        search: typeof query.search === 'string' ? query.search : null,
        progressStatus: typeof query.progressStatus === 'string' ? query.progressStatus : null,
      },
      ...summarizeCycleRosterEntries(entries),
    };
  },

  async getCycleRoster(
    assessmentCycleId: string,
    query: Record<string, unknown>,
    scope: ActorScope,
  ) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access cycle attempt roster.');
    }
    const cycle = await AssessmentAttemptRepository.findCycleRoster(assessmentCycleId);
    if (!cycle) throw NotFoundError('Assessment cycle not found.');

    const entries = buildCycleRosterEntries(cycle, query, scope);
    return paginate(entries, query);
  },
};
