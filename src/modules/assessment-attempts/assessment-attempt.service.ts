import { randomUUID } from 'crypto';
import { RoleName, RoleNames } from '../../common/constants/app.constants';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../common/errors/http.errors';
import { appConfig } from '../../config';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { UserPolicy } from '../users/user.policy';
import { UserRepository } from '../users/user.repository';
import {
  AnswerAiFollowUpDto,
  AssessmentResponseValueDto,
  IAssessmentAttempt,
  IAssessmentAttemptResponse,
  SaveAssessmentResponsesDto,
  StartAssessmentAttemptDto,
  SupervisorReviewDto,
} from './assessment-attempt.dto';
import {
  AssessmentAttemptRepository,
  isUniqueConstraintError,
} from './assessment-attempt.repository';

const stakeholderRoles = new Set<string>([RoleNames.BA, RoleNames.LCI]);
const progressRoles = new Set<string>([RoleNames.ADMIN, RoleNames.SUPERVISOR]);
const MAX_AI_FOLLOW_UPS = 3;
const QUESTION_PASS_THRESHOLD = 60;
const followUpQuestionBank = [
  'What specific example supports the score you selected?',
  'What evidence from this cycle confirms this assessment?',
  'What outcome changed because of this behavior?',
  'What should the PM continue or change next cycle?',
  'Who else can verify this narrative evidence?',
] as const;

type ActorScope = {
  actorId: string;
  actorRoles?: RoleName[];
  regionId?: string | null;
};

type Question = {
  id: string;
  questionText: string;
  questionType: string;
  isRequired: boolean;
  minScore?: number | null;
  maxScore?: number | null;
  requiresNarrative?: boolean;
  options?: Array<{ value: string; score?: number | null }>;
};

type AiFollowUpQuestion = {
  id: string;
  source: 'AI';
  parentCycleQuestionId: string;
  questionText: string;
  questionType: 'TEXT';
  isRequired: true;
  order: number;
  status: 'PENDING' | 'ANSWERED';
  textValue: string | null;
  createdAt: string;
  answeredAt: string | null;
};

type CycleWithStructure = {
  id: string;
  status: string;
  startDate: Date;
  endDate: Date;
  regionId: string;
  targetRoles: RoleName[];
  sections?: Array<{ questions: Question[] }>;
};

function nowInWindow(cycle: Pick<CycleWithStructure, 'startDate' | 'endDate'>): boolean {
  const now = new Date();
  return cycle.startDate <= now && cycle.endDate >= now;
}

function assertCycleCanAcceptResponses(cycle: CycleWithStructure): void {
  if (cycle.status !== 'ACTIVE') throw UnprocessableError('Assessment cycle is not active.');
  if (!nowInWindow(cycle)) throw UnprocessableError('Assessment submission period has ended.');
}

function assertEligible(cycle: CycleWithStructure, scope: ActorScope): void {
  assertCycleCanAcceptResponses(cycle);
  if (!scope.regionId || scope.regionId !== cycle.regionId) {
    throw ForbiddenError('You are not eligible to take this assessment.');
  }
  if (!scope.actorRoles?.some((role) => cycle.targetRoles.includes(role))) {
    throw ForbiddenError('You are not eligible to take this assessment.');
  }
  if (!cycle.sections?.length || cycle.sections.some((section) => section.questions.length === 0)) {
    throw NotFoundError('Assessment cycle questionnaire not found.');
  }
}

function questionsById(cycle: CycleWithStructure): Map<string, Question> {
  const questions = cycle.sections?.flatMap((section) => section.questions) ?? [];
  return new Map(questions.map((question) => [question.id, question]));
}

function orderedQuestions(cycle: CycleWithStructure): Question[] {
  return cycle.sections?.flatMap((section) => section.questions) ?? [];
}

function providedValues(response: AssessmentResponseValueDto): string[] {
  return [
    response.ratingValue !== undefined ? 'ratingValue' : '',
    response.textValue !== undefined ? 'textValue' : '',
    response.booleanValue !== undefined ? 'booleanValue' : '',
    response.selectedOptionValue !== undefined ? 'selectedOptionValue' : '',
    response.selectedOptionValues !== undefined ? 'selectedOptionValues' : '',
  ].filter(Boolean);
}

function assertOnlyOneValue(response: AssessmentResponseValueDto): void {
  if (providedValues(response).length !== 1) {
    throw UnprocessableError('Invalid response type for question.');
  }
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
  assertOnlyOneValue(response);
  if (question.questionType === 'RATING') {
    if (response.ratingValue === undefined)
      throw UnprocessableError('Invalid response type for question.');
    const min = question.minScore ?? Number.MIN_SAFE_INTEGER;
    const max = question.maxScore ?? Number.MAX_SAFE_INTEGER;
    if (response.ratingValue < min || response.ratingValue > max) {
      throw UnprocessableError('Rating value is outside the allowed range.');
    }
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  if (question.questionType === 'TEXT') {
    if (response.textValue === undefined || response.textValue.trim().length === 0) {
      throw UnprocessableError('Invalid response type for question.');
    }
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  if (question.questionType === 'BOOLEAN') {
    if (response.booleanValue === undefined)
      throw UnprocessableError('Invalid response type for question.');
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  if (question.questionType === 'SINGLE_CHOICE') {
    if (!response.selectedOptionValue)
      throw UnprocessableError('Invalid response type for question.');
    assertOptionExists(question, response.selectedOptionValue);
    if (question.requiresNarrative && !response.narrativeEvidence?.trim()) {
      throw UnprocessableError('Narrative evidence is required for this question.');
    }
    return;
  }
  if (question.questionType === 'MULTIPLE_CHOICE') {
    if (!response.selectedOptionValues?.length) {
      throw UnprocessableError('Invalid response type for question.');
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
  textValue?: string | null;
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
  if (response.textValue !== null && response.textValue !== undefined) {
    return {
      cycleQuestionId: response.cycleQuestionId,
      textValue: response.textValue,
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

function requiresTargetPm(scope: ActorScope): boolean {
  return Boolean(scope.actorRoles?.some((role) => stakeholderRoles.has(role)));
}

async function assertTargetPmEligible(dto: StartAssessmentAttemptDto, scope: ActorScope) {
  if (!requiresTargetPm(scope)) return;
  if (!dto.targetPmId) throw UnprocessableError('targetPmId is required for stakeholder feedback.');
  const pm = await UserRepository.findById(dto.targetPmId);
  if (!pm) throw NotFoundError('Target PM not found.');
  UserPolicy.assertIsPm(pm, 'targetPmId must belong to a PM user');
  if (!scope.regionId || pm.regionId !== scope.regionId) {
    throw ForbiddenError('You can only submit feedback for PMs in your region.');
  }
  const assignment = await UserRepository.findPmAssignment(dto.targetPmId, scope.actorId);
  if (!assignment) {
    throw ForbiddenError('You can only submit feedback for PMs assigned to you.');
  }
}

function scoreForResponse(response: AssessmentResponseValueDto, question: Question): number | null {
  if (question.questionType === 'RATING') return response.ratingValue ?? null;
  if (question.questionType === 'SINGLE_CHOICE') {
    return (
      question.options?.find((option) => option.value === response.selectedOptionValue)?.score ??
      null
    );
  }
  if (question.questionType === 'MULTIPLE_CHOICE') {
    const selected = new Set(response.selectedOptionValues ?? []);
    const scores =
      question.options
        ?.filter((option) => selected.has(option.value))
        .map((option) => option.score ?? 0) ?? [];
    return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  }
  if (question.questionType === 'BOOLEAN') return response.booleanValue ? 1 : 0;
  return null;
}

function maxScoreForQuestion(question: Question): number {
  if (question.questionType === 'RATING') return question.maxScore ?? 0;
  if (question.options?.length) {
    return Math.max(...question.options.map((option) => option.score ?? 0));
  }
  if (question.questionType === 'BOOLEAN') return 1;
  return 0;
}

function normalizeSingleResponse(dto: SaveAssessmentResponsesDto): AssessmentResponseValueDto {
  return dto.response ?? dto.responses?.[0] ?? ({} as AssessmentResponseValueDto);
}

function responseValueFromSavedResponse(response: IAssessmentAttemptResponse): AssessmentResponseValueDto {
  return {
    cycleQuestionId: response.cycleQuestionId,
    ratingValue: response.ratingValue ?? undefined,
    textValue: response.textValue ?? undefined,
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
  return Array.isArray(response?.aiFollowUps)
    ? (response.aiFollowUps as AiFollowUpQuestion[])
    : [];
}

function pendingAiFollowUp(response?: Pick<IAssessmentAttemptResponse, 'aiFollowUps'> | null) {
  return aiFollowUpsFrom(response).find((followUp) => followUp.status === 'PENDING') ?? null;
}

function answeredAiFollowUps(followUps: AiFollowUpQuestion[]) {
  return followUps.filter(
    (followUp) => followUp.status === 'ANSWERED' && Boolean(followUp.textValue?.trim()),
  );
}

function nextMainQuestion(attempt: IAssessmentAttempt, cycle: CycleWithStructure): Question | null {
  const responseMap = existingResponsesByQuestion(attempt);
  for (const question of orderedQuestions(cycle)) {
    const response = responseMap.get(question.id);
    if (!response) return question;
    if (response.aiValidationStatus !== 'PASSED') return question;
  }
  return null;
}

function assertCanAnswerQuestion(
  response: AssessmentResponseValueDto,
  attempt: IAssessmentAttempt,
  cycle: CycleWithStructure,
): void {
  const current = nextMainQuestion(attempt, cycle);
  if (!current) throw ConflictError('All assessment questions have already passed AI validation.');
  if (response.cycleQuestionId !== current.id) {
    throw UnprocessableError('Answer the current assessment question before moving forward.', {
      currentCycleQuestionId: current.id,
    });
  }
}

function questionScorePercent(response: AssessmentResponseValueDto, question: Question): number {
  const score = scoreForResponse(response, question);
  const max = maxScoreForQuestion(question);
  if (score === null || max <= 0) return 100;
  return Number(((score / max) * 100).toFixed(2));
}

function narrativeQualityScore(
  response: AssessmentResponseValueDto,
  followUps: AiFollowUpQuestion[],
): number {
  const narrative = response.narrativeEvidence ?? response.textValue ?? '';
  const narrativeScore = Math.min(100, narrative.trim().length * 2);
  const answered = answeredAiFollowUps(followUps);
  const followUpScore = Math.min(
    100,
    answered.reduce((sum, item) => sum + (item.textValue?.trim().length ?? 0), 0),
  );
  return answered.length > 0 ? Math.round((narrativeScore + followUpScore) / 2) : narrativeScore;
}

function followUpQuestion(question: Question, count: number): string {
  const seed = [...question.id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return followUpQuestionBank[(seed + count) % followUpQuestionBank.length];
}

function createAiFollowUp(question: Question, existingCount: number): AiFollowUpQuestion {
  return {
    id: randomUUID(),
    source: 'AI',
    parentCycleQuestionId: question.id,
    questionText: followUpQuestion(question, existingCount),
    questionType: 'TEXT',
    isRequired: true,
    order: existingCount + 1,
    status: 'PENDING',
    textValue: null,
    createdAt: new Date().toISOString(),
    answeredAt: null,
  };
}

function mockAiValidateQuestion(
  response: AssessmentResponseValueDto,
  question: Question,
  followUps: AiFollowUpQuestion[] = [],
) {
  const existingFollowUps = followUps.slice(0, MAX_AI_FOLLOW_UPS);
  const answeredFollowUps = answeredAiFollowUps(existingFollowUps);
  const scorePercent = questionScorePercent(response, question);
  const evidencePercent = narrativeQualityScore(response, existingFollowUps);
  const thresholdScore = Math.round((scorePercent + evidencePercent) / 2);
  const needsFollowUp = thresholdScore < QUESTION_PASS_THRESHOLD;
  const exhaustedFollowUps = answeredFollowUps.length >= MAX_AI_FOLLOW_UPS;

  if (!needsFollowUp || exhaustedFollowUps) {
    return {
      aiValidationStatus: 'PASSED' as const,
      aiValidationSummary:
        exhaustedFollowUps && needsFollowUp
          ? 'Mock AI accepted this response after the maximum follow-up attempts were reached.'
          : 'Mock AI validation passed for this question.',
      aiFollowUps: existingFollowUps,
      thresholdScore,
      nextFollowUpQuestion: null,
    };
  }

  const aiFollowUps = pendingAiFollowUp({ aiFollowUps: existingFollowUps })
    ? existingFollowUps
    : [...existingFollowUps, createAiFollowUp(question, existingFollowUps.length)];
  const nextFollowUpQuestion = pendingAiFollowUp({ aiFollowUps });
  return {
    aiValidationStatus: 'NEEDS_FOLLOW_UP' as const,
    aiValidationSummary:
      'Mock AI found the selected answer and narrative evidence below the confidence threshold.',
    aiFollowUps,
    thresholdScore,
    nextFollowUpQuestion,
  };
}

function buildSubmissionScore(
  responses: AssessmentResponseValueDto[],
  questionMap: Map<string, Question>,
  scope: ActorScope,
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
  const isStakeholder = requiresTargetPm(scope);
  const needsFollowUp = !isStakeholder && averageScore < 60;
  return {
    totalScore,
    averageScore,
    maxScore,
    aiValidationStatus: needsFollowUp ? 'NEEDS_FOLLOW_UP' : 'PASSED',
    aiValidationSummary: needsFollowUp
      ? 'Mock AI validation flagged this submission for follow-up because the score is below the review threshold.'
      : 'Mock AI validation passed. Narrative evidence and score structure look usable for review.',
    aiFollowUpQuestions: needsFollowUp
      ? [
          'What specific evidence supports the lowest-rated area?',
          'What corrective action should be completed before the next cycle?',
        ]
      : [],
  } as const;
}

type SubmittedFeedbackRow = Awaited<
  ReturnType<typeof AssessmentAttemptRepository.findSubmittedFeedbackByCycle>
>[number];
type ProgressAttemptRow = Awaited<
  ReturnType<typeof AssessmentAttemptRepository.findProgressAttemptsByCycle>
>[number];

function assessmentUrl(cycleId: string, attemptId?: string): string {
  const params = new URLSearchParams({ cycleId });
  if (attemptId) params.set('attemptId', attemptId);
  return `${appConfig.frontendUrl}/assessments?${params.toString()}`;
}

function userFullName(user?: { firstName?: string; lastName?: string } | null): string {
  return [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'there';
}

async function supervisorEmailForAttempt(
  attempt: IAssessmentAttempt,
  type: 'assessment_started' | 'feedback_submitted',
) {
  const supervisedUser = attempt.targetPm ?? attempt.user;
  const supervisorId = supervisedUser?.supervisorId;
  if (!supervisorId) return undefined;
  const supervisor = await UserRepository.findById(supervisorId);
  if (!supervisor?.email) return undefined;
  return {
    userId: supervisor.id,
    type,
    to: supervisor.email,
    firstName: supervisor.firstName,
    pmName: userFullName(supervisedUser),
    submitterName: userFullName(attempt.user),
  };
}

function cycleDateText(date?: Date | null): string | undefined {
  return date?.toISOString().slice(0, 10);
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
      submittedFeedbackCount: number;
      totalScore: number;
      maxScore: number;
      averageScoreTotal: number;
    }
  >();

  for (const row of rows) {
    if (!row.targetPmId) continue;
    if (
      scope.actorRoles?.includes(RoleNames.SUPERVISOR) &&
      row.targetPm?.supervisorId !== scope.actorId
    ) {
      continue;
    }
    const current = grouped.get(row.targetPmId) ?? {
      targetPmId: row.targetPmId,
      targetPmName: userFullName(row.targetPm),
      submittedFeedbackCount: 0,
      totalScore: 0,
      maxScore: 0,
      averageScoreTotal: 0,
    };
    current.submittedFeedbackCount += 1;
    current.totalScore += row.totalScore ?? 0;
    current.maxScore += row.maxScore ?? 0;
    current.averageScoreTotal += row.averageScore ?? 0;
    grouped.set(row.targetPmId, current);
  }

  return [...grouped.values()].map((row) => ({
    targetPmId: row.targetPmId,
    targetPmName: row.targetPmName,
    submittedFeedbackCount: row.submittedFeedbackCount,
    averageScore:
      row.submittedFeedbackCount > 0
        ? Number((row.averageScoreTotal / row.submittedFeedbackCount).toFixed(2))
        : null,
    totalScore: row.totalScore,
    maxScore: row.maxScore,
  }));
}

function summarizeProgressRows(rows: ProgressAttemptRow[], scope: ActorScope) {
  const counts = new Map<string, { status: string; reviewStatus: string; count: number }>();
  let totalAttempts = 0;
  for (const row of rows) {
    if (
      scope.actorRoles?.includes(RoleNames.SUPERVISOR) &&
      row.targetPm?.supervisorId !== scope.actorId
    ) {
      continue;
    }
    totalAttempts += 1;
    const key = `${row.status}:${row.reviewStatus}`;
    const current = counts.get(key) ?? {
      status: row.status,
      reviewStatus: row.reviewStatus,
      count: 0,
    };
    current.count += 1;
    counts.set(key, current);
  }
  return { totalAttempts, breakdown: [...counts.values()] };
}

type AttemptNotificationEmail = {
  type: 'assessment_started' | 'feedback_submitted' | 'feedback_reviewed';
  userId?: string;
  to: string;
  firstName: string;
  pmName?: string;
  submitterName?: string;
  reviewerName?: string;
  reviewStatus?: string;
};

function attemptNotificationTitle(email: AttemptNotificationEmail): string {
  if (email.type === 'assessment_started') return 'Assessment attempt started';
  if (email.type === 'feedback_submitted') return 'Assessment submitted for review';
  return 'Supervisor review completed';
}

function readableReviewStatus(status?: string): string {
  if (!status) return 'completed';
  return status.toLowerCase().replace(/_/g, ' ');
}

function attemptNotificationMessage(
  email: AttemptNotificationEmail,
  attempt: IAssessmentAttempt,
): string {
  const cycleName = attempt.assessmentCycle?.name ?? 'this assessment cycle';
  const pmName = email.pmName ?? userFullName(attempt.targetPm ?? attempt.user);
  const submitterName = email.submitterName ?? userFullName(attempt.user);
  if (email.type === 'assessment_started') {
    return `${submitterName} started ${cycleName} for ${pmName}. Review action is not needed until the attempt is submitted and the cycle moves to review.`;
  }
  if (email.type === 'feedback_submitted') {
    return `${submitterName} submitted ${cycleName} for ${pmName}. You can review it when the assessment cycle is under review.`;
  }
  const reviewer = email.reviewerName ?? 'the supervisor';
  const status = readableReviewStatus(email.reviewStatus);
  return `${reviewer} marked your ${cycleName} feedback for ${pmName} as ${status}. Open the assessment to see the review details.`;
}

async function emitAttemptEvent(
  event:
    | 'ASSESSMENT_ATTEMPT_STARTED'
    | 'ASSESSMENT_ATTEMPT_UPDATED'
    | 'ASSESSMENT_ATTEMPT_SUBMITTED'
    | 'ASSESSMENT_ATTEMPT_REVIEWED',
  attempt: IAssessmentAttempt,
  scope: ActorScope,
  newValue?: unknown,
  email?: AttemptNotificationEmail,
): Promise<void> {
  const url = assessmentUrl(attempt.assessmentCycleId, attempt.id);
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
      reviewStatus: attempt.reviewStatus,
      email: email
        ? {
            ...email,
            assessmentUrl: url,
            cycleName: attempt.assessmentCycle?.name,
            startDate: cycleDateText(attempt.assessmentCycle?.startDate),
            endDate: cycleDateText(attempt.assessmentCycle?.endDate),
          }
        : undefined,
    },
  });
  if (email) {
    await BackgroundJobService.emit(JobEvents.SEND_NOTIFICATION, {
      metadata: {
        userId: email.userId ?? attempt.userId,
        actorId: scope.actorId,
        type: email.type,
        title: attemptNotificationTitle(email),
        message: attemptNotificationMessage(email, attempt),
        entityType: 'assessmentAttempt',
        entityId: attempt.id,
        actionUrl: url,
        metadata: {
          assessmentCycleId: attempt.assessmentCycleId,
          targetPmId: attempt.targetPmId,
          reviewStatus: email.reviewStatus,
          pmName: email.pmName,
        },
      },
    });
  }
}

export const AssessmentAttemptService = {
  async startAssessmentAttempt(dto: StartAssessmentAttemptDto, scope: ActorScope) {
    const cycle = await AssessmentAttemptRepository.findCycleById(dto.assessmentCycleId);
    if (!cycle) throw NotFoundError('Assessment cycle not found.');
    assertEligible(cycle as CycleWithStructure, scope);
    await assertTargetPmEligible(dto, scope);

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
      const created = await AssessmentAttemptRepository.createAttempt(dto, scope.actorId);
      const supervisorEmail = await supervisorEmailForAttempt(created, 'assessment_started');
      await emitAttemptEvent(
        'ASSESSMENT_ATTEMPT_STARTED',
        created,
        scope,
        {
          assessmentCycleId: dto.assessmentCycleId,
          targetPmId: dto.targetPmId,
        },
        supervisorEmail,
      );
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
    const questionMap = questionsById(attempt.assessmentCycle as CycleWithStructure);
    const cycle = attempt.assessmentCycle as CycleWithStructure;
    assertCanAnswerQuestion(response, attempt, cycle);
    const question = ensureQuestionBelongsToCycle(response, questionMap);
    validateResponseForQuestion(response, question);

    const existing = existingResponsesByQuestion(attempt).get(response.cycleQuestionId);
    const pendingFollowUp = pendingAiFollowUp(existing);
    if (existing?.aiValidationStatus === 'NEEDS_FOLLOW_UP' && pendingFollowUp) {
      throw UnprocessableError(
        'Answer the pending AI follow-up question before resubmitting this response.',
        {
          followUpQuestion: pendingFollowUp,
        },
      );
    }

    const ai = mockAiValidateQuestion(response, question, aiFollowUpsFrom(existing));
    const updated = await AssessmentAttemptRepository.upsertResponse(id, response, {
      aiValidationStatus: ai.aiValidationStatus,
      aiValidationSummary: ai.aiValidationSummary,
      aiFollowUps: ai.aiFollowUps,
    });
    const nextQuestion = updated?.assessmentCycle
      ? nextMainQuestion(updated, updated.assessmentCycle as CycleWithStructure)
      : null;
    await emitAttemptEvent('ASSESSMENT_ATTEMPT_UPDATED', updated, scope, {
      cycleQuestionId: response.cycleQuestionId,
      aiValidationStatus: ai.aiValidationStatus,
      thresholdScore: ai.thresholdScore,
      nextFollowUpQuestion: ai.nextFollowUpQuestion,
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

    const questionMap = questionsById(attempt.assessmentCycle as CycleWithStructure);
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
    const ai = mockAiValidateQuestion(responseValueFromSavedResponse(response), question, answeredFollowUps);
    const updated = await AssessmentAttemptRepository.updateResponseAiValidation(
      id,
      response.id,
      {
        aiValidationStatus: ai.aiValidationStatus,
        aiValidationSummary: ai.aiValidationSummary,
        aiFollowUps: ai.aiFollowUps,
      },
    );
    const nextQuestion = updated?.assessmentCycle
      ? nextMainQuestion(updated, updated.assessmentCycle as CycleWithStructure)
      : null;
    await emitAttemptEvent('ASSESSMENT_ATTEMPT_UPDATED', updated, scope, {
      cycleQuestionId: response.cycleQuestionId,
      aiValidationStatus: ai.aiValidationStatus,
      thresholdScore: ai.thresholdScore,
      answeredFollowUpId: followUpId,
      nextFollowUpQuestion: ai.nextFollowUpQuestion,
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

    const questionMap = questionsById(attempt.assessmentCycle as CycleWithStructure);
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
      if (existing.aiValidationStatus !== 'PASSED') {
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
    const score = buildSubmissionScore(responses, questionMap, scope);

    const submitted = await AssessmentAttemptRepository.submitAttempt(id, score);
    const supervisorEmail = await supervisorEmailForAttempt(submitted, 'feedback_submitted');
    await emitAttemptEvent(
      'ASSESSMENT_ATTEMPT_SUBMITTED',
      submitted,
      scope,
      score,
      supervisorEmail,
    );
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

  async reviewAssessmentAttempt(id: string, dto: SupervisorReviewDto, scope: ActorScope) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt) throw NotFoundError('Assessment attempt not found.');
    if (attempt.status !== 'SUBMITTED') {
      throw UnprocessableError('Only submitted feedback can be reviewed.');
    }
    if (attempt.assessmentCycle?.status !== 'UNDER_REVIEW') {
      throw UnprocessableError(
        'Supervisor review is available only after the assessment cycle closes.',
      );
    }
    const supervisedUser = attempt.targetPm ?? attempt.user;
    if (!scope.actorRoles?.includes(RoleNames.ADMIN)) {
      if (
        !scope.actorRoles?.includes(RoleNames.SUPERVISOR) ||
        supervisedUser?.supervisorId !== scope.actorId
      ) {
        throw ForbiddenError('Only the PM supervisor can review this feedback.');
      }
    }
    const reviewed = await AssessmentAttemptRepository.reviewAttempt(id, scope.actorId, dto);
    await emitAttemptEvent(
      'ASSESSMENT_ATTEMPT_REVIEWED',
      reviewed,
      scope,
      dto,
      reviewed.user?.email
        ? {
            type: 'feedback_reviewed',
            to: reviewed.user.email,
            firstName: reviewed.user.firstName,
            pmName: userFullName(reviewed.targetPm ?? reviewed.user),
            reviewerName: userFullName(reviewed.reviewedBy),
            reviewStatus: reviewed.reviewStatus,
          }
        : undefined,
    );
    return reviewed;
  },

  async getFeedbackAggregation(assessmentCycleId: string, scope: ActorScope) {
    if (!canReadReports(scope)) throw ForbiddenError('Cannot access feedback aggregation.');
    const rows = await AssessmentAttemptRepository.findSubmittedFeedbackByCycle(assessmentCycleId);
    return aggregateFeedbackRows(rows, scope);
  },

  async getCycleProgress(assessmentCycleId: string, scope: ActorScope) {
    if (!canReadReports(scope)) {
      throw ForbiddenError('Cannot access cycle progress.');
    }
    const rows = await AssessmentAttemptRepository.findProgressAttemptsByCycle(assessmentCycleId);
    return summarizeProgressRows(rows, scope);
  },
};
