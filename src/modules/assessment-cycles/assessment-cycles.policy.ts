import { RoleName, RoleNames } from '../../common/constants/app.constants';
import { ForbiddenError, UnprocessableError } from '../../common/errors/http.errors';
import {
  AssessableRoles,
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';

type MutableCycle = Pick<IAssessmentCycle, 'startDate' | 'endDate'> | CreateAssessmentCycleDto;

const activeStatuses = new Set<IAssessmentCycle['status']>(['ACTIVE']);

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
    if (existing.status === 'CLOSED') {
      throw ForbiddenError('Closed cycles cannot be updated.');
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

  },

  assertPublishable(existing: IAssessmentCycle): void {
    if (existing.status !== 'DRAFT') throw ForbiddenError('Only draft cycles can be published.');
    const now = new Date();
    if (now < existing.startDate) {
      throw UnprocessableError('Cycle cannot be published before its start date.');
    }
    if (existing.endDate < now) {
      throw UnprocessableError('Cycle cannot be published because its end date has passed.');
    }
    validateDateRange(existing);
  },

  assertWithdrawable(existing: IAssessmentCycle): void {
    if (existing.status !== 'ACTIVE') {
      throw ForbiddenError('Only active cycles can be withdrawn.');
    }
  },

  assertCompletable(existing: IAssessmentCycle): void {
    if (existing.status !== 'ACTIVE') {
      throw ForbiddenError('Only active cycles can be closed.');
    }
    if (existing.endDate >= new Date()) {
      throw UnprocessableError('An assessment cycle can only be closed after its end date.');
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
