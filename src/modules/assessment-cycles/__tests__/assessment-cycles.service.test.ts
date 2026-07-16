import { RoleName, RoleNames } from '../../../common/constants/app.constants';
import { prisma } from '../../../database/prisma';
import { BackgroundJobService } from '../../../jobs/background-job.service';
import { JobEvents } from '../../../jobs/job.types';
import { AssessmentCycleService } from '../assessment-cycles.service';
import { assessmentCycleConfig } from '../../../config';
import { CreateAssessmentCycleDto } from '../assessment-cycles.dto';

let sequence = 0;

function ratingOptions() {
  return [
    { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
    { label: 'Poor', value: 'poor', score: 2, order: 2 },
    { label: 'Average', value: 'average', score: 3, order: 3 },
    { label: 'Good', value: 'good', score: 4, order: 4 },
    { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
  ];
}

function booleanOptions() {
  return [
    { label: 'No', value: 'false', score: 0, order: 1 },
    { label: 'Yes', value: 'true', score: 1, order: 2 },
  ];
}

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
      status: 'ACTIVE',
      sections: {
        create: {
          title: 'Cycle Section',
          order: 1,
          questions: {
            create: {
              questionText: 'Cycle question',
              questionType: 'BOOLEAN',
              trueOptionValue: 'true',
              order: 1,
              options: {
                create: booleanOptions().map((option, index) => ({ ...option, score: index })),
              },
            },
          },
        },
      },
    },
  });
  return { region, actor, template };
}

async function seedRole(name: RoleName) {
  return prisma.role.upsert({
    where: { name },
    update: {},
    create: { name, isSystem: true },
  });
}

async function seedTargetUser(params: {
  roleId: string;
  regionId: string;
  suffix: string;
  firstName?: string;
  status?: 'active' | 'pending';
}) {
  return prisma.user.create({
    data: {
      firstName: params.firstName ?? 'Target',
      lastName: 'User',
      email: `target-${params.suffix}@test.com`,
      status: params.status ?? 'active',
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
    startDate: daysFromNow(-1),
    endDate: daysFromNow(20),
    roleTemplateIds: { PM: templateId },
    targetRoles: [RoleNames.PM],
    ...overrides,
  } satisfies CreateAssessmentCycleDto;
}

describe('AssessmentCycleService', () => {
  beforeEach(() => {
    BackgroundJobService.clearRecordedEvents();
  });

  it('moves draft cycles to trash, excludes them from normal lists, and restores them', async () => {
    const { actor, template } = await seedContext();
    const created = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id),
      actor.id,
    );

    const trashed = await AssessmentCycleService.deleteAssessmentCycle(created.id, actor.id);

    expect(trashed.deletedAt).toBeInstanceOf(Date);
    await expect(AssessmentCycleService.getAssessmentCycleById(created.id)).rejects.toThrow(
      'Assessment cycle not found.',
    );
    const normalList = await AssessmentCycleService.getAssessmentCycles(
      {},
      {
        actorId: actor.id,
        actorRoles: [RoleNames.ADMIN],
      },
    );
    expect(normalList.data).toHaveLength(0);
    const trash = await AssessmentCycleService.getTrashedAssessmentCycles({});
    expect(trash.data.map(({ id }) => id)).toEqual([created.id]);
    const trashDetails = await AssessmentCycleService.getTrashedAssessmentCycleById(created.id);
    expect(trashDetails.sections?.[0]?.questions).toHaveLength(1);

    const restored = await AssessmentCycleService.restoreAssessmentCycle(created.id, actor.id);

    expect(restored.deletedAt).toBeNull();
    await expect(AssessmentCycleService.getTrashedAssessmentCycleById(created.id)).rejects.toThrow(
      'Assessment cycle not found in trash.',
    );
    expect(
      BackgroundJobService.recordedEvents().some(
        ({ event }) => event === JobEvents.ASSESSMENT_CYCLE_RESTORED,
      ),
    ).toBe(true);
  });

  it('permanently deletes only cycles that are already in trash', async () => {
    const { actor, template } = await seedContext();
    const created = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id),
      actor.id,
    );

    await expect(
      AssessmentCycleService.permanentlyDeleteAssessmentCycle(created.id, actor.id),
    ).rejects.toThrow('Assessment cycle not found in trash.');

    await AssessmentCycleService.deleteAssessmentCycle(created.id, actor.id);
    await AssessmentCycleService.permanentlyDeleteAssessmentCycle(created.id, actor.id);

    expect(await prisma.assessmentCycle.findUnique({ where: { id: created.id } })).toBeNull();
  });

  it('restores all trashed cycles and clears all trash', async () => {
    const { actor, template } = await seedContext();
    const first = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, { name: 'First trash cycle' }),
      actor.id,
    );
    const second = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Second trash cycle',
        startDate: daysFromNow(40),
        endDate: daysFromNow(50),
      }),
      actor.id,
    );
    await AssessmentCycleService.deleteAssessmentCycle(first.id, actor.id);
    await AssessmentCycleService.deleteAssessmentCycle(second.id, actor.id);

    await expect(
      AssessmentCycleService.restoreAllTrashedAssessmentCycles(actor.id),
    ).resolves.toEqual({ restoredCount: 2 });

    await AssessmentCycleService.deleteAssessmentCycle(first.id, actor.id);
    await AssessmentCycleService.deleteAssessmentCycle(second.id, actor.id);
    await expect(AssessmentCycleService.clearAssessmentCycleTrash(actor.id)).resolves.toEqual({
      deletedCount: 2,
    });
    expect(await prisma.assessmentCycle.count()).toBe(0);
  });

  it('restores and permanently deletes selected trashed cycles atomically', async () => {
    const { actor, template } = await seedContext();
    const first = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, { name: 'First selected trash cycle' }),
      actor.id,
    );
    const second = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Second selected trash cycle',
        startDate: daysFromNow(40),
        endDate: daysFromNow(50),
      }),
      actor.id,
    );
    await AssessmentCycleService.deleteAssessmentCycle(first.id, actor.id);
    await AssessmentCycleService.deleteAssessmentCycle(second.id, actor.id);

    await expect(
      AssessmentCycleService.restoreTrashedAssessmentCycles([first.id, second.id], actor.id),
    ).resolves.toEqual({ restoredCount: 2 });

    await AssessmentCycleService.deleteAssessmentCycle(first.id, actor.id);
    await expect(
      AssessmentCycleService.permanentlyDeleteTrashedAssessmentCycles(
        [first.id, second.id],
        actor.id,
      ),
    ).rejects.toThrow('One or more assessment cycles were not found in trash.');
    expect(
      (await prisma.assessmentCycle.findUnique({ where: { id: first.id } }))?.deletedAt,
    ).not.toBeNull();

    await AssessmentCycleService.deleteAssessmentCycle(second.id, actor.id);
    await expect(
      AssessmentCycleService.permanentlyDeleteTrashedAssessmentCycles(
        [first.id, second.id],
        actor.id,
      ),
    ).resolves.toEqual({ deletedCount: 2 });
    expect(
      await prisma.assessmentCycle.count({ where: { id: { in: [first.id, second.id] } } }),
    ).toBe(0);
  });

  it('purges only assessment cycles that have spent 30 days in trash', async () => {
    const { actor, template } = await seedContext();
    const expired = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, { name: 'Expired trash cycle' }),
      actor.id,
    );
    const retained = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Retained trash cycle',
        startDate: daysFromNow(40),
        endDate: daysFromNow(50),
      }),
      actor.id,
    );
    await AssessmentCycleService.deleteAssessmentCycle(expired.id, actor.id);
    await AssessmentCycleService.deleteAssessmentCycle(retained.id, actor.id);
    const now = new Date();
    await prisma.assessmentCycle.update({
      where: { id: expired.id },
      data: { deletedAt: new Date(now.getTime() - 31 * 86_400_000) },
    });

    const result = await AssessmentCycleService.purgeExpiredAssessmentCycleTrash(now);

    expect(result.deletedCount).toBe(1);
    expect(await prisma.assessmentCycle.findUnique({ where: { id: expired.id } })).toBeNull();
    expect(await prisma.assessmentCycle.findUnique({ where: { id: retained.id } })).not.toBeNull();
  });

  it('creates a global draft cycle and emits a domain event', async () => {
    const { actor, template } = await seedContext();

    const created = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id),
      actor.id,
    );

    expect(created.status).toBe('DRAFT');
    expect(created.period).toBe('Q3');
    expect(created.year).toBe(daysFromNow(10).getUTCFullYear());
    expect(created.roleTemplateIds).toEqual({ PM: template.id });
    expect(created.targetRoles).toEqual([RoleNames.PM]);
    expect(BackgroundJobService.recordedEvents()[0]?.event).toBe(
      JobEvents.ASSESSMENT_CYCLE_CREATED,
    );
    expect(
      BackgroundJobService.recordedEvents().some((event) => event.event === JobEvents.SEND_EMAIL),
    ).toBe(false);
  });

  it('allows template-based drafts without role template IDs until publish time', async () => {
    const { actor, template } = await seedContext();

    const created = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Template Draft Without Role Templates',
        frequency: 'QUARTERLY',
        creationMode: 'TEMPLATE_BASED',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA],
      },
      actor.id,
    );

    expect(created.status).toBe('DRAFT');
    expect(created.period).toBe('Q3');
    expect(created.year).toBe(daysFromNow(10).getUTCFullYear());
    expect(created.roleTemplateIds).toEqual({});

    await expect(
      AssessmentCycleService.publishAssessmentCycle(created.id, actor.id),
    ).rejects.toThrow('A PM assessment template is required when PM is targeted.');

    const updated = await AssessmentCycleService.updateAssessmentCycle(
      created.id,
      { roleTemplateIds: { PM: template.id, BA: template.id } },
      actor.id,
    );

    expect(updated.roleTemplateIds).toEqual({ PM: template.id, BA: template.id });
    await expect(
      AssessmentCycleService.publishAssessmentCycle(created.id, actor.id),
    ).resolves.toHaveProperty('status', 'ACTIVE');
  });

  it('supports lightweight draft creation and selecting creation mode later', async () => {
    const { actor, template } = await seedContext();

    const created = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Lightweight Draft',
        frequency: 'AD_HOC',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(20),
      },
      actor.id,
    );

    expect(created).toMatchObject({
      status: 'DRAFT',
      creationMode: 'TEMPLATE_BASED',
      targetRoles: [],
      roleTemplateIds: {},
    });

    const custom = await AssessmentCycleService.updateAssessmentCycle(
      created.id,
      { creationMode: 'CUSTOM', targetRoles: [RoleNames.PM] },
      actor.id,
    );

    expect(custom).toMatchObject({
      creationMode: 'CUSTOM',
      targetRoles: [RoleNames.PM],
      roleTemplateIds: {},
    });

    const templateBased = await AssessmentCycleService.updateAssessmentCycle(
      created.id,
      {
        creationMode: 'TEMPLATE_BASED',
        targetRoles: [RoleNames.PM],
        roleTemplateIds: { PM: template.id },
      },
      actor.id,
    );

    expect(templateBased).toMatchObject({
      creationMode: 'TEMPLATE_BASED',
      targetRoles: [RoleNames.PM],
      roleTemplateIds: { PM: template.id },
    });
    expect(templateBased.sections).toHaveLength(1);
  });

  it('defaults BA and LCI custom sections to stakeholder audience when omitted', async () => {
    const { actor } = await seedContext();

    const created = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Audience Inference Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(10),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        sections: [
          {
            title: 'PM Self Review',
            order: 1,
            targetRole: RoleNames.PM,
            questions: [
              {
                questionText: 'How effectively did you deliver outcomes?',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          } as NonNullable<CreateAssessmentCycleDto['sections']>[number],
          {
            title: 'Shared Stakeholder Feedback',
            order: 1,
            targetRoles: [RoleNames.BA, RoleNames.LCI],
            questions: [
              {
                questionText: 'Did the PM follow through on commitments?',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          } as NonNullable<CreateAssessmentCycleDto['sections']>[number],
        ],
      },
      actor.id,
    );

    expect(created.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ targetRole: RoleNames.PM, audience: 'SELF' }),
        expect.objectContaining({ targetRole: RoleNames.BA, audience: 'STAKEHOLDER' }),
        expect.objectContaining({ targetRole: RoleNames.LCI, audience: 'STAKEHOLDER' }),
      ]),
    );
  });

  it('creates a region-scoped draft cycle', async () => {
    const { region, actor, template } = await seedContext();

    const created = await AssessmentCycleService.createAssessmentCycle(
      {
        ...cycle(template.id),
        regionIds: [region.id],
      },
      actor.id,
    );

    expect(created.regions?.map(({ region: item }) => item.id)).toEqual([region.id]);
  });

  it('reminds admins when a cycle start date arrives while it remains in draft', async () => {
    const { actor, template } = await seedContext();
    const adminRole = await seedRole(RoleNames.ADMIN);
    await prisma.userRole.create({ data: { userId: actor.id, roleId: adminRole.id } });
    await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Overdue Draft Cycle',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(5),
      }),
      actor.id,
    );
    BackgroundJobService.clearRecordedEvents();

    await expect(
      AssessmentCycleService.sendOverdueDraftCycleReminders(new Date()),
    ).resolves.toMatchObject({ cycles: 1, admins: 1, sent: 1 });
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.SEND_EMAIL,
          data: expect.objectContaining({
            metadata: expect.objectContaining({
              email: expect.objectContaining({ type: 'draft_cycle_overdue' }),
            }),
          }),
        }),
      ]),
    );
  });

  it('suppresses overdue draft reminders while an assessment cycle is active', async () => {
    const { actor, template } = await seedContext();
    const adminRole = await seedRole(RoleNames.ADMIN);
    await prisma.userRole.create({ data: { userId: actor.id, roleId: adminRole.id } });
    await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Overdue Draft While Active',
        startDate: daysFromNow(-2),
        endDate: daysFromNow(5),
      }),
      actor.id,
    );
    await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Currently Active Cycle',
        status: 'ACTIVE',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(4),
      }),
      actor.id,
    );
    BackgroundJobService.clearRecordedEvents();

    await expect(
      AssessmentCycleService.sendOverdueDraftCycleReminders(new Date()),
    ).resolves.toMatchObject({
      cycles: 1,
      admins: 1,
      sent: 0,
      suppressedBecauseActiveCycle: true,
    });
    expect(BackgroundJobService.recordedEvents()).toEqual([]);
  });

  it('creates an empty custom draft without an assessment template', async () => {
    const { actor } = await seedContext();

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
      roleTemplateIds: {},
      sections: [],
    });
  });

  it('replaces the full section structure on a custom draft through cycle patch', async () => {
    const { actor } = await seedContext();
    const created = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Draft For Replacement',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(10),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Original Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Original self question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    const updated = await AssessmentCycleService.updateAssessmentCycle(
      created.id,
      {
        sections: [
          {
            title: 'Updated Self Review',
            description: 'Questions answered by the PM.',
            order: 1,
            audience: 'SELF',
            targetRole: RoleNames.PM,
            questions: [
              {
                questionText: 'Updated self question',
                questionType: 'RATING',
                order: 1,
                scaleSize: 5,
                requiresNarrative: true,
                isRequired: true,
                options: ratingOptions(),
              },
            ],
          },
          {
            title: 'Stakeholder Feedback',
            description: 'Questions answered by BAs.',
            order: 1,
            audience: 'STAKEHOLDER',
            targetRole: RoleNames.BA,
            questions: [
              {
                questionText: 'Updated stakeholder question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: false,
                isRequired: true,
                options: [
                  { label: 'no.-', value: 'false', score: 0, order: 1 },
                  { label: 'yes!!!', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      },
      actor.id,
    );

    expect(updated.name).toBe('Custom Draft For Replacement');
    expect(updated.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Updated Self Review',
          audience: 'SELF',
          targetRole: RoleNames.PM,
          questions: [
            expect.objectContaining({
              questionText: 'Updated self question',
              questionType: 'RATING',
            }),
          ],
        }),
        expect.objectContaining({
          title: 'Stakeholder Feedback',
          audience: 'STAKEHOLDER',
          targetRole: RoleNames.BA,
          questions: [
            expect.objectContaining({
              questionText: 'Updated stakeholder question',
              options: [
                expect.objectContaining({ label: 'No', value: 'false' }),
                expect.objectContaining({ label: 'Yes', value: 'true' }),
              ],
            }),
          ],
        }),
      ]),
    );
    expect(updated.sections).toHaveLength(2);
    expect(updated.sections?.some((section) => section.title === 'Original Self Review')).toBe(
      false,
    );
  });

  it('allows incomplete draft thresholds but rejects publication until all four are valid', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Incomplete Threshold Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM],
        classificationThresholds: [
          { classification: 'EXCEPTIONAL', name: 'Excellent', minPercent: 90 },
          { classification: 'STRONG', name: 'Very Good', minPercent: 70 },
          { classification: 'DEVELOPING', name: 'Fair', minPercent: 30 },
        ],
        sections: [
          {
            title: 'Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Describe your delivery progress.',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(custom.id, actor.id),
    ).rejects.toThrow('must define four valid classification thresholds');
  });

  it('publishes a complete custom cycle and enforces audience-specific sections', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Stakeholder Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(-1),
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
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(custom.id, actor.id),
    ).rejects.toThrow('An assessment section is required for the BA respondent role.');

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
            scaleSize: 5,
            requiresNarrative: true,
            isRequired: true,
            options: ratingOptions(),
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
    ).resolves.toHaveProperty('status', 'ACTIVE');
  });

  it('accepts targetRoles arrays for one custom section payload and expands them per role', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Multi Role Section Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        sections: [
          {
            title: 'Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Describe your delivery progress.',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    const updated = await AssessmentCycleService.addSection(
      custom.id,
      {
        title: 'Shared Stakeholder Feedback',
        order: 1,
        audience: 'STAKEHOLDER',
        targetRoles: [RoleNames.BA, RoleNames.LCI],
        questions: [
          {
            questionText: 'How effectively did the PM coordinate delivery?',
            questionType: 'RATING',
            order: 1,
            scaleSize: 5,
            requiresNarrative: true,
            isRequired: true,
            options: ratingOptions(),
          },
        ],
      },
      actor.id,
    );

    const stakeholderSections =
      updated.sections?.filter((section) => section.audience === 'STAKEHOLDER') ?? [];
    expect(stakeholderSections).toHaveLength(2);
    expect(stakeholderSections.map((section) => section.targetRole).sort()).toEqual(
      [RoleNames.BA, RoleNames.LCI].sort(),
    );
    await expect(
      AssessmentCycleService.publishAssessmentCycle(custom.id, actor.id),
    ).resolves.toHaveProperty('status', 'ACTIVE');
  });

  it('accepts multiple section payloads in one add-section request', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Batch Section Cycle',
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
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    const updated = await AssessmentCycleService.addSection(
      custom.id,
      [
        {
          title: 'BA Stakeholder Feedback',
          order: 1,
          audience: 'STAKEHOLDER',
          targetRole: RoleNames.BA,
        },
        {
          title: 'Follow-up Evidence',
          order: 2,
          audience: 'STAKEHOLDER',
          targetRole: RoleNames.BA,
          questions: [
            {
              questionText: 'How well did the PM close the feedback loop?',
              questionType: 'RATING',
              order: 1,
              scaleSize: 5,
              requiresNarrative: true,
              isRequired: true,
              options: ratingOptions(),
            },
          ],
        },
      ],
      actor.id,
    );

    const baSections =
      updated.sections?.filter((section) => section.audience === 'STAKEHOLDER') ?? [];
    expect(baSections).toHaveLength(2);
    expect(baSections.map((section) => section.order).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(baSections.every((section) => section.targetRole === RoleNames.BA)).toBe(true);
  });

  it('allows duplicate section titles within the same cycle', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Duplicate Section Title Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(10),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Shared Title',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Describe your delivery progress.',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    const updated = await AssessmentCycleService.addSection(
      custom.id,
      {
        title: 'Shared Title',
        order: 1,
        audience: 'STAKEHOLDER',
        targetRole: RoleNames.BA,
        questions: [
          {
            questionText: 'How effectively did the PM coordinate delivery?',
            questionType: 'RATING',
            order: 1,
            scaleSize: 5,
            requiresNarrative: true,
            isRequired: true,
            options: ratingOptions(),
          },
        ],
      },
      actor.id,
    );

    expect(updated.sections?.filter((section) => section.title === 'Shared Title')).toHaveLength(2);
  });

  it('rejects publishing custom cycles when section or question orders have gaps', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Gap Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Self question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
          {
            title: 'Stakeholder Feedback',
            order: 3,
            audience: 'STAKEHOLDER',
            targetRole: RoleNames.BA,
            questions: [
              {
                questionText: 'Stakeholder question',
                questionType: 'RATING',
                order: 2,
                scaleSize: 5,
                requiresNarrative: true,
                isRequired: true,
                options: ratingOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(custom.id, actor.id),
    ).rejects.toThrow('Assessment cycle section order must be sequential with no gaps');
  });

  it('revalidates persisted question structure before publishing', async () => {
    const { actor } = await seedContext();
    const custom = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Custom Revalidation Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(-1),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM],
        sections: [
          {
            title: 'Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Rate delivery quality.',
                questionType: 'RATING',
                order: 1,
                scaleSize: 5,
                requiresNarrative: true,
                isRequired: true,
                options: ratingOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    const ratingQuestion = custom.sections?.[0]?.questions[0];
    expect(ratingQuestion).toBeDefined();

    await prisma.assessmentCycleQuestionOption.deleteMany({
      where: { cycleQuestionId: ratingQuestion!.id, order: 5 },
    });

    await expect(
      AssessmentCycleService.publishAssessmentCycle(custom.id, actor.id),
    ).rejects.toThrow(
      'Assessment cycle has invalid or incomplete sections/questions and cannot be published.',
    );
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

  it('snapshots separate PM, BA, and LCI templates by respondent role', async () => {
    const { actor, template: pmTemplate } = await seedContext();
    await prisma.assessmentTemplate.update({
      where: { id: pmTemplate.id },
      data: { targetRoles: [RoleNames.PM] },
    });
    const createRoleTemplate = (role: 'BA' | 'LCI') =>
      prisma.assessmentTemplate.create({
        data: {
          name: `${role} Role Template ${Date.now()}-${role}`,
          status: 'ACTIVE',
          isActive: true,
          targetRoles: [role],
          sections: {
            create: {
              title: `${role} Feedback`,
              order: 1,
              questions: {
                create: {
                  questionText: `${role} respondent question`,
                  questionType: 'BOOLEAN',
                  order: 1,
                },
              },
            },
          },
        },
      });
    const [baTemplate, lciTemplate] = await Promise.all([
      createRoleTemplate(RoleNames.BA),
      createRoleTemplate(RoleNames.LCI),
    ]);

    const created = await AssessmentCycleService.createAssessmentCycle(
      {
        ...cycle(pmTemplate.id),
        name: 'Three Role Template Cycle',
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        roleTemplateIds: {
          PM: pmTemplate.id,
          BA: baTemplate.id,
          LCI: lciTemplate.id,
        },
      },
      actor.id,
    );

    expect(created.sections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ audience: 'SELF', targetRole: RoleNames.PM }),
        expect.objectContaining({ audience: 'STAKEHOLDER', targetRole: RoleNames.BA }),
        expect.objectContaining({ audience: 'STAKEHOLDER', targetRole: RoleNames.LCI }),
      ]),
    );
    expect(
      created.sections?.find((section) => section.targetRole === RoleNames.BA)?.questions[0]
        .questionText,
    ).toBe('BA respondent question');
    expect(
      created.sections?.find((section) => section.targetRole === RoleNames.LCI)?.questions[0]
        .questionText,
    ).toBe('LCI respondent question');
  });

  it('emails targeted users immediately when a cycle is published', async () => {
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

  it('snapshots pending PMs and stakeholder assignments and sends invite-aware assessment emails', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const pendingPm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'pending-roster-pm',
      firstName: 'Pending PM',
      status: 'pending',
    });
    const activeBa = await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'active-roster-ba',
      firstName: 'Active BA',
    });
    const pendingBa = await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'pending-roster-ba',
      firstName: 'Pending BA',
      status: 'pending',
    });
    await prisma.pmAssignment.createMany({
      data: [
        { pmId: pendingPm.id, assigneeId: activeBa.id },
        { pmId: pendingPm.id, assigneeId: pendingBa.id },
      ],
    });

    const draft = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        targetRoles: [RoleNames.PM, RoleNames.BA],
        roleTemplateIds: { PM: template.id, BA: template.id },
      }),
      actor.id,
    );
    const published = await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);

    await expect(
      prisma.assessmentParticipant.findUnique({
        where: {
          assessmentCycleId_userId_role: {
            assessmentCycleId: published.id,
            userId: pendingPm.id,
            role: RoleNames.PM,
          },
        },
      }),
    ).resolves.toMatchObject({ status: 'PENDING' });
    await expect(
      prisma.feedbackRequest.count({
        where: { assessmentCycleId: published.id, targetPmId: pendingPm.id },
      }),
    ).resolves.toBe(2);

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);

    expect(emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: pendingPm.email,
          inviteUrl: expect.stringContaining('/accept-invite?token='),
        }),
        expect.objectContaining({ to: activeBa.email, inviteUrl: undefined }),
        expect.objectContaining({
          to: pendingBa.email,
          inviteUrl: expect.stringContaining('/accept-invite?token='),
        }),
      ]),
    );
    await expect(
      prisma.user.findUnique({ where: { id: pendingPm.id }, select: { inviteToken: true } }),
    ).resolves.toEqual({ inviteToken: expect.any(String) });

    BackgroundJobService.clearRecordedEvents();
    await AssessmentCycleService.sendPendingAssessmentReminders(daysFromNow(17));
    const reminders = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);
    expect(reminders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'assessment_reminder',
          to: pendingPm.email,
          inviteUrl: expect.stringContaining('/accept-invite?token='),
        }),
        expect.objectContaining({
          type: 'assessment_reminder',
          to: pendingBa.email,
          inviteUrl: expect.stringContaining('/accept-invite?token='),
        }),
      ]),
    );
  });

  it('limits regional cycle notifications to users inside the selected regions', async () => {
    const { region, actor, template } = await seedContext();
    const otherRegion = await prisma.region.create({
      data: { name: `Other Cycle Region ${Date.now()}`, code: `OCY${Date.now()}` },
    });
    const pmRole = await seedRole(RoleNames.PM);
    const inRegionPm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'regional-pm-in',
      firstName: 'Ingrid',
    });
    await seedTargetUser({
      roleId: pmRole.id,
      regionId: otherRegion.id,
      suffix: 'regional-pm-out',
      firstName: 'Oscar',
    });

    const draft = await AssessmentCycleService.createAssessmentCycle(
      {
        ...cycle(template.id),
        name: 'Regional PM Cycle',
        regionIds: [region.id],
      },
      actor.id,
    );
    BackgroundJobService.clearRecordedEvents();
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(daysFromNow(11));

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);

    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: inRegionPm.email });
  });

  it('reuses a cycle frontend url for participant email actions', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const pm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'pm-custom-link',
      firstName: 'Pat',
    });

    const draft = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        frontendUrl: 'https://portal.example.com/custom-assessment',
      }),
      actor.id,
    );
    BackgroundJobService.clearRecordedEvents();
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(daysFromNow(11));

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);

    expect(emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'assessment_assigned',
          to: pm.email,
          assessmentUrl: `https://portal.example.com/custom-assessment?cycleId=${draft.id}`,
        }),
      ]),
    );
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
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        roleTemplateIds: { PM: template.id, BA: template.id, LCI: template.id },
      }),
      actor.id,
    );
    BackgroundJobService.clearRecordedEvents();
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(daysFromNow(11));

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);

    expect(emails).toHaveLength(3);
    expect(emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'assessment_assigned',
          to: pm.email,
          assessmentKind: 'PM self-assessment available',
          roleLabel: 'PM',
        }),
        expect.objectContaining({
          type: 'assessment_assigned',
          to: ba.email,
          pmName: 'Pat User',
          assessmentKind: 'BA feedback assessment available',
          roleLabel: 'BA',
          assessmentUrl: expect.stringContaining(`targetPmId=${pm.id}`),
        }),
        expect.objectContaining({
          type: 'assessment_assigned',
          to: lci.email,
          pmName: 'Pat User',
          assessmentKind: 'LCI feedback assessment available',
          roleLabel: 'LCI',
          assessmentUrl: expect.stringContaining(`targetPmId=${pm.id}`),
        }),
      ]),
    );
  });

  it('sends one stakeholder assignment email when a stakeholder has multiple PM feedback requests', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const pmOne = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'aggregate-pm-1',
      firstName: 'Pat',
    });
    const pmTwo = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'aggregate-pm-2',
      firstName: 'Paul',
    });
    const stakeholder = await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'aggregate-ba',
      firstName: 'Bea',
    });
    await prisma.pmAssignment.createMany({
      data: [
        { pmId: pmOne.id, assigneeId: stakeholder.id },
        { pmId: pmTwo.id, assigneeId: stakeholder.id },
      ],
    });

    const draft = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        targetRoles: [RoleNames.PM, RoleNames.BA],
        roleTemplateIds: { PM: template.id, BA: template.id },
        startDate: daysFromNow(-1),
        endDate: daysFromNow(3),
      }),
      actor.id,
    );

    BackgroundJobService.clearRecordedEvents();
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email)
      .filter((email) => email?.type === 'assessment_assigned' && email.to === stakeholder.email);

    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      roleLabel: 'BA',
      feedbackPmCount: '2',
    });
    expect(emails[0]?.pmNames).toContain('Pat User');
    expect(emails[0]?.pmNames).toContain('Paul User');
  });

  it('sends one stakeholder reminder email when a stakeholder has multiple pending PM feedbacks', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const pmOne = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'reminder-pm-1',
      firstName: 'Pat',
    });
    const pmTwo = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'reminder-pm-2',
      firstName: 'Paul',
    });
    const stakeholder = await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'reminder-ba',
      firstName: 'Bea',
    });
    await prisma.pmAssignment.createMany({
      data: [
        { pmId: pmOne.id, assigneeId: stakeholder.id },
        { pmId: pmTwo.id, assigneeId: stakeholder.id },
      ],
    });

    const draft = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        targetRoles: [RoleNames.PM, RoleNames.BA],
        roleTemplateIds: { PM: template.id, BA: template.id },
        startDate: daysFromNow(-1),
        endDate: daysFromNow(3),
      }),
      actor.id,
    );
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);
    BackgroundJobService.clearRecordedEvents();

    await expect(
      AssessmentCycleService.sendPendingAssessmentReminders(new Date()),
    ).resolves.toEqual({
      cycles: 1,
      sent: 3,
    });

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email)
      .filter((email) => email?.type === 'assessment_reminder' && email.to === stakeholder.email);

    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      roleLabel: 'BA',
      feedbackPmCount: '2',
      daysRemaining: '3',
    });
  });

  it('rejects invalid dates, inactive templates, and non-assessable target roles', async () => {
    const { actor, template } = await seedContext();
    const inactive = await prisma.assessmentTemplate.create({
      data: {
        name: 'Inactive Template',
        isActive: false,
        status: 'DRAFT',
        sections: {
          create: {
            title: 'Inactive Section',
            order: 1,
            questions: {
              create: {
                questionText: 'Inactive question',
                questionType: 'BOOLEAN',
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
      AssessmentCycleService.createAssessmentCycle(
        cycle(template.id, { startDate: daysFromNow(-10), endDate: daysFromNow(-1) }),
        actor.id,
      ),
    ).rejects.toThrow('Assessment cycle end date cannot be in the past.');

    await expect(
      AssessmentCycleService.createAssessmentCycle(cycle(inactive.id), actor.id),
    ).rejects.toThrow('Assessment template not found or inactive.');

    await expect(
      AssessmentCycleService.createAssessmentCycle(
        { ...cycle(template.id), targetRoles: [RoleNames.ADMIN] as never },
        actor.id,
      ),
    ).rejects.toThrow('Target roles must contain only valid assessment-taking roles.');

    const missingPmDraft = await AssessmentCycleService.createAssessmentCycle(
      {
        ...cycle(template.id),
        targetRoles: [RoleNames.BA, RoleNames.LCI] as never,
        roleTemplateIds: { BA: template.id, LCI: template.id },
      },
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(missingPmDraft.id, actor.id),
    ).rejects.toThrow('PM must be included in targetRoles for every assessment cycle.');
  });

  it('rejects early publishing and publishes current drafts as active', async () => {
    const { region, actor, template } = await seedContext();
    const otherRegion = await prisma.region.create({
      data: { name: `Status Region ${Date.now()}`, code: `SR${Date.now()}` },
    });
    const future = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 172_800_000),
        regionIds: [region.id],
      }),
      actor.id,
    );
    const current = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Current Cycle',
        targetRoles: [RoleNames.PM, RoleNames.LCI],
        roleTemplateIds: { PM: template.id, LCI: template.id },
        startDate: new Date(Date.now() - 86_400_000),
        endDate: new Date(Date.now() + 86_400_000),
        regionIds: [otherRegion.id],
      }),
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(future.id, actor.id),
    ).rejects.toThrow('Cycle cannot be published before its start date.');
    await expect(
      AssessmentCycleService.publishAssessmentCycle(current.id, actor.id),
    ).resolves.toHaveProperty('status', 'ACTIVE');
    await expect(
      AssessmentCycleService.publishAssessmentCycle(current.id, actor.id),
    ).rejects.toThrow('Only draft cycles can be published.');
  });

  it('allows overlapping drafts but rejects global overlap for the same target role', async () => {
    const { actor, template } = await seedContext();
    const first = await AssessmentCycleService.createAssessmentCycle(cycle(template.id), actor.id);
    await AssessmentCycleService.publishAssessmentCycle(first.id, actor.id);

    const overlap = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Overlap',
        startDate: daysFromNow(-0.5),
        endDate: daysFromNow(10),
      }),
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(overlap.id, actor.id),
    ).rejects.toThrow(
      'Another assessment cycle is already scheduled or running during this period for one or more selected participant roles.',
    );
  });

  it('allows overlapping published cycles when the non-production testing flag is enabled', async () => {
    const { actor, template } = await seedContext();
    const first = await AssessmentCycleService.createAssessmentCycle(cycle(template.id), actor.id);
    await AssessmentCycleService.publishAssessmentCycle(first.id, actor.id);
    const overlap = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Allowed Test Overlap',
        startDate: daysFromNow(-0.5),
        endDate: daysFromNow(10),
      }),
      actor.id,
    );

    assessmentCycleConfig.allowOverlappingCycles = true;
    try {
      await expect(
        AssessmentCycleService.publishAssessmentCycle(overlap.id, actor.id),
      ).resolves.toHaveProperty('status', 'ACTIVE');
    } finally {
      assessmentCycleConfig.allowOverlappingCycles = false;
    }
  });

  it('allows overlapping published cycles for different region scopes', async () => {
    const { region, actor, template } = await seedContext();
    const otherRegion = await prisma.region.create({
      data: { name: `Overlap Region ${Date.now()}`, code: `OR${Date.now()}` },
    });
    const first = await AssessmentCycleService.createAssessmentCycle(
      { ...cycle(template.id), regionIds: [region.id] },
      actor.id,
    );
    await AssessmentCycleService.publishAssessmentCycle(first.id, actor.id);

    const second = await AssessmentCycleService.createAssessmentCycle(
      {
        ...cycle(template.id, {
          name: 'Different Region Overlap',
          startDate: daysFromNow(-0.5),
          endDate: daysFromNow(10),
        }),
        regionIds: [otherRegion.id],
      },
      actor.id,
    );

    await expect(
      AssessmentCycleService.publishAssessmentCycle(second.id, actor.id),
    ).resolves.toHaveProperty('status', 'ACTIVE');
  });

  it('restricts active updates and closes only cycles whose assessment window ended', async () => {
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
      AssessmentCycleService.closeAssessmentCycle(published.id, actor.id),
    ).rejects.toThrow('An assessment cycle can only be closed after its end date.');

    await prisma.assessmentCycle.update({
      where: { id: published.id },
      data: { endDate: daysFromNow(-1) },
    });
    await expect(
      AssessmentCycleService.closeAssessmentCycle(published.id, actor.id),
    ).resolves.toHaveProperty('status', 'CLOSED');
  });

  it('automatically closes active cycles after the review period ends', async () => {
    const { actor, template } = await seedContext();
    const created = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        startDate: daysFromNow(1),
        endDate: daysFromNow(2),
        reviewEndDate: daysFromNow(3),
      }),
      actor.id,
    );
    await prisma.assessmentCycle.update({
      where: { id: created.id },
      data: {
        status: 'ACTIVE',
        startDate: daysFromNow(-5),
        endDate: daysFromNow(-1),
        reviewEndDate: daysFromNow(-0.5),
      },
    });

    await AssessmentCycleService.synchronizeAssessmentCycleStatuses();

    await expect(
      prisma.assessmentCycle.findUnique({ where: { id: created.id } }),
    ).resolves.toMatchObject({
      status: 'CLOSED',
    });
  });

  it('sends reminders to active targeted users exactly 7, 3, or 1 days before closing', async () => {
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
        endDate: daysFromNow(3),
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
          daysRemaining: '3',
        }),
        expect.objectContaining({
          type: 'assessment_reminder',
          to: startedPm.email,
          firstName: 'Started',
        }),
      ]),
    );

    BackgroundJobService.clearRecordedEvents();
    await expect(
      AssessmentCycleService.sendPendingAssessmentReminders(daysFromNow(1)),
    ).resolves.toEqual({
      cycles: 1,
      sent: 0,
    });
  });

  it('notifies only the supervisor when complete feedback moves into review', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const supervisor = await prisma.user.create({
      data: {
        firstName: 'Sam',
        lastName: 'Supervisor',
        email: `review-supervisor-${Date.now()}@test.com`,
        status: 'active',
        regionId: region.id,
      },
    });
    const pm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'review-pm',
      firstName: 'Pat',
    });
    await prisma.user.update({
      where: { id: pm.id },
      data: { supervisorId: supervisor.id },
    });
    const ba = await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'review-ba',
      firstName: 'Bea',
    });
    await prisma.pmAssignment.create({ data: { pmId: pm.id, assigneeId: ba.id } });

    const active = await AssessmentCycleService.createAssessmentCycle(
      cycle(template.id, {
        name: 'Review Notification Cycle',
        targetRoles: [RoleNames.PM, RoleNames.BA],
        roleTemplateIds: { PM: template.id, BA: template.id },
        startDate: daysFromNow(-1),
        endDate: daysFromNow(2),
      }),
      actor.id,
    );
    const published = await AssessmentCycleService.publishAssessmentCycle(active.id, actor.id);
    await prisma.assessmentParticipant.updateMany({
      where: { assessmentCycleId: published.id, userId: pm.id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });
    await prisma.feedbackRequest.updateMany({
      where: { assessmentCycleId: published.id, stakeholderId: ba.id, targetPmId: pm.id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });
    BackgroundJobService.clearRecordedEvents();

    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(daysFromNow(3));

    const emails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email);
    expect(emails.some((email) => email?.type === 'supervisor_review_pending')).toBe(false);
    expect(
      emails.some((email) => email?.type === 'all_feedback_received' && email.to === pm.email),
    ).toBe(false);
  });

  it('sends assessment-window-closed messages only to incomplete PMs, not BA or LCI users', async () => {
    const { region, actor, template } = await seedContext();
    const pmRole = await seedRole(RoleNames.PM);
    const baRole = await seedRole(RoleNames.BA);
    const lciRole = await seedRole(RoleNames.LCI);
    const pm = await seedTargetUser({
      roleId: pmRole.id,
      regionId: region.id,
      suffix: 'closed-window-pm',
      firstName: 'Pat',
    });
    const ba = await seedTargetUser({
      roleId: baRole.id,
      regionId: region.id,
      suffix: 'closed-window-ba',
      firstName: 'Bea',
    });
    const lci = await seedTargetUser({
      roleId: lciRole.id,
      regionId: region.id,
      suffix: 'closed-window-lci',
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
        name: 'PM-only Closed Window Cycle',
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        roleTemplateIds: { PM: template.id, BA: template.id, LCI: template.id },
        startDate: daysFromNow(-1),
        endDate: daysFromNow(2),
        reviewEndDate: daysFromNow(7),
      }),
      actor.id,
    );
    await AssessmentCycleService.publishAssessmentCycle(draft.id, actor.id);
    BackgroundJobService.clearRecordedEvents();

    await expect(
      AssessmentCycleService.synchronizeAssessmentCycleStatuses(daysFromNow(3)),
    ).resolves.toMatchObject({ assessmentClosedCount: 1, notifiedCount: 1 });

    const closedEmails = BackgroundJobService.recordedEvents()
      .filter((event) => event.event === JobEvents.SEND_EMAIL)
      .map((event) => event.sideEffects.email)
      .filter((email) => email?.type === 'assessment_closed');
    expect(closedEmails).toEqual([
      expect.objectContaining({ to: pm.email, firstName: pm.firstName }),
    ]);
    expect(closedEmails.some((email) => email?.to === ba.email || email?.to === lci.email)).toBe(
      false,
    );
  });

  it('imports one role structure from an existing cycle into a custom draft without affecting other roles', async () => {
    const { actor } = await seedContext();

    const source = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Source Custom Cycle',
        frequency: 'QUARTERLY',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(10),
        endDate: daysFromNow(20),
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        sections: [
          {
            title: 'PM Source Section',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'PM source question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: booleanOptions(),
              },
            ],
          },
          {
            title: 'Shared Stakeholder Section',
            order: 1,
            audience: 'STAKEHOLDER',
            targetRoles: [RoleNames.BA, RoleNames.LCI],
            questions: [
              {
                questionText: 'Shared stakeholder question',
                questionType: 'RATING',
                order: 1,
                scaleSize: 5,
                options: ratingOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    const destination = await AssessmentCycleService.createAssessmentCycle(
      {
        name: 'Destination Custom Cycle',
        frequency: 'QUARTERLY',
        creationMode: 'CUSTOM',
        startDate: daysFromNow(12),
        endDate: daysFromNow(22),
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'PM Destination Section',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'PM destination question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: booleanOptions(),
              },
            ],
          },
          {
            title: 'Old BA Section',
            order: 1,
            audience: 'STAKEHOLDER',
            targetRole: RoleNames.BA,
            questions: [
              {
                questionText: 'Old BA question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: booleanOptions(),
              },
            ],
          },
        ],
      },
      actor.id,
    );

    const imported = await AssessmentCycleService.importRoleStructureFromCycle(
      destination.id,
      {
        sourceCycleId: source.id,
        targetRole: RoleNames.BA,
      },
      actor.id,
    );

    expect(imported.sections?.filter((section) => section.targetRole === RoleNames.PM)).toEqual(
      expect.arrayContaining([expect.objectContaining({ title: 'PM Destination Section' })]),
    );
    expect(imported.sections?.filter((section) => section.targetRole === RoleNames.BA)).toEqual([
      expect.objectContaining({
        title: 'Shared Stakeholder Section',
        questions: [expect.objectContaining({ questionText: 'Shared stakeholder question' })],
      }),
    ]);
    expect(imported.sections?.some((section) => section.title === 'Old BA Section')).toBe(false);
    expect(imported.sections?.some((section) => section.targetRole === RoleNames.LCI)).toBe(false);
  });
});
