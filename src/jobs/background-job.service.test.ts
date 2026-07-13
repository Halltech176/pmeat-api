import { BackgroundJobService } from './background-job.service';
import { JobEvent, JobEvents } from './job.types';

const lifecycleData = {
  actorId: '5e4703c8-a9ab-4d3f-96c8-4b5735781b89',
  entityId: 'd663578b-53e6-4719-b562-ad8f47f542d1',
  oldValue: { name: 'Quarterly Review', status: 'DRAFT' },
  newValue: { name: 'Quarterly Review', status: 'ACTIVE' },
};

describe('assessment cycle background notifications', () => {
  beforeEach(() => BackgroundJobService.clearRecordedEvents());

  it.each([
    JobEvents.ASSESSMENT_CYCLE_CREATED,
    JobEvents.ASSESSMENT_CYCLE_UPDATED,
    JobEvents.ASSESSMENT_CYCLE_COMPLETED,
    JobEvents.ASSESSMENT_CYCLE_DELETED,
  ])('keeps the %s audit event without creating a notification', async (event) => {
    await BackgroundJobService.emit(event as JobEvent, lifecycleData);
    expect(BackgroundJobService.recordedEvents()[0]?.sideEffects.audit).toBeDefined();
    expect(BackgroundJobService.recordedEvents()[0]?.sideEffects.notification).toBeUndefined();
  });

  it.each([
    JobEvents.ASSESSMENT_CYCLE_PUBLISHED,
    JobEvents.ASSESSMENT_CYCLE_ACTIVATED,
    JobEvents.ASSESSMENT_CYCLE_WITHDRAWN,
    JobEvents.ASSESSMENT_CYCLE_CANCELLED,
  ])('creates one lifecycle notification for %s', async (event) => {
    await BackgroundJobService.emit(event as JobEvent, lifecycleData);
    expect(BackgroundJobService.recordedEvents()[0]?.sideEffects.notification).toMatchObject({
      userId: lifecycleData.actorId,
      type: event,
      entityType: 'assessmentCycle',
      entityId: lifecycleData.entityId,
    });
  });
});
