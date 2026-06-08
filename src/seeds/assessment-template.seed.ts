import { logger } from '../common/logging/logger';
import { prisma } from '../database/prisma';

const DEFAULT_TEMPLATE_NAME = 'PM Stakeholder Feedback Assessment';

const sections = [
  {
    title: 'Relationship Management',
    description: 'Assess how effectively the PM manages stakeholder relationships.',
    order: 1,
    questions: [
      {
        questionText: 'How effectively does the PM maintain productive stakeholder relationships?',
        description: 'Consider responsiveness, trust, clarity, and consistency.',
        helpText: 'Use recent examples from this cycle.',
        narrativePrompt: 'Describe the evidence behind your rating.',
        requiresNarrative: true,
        questionType: 'RATING' as const,
        isRequired: true,
        order: 1,
        minScore: 1,
        maxScore: 5,
      },
      {
        questionText: 'How often does the PM follow through on agreed actions?',
        description: 'Select the option that best matches observed follow-through.',
        narrativePrompt: 'Give one example of follow-through or missed follow-through.',
        requiresNarrative: true,
        questionType: 'SINGLE_CHOICE' as const,
        isRequired: true,
        order: 2,
        options: [
          { label: 'Rarely', value: 'rarely', score: 1, order: 1 },
          { label: 'Sometimes', value: 'sometimes', score: 3, order: 2 },
          { label: 'Consistently', value: 'consistently', score: 5, order: 3 },
        ],
      },
    ],
  },
  {
    title: 'Execution and Impact',
    description: 'Assess delivery quality and measurable contribution.',
    order: 2,
    questions: [
      {
        questionText: 'Rate the PM contribution to partnership outcomes this cycle.',
        description: 'Consider delivery quality, issue resolution, and measurable progress.',
        narrativePrompt: 'State the outcomes or incidents that informed your score.',
        requiresNarrative: true,
        questionType: 'RATING' as const,
        isRequired: true,
        order: 1,
        minScore: 1,
        maxScore: 5,
      },
      {
        questionText: 'Which areas need the most improvement?',
        description: 'Choose all that apply.',
        narrativePrompt: 'Explain why these areas matter for the next cycle.',
        requiresNarrative: true,
        questionType: 'MULTIPLE_CHOICE' as const,
        isRequired: true,
        order: 2,
        options: [
          { label: 'Communication', value: 'communication', score: 2, order: 1 },
          { label: 'Planning', value: 'planning', score: 2, order: 2 },
          { label: 'Follow-through', value: 'follow_through', score: 2, order: 3 },
          { label: 'Escalation', value: 'escalation', score: 2, order: 4 },
        ],
      },
    ],
  },
  {
    title: 'Narrative Evidence',
    description: 'Capture qualitative evidence for supervisor review.',
    order: 3,
    questions: [
      {
        questionText: 'Provide the most important narrative evidence for this assessment.',
        description: 'Summarize concrete observations, dates, deliverables, or interactions.',
        narrativePrompt: 'Write concise evidence that a supervisor can verify.',
        requiresNarrative: false,
        questionType: 'TEXT' as const,
        isRequired: true,
        order: 1,
      },
    ],
  },
];

function sectionCreateData() {
  return sections.map((section) => ({
    title: section.title,
    description: section.description,
    order: section.order,
    questions: {
      create: section.questions.map((question) => ({
        questionText: question.questionText,
        description: question.description,
        helpText: 'helpText' in question ? question.helpText : undefined,
        narrativePrompt: question.narrativePrompt,
        requiresNarrative: question.requiresNarrative,
        questionType: question.questionType,
        isRequired: question.isRequired,
        order: question.order,
        minScore: 'minScore' in question ? question.minScore : undefined,
        maxScore: 'maxScore' in question ? question.maxScore : undefined,
        options:
          'options' in question
            ? {
                create: (question.options ?? []).map((option) => ({
                  label: option.label,
                  value: option.value,
                  score: option.score,
                  order: option.order,
                })),
              }
            : undefined,
      })),
    },
  }));
}

export async function seedAssessmentTemplates(): Promise<void> {
  await prisma.assessmentTemplate.updateMany({
    where: {
      name: 'Default Assessment Template',
      deletedAt: null,
      sections: { none: {} },
    },
    data: {
      isActive: false,
      description: 'Deprecated empty placeholder. Use PM Stakeholder Feedback Assessment.',
    },
  });

  const existing = await prisma.assessmentTemplate.findFirst({
    where: { name: DEFAULT_TEMPLATE_NAME, deletedAt: null },
    select: { id: true, sections: { select: { id: true } } },
  });

  if (existing && existing.sections.length > 0) {
    logger.info({ template: DEFAULT_TEMPLATE_NAME }, 'Assessment template seed already exists');
    return;
  }

  const emptyDefault = existing
    ? null
    : await prisma.assessmentTemplate.findFirst({
        where: { deletedAt: null, sections: { none: {} } },
        select: { id: true, name: true },
        orderBy: { createdAt: 'asc' },
      });

  if (existing || emptyDefault) {
    const templateId = (existing ?? emptyDefault)!.id;
    await prisma.$transaction(async (tx) => {
      await tx.assessmentTemplateSection.deleteMany({ where: { templateId } });
      await tx.assessmentTemplate.update({
        where: { id: templateId },
        data: {
          name: DEFAULT_TEMPLATE_NAME,
          description: 'Default seeded question bank for BA/LCI feedback about assigned PMs.',
          isActive: true,
          sections: { create: sectionCreateData() },
        },
      });
    });
    logger.info({ template: DEFAULT_TEMPLATE_NAME }, 'Assessment template question bank repaired');
    return;
  }

  await prisma.assessmentTemplate.create({
    data: {
      name: DEFAULT_TEMPLATE_NAME,
      description: 'Default seeded question bank for BA/LCI feedback about assigned PMs.',
      isActive: true,
      sections: { create: sectionCreateData() },
    },
  });

  logger.info({ template: DEFAULT_TEMPLATE_NAME }, 'Assessment template question bank seeded');
}
