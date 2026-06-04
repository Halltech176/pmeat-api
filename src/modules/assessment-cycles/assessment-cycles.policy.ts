import { ForbiddenError, UnprocessableError } from '../../common/errors/http.errors';
import {
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';

type MutableCycle = CreateAssessmentCycleDto | (UpdateAssessmentCycleDto & IAssessmentCycle);

const quarterRanges: Record<
  'Q1' | 'Q2' | 'Q3' | 'Q4',
  { start: [number, number]; end: [number, number] }
> = {
  Q1: { start: [0, 1], end: [2, 31] },
  Q2: { start: [3, 1], end: [5, 30] },
  Q3: { start: [6, 1], end: [8, 30] },
  Q4: { start: [9, 1], end: [11, 31] },
};

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day));
}

function utcMidnight(date: Date): Date {
  return utcDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function sameUtcDay(actual: Date, expected: Date): boolean {
  return utcMidnight(actual).getTime() === expected.getTime();
}

function assertOrdering(data: MutableCycle): void {
  if (data.startDate >= data.endDate) throw UnprocessableError('startDate must be before endDate');
  if (data.submissionStartDate < data.endDate) {
    throw UnprocessableError('submissionStartDate must be on or after endDate');
  }
  if (data.submissionStartDate >= data.submissionEndDate) {
    throw UnprocessableError('submissionStartDate must be before submissionEndDate');
  }
  if (data.reviewStartDate <= data.submissionEndDate) {
    throw UnprocessableError('reviewStartDate must be after submissionEndDate');
  }
  if (data.reviewStartDate >= data.reviewEndDate) {
    throw UnprocessableError('reviewStartDate must be before reviewEndDate');
  }
}

function assertFrequencyPeriod(data: MutableCycle): void {
  if (data.frequency === 'ANNUAL') {
    if (data.period !== 'ANNUAL')
      throw UnprocessableError('ANNUAL frequency must use ANNUAL period');
    if (
      !sameUtcDay(data.startDate, utcDate(data.year, 0, 1)) ||
      !sameUtcDay(data.endDate, utcDate(data.year, 11, 31))
    ) {
      throw UnprocessableError(
        'ANNUAL cycles must run from January 1 to December 31 of the given year',
      );
    }
  }

  if (data.frequency === 'QUARTERLY') {
    if (!['Q1', 'Q2', 'Q3', 'Q4'].includes(data.period)) {
      throw UnprocessableError('QUARTERLY frequency must use Q1, Q2, Q3, or Q4 period');
    }
    const range = quarterRanges[data.period as keyof typeof quarterRanges];
    if (
      !sameUtcDay(data.startDate, utcDate(data.year, range.start[0], range.start[1])) ||
      !sameUtcDay(data.endDate, utcDate(data.year, range.end[0], range.end[1]))
    ) {
      throw UnprocessableError('QUARTERLY cycle dates must exactly match the selected quarter');
    }
  }

  if (data.frequency === 'SPECIAL' && data.period !== 'SPECIAL') {
    throw UnprocessableError('SPECIAL frequency must use SPECIAL period');
  }
}

export const AssessmentCyclePolicy = {
  validateCycle(data: MutableCycle): void {
    assertOrdering(data);
    assertFrequencyPeriod(data);
  },

  mergeCycle(
    existing: IAssessmentCycle,
    dto: UpdateAssessmentCycleDto,
  ): IAssessmentCycle & UpdateAssessmentCycleDto {
    return { ...existing, ...dto };
  },

  assertEditable(existing: IAssessmentCycle, dto: UpdateAssessmentCycleDto): void {
    if (existing.status === 'CLOSED') throw UnprocessableError('CLOSED cycles are read-only');
    if (existing.status === 'CANCELLED') throw UnprocessableError('CANCELLED cycles are read-only');

    const attempted = Object.keys(dto);
    if (existing.status === 'ACTIVE') {
      const immutable = ['startDate', 'endDate', 'frequency', 'period', 'year'];
      const blocked = attempted.find((field) => immutable.includes(field));
      if (blocked) throw UnprocessableError(`ACTIVE cycles cannot update ${blocked}`);
    }
    if (existing.status === 'IN_REVIEW') {
      const blocked = attempted.find((field) =>
        [
          'submissionStartDate',
          'submissionEndDate',
          'frequency',
          'period',
          'year',
          'startDate',
          'endDate',
        ].includes(field),
      );
      if (blocked) throw UnprocessableError(`IN_REVIEW cycles cannot update ${blocked}`);
    }
  },

  assertDeletable(existing: IAssessmentCycle): void {
    if (existing.status === 'CLOSED') throw ForbiddenError('CLOSED cycles cannot be deleted');
    if (existing.status === 'ACTIVE' || existing.status === 'IN_REVIEW') {
      throw ForbiddenError('ACTIVE and IN_REVIEW cycles cannot be deleted');
    }
  },

  assertCanActivate(cycle: IAssessmentCycle): void {
    if (cycle.status !== 'DRAFT') throw UnprocessableError('Only DRAFT cycles can be activated');
  },

  assertCanStartReview(cycle: IAssessmentCycle): void {
    if (cycle.status !== 'ACTIVE') throw UnprocessableError('Only ACTIVE cycles can start review');
    if (cycle.submissionEndDate >= new Date()) {
      throw UnprocessableError('submissionEndDate must be in the past before review can start');
    }
  },

  assertCanClose(cycle: IAssessmentCycle): void {
    if (cycle.status !== 'IN_REVIEW')
      throw UnprocessableError('Only IN_REVIEW cycles can be closed');
  },

  assertCanCancel(cycle: IAssessmentCycle): void {
    if (cycle.status !== 'DRAFT' && cycle.status !== 'ACTIVE') {
      throw UnprocessableError('Only DRAFT or ACTIVE cycles can be cancelled');
    }
  },
};
