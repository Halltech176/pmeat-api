import { IAssessmentAttempt } from './assessment-attempt.dto';

export function serializeAssessmentAttempt(attempt: IAssessmentAttempt): IAssessmentAttempt;
export function serializeAssessmentAttempt(attempt: null): null;
export function serializeAssessmentAttempt(
  attempt: IAssessmentAttempt | null,
): IAssessmentAttempt | null {
  return attempt;
}

export function serializeAssessmentAttempts(attempts: IAssessmentAttempt[]): IAssessmentAttempt[] {
  return attempts.map((attempt) => serializeAssessmentAttempt(attempt));
}
