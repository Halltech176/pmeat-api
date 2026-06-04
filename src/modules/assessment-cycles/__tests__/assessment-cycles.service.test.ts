import { prisma } from '../../../database/prisma';
import { AssessmentCycleService } from '../assessment-cycles.service';
import { CreateAssessmentCycleDto } from '../assessment-cycles.dto';

let sequence = 0;

async function seedActor() {
  sequence += 1;
  const region = await prisma.region.create({
    data: { name: `Region ${sequence}`, code: `R${sequence}` },
  });
  const actor = await prisma.user.create({
    data: {
      firstName: 'Cycle',
      lastName: 'Tester',
      email: `cycle-${sequence}@test.com`,
      status: 'active',
      regionId: region.id,
    },
  });
  return { region, actor };
}

function date(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function quarterly(regionId: string, overrides: Partial<CreateAssessmentCycleDto> = {}) {
  return {
    name: 'Q1 2026 Cycle',
    frequency: 'QUARTERLY',
    period: 'Q1',
    year: 2026,
    startDate: date('2026-01-01'),
    endDate: date('2026-03-31'),
    submissionStartDate: date('2026-03-31'),
    submissionEndDate: date('2026-04-10'),
    reviewStartDate: date('2026-04-11'),
    reviewEndDate: date('2026-04-20'),
    regionId,
    ...overrides,
  } satisfies CreateAssessmentCycleDto;
}

describe('AssessmentCycleService', () => {
  it('creates quarterly, annual, and special cycles', async () => {
    const { region, actor } = await seedActor();

    const quarterlyCycle = await AssessmentCycleService.createAssessmentCycle(
      quarterly(region.id),
      actor.id,
    );
    const annualCycle = await AssessmentCycleService.createAssessmentCycle(
      {
        ...quarterly(region.id),
        name: 'Annual 2026 Cycle',
        frequency: 'ANNUAL',
        period: 'ANNUAL',
        startDate: date('2026-01-01'),
        endDate: date('2026-12-31'),
        submissionStartDate: date('2026-12-31'),
        submissionEndDate: date('2027-01-10'),
        reviewStartDate: date('2027-01-11'),
        reviewEndDate: date('2027-01-20'),
      },
      actor.id,
    );
    const specialCycle = await AssessmentCycleService.createAssessmentCycle(
      {
        ...quarterly(region.id),
        name: 'Special 2027 Cycle',
        frequency: 'SPECIAL',
        period: 'SPECIAL',
        year: 2027,
        startDate: date('2027-02-01'),
        endDate: date('2027-02-10'),
        submissionStartDate: date('2027-02-10'),
        submissionEndDate: date('2027-02-12'),
        reviewStartDate: date('2027-02-13'),
        reviewEndDate: date('2027-02-20'),
      },
      actor.id,
    );

    expect(quarterlyCycle.status).toBe('DRAFT');
    expect(annualCycle.period).toBe('ANNUAL');
    expect(specialCycle.frequency).toBe('SPECIAL');
  });

  it('rejects invalid annual and quarterly date/period combinations', async () => {
    const { region, actor } = await seedActor();

    await expect(
      AssessmentCycleService.createAssessmentCycle(
        quarterly(region.id, { frequency: 'ANNUAL', period: 'ANNUAL' }),
        actor.id,
      ),
    ).rejects.toMatchObject({ statusCode: 422 });

    await expect(
      AssessmentCycleService.createAssessmentCycle(
        quarterly(region.id, {
          period: 'Q2',
          startDate: date('2026-01-01'),
          endDate: date('2026-03-31'),
        }),
        actor.id,
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it.each([
    ['startDate before endDate', { startDate: date('2026-04-01') }],
    ['submissionStartDate on or after endDate', { submissionStartDate: date('2026-03-30') }],
    ['submissionStartDate before submissionEndDate', { submissionEndDate: date('2026-03-31') }],
    ['reviewStartDate after submissionEndDate', { reviewStartDate: date('2026-04-10') }],
    ['reviewStartDate before reviewEndDate', { reviewEndDate: date('2026-04-11') }],
  ])('rejects invalid ordering: %s', async (_caseName, overrides) => {
    const { region, actor } = await seedActor();
    await expect(
      AssessmentCycleService.createAssessmentCycle(quarterly(region.id, overrides), actor.id),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('rejects duplicate cycles for the same region, year, frequency, and period', async () => {
    const { region, actor } = await seedActor();
    await AssessmentCycleService.createAssessmentCycle(quarterly(region.id), actor.id);

    await expect(
      AssessmentCycleService.createAssessmentCycle(quarterly(region.id), actor.id),
    ).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('enforces status updates and transitions', async () => {
    const { region, actor } = await seedActor();
    const draft = await AssessmentCycleService.createAssessmentCycle(quarterly(region.id), actor.id);

    const updatedDraft = await AssessmentCycleService.updateAssessmentCycle(
      draft.id,
      { name: 'Updated Q1 Cycle' },
      actor.id,
    );
    expect(updatedDraft.name).toBe('Updated Q1 Cycle');

    const active = await AssessmentCycleService.activateAssessmentCycle(draft.id, actor.id);
    expect(active.status).toBe('ACTIVE');

    await expect(
      AssessmentCycleService.updateAssessmentCycle(
        active.id,
        { startDate: date('2026-01-02') },
        actor.id,
      ),
    ).rejects.toMatchObject({ statusCode: 422 });

    const inReview = await AssessmentCycleService.startAssessmentCycleReview(active.id, actor.id);
    expect(inReview.status).toBe('IN_REVIEW');

    const closed = await AssessmentCycleService.closeAssessmentCycle(inReview.id, actor.id);
    expect(closed.status).toBe('CLOSED');

    await expect(
      AssessmentCycleService.updateAssessmentCycle(closed.id, { name: 'Nope' }, actor.id),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('rejects starting review before submissionEndDate has passed', async () => {
    const { region, actor } = await seedActor();
    const draft = await AssessmentCycleService.createAssessmentCycle(
      quarterly(region.id, {
        name: 'Future Special',
        frequency: 'SPECIAL',
        period: 'SPECIAL',
        year: 2099,
        startDate: date('2099-01-01'),
        endDate: date('2099-01-31'),
        submissionStartDate: date('2099-01-31'),
        submissionEndDate: date('2099-02-10'),
        reviewStartDate: date('2099-02-11'),
        reviewEndDate: date('2099-02-20'),
      }),
      actor.id,
    );
    const active = await AssessmentCycleService.activateAssessmentCycle(draft.id, actor.id);

    await expect(
      AssessmentCycleService.startAssessmentCycleReview(active.id, actor.id),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('rejects overlapping active cycles and supports cancellation/deletion rules', async () => {
    const { region, actor } = await seedActor();
    const first = await AssessmentCycleService.createAssessmentCycle(quarterly(region.id), actor.id);
    await AssessmentCycleService.activateAssessmentCycle(first.id, actor.id);

    const second = await prisma.assessmentCycle.create({
      data: {
        ...quarterly(region.id, { period: 'SPECIAL', frequency: 'SPECIAL' }),
        createdById: actor.id,
      },
    });
    await expect(
      AssessmentCycleService.activateAssessmentCycle(second.id, actor.id),
    ).rejects.toMatchObject({ statusCode: 409 });

    const cancellable = await AssessmentCycleService.createAssessmentCycle(
      quarterly(region.id, {
        name: 'Q2 Cycle',
        period: 'Q2',
        startDate: date('2026-04-01'),
        endDate: date('2026-06-30'),
        submissionStartDate: date('2026-06-30'),
        submissionEndDate: date('2026-07-10'),
        reviewStartDate: date('2026-07-11'),
        reviewEndDate: date('2026-07-20'),
      }),
      actor.id,
    );
    expect(
      (await AssessmentCycleService.cancelAssessmentCycle(cancellable.id, actor.id)).status,
    ).toBe('CANCELLED');
    expect(
      (await AssessmentCycleService.deleteAssessmentCycle(cancellable.id, actor.id)).deletedAt,
    ).toBeInstanceOf(Date);
  });
});
