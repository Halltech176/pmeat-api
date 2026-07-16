import { RoleNames } from '../../../common/constants/app.constants';
import { prisma } from '../../../database/prisma';
import { AssessmentTemplateService } from '../assessment-template.service';
import { CreateAssessmentTemplateDto } from '../assessment-template.dto';
import { AssessmentTemplateRepository } from '../assessment-template.repository';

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

function payload(overrides: Partial<CreateAssessmentTemplateDto> = {}) {
  return {
    name: `PM Assessment Template ${Date.now()}-${sequence}`,
    description: 'Template for PM assessments',
    targetRoles: [RoleNames.PM],
    sections: [
      {
        title: 'Delivery',
        description: 'Delivery performance',
        order: 1,
        questions: [
          {
            questionText: 'How well did the user deliver?',
            description: 'Scored delivery question',
            helpText: 'Use the full reporting period.',
            questionType: 'RATING',
            isRequired: true,
            requiresNarrative: true,
            order: 1,
            scaleSize: 5,
            options: ratingOptions(),
          },
          {
            questionText: 'Add delivery comments',
            questionType: 'BOOLEAN',
            isRequired: false,
            requiresNarrative: true,
            trueOptionValue: 'true',
            order: 2,
            options: booleanOptions(),
          },
        ],
      },
    ],
    ...overrides,
  } satisfies CreateAssessmentTemplateDto;
}

async function actor() {
  sequence += 1;
  return prisma.user.create({
    data: {
      firstName: 'Template',
      lastName: 'Admin',
      email: `template-admin-${Date.now()}-${sequence}@test.com`,
      status: 'active',
    },
  });
}

async function cycleContext(templateId: string, status: 'DRAFT' | 'ACTIVE' = 'DRAFT') {
  sequence += 1;
  const suffix = `${Date.now()}-${sequence}`;
  await prisma.region.create({
    data: { name: `Template Region ${suffix}`, code: `TR${suffix}`, isDefault: true },
  });
  const createdBy = await actor();
  return prisma.assessmentCycle.create({
    data: {
      name: `Template Cycle ${suffix}`,
      frequency: 'QUARTERLY',
      period: 'Q3',
      year: new Date(Date.now() + 86_400_000).getUTCFullYear(),
      startDate: new Date(Date.now() + 86_400_000),
      endDate: new Date(Date.now() + 172_800_000),
      roleTemplateIds: { PM: templateId },
      targetRoles: [RoleNames.PM],
      status,
      createdById: createdBy.id,
    },
  });
}

describe('AssessmentTemplateService', () => {
  it('creates a template with nested sections and questions', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);

    expect(created.createdById).toBe(admin.id);
    expect(created.sections).toHaveLength(1);
    expect(created.sections[0].questions).toHaveLength(2);
    expect(created.sections[0].questions[0].questionType).toBe('RATING');
    expect(created.status).toBe('DRAFT');
    expect(created.isActive).toBe(false);
  });

  it('normalizes boolean option labels when questions are created and updated', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(
      payload({
        sections: [
          {
            title: 'Boolean labels',
            order: 1,
            questions: [
              {
                questionText: 'Was the expected outcome achieved?',
                questionType: 'BOOLEAN',
                trueOptionValue: 'yes',
                order: 1,
                options: [
                  { label: 'no...---', value: 'no', score: 0, order: 1 },
                  { label: 'yes.-!', value: 'yes', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      }),
      admin.id,
    );
    const question = created.sections[0].questions[0];
    expect(question.options.map(({ label }) => label)).toEqual(['No', 'Yes']);

    const updated = await AssessmentTemplateService.updateQuestion(
      question.id,
      {
        options: [
          { label: 'not applicable --', value: 'no', score: 0, order: 1 },
          { label: 'absolutely yes!!!', value: 'yes', score: 1, order: 2 },
        ],
      },
      admin.id,
    );
    expect(updated.sections[0].questions[0].options.map(({ label }) => label)).toEqual([
      'Not applicable',
      'Absolutely yes',
    ]);
  });

  it('creates empty templates as inactive until structure is added and activated', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(
      {
        name: 'Empty Draft Template',
        description: 'Draft template',
        targetRoles: [RoleNames.PM],
        sections: [],
      },
      admin.id,
    );

    expect(created.isActive).toBe(false);
    await expect(
      AssessmentTemplateService.activateAssessmentTemplate(created.id, admin.id),
    ).rejects.toThrow(
      'Assessment template must have at least one section and one question before activation.',
    );

    const structured = await AssessmentTemplateService.updateAssessmentTemplate(
      created.id,
      { sections: payload().sections },
      admin.id,
    );
    expect(structured.status).toBe('DRAFT');
    expect(structured.isActive).toBe(false);
    await expect(
      AssessmentTemplateService.activateAssessmentTemplate(created.id, admin.id),
    ).resolves.toMatchObject({ status: 'ACTIVE', isActive: true });
  });

  it('allows draft threshold labels and percentages but validates them on activation', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(
      payload({
        name: 'Custom Threshold Labels',
        classificationThresholds: [
          { classification: 'EXCEPTIONAL', name: 'Outstanding', minPercent: 90 },
          { classification: 'STRONG', name: 'Very Good', minPercent: 50 },
          { classification: 'DEVELOPING', name: 'Fair', minPercent: 30 },
        ],
      }),
      admin.id,
    );

    expect(created.status).toBe('DRAFT');
    await expect(
      AssessmentTemplateService.activateAssessmentTemplate(created.id, admin.id),
    ).rejects.toThrow('must define four valid classification thresholds');

    const updated = await AssessmentTemplateService.updateAssessmentTemplate(
      created.id,
      {
        classificationThresholds: [
          { classification: 'EXCEPTIONAL', name: 'Outstanding', minPercent: 90 },
          { classification: 'STRONG', name: 'Very Good', minPercent: 70 },
          { classification: 'DEVELOPING', name: 'Fair', minPercent: 30 },
          { classification: 'NEEDS_SUPPORT', name: 'Needs Support', minPercent: 0 },
        ],
      },
      admin.id,
    );
    expect(updated.classificationThresholds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ classification: 'STRONG', name: 'Very Good', minPercent: 70 }),
      ]),
    );
    await expect(
      AssessmentTemplateService.activateAssessmentTemplate(created.id, admin.id),
    ).resolves.toMatchObject({ status: 'ACTIVE', isActive: true });
  });

  it('rejects activation when section or question orders have gaps', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(
      payload({
        name: 'Gap Order Template',
        sections: [
          {
            title: 'Section One',
            order: 1,
            questions: [
              {
                questionText: 'First question',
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
            title: 'Section Three',
            order: 3,
            questions: [
              {
                questionText: 'Third question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 2,
                requiresNarrative: true,
                isRequired: true,
                options: booleanOptions(),
              },
            ],
          },
        ],
      }),
      admin.id,
    );

    await expect(
      AssessmentTemplateService.activateAssessmentTemplate(created.id, admin.id),
    ).rejects.toThrow('Assessment template section order must be sequential with no gaps');
  });

  it('revalidates persisted question structure before activation', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);
    const ratingQuestion = created.sections[0].questions[0];

    await prisma.assessmentTemplateQuestionOption.deleteMany({
      where: { questionId: ratingQuestion.id, order: 5 },
    });

    await expect(
      AssessmentTemplateService.activateAssessmentTemplate(created.id, admin.id),
    ).rejects.toThrow(
      'Assessment template has invalid or incomplete sections/questions and cannot be activated.',
    );
  });

  it('rejects duplicate template names', async () => {
    const admin = await actor();
    const dto = payload({ name: 'Unique Template Name' });
    await AssessmentTemplateService.createAssessmentTemplate(dto, admin.id);

    await expect(
      AssessmentTemplateService.createAssessmentTemplate({ ...dto }, admin.id),
    ).rejects.toThrow('Assessment template name already exists.');
  });

  it('updates metadata and structure before the template is used', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);

    const updated = await AssessmentTemplateService.updateAssessmentTemplate(
      created.id,
      {
        name: 'Updated Template',
        sections: [
          {
            title: 'Quality',
            order: 1,
            questions: [
              {
                questionText: 'Was the work complete?',
                questionType: 'SINGLE_CHOICE',
                isRequired: true,
                requiresNarrative: true,
                order: 1,
                options: [
                  { label: 'Yes', value: 'yes', score: 2, order: 1 },
                  { label: 'No', value: 'no', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      },
      admin.id,
    );

    expect(updated.name).toBe('Updated Template');
    expect(updated.sections[0].title).toBe('Quality');
    expect(updated.sections[0].questions[0].questionType).toBe('SINGLE_CHOICE');
  });

  it('allows reusing the same template across multiple cycles', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);
    await cycleContext(created.id, 'DRAFT');
    await cycleContext(created.id, 'DRAFT');

    const count = await AssessmentTemplateRepository.countCycles(created.id);
    expect(count).toBe(2);
  });

  it('allows metadata updates but blocks structural changes once referenced by a cycle', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);
    await cycleContext(created.id);

    const metadataUpdated = await AssessmentTemplateService.updateAssessmentTemplate(
      created.id,
      {
        name: 'Locked Template Renamed',
        description: 'Locked template description',
        sections: [
          {
            id: created.sections[0].id,
            title: 'Delivery Metadata Only',
            description: 'Updated section description',
            order: created.sections[0].order,
            questions: created.sections[0].questions.map((question) => ({
              id: question.id,
              questionText: question.questionText,
              description: 'Updated question description',
              helpText: 'Updated help text',
              questionType: question.questionType,
              scoringMode: question.scoringMode,
              isRequired: question.isRequired,
              requiresNarrative: question.requiresNarrative,
              order: question.order,
              scaleSize: question.scaleSize ?? undefined,
              options: question.options,
            })),
          },
        ],
      },
      admin.id,
    );

    expect(metadataUpdated.name).toBe('Locked Template Renamed');
    expect(metadataUpdated.sections[0].title).toBe('Delivery Metadata Only');
    expect(metadataUpdated.sections[0].questions[0].description).toBe(
      'Updated question description',
    );
    expect(metadataUpdated.sections[0].questions[0].helpText).toBe('Updated help text');

    await expect(
      AssessmentTemplateService.updateAssessmentTemplate(
        created.id,
        {
          sections: [
            {
              title: 'Locked',
              order: 1,
              questions: [
                {
                  questionText: 'This should not be saved',
                  questionType: 'BOOLEAN',
                  isRequired: true,
                  requiresNarrative: true,
                  trueOptionValue: 'true',
                  order: 1,
                  options: booleanOptions(),
                },
              ],
            },
          ],
        },
        admin.id,
      ),
    ).rejects.toThrow(
      'This template is already used by one or more assessment cycles. Create a clone to make structural changes.',
    );

    await expect(
      AssessmentTemplateService.deleteAssessmentTemplate(created.id, admin.id),
    ).rejects.toThrow('Assessment template cannot be deleted');

    await expect(
      AssessmentTemplateService.updateAssessmentTemplate(
        created.id,
        { description: 'Still editable' },
        admin.id,
      ),
    ).resolves.toHaveProperty('description', 'Still editable');
  });

  it('blocks deactivation for active cycles', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);
    await AssessmentTemplateService.activateAssessmentTemplate(created.id, admin.id);
    await cycleContext(created.id, 'ACTIVE');

    await expect(
      AssessmentTemplateService.moveAssessmentTemplateToDraft(created.id, admin.id),
    ).rejects.toThrow('Assessment template cannot be deactivated');
  });

  it('soft deletes unused templates', async () => {
    const admin = await actor();
    const created = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);
    await AssessmentTemplateService.deleteAssessmentTemplate(created.id, admin.id);

    await expect(AssessmentTemplateService.getAssessmentTemplateById(created.id)).rejects.toThrow(
      'Assessment template not found.',
    );
  });

  it('clones templates with new record IDs and no inherited cycle relationships', async () => {
    const admin = await actor();
    const original = await AssessmentTemplateService.createAssessmentTemplate(payload(), admin.id);
    await cycleContext(original.id);

    const clone = await AssessmentTemplateService.cloneAssessmentTemplate(original.id, admin.id);

    expect(clone.id).not.toBe(original.id);
    expect(clone.name).toBe(`${original.name} (Copy)`);
    expect(clone.sections).toHaveLength(original.sections.length);
    expect(clone.sections[0].id).not.toBe(original.sections[0].id);
    expect(clone.sections[0].order).toBe(original.sections[0].order);
    expect(clone.sections[0].questions[0].id).not.toBe(original.sections[0].questions[0].id);
    expect(clone.sections[0].questions[0].questionType).toBe(
      original.sections[0].questions[0].questionType,
    );
    expect(clone.sections[0].questions[0].isRequired).toBe(
      original.sections[0].questions[0].isRequired,
    );
    expect(clone.sections[0].questions[0].scaleSize).toBe(
      original.sections[0].questions[0].scaleSize,
    );
    expect(clone.isActive).toBe(false);

    await expect(AssessmentTemplateRepository.countCycles(clone.id)).resolves.toBe(0);

    const modifiedClone = await AssessmentTemplateService.updateAssessmentTemplate(
      clone.id,
      {
        sections: [
          {
            title: 'Clone Delivery',
            order: 1,
            questions: [
              ...clone.sections[0].questions.map((question) => ({
                questionText: question.questionText,
                description: question.description,
                helpText: question.helpText,
                questionType: question.questionType,
                scoringMode: question.scoringMode,
                trueOptionValue: question.trueOptionValue ?? undefined,
                isRequired: question.isRequired,
                requiresNarrative: question.requiresNarrative,
                order: question.order,
                scaleSize: question.scaleSize ?? undefined,
                options: question.options.map((option) => ({
                  label: option.label,
                  value: option.value,
                  score: option.score,
                  order: option.order,
                })),
              })),
              {
                questionText: 'New clone-only question',
                questionType: 'SINGLE_CHOICE',
                isRequired: true,
                requiresNarrative: true,
                order: 3,
                options: [
                  { label: 'Yes', value: 'yes', score: 2, order: 1 },
                  { label: 'No', value: 'no', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      },
      admin.id,
    );
    const unchangedOriginal = await AssessmentTemplateService.getAssessmentTemplateById(
      original.id,
    );

    expect(modifiedClone.sections[0].questions).toHaveLength(3);
    expect(unchangedOriginal.sections[0].questions).toHaveLength(2);
  });
});
