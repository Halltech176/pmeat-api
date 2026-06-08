import { RoleName } from '../../common/constants/app.constants';
import { ConflictError, NotFoundError, UnprocessableError } from '../../common/errors/http.errors';
import { appConfig } from '../../config';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvent, JobEvents } from '../../jobs/job.types';
import { RegionService } from '../regions/region.service';
import {
  CancelAssessmentCycleDto,
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';
import { AssessmentCyclePolicy } from './assessment-cycles.policy';
import { AssessmentCycleRepository, isUniqueConstraintError } from './assessment-cycles.repository';

type ActorScope = {
  actorId: string;
  actorRoles?: RoleName[];
  regionId?: string | null;
};

type CycleEmailRecipient = {
  id: string;
  email: string;
  firstName: string;
};

async function getExisting(id: string): Promise<IAssessmentCycle> {
  await AssessmentCycleRepository.syncPublishedStatuses();
  const cycle = await AssessmentCycleRepository.findById(id);
  if (!cycle) throw NotFoundError('Assessment cycle not found.');
  return cycle;
}

async function requiredDefaultRegionId(): Promise<string> {
  const region = await RegionService.getDefaultRegion();
  if (!region) throw NotFoundError('Default region not found.');
  return region.id;
}

async function assertTemplateActive(assessmentTemplateId: string): Promise<void> {
  const template = await AssessmentCycleRepository.findTemplateById(assessmentTemplateId);
  if (!template || !template.isActive) {
    throw NotFoundError('Assessment template not found or inactive.');
  }
  if (
    !template.sections?.length ||
    template.sections.some((section) => section.questions.length === 0)
  ) {
    throw UnprocessableError(
      'Assessment template must have at least one section and one question before use.',
    );
  }
}

async function assertNoOverlap(cycle: {
  id?: string;
  regionId: string;
  assessmentTemplateId: string;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
}): Promise<void> {
  const overlap = await AssessmentCycleRepository.findOverlapping(cycle);
  if (overlap) {
    throw ConflictError(
      'An overlapping assessment cycle already exists for one or more target roles.',
    );
  }
}

async function emitCycleEvent(
  event: JobEvent,
  actorId: string,
  entityId: string,
  oldValue?: unknown,
  newValue?: unknown,
): Promise<void> {
  await BackgroundJobService.emit(event, {
    actorId,
    entityId,
    oldValue,
    newValue,
    metadata: { entityType: 'assessmentCycle' },
  });
}

function assessmentUrl(cycleId: string): string {
  return `${appConfig.frontendUrl}/assessments?cycleId=${encodeURIComponent(cycleId)}`;
}

function dateText(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function emitCycleEmail(
  type: 'assessment_assigned' | 'assessment_reminder',
  cycle: IAssessmentCycle,
  recipient: CycleEmailRecipient,
): Promise<void> {
  await BackgroundJobService.emit(JobEvents.SEND_EMAIL, {
    userId: recipient.id,
    email: recipient.email,
    firstName: recipient.firstName,
    metadata: {
      email: {
        type,
        to: recipient.email,
        firstName: recipient.firstName,
        assessmentUrl: assessmentUrl(cycle.id),
        cycleName: cycle.name,
        startDate: dateText(cycle.startDate),
        endDate: dateText(cycle.endDate),
      },
    },
  });
}

async function notifyTargetUsers(cycle: IAssessmentCycle): Promise<number> {
  const users = await AssessmentCycleRepository.findTargetUsers(cycle);
  for (const user of users) await emitCycleEmail('assessment_assigned', cycle, user);
  return users.length;
}

async function validateReadyForScheduling(cycle: {
  id?: string;
  regionId: string;
  assessmentTemplateId: string;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
}) {
  AssessmentCyclePolicy.validateCycle(cycle);
  AssessmentCyclePolicy.assertAssessableRoles(cycle.targetRoles);
  await assertTemplateActive(cycle.assessmentTemplateId);
  await assertNoOverlap(cycle);
}

async function validateDraft(cycle: {
  assessmentTemplateId: string;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
}) {
  AssessmentCyclePolicy.validateCycle(cycle);
  AssessmentCyclePolicy.assertAssessableRoles(cycle.targetRoles);
  await assertTemplateActive(cycle.assessmentTemplateId);
}

export const AssessmentCycleService = {
  async createAssessmentCycle(dto: CreateAssessmentCycleDto, actorId: string) {
    const regionId = await requiredDefaultRegionId();
    await validateDraft(dto);

    try {
      const cycle = await AssessmentCycleRepository.create({
        ...dto,
        regionId,
        createdById: actorId,
      });
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CREATED, actorId, cycle.id, undefined, cycle);
      return cycle;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw ConflictError('Assessment cycle already exists.');
      }
      throw error;
    }
  },

  async getAssessmentCycles(query: Record<string, unknown>) {
    await AssessmentCycleRepository.syncPublishedStatuses();
    return AssessmentCycleRepository.findAll(query);
  },

  getAssessmentCycleById(id: string) {
    return getExisting(id);
  },

  async updateAssessmentCycle(id: string, dto: UpdateAssessmentCycleDto, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertEditable(existing, dto);
    const next = AssessmentCyclePolicy.mergeCycle(existing, dto);
    AssessmentCyclePolicy.validateCycle(next);
    if (dto.targetRoles) AssessmentCyclePolicy.assertAssessableRoles(dto.targetRoles);
    if (dto.assessmentTemplateId) await assertTemplateActive(dto.assessmentTemplateId);

    if (
      dto.startDate ||
      dto.endDate ||
      dto.assessmentTemplateId ||
      dto.targetRoles ||
      ['SCHEDULED', 'ACTIVE', 'UNDER_REVIEW'].includes(existing.status)
    ) {
      if (existing.status !== 'DRAFT') {
        await assertNoOverlap({
          id: existing.id,
          regionId: existing.regionId,
          assessmentTemplateId: next.assessmentTemplateId,
          targetRoles: next.targetRoles,
          startDate: next.startDate,
          endDate: next.endDate,
        });
      }
    }

    try {
      const updated = await AssessmentCycleRepository.update(id, { ...dto, updatedById: actorId });
      if (!updated) throw NotFoundError('Assessment cycle not found.');
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_UPDATED, actorId, id, existing, updated);
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error)) throw ConflictError('Assessment cycle already exists.');
      throw error;
    }
  },

  async publishAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertPublishable(existing);
    await validateReadyForScheduling(existing);

    const status = AssessmentCyclePolicy.publishedStatus(existing);
    const published = await AssessmentCycleRepository.publish(id, actorId, status);
    if (!published) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_PUBLISHED, actorId, id, existing, published);
    await notifyTargetUsers(published);
    return published;
  },

  async cancelAssessmentCycle(id: string, dto: CancelAssessmentCycleDto, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertCancellable(existing);
    const cancelled = await AssessmentCycleRepository.cancel(id, actorId, dto);
    if (!cancelled) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CANCELLED, actorId, id, existing, cancelled);
    return cancelled;
  },

  async completeAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertCompletable(existing);
    const completed = await AssessmentCycleRepository.complete(id, actorId);
    if (!completed) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_COMPLETED, actorId, id, existing, completed);
    return completed;
  },

  async deleteAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    if (existing.status !== 'DRAFT') {
      throw UnprocessableError('Only draft cycles can be deleted.');
    }
    const deleted = await AssessmentCycleRepository.softDelete(id);
    if (!deleted) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_DELETED, actorId, id, existing, deleted);
    return deleted;
  },

  async getActiveAssessmentCyclesForUser(scope: ActorScope) {
    await AssessmentCycleRepository.syncPublishedStatuses();
    if (!scope.regionId) return { data: [], meta: { total: 0 } };
    const roles = scope.actorRoles ?? [];
    const data = await AssessmentCycleRepository.findActiveForUser({
      regionId: scope.regionId,
      roles,
    });
    return { data, meta: { total: data.length } };
  },

  async sendPendingAssessmentReminders(now = new Date()) {
    await AssessmentCycleRepository.syncPublishedStatuses(now);
    const cycles = await AssessmentCycleRepository.findActiveCyclesForReminders(now);
    let sent = 0;
    for (const cycle of cycles) {
      const users = await AssessmentCycleRepository.findUsersWithoutAttempt(cycle);
      for (const user of users) {
        await emitCycleEmail('assessment_reminder', cycle, user);
        sent += 1;
      }
      const pendingFeedback = await AssessmentCycleRepository.findPendingFeedbackAssignments(cycle);
      for (const assignment of pendingFeedback) {
        await emitCycleEmail('assessment_reminder', cycle, assignment.assignee);
        sent += 1;
      }
    }
    return { cycles: cycles.length, sent };
  },
};
