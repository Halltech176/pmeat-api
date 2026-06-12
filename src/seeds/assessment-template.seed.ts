import { z } from 'zod';
import { logger } from '../common/logging/logger';
import { prisma } from '../database/prisma';
import { createAssessmentTemplateSchema } from '../modules/assessment-templates/assessment-template.dto';
import templateSeeds from './data/assessment-templates.json';

const templateSeedSchema = z.array(
  z.object({
    intendedRoles: z.array(z.enum(['PM', 'BA', 'LCI'])).min(1),
    template: createAssessmentTemplateSchema,
  }),
);

function questionCreateData(
  question: z.infer<typeof createAssessmentTemplateSchema>['sections'][number]['questions'][number],
) {
  return {
    questionText: question.questionText,
    description: question.description,
    helpText: question.helpText,
    narrativePrompt: question.narrativePrompt,
    requiresNarrative: question.requiresNarrative,
    questionType: question.questionType,
    isRequired: question.isRequired,
    order: question.order,
    minScore: question.minScore,
    maxScore: question.maxScore,
    options: question.options.length
      ? {
          create: question.options.map((option) => ({
            label: option.label,
            value: option.value,
            score: option.score,
            order: option.order,
          })),
        }
      : undefined,
  };
}

function sectionCreateData(template: z.infer<typeof createAssessmentTemplateSchema>) {
  return template.sections.map((section) => ({
    title: section.title,
    description: section.description,
    order: section.order,
    questions: { create: section.questions.map(questionCreateData) },
  }));
}

export async function seedAssessmentTemplates(): Promise<void> {
  const seeds = templateSeedSchema.parse(templateSeeds);

  await prisma.assessmentTemplate.updateMany({
    where: {
      name: 'Default Assessment Template',
      deletedAt: null,
      sections: { none: {} },
    },
    data: {
      isActive: false,
      description: 'Deprecated empty placeholder. Use one of the seeded assessment templates.',
    },
  });

  for (const seed of seeds) {
    const existing = await prisma.assessmentTemplate.findFirst({
      where: { name: seed.template.name, deletedAt: null },
      select: { id: true },
    });
    const description = `${seed.template.description ?? ''} Intended respondent roles: ${seed.intendedRoles.join(', ')}.`;

    if (existing) {
      await prisma.$transaction(async (tx) => {
        await tx.assessmentTemplateSection.deleteMany({ where: { templateId: existing.id } });
        await tx.assessmentTemplate.update({
          where: { id: existing.id },
          data: {
            description,
            classificationThresholds: seed.template.classificationThresholds,
            isActive: true,
            sections: { create: sectionCreateData(seed.template) },
          },
        });
      });
    } else {
      await prisma.assessmentTemplate.create({
        data: {
          name: seed.template.name,
          description,
          classificationThresholds: seed.template.classificationThresholds,
          isActive: true,
          sections: { create: sectionCreateData(seed.template) },
        },
      });
    }

    logger.info(
      { template: seed.template.name, intendedRoles: seed.intendedRoles },
      'Assessment template seeded',
    );
  }
}
