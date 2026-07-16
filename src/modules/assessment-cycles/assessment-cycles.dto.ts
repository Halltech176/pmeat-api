import { z } from 'zod';
import { RoleNames, RoleName } from '../../common/constants/app.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';
import { descriptionSchema, labelSchema, urlSchema } from '../../common/validation/common.schemas';
import { currentCycleYearMinimum, CyclePeriods, CyclePeriod } from './assessment-cycle-period';
import {
  createAssessmentTemplateQuestionSchema,
  createAssessmentTemplateQuestionsSchema,
  updateAssessmentTemplateQuestionSchema,
  updateAssessmentTemplateSectionSchema,
  QuestionType,
  assessmentTemplateSectionSchema,
  classificationThresholdsSchema,
  gradeBandsSchema,
  phiAllocationSchema,
} from '../assessment-templates/assessment-template.dto';

export const CycleFrequencies = ['QUARTERLY', 'HALF_YEARLY', 'ANNUAL', 'AD_HOC'] as const;
export const CycleStatuses = ['DRAFT', 'ACTIVE', 'CLOSED'] as const;
export const AssessableRoles = [RoleNames.PM, RoleNames.BA, RoleNames.LCI] as const;
export const CycleCreationModes = ['TEMPLATE_BASED', 'CUSTOM'] as const;

export const assessmentCycleIdsSchema = z
  .object({
    ids: z.array(uuidSchema).min(1).max(100),
  })
  .strict()
  .refine(({ ids }) => new Set(ids).size === ids.length, {
    path: ['ids'],
    message: 'Assessment cycle IDs must be unique.',
  });

const isoDateSchema = z.preprocess((value) => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return value;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date;
}, z.date());
const inclusiveEndDateSchema = z.preprocess((value) => {
  if (!(value instanceof Date) && typeof value !== 'string') return value;
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  if (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  ) {
    date.setUTCHours(23, 59, 59, 999);
  }
  return date;
}, z.date());
const cycleYearMinimum = currentCycleYearMinimum();
const cycleYearSchema = z.preprocess(
  (value) => {
    if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
    return value;
  },
  z
    .number()
    .int()
    .min(cycleYearMinimum, {
      message: `Assessment cycle year cannot be earlier than ${cycleYearMinimum}.`,
    }),
);

const draftTargetRolesSchema = z
  .array(z.enum(AssessableRoles))
  .max(3)
  .refine((roles) => new Set(roles).size === roles.length, {
    message: 'Target roles must be unique.',
  });
const regionIdsSchema = z
  .array(uuidSchema)
  .max(100)
  .default([])
  .refine((value) => new Set(value).size === value.length, 'Region IDs must be unique.');
const roleTemplateIdsSchema = z
  .object({
    PM: uuidSchema.optional(),
    BA: uuidSchema.optional(),
    LCI: uuidSchema.optional(),
  })
  .strict();
const cycleSectionBaseSchema = z.preprocess((value) => {
  if (!value || typeof value !== 'object') return value;
  const section = { ...(value as Record<string, unknown>) };
  delete section.audience;
  delete section.targetRole;
  delete section.targetRoles;
  return section;
}, assessmentTemplateSectionSchema);
const cycleSectionSchema = cycleSectionBaseSchema.and(
  z.object({
    audience: z.enum(['SELF', 'STAKEHOLDER']),
    targetRole: z.enum(AssessableRoles).optional(),
    targetRoles: z.array(z.enum(AssessableRoles)).min(1).max(3).optional(),
  }),
);
function inferAssessmentCycleSectionAudience(section: Record<string, unknown>) {
  const targetRoles = Array.isArray(section.targetRoles)
    ? section.targetRoles.filter(
        (role): role is AssessableRole =>
          typeof role === 'string' && AssessableRoles.includes(role as AssessableRole),
      )
    : [];
  const explicitRoles =
    targetRoles.length > 0
      ? targetRoles
      : typeof section.targetRole === 'string' &&
          AssessableRoles.includes(section.targetRole as AssessableRole)
        ? [section.targetRole as AssessableRole]
        : [];
  return explicitRoles.every((role) => role === RoleNames.PM) ? 'SELF' : 'STAKEHOLDER';
}

export function normalizeAssessmentCycleSectionInput<T extends Record<string, unknown>>(
  section: T,
) {
  return {
    ...section,
    audience:
      (section.audience as 'SELF' | 'STAKEHOLDER' | undefined) ??
      inferAssessmentCycleSectionAudience(section),
  };
}

export function normalizeAssessmentCycleSectionsInput<T extends Record<string, unknown>>(
  sections: T[],
) {
  return sections.map((section) => normalizeAssessmentCycleSectionInput(section));
}

const createAssessmentCycleSectionItemSchema = z.preprocess((value) => {
  if (!value || typeof value !== 'object') return value;
  return normalizeAssessmentCycleSectionInput(value as Record<string, unknown>);
}, cycleSectionSchema);

function addSequentialOrderIssues(
  items: Array<{ order: number }>,
  ctx: z.RefinementCtx,
  pathPrefix: Array<string | number>,
  message: string,
) {
  const sorted = [...items]
    .map((item, index) => ({ order: item.order, index }))
    .sort((left, right) => left.order - right.order);
  for (const [position, item] of sorted.entries()) {
    const expectedOrder = position + 1;
    if (item.order !== expectedOrder) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, item.index, 'order'],
        message,
      });
    }
  }
}

export const createAssessmentCycleSchema = z
  .object({
    name: labelSchema,
    description: descriptionSchema.optional(),
    frequency: z.enum(CycleFrequencies),
    period: z.enum(CyclePeriods).optional(),
    year: cycleYearSchema.optional(),
    startDate: isoDateSchema,
    endDate: inclusiveEndDateSchema,
    creationMode: z.enum(CycleCreationModes).optional().default('TEMPLATE_BASED'),
    roleTemplateIds: roleTemplateIdsSchema.optional(),
    frontendUrl: urlSchema.optional(),
    classificationThresholds: classificationThresholdsSchema.optional(),
    phiAllocation: phiAllocationSchema.optional(),
    gradeBands: gradeBandsSchema.optional(),
    sections: z.array(cycleSectionSchema).optional().default([]),
    reviewEndDate: inclusiveEndDateSchema.optional(),
    regionIds: regionIdsSchema.optional().default([]),
    targetRoles: draftTargetRolesSchema.optional().default([]),
    status: z.enum(['DRAFT', 'ACTIVE']).optional(),
  })
  .strict()
  .superRefine((cycle, ctx) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (cycle.endDate < today) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Assessment cycle end date cannot be in the past.',
      });
    }
    if (cycle.creationMode === 'TEMPLATE_BASED') {
      if (cycle.sections.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sections'],
          message: 'Inline sections are only allowed for custom cycles.',
        });
      }
      if (cycle.classificationThresholds) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['classificationThresholds'],
          message: 'Template-based cycles inherit classification thresholds from the template.',
        });
      }
      if (cycle.phiAllocation) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['phiAllocation'],
          message: 'Template-based cycles inherit PHI allocation from the template.',
        });
      }
      if (cycle.gradeBands) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['gradeBands'],
          message: 'Template-based cycles inherit grade bands from the template.',
        });
      }
    } else {
      if (cycle.roleTemplateIds) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['roleTemplateIds'],
          message: 'Custom cycles cannot reference assessment templates.',
        });
      }
      const keys = new Set<string>();
      for (const [index, section] of cycle.sections.entries()) {
        const explicitTargetRoles =
          section.targetRoles ?? (section.targetRole ? [section.targetRole] : []);
        if (
          section.targetRole &&
          section.targetRoles &&
          !section.targetRoles.includes(section.targetRole)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sections', index, 'targetRoles'],
            message: 'targetRole must also be included in targetRoles when both are provided.',
          });
        }
        const sectionGroups =
          explicitTargetRoles.length > 0 ? explicitTargetRoles : [section.audience];
        for (const group of sectionGroups) {
          const key = `${group}:${section.order}`;
          if (keys.has(key)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['sections', index, 'order'],
              message: 'Section order must be unique within each audience or target role.',
            });
          }
          keys.add(key);
        }
      }
      const sectionsByGroup = new Map<string, typeof cycle.sections>();
      for (const section of cycle.sections) {
        const explicitTargetRoles =
          section.targetRoles ?? (section.targetRole ? [section.targetRole] : []);
        const sectionGroups =
          explicitTargetRoles.length > 0 ? explicitTargetRoles : [section.audience];
        for (const key of sectionGroups) {
          const grouped = sectionsByGroup.get(key) ?? [];
          grouped.push(section);
          sectionsByGroup.set(key, grouped);
        }
      }
      for (const [group, sections] of sectionsByGroup.entries()) {
        addSequentialOrderIssues(
          sections,
          ctx,
          ['sections'],
          `Section order must be sequential with no gaps within ${group}.`,
        );
      }
    }
  });

export const updateAssessmentCycleSchema = z
  .object({
    name: labelSchema.optional(),
    description: descriptionSchema.optional().nullable(),
    frequency: z.enum(CycleFrequencies).optional(),
    period: z.enum(CyclePeriods).optional(),
    year: cycleYearSchema.optional(),
    startDate: isoDateSchema.optional(),
    endDate: inclusiveEndDateSchema.optional(),
    frontendUrl: urlSchema.optional().nullable(),
    roleTemplateIds: roleTemplateIdsSchema.optional(),
    classificationThresholds: classificationThresholdsSchema.optional(),
    phiAllocation: phiAllocationSchema.optional(),
    gradeBands: gradeBandsSchema.optional(),
    reviewEndDate: inclusiveEndDateSchema.optional().nullable(),
    regionIds: regionIdsSchema.optional(),
    creationMode: z.enum(CycleCreationModes).optional(),
    targetRoles: draftTargetRolesSchema.optional(),
    sections: z.array(createAssessmentCycleSectionItemSchema).optional(),
  })
  .strict()
  .superRefine((cycle, ctx) => {
    if (cycle.endDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (cycle.endDate < today) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endDate'],
          message: 'Assessment cycle end date cannot be in the past.',
        });
      }
    }

    if (!cycle.sections) return;

    const keys = new Set<string>();
    for (const [index, section] of cycle.sections.entries()) {
      const explicitTargetRoles =
        section.targetRoles ?? (section.targetRole ? [section.targetRole] : []);
      if (
        section.targetRole &&
        section.targetRoles &&
        !section.targetRoles.includes(section.targetRole)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sections', index, 'targetRoles'],
          message: 'targetRole must also be included in targetRoles when both are provided.',
        });
      }
      const sectionGroups =
        explicitTargetRoles.length > 0 ? explicitTargetRoles : [section.audience];
      for (const group of sectionGroups) {
        const key = `${group}:${section.order}`;
        if (keys.has(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sections', index, 'order'],
            message: 'Section order must be unique within each audience or target role.',
          });
        }
        keys.add(key);
      }
    }

    const sectionsByGroup = new Map<string, typeof cycle.sections>();
    for (const section of cycle.sections) {
      const explicitTargetRoles =
        section.targetRoles ?? (section.targetRole ? [section.targetRole] : []);
      const sectionGroups =
        explicitTargetRoles.length > 0 ? explicitTargetRoles : [section.audience];
      for (const key of sectionGroups) {
        const grouped = sectionsByGroup.get(key) ?? [];
        grouped.push(section);
        sectionsByGroup.set(key, grouped);
      }
    }
    for (const [group, sections] of sectionsByGroup.entries()) {
      addSequentialOrderIssues(
        sections,
        ctx,
        ['sections'],
        `Section order must be sequential with no gaps within ${group}.`,
      );
    }
  });

export const ImportAssessmentCycleModes = ['REPLACE_ROLE_STRUCTURE'] as const;

export const importAssessmentCycleStructureSchema = z
  .object({
    sourceCycleId: uuidSchema,
    targetRole: z.enum(AssessableRoles),
    mode: z.enum(ImportAssessmentCycleModes).optional().default('REPLACE_ROLE_STRUCTURE'),
  })
  .strict();

export const createAssessmentCycleSectionSchema = z.union([
  createAssessmentCycleSectionItemSchema,
  z.array(createAssessmentCycleSectionItemSchema).min(1),
]);
export const updateAssessmentCycleSectionSchema = updateAssessmentTemplateSectionSchema;
export const createAssessmentCycleQuestionSchema = createAssessmentTemplateQuestionSchema;
export const createAssessmentCycleQuestionsSchema = createAssessmentTemplateQuestionsSchema;
export const updateAssessmentCycleQuestionSchema = updateAssessmentTemplateQuestionSchema;

function commaSeparatedQueryValues(value: unknown): unknown[] {
  const values: unknown[] = [];
  if (Array.isArray(value)) {
    for (const item of value) values.push(item as unknown);
  } else {
    values.push(value);
  }
  return values.flatMap((item): unknown[] =>
    typeof item === 'string'
      ? item
          .split(',')
          .map((entry) => entry.trim())
          .filter(Boolean)
      : [item],
  );
}

const targetRolesQuerySchema = z.preprocess(
  commaSeparatedQueryValues,
  z
    .array(z.enum(AssessableRoles))
    .min(1)
    .max(AssessableRoles.length)
    .transform((roles) => [...new Set(roles)]),
);

const participantIdsQuerySchema = z.preprocess(
  commaSeparatedQueryValues,
  z
    .array(uuidSchema)
    .min(1)
    .max(100)
    .transform((ids) => [...new Set(ids)]),
);

export const listAssessmentCyclesQuerySchema = z
  .object({
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    search: z.string().optional(),
    sort: z.string().optional(),
    sortBy: z.string().optional(),
    order: z.enum(['asc', 'desc']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    status: z.enum(CycleStatuses).optional(),
    frequency: z.enum(CycleFrequencies).optional(),
    creationMode: z.enum(CycleCreationModes).optional(),
    period: z.enum(CyclePeriods).optional(),
    year: z.string().regex(/^\d+$/).optional(),
    templateId: uuidSchema.optional(),
    createdById: uuidSchema.optional(),
    regionId: uuidSchema.optional(),
    targetRoles: targetRolesQuerySchema.optional(),
    roleMatch: z.enum(['any', 'all']).optional(),
    participantIds: participantIdsQuerySchema.optional(),
    startDateFrom: z.string().datetime().optional(),
    startDateTo: z.string().datetime().optional(),
    endDateFrom: z.string().datetime().optional(),
    endDateTo: z.string().datetime().optional(),
  })
  .passthrough();

export interface IAssessmentTemplate {
  id: string;
  name: string;
  status: 'DRAFT' | 'ACTIVE';
  isActive: boolean;
  targetRoles: RoleName[];
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  sections?: Array<{
    id: string;
    order: number;
    questions: Array<{ id: string; order: number }>;
  }>;
}

export interface IAssessmentCycle {
  id: string;
  name: string;
  description?: string | null;
  frequency: CycleFrequency;
  creationMode: CycleCreationMode;
  period: string;
  year: number;
  startDate: Date;
  endDate: Date;
  frontendUrl?: string | null;
  roleTemplateIds?: unknown;
  classificationThresholds: unknown;
  phiAllocation: unknown;
  gradeBands: unknown;
  targetRoles: RoleName[];
  regions?: Array<{
    region: {
      id: string;
      name: string;
      code: string;
      status: string;
    };
  }>;
  status: CycleStatus;
  publishedAt?: Date | null;
  publishedById?: string | null;
  closedAt?: Date | null;
  closedById?: string | null;
  cancelledAt?: Date | null;
  cancelledById?: string | null;
  cancellationReason?: string | null;
  reviewEndDate?: Date | null;
  assessmentClosedAt?: Date | null;
  createdById: string;
  updatedById?: string | null;
  lastPublishedSnapshot?: unknown;
  publicShareEnabled?: boolean;
  publicSharedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
  sections?: IAssessmentCycleSection[];
  myAssessmentStatus?: {
    overall: 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED';
    selfAssessment: 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | null;
    stakeholderFeedback: Array<{
      targetPmId: string;
      targetPmName: string;
      status: 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED';
    }>;
  };
}

export interface IAssessmentCycleQuestionOption {
  id: string;
  cycleQuestionId: string;
  sourceOptionId?: string | null;
  label: string;
  value: string;
  score: number;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentCycleQuestion {
  id: string;
  cycleSectionId: string;
  sourceQuestionId?: string | null;
  questionText: string;
  description?: string | null;
  helpText?: string | null;
  narrativePrompt?: string | null;
  requiresNarrative: boolean;
  questionType: QuestionType;
  scoringMode?: 'NONE' | 'MANUAL';
  trueOptionValue?: string | null;
  isRequired: boolean;
  order: number;
  scaleSize?: number | null;
  minScore?: number | null;
  maxScore?: number | null;
  minLabel?: string | null;
  maxLabel?: string | null;
  isCustom: boolean;
  createdAt: Date;
  updatedAt: Date;
  options: IAssessmentCycleQuestionOption[];
}

export interface IAssessmentCycleSection {
  id: string;
  cycleId: string;
  sourceSectionId?: string | null;
  title: string;
  description?: string | null;
  order: number;
  audience: 'SELF' | 'STAKEHOLDER';
  targetRole?: RoleName | null;
  createdAt: Date;
  updatedAt: Date;
  questions: IAssessmentCycleQuestion[];
}

export const AssessmentCycleAllowedFilters = [
  'status',
  'frequency',
  'creationMode',
  'period',
  'year',
  'createdById',
  'regionId',
  'startDate',
  'endDate',
  'createdAt',
] as const;
export const AssessmentCycleAllowedSortFields = [
  'name',
  'status',
  'frequency',
  'creationMode',
  'period',
  'year',
  'startDate',
  'endDate',
  'createdAt',
  'deletedAt',
] as const;
export const AssessmentCycleSearchableFields = ['name', 'description'] as const;
export const AssessmentCycleSelectableFields = [
  'id',
  'name',
  'description',
  'frequency',
  'creationMode',
  'period',
  'year',
  'startDate',
  'endDate',
  'frontendUrl',
  'roleTemplateIds',
  'classificationThresholds',
  'phiAllocation',
  'gradeBands',
  'targetRoles',
  'regionIds',
  'status',
  'publishedAt',
  'publishedById',
  'closedAt',
  'closedById',
  'cancelledAt',
  'cancelledById',
  'cancellationReason',
  'reviewEndDate',
  'assessmentClosedAt',
  'createdById',
  'updatedById',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const;

export type CycleFrequency = (typeof CycleFrequencies)[number];
export type CycleCreationMode = (typeof CycleCreationModes)[number];
export type CycleStatus = (typeof CycleStatuses)[number];
export type AssessableRole = (typeof AssessableRoles)[number];
export type AssessmentCyclePeriod = CyclePeriod;
type AssessmentCycleSectionOutput = z.input<typeof assessmentTemplateSectionSchema> & {
  audience: 'SELF' | 'STAKEHOLDER';
  targetRole?: AssessableRole;
  targetRoles?: AssessableRole[];
};
export interface CreateAssessmentCycleDto {
  name: string;
  description?: string;
  frequency: CycleFrequency;
  creationMode?: CycleCreationMode;
  period?: AssessmentCyclePeriod;
  year?: number;
  startDate: Date;
  endDate: Date;
  frontendUrl?: string;
  roleTemplateIds?: Partial<Record<AssessableRole, string>>;
  classificationThresholds?: z.infer<typeof classificationThresholdsSchema>;
  phiAllocation?: z.infer<typeof phiAllocationSchema>;
  gradeBands?: z.infer<typeof gradeBandsSchema>;
  sections?: AssessmentCycleSectionOutput[];
  reviewEndDate?: Date;
  regionIds?: string[];
  targetRoles?: AssessableRole[];
  status?: 'DRAFT' | 'ACTIVE';
}
export interface UpdateAssessmentCycleDto extends z.input<typeof updateAssessmentCycleSchema> {
  sections?: AssessmentCycleSectionOutput[];
}
export type ListAssessmentCyclesQueryDto = z.input<typeof listAssessmentCyclesQuerySchema>;
export type ImportAssessmentCycleStructureDto = z.input<
  typeof importAssessmentCycleStructureSchema
>;
export type CreateAssessmentCycleSectionDto = AssessmentCycleSectionOutput;
export type CreateAssessmentCycleSectionsDto =
  | CreateAssessmentCycleSectionDto
  | CreateAssessmentCycleSectionDto[];
export type UpdateAssessmentCycleSectionDto = z.input<typeof updateAssessmentCycleSectionSchema>;
export type CreateAssessmentCycleQuestionDto = z.input<typeof createAssessmentCycleQuestionSchema>;
export type CreateAssessmentCycleQuestionsDto = z.input<
  typeof createAssessmentCycleQuestionsSchema
>;
export type UpdateAssessmentCycleQuestionDto = z.input<typeof updateAssessmentCycleQuestionSchema>;
