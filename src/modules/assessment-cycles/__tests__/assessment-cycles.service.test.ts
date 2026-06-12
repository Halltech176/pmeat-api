import { RoleName, RoleNames } from '../../../common/constants/app.constants';
import { prisma } from '../../../database/prisma';
import { BackgroundJobService } from '../../../jobs/background-job.service';
import { JobEvents } from '../../../jobs/job.types';
import { AssessmentCycleService } from '../assessment-cycles.service';
import { CreateAssessmentCycleDto } from '../assessment-cycles.dto';

let sequence = 0;

async function seedContext() {
  sequence += 1;
  const suffix = `${Date.now()}-${sequence}`;
  const region = await prisma.region.create({
    data: { name: `Cycle Region ${suffix}`, code: `CY${suffix}`, isDefault: true },
  });
  const actor = await prisma.user.create({
    data: {
      firstName: 'Cycle',
      lastName: 'Admin',
      email: `cycle-admin-${suffix}@test.com`,
      status: 'active',
      regionId: region.id,
    },
  });
  const template = await prisma.assessmentTemplate.create({
    data: {
      name: `Template ${suffix}`,
      isActive: true,
      sections: {
        create: {
          title: 'Cycle Section',
          order: 1,
          questions: {
            create: {
              questionText: 'Cycle question',
              questionType: 'TEXT',
              order: 1,
            },
          },
        },
      },
    },
  });
  return { region, actor, template };
}

async function seedRole(name: RoleName) {
  return prisma.role.create({
    data: { name, isSystem: true },
  });
}

async function seedTargetUser(params: {
  roleId: string;
  regionId: string;
  suffix: string;
  firstName?: string;
}) {
  return prisma.user.create({
    data: {
      firstName: params.firstName ?? 'Target',
      lastName: 'User',
      email: `target-${params.suffix}@test.com`,
      status: 'active',
      regionId: params.regionId,
      roles: { create: { roleId: params.roleId } },
    },
  });
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 86_400_000);
}

function cycle(templateId: string, overrides: Partial<CreateAssessmentCycleDto> = {}) {
  return {
    name: 'Q1 2026 Cycle',
    frequency: 'QUARTERLY',
    startDate: daysFromNow(10),
    endDate: daysFromNow(20),
    assessmentTemplateId: templateId,
    targetRoles: [RoleNames.PM],
    ...overrides,
  } satisfies CreateAssessmentCycleDto;
}

describe('AssessmentCycleService', () => {
  beforeEach(() => {
    BackgroundJobService.clearRecordedEvents();
  });

  it('creates a draft cycle with the default region and emits a domain event', async () => {
    const { region, actor, template } = await seedContext();

    const created = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id),
      actor.id,
    );

    expect(created.status).toBe('DRAFT');
    expect(created.regionId).toBe(region.id);
    expect(created.assessmentTemplateId).toBe(template.id);
    expect(created.targetRoles).toEqual([RoleNames.PM]);
    expect(BackgroundJobService.recordedEvents()[0]?.event).toBe(
      JobEvents.ASSESSMENT_CYCLE_CREATED,
    );
    expect(
      BackgroundJobService.recordedEvents().some((event) => event.event === JobEvents.SEND_EMAIL),
    ).toBe(false);
  });

  it('creates an empty custom draft without an assessment template', async () => {
    const { region, actor } = await seedContext();

    const created = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(10),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM],
      },
      actor.id,
    );

    expect(created).toMatchObject({
      status: 'DRAFT',
      creationMode: 'CUSTOM',
      assessmentTemplateId: null,
      stakeholderFeedbackTemplateId: null,
      regionId: region.id,
      sections: [],
    });
  });

  it('publishes a complete custom cycle and enforces audience-specific sections', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Stakeholder Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(10),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Describe your delivery progress.',
                questionType: 'TEXT',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: [],
              },
            ],
          },
        ],
      },
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(custom.id, actor.id),
    ).rejects.toThrow(
      'An external stakeholder feedback section is required when BA or LCI is targeted.',
    );

    const withStakeholderSection = await AssessmentCycleService.addSection(
      custom.id,
      {
        title: 'Stakeholder Feedback',
        order: 1,
        audience: 'STAKEHOLDER',
        questions: [
          {
            questionText: 'How effectively did the PM coordinate delivery?',
            questionType: 'RATING',
            order: 1,
            minScore: 1,
            maxScore: 5,
            requiresNarrative: true,
            isRequired: true,
            options: [],
          },
        ],
      },
      actor.id,
    );

    expect(withStakeholderSection.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ audience: 'SELF' }),
        expect.objectContaining({ audience: 'STAKEHOLDER' }),
      ]),
    );
    await expect(
      AssessmentCycleService.publishAssessmentCycle(custom.id, actor.id),
    ).resolves.toHaveProperty('status', 'SCHEDULED');
  });

  it('snapshots template thresholds and accepts custom thresholds only for custom cycles', async () => {
    const { actor, template } = await seedContext();
    const thresholds = [
      { classification: 'EXCEPTIONAL' as const, minPercent: 95 },
      { classification: 'STRONG' as const, minPercent: 80 },
      { classification: 'DEVELOPING' as const, minPercent: 65 },
      { classification: 'NEEDS_SUPPORT' as const, minPercent: 0 },
    ];
    await prisma.assessmentTemplate.update({
      where: { id: template.id },
      data: { classificationThresholds: thresholds },
    });

    const templateCycle = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id),
      actor.id,
    );
    expect(templateCycle.classificationThresholds).toEqual(thresholds);

    const customCycle = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Threshold Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(30),
        endDate: daysFromNow(40),
        targetRoles: [RoleNames.PM],
        classificationThresholds: thresholds,
      },
      actor.id,
    );
    expect(customCycle.classificationThresholds).toEqual(thresholds);

    await expect(
      AssessmentCycleService.updateAssessmentCycle(
        templateCycle.id,
        { classificationThresholds: thresholds },
        actor.id,
      ),
    ).rejects.toThrow('Classification thresholds can only be edited directly on custom cycles.');
  });

  it('emails targeted users when a scheduled cycle becomes active', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const pm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'pm-assigned',
      firstName: 'Pat',
    });
    await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'ba-not-assigned',
      firstName: 'Bea',
    });

    const draft = await AssessmentCycleService.createAssessmentCycle(cycle(template.id), actor.id);
    BackgroundJobService.clearRecordedEvents();
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);

    expect(
      BackgroundJobService.recordedEvents().filter((event) => event.event === JobEvents.SEND_EMAIL),
    ).toHaveLength(0);

    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(daysFromNow(11));
    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);

    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      type: 'assessment_assigned',
      to: pm.email,
      firstName: 'Pat',
      cycleName: 'Q1 2026 Cycle',
      assessmentKind: 'PM self-assessment available',
      roleLabel: 'PM',
    });
  });

  it('emails BA and LCI users per assigned PM when stakeholder feedback cycles activate', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const lciRole = await seedRole(RoleNames.LCI);
    const pm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'feedback-pm',
      firstName: 'Pat',
    });
    const ba = await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'feedback-ba',
      firstName: 'Bea',
    });
    const lci = await seedTargetUser({
      roleId: lciRole.id,
      regionId: region.id,
      suffix: 'feedback-lci',
      firstName: 'Lee',
    });
    await prisma.pmAssignment.createMany({
      data: [
        { pmId: pm.id, assigneeId: ba.id },
        { pmId: pm.id, assigneeId: lci.id },
      ],
    });

    const draft = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        targetRoles: [RoleNames.BA, RoleNames.LCI],
        stakeholderFeedbackTemplateId: template.id,
      }),
      actor.id,
    );
    BackgroundJobService.clearRecordedEvents();
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(daysFromNow(11));

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);

    expect(emails).toHaveLength(2);
    expect(emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'assessment_assigned',
          to: ba.email,
          pmName: 'Pat User',
          assessmentKind: 'PM feedback assessment available',
          roleLabel: 'BA/LCI',
          assessmentUrl: expect.stringContaining(`targetPmId=${pm.id}`),
        }),
        expect.objectContaining({
          type: 'assessment_assigned',
          to: lci.email,
          pmName: 'Pat User',
          assessmentUrl: expect.stringContaining(`targetPmId=${pm.id}`),
        }),
      ]),
    );
  });

  it('rejects invalid dates, inactive templates, and non-assessable target roles', async () => {
    const { actor, template } = await seedContext();
    const inactive = await prisma.assessmentTemplate.create({
      data: {
        name: 'Inactive Template',
        isActive: false,
        sections: {
          create: {
            title: 'Inactive Section',
            order: 1,
            questions: {
              create: {
                questionText: 'Inactive question',
                questionType: 'TEXT',
                order: 1,
              },
            },
          },
        },
      },
    });

    await expect(
      AssessmentCycleService.createAssessmentCycle(
        cycle(template.id, { startDate: daysFromNow(30), endDate: daysFromNow(20) }),
        actor.id,
      ),
    ).rejects.toThrow('Start date must be before end date.');

    await expect(
      AssessmentCycleService.createAssessmentCycle(cycle(inactive.id), actor.id),
    ).rejects.toThrow('Assessment template not found or inactive.');

    await expect(
      AssessmentCycleService.createAssessmentCycle(
        { ...cycle(template.id), targetRoles: [RoleNames.ADMIN] as never },
        actor.id,
      ),
    ).rejects.toThrow('Target roles must contain only valid assessment-taking roles.');
  });

  it('publishes draft cycles to scheduled or active based on dates', async () => {
    const { actor, template } = await seedContext();
    const future = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 172_800_000),
      }),
      actor.id,
    );
    const current = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Current Cycle',
        targetRoles: [RoleNames.LCI],
        stakeholderFeedbackTemplateId: template.id,
        startDate: new Date(Date.now() - 86_400_000),
        endDate: new Date(Date.now() + 86_400_000),
      }),
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(future.id, actor.id),
    ).resolves.toHaveProperty('status', 'SCHEDULED');
    await expect(
      AssessmentCycleService.publishAssessmentCycle(current.id, actor.id),
    ).resolves.toHaveProperty('status', 'ACTIVE');
    await expect(
      AssessmentCycleService.publishAssessmentCycle(current.id, actor.id),
    ).rejects.toThrow('Only draft cycles can be published.');
  });

  it('allows overlapping drafts but rejects publishing overlap for the same template region and target role', async () => {
    const { actor, template } = await seedContext();
    const first = await AssessmentCycleService.createAssessmentCycle(cycle(template.id), actor.id);
    await AssessmentCycleService.publishAssessmentCycle(first.id, actor.id);

    const overlap = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Overlap',
        startDate: daysFromNow(15),
        endDate: daysFromNow(25),
      }),
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(overlap.id, actor.id),
    ).rejects.toThrow(
      'An overlapping assessment cycle already exists for one or more target roles.',
    );
  });

  it('restricts active updates and completes only under-review cycles', async () => {
    const { actor, template } = await seedContext();
    const active = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        startDate: new Date(Date.now() - 86_400_000),
        endDate: new Date(Date.now() + 86_400_000),
      }),
      actor.id,
    );
    const published = await AssessmentCycleService.publishAssessmentCycle(active.id, actor.id);

    await expect(
      AssessmentCycleService.updateAssessmentCycle(
        published.id,
        { targetRoles: [RoleNames.LCI] },
        actor.id,
      ),
    ).rejects.toThrow('ACTIVE cycles cannot update targetRoles');

    await expect(
      AssessmentCycleService.completeAssessmentCycle(published.id, actor.id),
    ).rejects.toThrow('Only under-review cycles can be completed.');

    await prisma.assessmentCycle.update({
      where: { id: published.id },
      data: { status: 'UNDER_REVIEW' },
    });
    await expect(
      AssessmentCycleService.completeAssessmentCycle(published.id, actor.id),
    ).resolves.toHaveProperty('status', 'COMPLETED');
  });

  it('automatically completes under-review cycles after the review period ends', async () => {
    const { actor, template } = await seedContext();
    const created = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        startDate: daysFromNow(-5),
        endDate: daysFromNow(-1),
        reviewEndDate: daysFromNow(-0.5),
      }),
      actor.id,
    );
    await prisma.assessmentCycle.update({
      where: { id: created.id },
      data: { status: 'UNDER_REVIEW' },
    });

    await AssessmentCycleService.getAssessmentCycles({});

    await expect(
      prisma.assessmentCycle.findUnique({ where: { id: created.id } }),
    ).resolves.toMatchObject({
      status: 'COMPLETED',
    });
  });

  it('sends reminders to active targeted users until their attempt is submitted', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const pendingPm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'pending-pm',
      firstName: 'Pending',
    });
    const startedPm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'started-pm',
      firstName: 'Started',
    });
    await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'pending-ba',
      firstName: 'Ignored',
    });
    const active = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        startDate: daysFromNow(-1),
        endDate: daysFromNow(2),
      }),
      actor.id,
    );
    const published = await AssessmentCycleService.publishAssessmentCycle(active.id, actor.id);
    await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: published.id,
        userId: startedPm.id,
        audience: 'SELF',
      },
    });
    BackgroundJobService.clearRecordedEvents();

    await expect(AssessmentCycleService.sendPendingAssessmentReminders()).resolves.toEqual({
      cycles: 1,
      sent: 2,
    });

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);

    expect(emails).toHaveLength(2);
    expect(emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'assessment_reminder',
          to: pendingPm.email,
          firstName: 'Pending',
          cycleName: 'Q1 2026 Cycle',
          assessmentKind: 'PM self-assessment reminder',
          roleLabel: 'PM',
        }),
        expect.objectContaining({
          type: 'assessment_reminder',
          to: startedPm.email,
          firstName: 'Started',
        }),
      ]),
    );
  });

  it('cancels draft scheduled or active cycles and rejects normal updates after cancellation', async () => {
    const { actor, template } = await seedContext();
    const draft = await AssessmentCycleService.createAssessmentCycle(cycle(template.id), actor.id);

    const cancelled = await AssessmentCycleService.cancelAssessmentCycle(
      draft.id,
      { cancellationReason: 'No longer needed' },
      actor.id,
    );

    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancellationReason).toBe('No longer needed');
    await expect(
      AssessmentCycleService.updateAssessmentCycle(cancelled.id, { name: 'Nope' }, actor.id),
    ).rejects.toThrow('Cancelled cycles cannot be updated.');
  });
});
