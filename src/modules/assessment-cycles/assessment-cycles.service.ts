import { ConflictError, NotFoundError } from '../../common/errors/http.errors';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvent, JobEvents } from '../../jobs/job.types';
import {
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  UpdateAssessmentCycleDto,
} from './assessment-cycles.dto';
import { AssessmentCyclePolicy } from './assessment-cycles.policy';
import { AssessmentCycleRepository, isUniqueConstraintError } from './assessment-cycles.repository';

async function getExisting(id: string): Promise<IAssessmentCycle> {
  const cycle = await AssessmentCycleRepository.findById(id);
  if (!cycle) throw NotFoundError('Assessment cycle not found');
  return cycle;
}

async function assertNoOverlap(cycle: {
  id?: string;
  regionId: string;
  startDate: Date;
  endDate: Date;
}): Promise<void> {
  const overlap = await AssessmentCycleRepository.findOverlapping(
    cycle.regionId,
    cycle.startDate,
    cycle.endDate,
    cycle.id,
  );
  if (overlap) throw ConflictError('An ACTIVE or IN_REVIEW cycle overlaps this date range');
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
    metadata: {
      entityType: 'assessmentCycle',
    },
  });
}

export const AssessmentCycleService = {
  async createAssessmentCycle(dto: CreateAssessmentCycleDto, actorId: string) {
    AssessmentCyclePolicy.validateCycle(dto);
    await assertNoOverlap(dto);
    try {
      const cycle = await AssessmentCycleRepository.create({ ...dto, createdById: actorId });
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CREATED, actorId, cycle.id, undefined, cycle);
      return cycle;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw ConflictError(
          'Assessment cycle already exists for this region, year, frequency, and period',
        );
      }
      throw error;
    }
  },

  getAssessmentCycles(query: Record<string, unknown>) {
    return AssessmentCycleRepository.findAll(query);
  },

  getAssessmentCycleById(id: string) {
    return getExisting(id);
  },

  async updateAssessmentCycle(id: string, dto: UpdateAssessmentCycleDto, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertEditable(existing, dto);
    AssessmentCyclePolicy.validateCycle(AssessmentCyclePolicy.mergeCycle(existing, dto));

    try {
      const updated = await AssessmentCycleRepository.update(id, dto);
      if (!updated) throw NotFoundError('Assessment cycle not found');
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_UPDATED, actorId, id, existing, updated);
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw ConflictError(
          'Assessment cycle already exists for this region, year, frequency, and period',
        );
      }
      throw error;
    }
  },

  async deleteAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertDeletable(existing);
    const deleted = await AssessmentCycleRepository.softDelete(id);
    if (!deleted) throw NotFoundError('Assessment cycle not found');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_DELETED, actorId, id, existing, deleted);
    return deleted;
  },

  async activateAssessmentCycle(id: string, actorId: string) {
    const cycle = await getExisting(id);
    AssessmentCyclePolicy.assertCanActivate(cycle);
    await assertNoOverlap(cycle);
    const updated = await AssessmentCycleRepository.updateStatus(id, 'ACTIVE');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_ACTIVATED, actorId, id, cycle, updated);
    return updated;
  },

  async startAssessmentCycleReview(id: string, actorId: string) {
    const cycle = await getExisting(id);
    AssessmentCyclePolicy.assertCanStartReview(cycle);
    const updated = await AssessmentCycleRepository.updateStatus(id, 'IN_REVIEW');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_REVIEW_STARTED, actorId, id, cycle, updated);
    return updated;
  },

  async closeAssessmentCycle(id: string, actorId: string) {
    const cycle = await getExisting(id);
    AssessmentCyclePolicy.assertCanClose(cycle);
    const updated = await AssessmentCycleRepository.updateStatus(id, 'CLOSED');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CLOSED, actorId, id, cycle, updated);
    return updated;
  },

  async cancelAssessmentCycle(id: string, actorId: string) {
    const cycle = await getExisting(id);
    AssessmentCyclePolicy.assertCanCancel(cycle);
    const updated = await AssessmentCycleRepository.updateStatus(id, 'CANCELLED');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CANCELLED, actorId, id, cycle, updated);
    return updated;
  },

  getCurrentActiveAssessmentCycle(regionId: string) {
    return AssessmentCycleRepository.findCurrentActive(regionId);
  },

  getCurrentInReviewAssessmentCycle(regionId: string) {
    return AssessmentCycleRepository.findCurrentInReview(regionId);
  },
};
