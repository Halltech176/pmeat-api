import { RoleName, RoleNames } from '../../common/constants/app.constants';
import { ForbiddenError, UnprocessableError } from '../../common/errors/http.errors';
import {
  AssessableRoles,
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';

type MutableCycle = Pick<IAssessmentCycle, 'startDate' | 'endDate'> | CreateAssessmentCycleDto;

const activeStatuses = new Set<IAssessmentCycle['status']>(['SCHEDULED', 'ACTIVE', 'UNDER_REVIEW']);

function validateDateRange(data: MutableCycle): void {
  if (data.startDate >= data.endDate) {
    throw UnprocessableError('Start date must be before end date.');
  }
  if ('reviewEndDate' in data && data.reviewEndDate && data.reviewEndDate <= data.endDate) {
    throw UnprocessableError('Review end date must be after the assessment end date.');
  }
}

function attempted(dto: UpdateAssessmentCycleDto, fields: string[]): string | undefined {
  return Object.keys(dto).find((field) => fields.includes(field));
}

export const AssessmentCyclePolicy = {
  activeStatuses,

  validateCycle(data: MutableCycle): void {
    validateDateRange(data);
  },

  mergeCycle(existing: IAssessmentCycle, dto: UpdateAssessmentCycleDto): IAssessmentCycle {
    return { ...existing, ...dto } as IAssessmentCycle;
  },

  assertEditable(existing: IAssessmentCycle, dto: UpdateAssessmentCycleDto): void {
    if (existing.status === 'COMPLETED') {
      throw ForbiddenError('Completed cycles cannot be updated.');
    }
    if (existing.status === 'CANCELLED') {
      throw ForbiddenError('Cancelled cycles cannot be updated.');
    }
    if (existing.status !== 'DRAFT' && attempted(dto, ['creationMode'])) {
      throw UnprocessableError('Only draft cycles can update creationMode');
    }

    if (existing.status === 'ACTIVE') {
      const blocked = attempted(dto, [
        'classificationThresholds',
        'creationMode',
        'sections',
        'targetRoles',
        'period',
        'year',
        'startDate',
        'regionIds',
      ]);
      if (blocked) throw UnprocessableError(`ACTIVE cycles cannot update ${blocked}`);
    }

    if (existing.status === 'UNDER_REVIEW') {
      const blocked = attempted(dto, [
        'startDate',
        'endDate',
        'period',
        'year',
        'classificationThresholds',
        'creationMode',
        'sections',
        'targetRoles',
        'reviewEndDate',
        'regionIds',
      ]);
      if (blocked) throw UnprocessableError(`UNDER_REVIEW cycles cannot update ${blocked}`);
    }
  },

  assertPublishable(existing: IAssessmentCycle): void {
    if (existing.status !== 'DRAFT') throw ForbiddenError('Only draft cycles can be published.');
    if (existing.endDate <= new Date()) {
      throw UnprocessableError('Cycle cannot be published because its end date has passed.');
    }
    validateDateRange(existing);
  },

  publishedStatus(
    cycle: Pick<IAssessmentCycle, 'startDate' | 'endDate'>,
  ): IAssessmentCycle['status'] {
    const now = new Date();
    if (now < cycle.startDate) return 'SCHEDULED';
    if (now <= cycle.endDate) return 'ACTIVE';
    return 'UNDER_REVIEW';
  },

  assertWithdrawable(existing: IAssessmentCycle): void {
    if (!['SCHEDULED', 'ACTIVE'].includes(existing.status)) {
      throw ForbiddenError('Only scheduled or active cycles can be withdrawn.');
    }
  },

  assertCancellable(existing: IAssessmentCycle): void {
    if (!['DRAFT', 'SCHEDULED', 'ACTIVE'].includes(existing.status)) {
      throw ForbiddenError('Only draft, scheduled, or active cycles can be cancelled.');
    }
  },

  assertCompletable(existing: IAssessmentCycle): void {
    if (existing.status !== 'UNDER_REVIEW') {
      throw ForbiddenError('Only under-review cycles can be completed.');
    }
  },

  assertReviewable(existing: IAssessmentCycle): void {
    if (existing.status !== 'ACTIVE') {
      throw ForbiddenError('Only active cycles can be moved under review.');
    }
  },

  assertEligible(cycle: IAssessmentCycle, user: { roles: RoleName[] }): void {
    if (cycle.status !== 'ACTIVE') throw ForbiddenError('Cycle is not active.');
    if (!user.roles.some((role) => cycle.targetRoles.includes(role))) {
      throw ForbiddenError('You are not eligible for this assessment cycle.');
    }
  },

  assertAssessableRoles(roles: RoleName[]): void {
    const allowed = new Set<RoleName>(AssessableRoles);
    if (roles.length === 0 || roles.some((role) => !allowed.has(role))) {
      throw UnprocessableError('Target roles must contain only valid assessment-taking roles.');
    }
    if (!roles.includes(RoleNames.PM)) {
      throw UnprocessableError('PM must be included in targetRoles for every assessment cycle.');
    }
  },

  assertDraftTargetRoles(roles: RoleName[]): void {
    const allowed = new Set<RoleName>(AssessableRoles);
    if (roles.some((role) => !allowed.has(role))) {
      throw UnprocessableError('Target roles must contain only valid assessment-taking roles.');
    }
    if (new Set(roles).size !== roles.length) {
      throw UnprocessableError('Target roles must be unique.');
    }
  },
};
