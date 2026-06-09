import { IAssessmentAttempt } from './assessment-attempt.dto';
import { serializeUser } from '../users/user.serializer';

function serializeQuestion(question: Record<string, unknown>) {
  return {
    ...question,
    options: Array.isArray(question.options)
      ? question.options.map((option) => {
          const { score: _score, ...safeOption } = option as Record<string, unknown>;
          return safeOption;
        })
      : question.options,
  };
}

function serializeAssessmentCycle(cycle: unknown) {
  if (!cycle || typeof cycle !== 'object') return cycle;
  const source = cycle as Record<string, unknown>;
  const template = source.assessmentTemplate as Record<string, unknown> | undefined;
  return {
    ...source,
    assessmentTemplate: template
      ? {
          ...template,
          sections: Array.isArray(template.sections)
            ? template.sections.map((section) => {
                const sectionObject = section as Record<string, unknown>;
                return {
                  ...sectionObject,
                  questions: Array.isArray(sectionObject.questions)
                    ? sectionObject.questions.map((question) =>
                        serializeQuestion(question as Record<string, unknown>),
                      )
                    : sectionObject.questions,
                };
              })
            : template.sections,
        }
      : template,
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

export function serializeAssessmentAttempt(attempt: IAssessmentAttempt): IAssessmentAttempt;
export function serializeAssessmentAttempt(attempt: null): null;
export function serializeAssessmentAttempt(
  attempt: IAssessmentAttempt | null,
): IAssessmentAttempt | null {
  if (!attempt) return null;
  return {
    ...attempt,
    user: attempt.user ? (serializeUser(attempt.user) as never) : attempt.user,
    targetPm: attempt.targetPm ? (serializeUser(attempt.targetPm) as never) : attempt.targetPm,
    reviewedBy: attempt.reviewedBy
      ? (serializeUser(attempt.reviewedBy) as never)
      : attempt.reviewedBy,
    assessmentCycle: serializeAssessmentCycle(attempt.assessmentCycle) as never,
    responses: attempt.responses?.map((response) => serializeResponse(response) as never),
  };
}

export function serializeAssessmentAttempts(attempts: IAssessmentAttempt[]): IAssessmentAttempt[] {
  return attempts.map((attempt) => serializeAssessmentAttempt(attempt));
}
