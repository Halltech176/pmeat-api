import { RoleName, RoleNames } from '../../common/constants/app.constants';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../common/errors/http.errors';
import { UserPolicy } from '../users/user.policy';
import {
  AssessmentResponseValueDto,
  IAssessmentAttempt,
  SaveAssessmentResponsesDto,
  StartAssessmentAttemptDto,
} from './assessment-attempt.dto';
import {
  AssessmentAttemptRepository,
  isUniqueConstraintError,
} from './assessment-attempt.repository';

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
  options?: Array<{ value: string }>;
};

type CycleWithTemplate = {
  id: string;
  status: string;
  startDate: Date;
  endDate: Date;
  regionId: string;
  targetRoles: RoleName[];
  assessmentTemplate?: {
    id: string;
    isActive: boolean;
    sections: Array<{ questions: Question[] }>;
  } | null;
};

function nowInWindow(cycle: Pick<CycleWithTemplate, 'startDate' | 'endDate'>): boolean {
  const now = new Date();
  return cycle.startDate <= now && cycle.endDate >= now;
}

function assertCycleCanAcceptResponses(cycle: CycleWithTemplate): void {
  if (cycle.status !== 'ACTIVE') throw UnprocessableError('Assessment cycle is not active.');
  if (!nowInWindow(cycle)) throw UnprocessableError('Assessment submission period has ended.');
}

function assertEligible(cycle: CycleWithTemplate, scope: ActorScope): void {
  assertCycleCanAcceptResponses(cycle);
  if (!scope.regionId || scope.regionId !== cycle.regionId) {
    throw ForbiddenError('You are not eligible to take this assessment.');
  }
  if (!scope.actorRoles?.some((role) => cycle.targetRoles.includes(role))) {
    throw ForbiddenError('You are not eligible to take this assessment.');
  }
  if (!cycle.assessmentTemplate || !cycle.assessmentTemplate.isActive) {
    throw NotFoundError('Assessment template not found or inactive.');
  }
}

function questionsById(cycle: CycleWithTemplate): Map<string, Question> {
  const questions =
    cycle.assessmentTemplate?.sections.flatMap((section) => section.questions) ?? [];
  return new Map(questions.map((question) => [question.id, question]));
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
    return;
  }
  if (question.questionType === 'TEXT') {
    if (response.textValue === undefined || response.textValue.trim().length === 0) {
      throw UnprocessableError('Invalid response type for question.');
    }
    return;
  }
  if (question.questionType === 'BOOLEAN') {
    if (response.booleanValue === undefined)
      throw UnprocessableError('Invalid response type for question.');
    return;
  }
  if (question.questionType === 'SINGLE_CHOICE') {
    if (!response.selectedOptionValue)
      throw UnprocessableError('Invalid response type for question.');
    assertOptionExists(question, response.selectedOptionValue);
    return;
  }
  if (question.questionType === 'MULTIPLE_CHOICE') {
    if (!response.selectedOptionValues?.length) {
      throw UnprocessableError('Invalid response type for question.');
    }
    for (const value of response.selectedOptionValues) assertOptionExists(question, value);
    return;
  }
  throw UnprocessableError('Invalid response type for question.');
}

function ensureQuestionBelongsToCycle(
  response: AssessmentResponseValueDto,
  questionMap: Map<string, Question>,
): Question {
  const question = questionMap.get(response.questionId);
  if (!question) throw UnprocessableError('Question does not belong to this assessment template.');
  return question;
}

function responseToValueDto(response: {
  questionId: string;
  ratingValue?: number | null;
  textValue?: string | null;
  booleanValue?: boolean | null;
  selectedOptionValue?: string | null;
  selectedOptionValues?: string[];
}): AssessmentResponseValueDto | null {
  if (response.ratingValue !== null && response.ratingValue !== undefined) {
    return { questionId: response.questionId, ratingValue: response.ratingValue };
  }
  if (response.textValue !== null && response.textValue !== undefined) {
    return { questionId: response.questionId, textValue: response.textValue };
  }
  if (response.booleanValue !== null && response.booleanValue !== undefined) {
    return { questionId: response.questionId, booleanValue: response.booleanValue };
  }
  if (response.selectedOptionValue) {
    return { questionId: response.questionId, selectedOptionValue: response.selectedOptionValue };
  }
  if (response.selectedOptionValues?.length) {
    return { questionId: response.questionId, selectedOptionValues: response.selectedOptionValues };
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
    attempt.user?.supervisorId === scope.actorId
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

export const AssessmentAttemptService = {
  async startAssessmentAttempt(dto: StartAssessmentAttemptDto, scope: ActorScope) {
    const cycle = await AssessmentAttemptRepository.findCycleById(dto.assessmentCycleId);
    if (!cycle) throw NotFoundError('Assessment cycle not found.');
    assertEligible(cycle as CycleWithTemplate, scope);

    const existing = await AssessmentAttemptRepository.findAttemptByCycleAndUser(
      dto.assessmentCycleId,
      scope.actorId,
    );
    if (existing?.status === 'SUBMITTED') {
      throw ConflictError('Assessment attempt already submitted.');
    }
    if (existing) return existing;

    try {
      return await AssessmentAttemptRepository.createAttempt(dto, scope.actorId);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const duplicate = await AssessmentAttemptRepository.findAttemptByCycleAndUser(
          dto.assessmentCycleId,
          scope.actorId,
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
    assertCycleCanAcceptResponses(attempt.assessmentCycle as CycleWithTemplate);

    const questionMap = questionsById(attempt.assessmentCycle as CycleWithTemplate);
    for (const response of dto.responses) {
      const question = ensureQuestionBelongsToCycle(response, questionMap);
      validateResponseForQuestion(response, question);
    }

    return AssessmentAttemptRepository.upsertResponses(id, dto.responses);
  },

  async submitAttempt(id: string, scope: ActorScope) {
    const attempt = await AssessmentAttemptRepository.findById(id);
    if (!attempt?.assessmentCycle) throw NotFoundError('Assessment attempt not found.');
    assertAttemptOwner(attempt, scope.actorId);
    if (attempt.status !== 'IN_PROGRESS') {
      throw ConflictError('Assessment attempt already submitted.');
    }
    assertCycleCanAcceptResponses(attempt.assessmentCycle as CycleWithTemplate);

    const questionMap = questionsById(attempt.assessmentCycle as CycleWithTemplate);
    const responseMap = new Map(
      (attempt.responses ?? []).map((response) => [response.questionId, response]),
    );
    const missing: Array<{ id: string; questionText: string }> = [];

    for (const question of questionMap.values()) {
      const existing = responseMap.get(question.id);
      if (!existing) {
        if (question.isRequired)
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

    return AssessmentAttemptRepository.submitAttempt(id);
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
};
