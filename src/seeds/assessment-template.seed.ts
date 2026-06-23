import { z } from 'zod';
import { logger } from '../common/logging/logger';
import { prisma } from '../database/prisma';
import {
  AssessmentTemplateTargetRoles,
  QuestionTypes,
  classificationThresholdsSchema,
  gradeBandsSchema,
  normalizeQuestionForPersistence,
  phiAllocationSchema,
} from '../modules/assessment-templates/assessment-template.dto';
import templateSeeds from './data/assessment-templates.json';

const templateSeedSchema = z.array(
  z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().min(2).max(2000).optional(),
    targetRoles: z.array(z.enum(AssessmentTemplateTargetRoles)).max(3).optional().default([]),
    classificationThresholds: classificationThresholdsSchema.optional(),
    phiAllocation: phiAllocationSchema.optional(),
    gradeBands: gradeBandsSchema.optional(),
    sections: z
      .array(
        z.object({
          title: z.string().trim().min(2).max(120),
          description: z.string().trim().min(2).max(2000).optional().nullable(),
          order: z.coerce.number().int().positive(),
          questions: z
            .array(
              z.object({
                questionText: z.string().trim().min(2).max(500),
                description: z.string().trim().min(2).max(2000).optional().nullable(),
                helpText: z.string().trim().min(2).max(2000).optional().nullable(),
                narrativePrompt: z.string().trim().min(2).max(2000).optional().nullable(),
                requiresNarrative: z.boolean().optional(),
                questionType: z.enum(QuestionTypes),
                scoringMode: z.enum(['NONE', 'MANUAL']).optional(),
                trueOptionValue: z.string().trim().min(1).max(80).optional(),
                isRequired: z.boolean().optional().default(true),
                order: z.coerce.number().int().positive(),
                scaleSize: z.coerce.number().int().positive().optional(),
                minScore: z.coerce.number().int().positive().optional(),
                maxScore: z.coerce.number().int().positive().optional(),
                options: z
                  .array(
                    z.object({
                      label: z.string().trim().min(1).max(120),
                      value: z
                        .string()
                        .trim()
                        .min(1)
                        .max(80)
                        .regex(
                          /^[A-Za-z0-9][A-Za-z0-9_.-]*$/,
                          'Option value contains unsupported characters',
                        )
                        .optional(),
                      score: z.coerce.number().finite(),
                      order: z.coerce.number().int().positive(),
                    }),
                  )
                  .optional()
                  .default([]),
              }),
            )
            .optional()
            .default([]),
        }),
      )
      .optional()
      .default([]),
  }),
);

function questionCreateData(
  question: z.infer<typeof templateSeedSchema>[number]['sections'][number]['questions'][number],
) {
  const normalized = normalizeQuestionForPersistence(question);
  return {
    questionText: normalized.questionText,
    description: normalized.description,
    helpText: normalized.helpText,
    narrativePrompt: normalized.narrativePrompt,
    requiresNarrative: normalized.requiresNarrative,
    questionType: normalized.questionType,
    scoringMode: normalized.scoringMode,
    trueOptionValue: normalized.trueOptionValue,
    isRequired: normalized.isRequired,
    order: normalized.order,
    scaleSize: normalized.scaleSize,
    minScore: null,
    maxScore: null,
    options: normalized.options.length
      ? {
          create: normalized.options.map((option) => ({
            label: option.label,
            value: option.value!,
            score: option.score,
            order: option.order,
          })),
        }
      : undefined,
  };
}

function sectionCreateData(template: z.infer<typeof templateSeedSchema>[number]) {
  return template.sections.map((section) => ({
    title: section.title,
    description: section.description,
    order: section.order,
    questions: { create: section.questions.map(questionCreateData) },
  }));
}

export async function seedAssessmentTemplates(): Promise<void> {
  const seeds = templateSeedSchema.parse(templateSeeds);

  await prisma.assessmentTemplate.deleteMany({
    where: {
      name: 'Default Assessment Template',
      deletedAt: null,
      sections: { none: {} },
    },
  });
  await prisma.assessmentTemplate.updateMany({
    where: {
      deletedAt: null,
      status: 'ACTIVE',
      targetRoles: { isEmpty: true },
    },
    data: {
      status: 'DRAFT',
      isActive: false,
    },
  });

  for (const template of seeds) {
    const existing = await prisma.assessmentTemplate.findFirst({
      where: { name: template.name, deletedAt: null },
      select: { id: true },
    });

    if (existing) {
      await prisma.$transaction(async (tx) => {
        await tx.assessmentTemplateSection.deleteMany({ where: { templateId: existing.id } });
        await tx.assessmentTemplate.update({
          where: { id: existing.id },
          data: {
            description: template.description,
            targetRoles: template.targetRoles,
            classificationThresholds: template.classificationThresholds,
            phiAllocation: template.phiAllocation,
            gradeBands: template.gradeBands,
            isActive: true,
            status: 'ACTIVE',
            sections: { create: sectionCreateData(template) },
          },
        });
      });
    } else {
      await prisma.assessmentTemplate.create({
        data: {
          name: template.name,
          description: template.description,
          targetRoles: template.targetRoles,
          classificationThresholds: template.classificationThresholds,
          phiAllocation: template.phiAllocation,
          gradeBands: template.gradeBands,
          isActive: true,
          status: 'ACTIVE',
          sections: { create: sectionCreateData(template) },
        },
      });
    }

    logger.info({ template: template.name, targetRoles: template.targetRoles }, 'Template seeded');
  }
}
