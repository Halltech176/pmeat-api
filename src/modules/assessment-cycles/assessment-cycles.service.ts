import {
  RoleName,
  RoleNames,
  UserStatus,
  UserStatusType,
} from '../../common/constants/app.constants';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../common/errors/http.errors';
import { logger } from '../../common/logging/logger';
import { DateUtil, TokenHashUtil, UrlUtil } from '../../common/utils/app.utils';
import { appConfig, assessmentCycleConfig, jwtConfig } from '../../config';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvent, JobEvents } from '../../jobs/job.types';
import { DEFAULT_CLASSIFICATION_THRESHOLDS } from '../assessment-scoring/assessment-scoring';
import {
  assessmentTemplateSectionSchema,
  gradeBandsSchema,
  phiAllocationSchema,
  publishableClassificationThresholdsSchema,
} from '../assessment-templates/assessment-template.dto';
import { RegionRepository } from '../regions/region.repository';
import {
  CreateAssessmentCycleQuestionsDto,
  CreateAssessmentCycleSectionsDto,
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  ImportAssessmentCycleStructureDto,
  normalizeAssessmentCycleSectionInput,
  normalizeAssessmentCycleSectionsInput,
  AssessmentCyclePeriod,
  UpdateAssessmentCycleDto,
  UpdateAssessmentCycleQuestionDto,
  UpdateAssessmentCycleSectionDto,
} from './assessment-cycles.dto';
import { resolveCyclePeriodYear } from './assessment-cycle-period';
import { AssessmentCyclePolicy } from './assessment-cycles.policy';
import { AssessmentCycleRepository, isUniqueConstraintError } from './assessment-cycles.repository';

type ActorScope = {
  actorId: string;
  actorRoles?: RoleName[];
};

type CycleEmailRecipient = {
  id: string;
  email: string;
  firstName: string;
  status: UserStatusType;
  inviteUrl?: string;
  pmId?: string;
  pmName?: string;
  pmNames?: string;
  feedbackPmCount?: number;
  roleLabel: string;
  assessmentKind: string;
};

type PendingFeedbackAssignment = Awaited<
  ReturnType<typeof AssessmentCycleRepository.findPendingFeedbackAssignments>
>[number];

async function withUserAssessmentStatuses(cycles: IAssessmentCycle[], userId?: string) {
  if (!userId || cycles.length === 0) return cycles;
  const { participants, feedbackRequests } =
    await AssessmentCycleRepository.findUserAssessmentStatuses(
      cycles.map((cycle) => cycle.id),
      userId,
    );
  return cycles.map((cycle) => {
    const selfAssessment = participants.find(
      (participant) => participant.assessmentCycleId === cycle.id,
    )?.status;
    const stakeholderFeedback = feedbackRequests
      .filter((request) => request.assessmentCycleId === cycle.id)
      .map((request) => ({
        targetPmId: request.targetPmId,
        targetPmName: userFullName(request.targetPm),
        status: request.status,
      }));
    const statuses = [selfAssessment, ...stakeholderFeedback.map((item) => item.status)].filter(
      Boolean,
    ) as Array<'PENDING' | 'IN_PROGRESS' | 'SUBMITTED'>;
    const overall: 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' =
      statuses.length > 0 && statuses.every((status) => status === 'SUBMITTED')
        ? 'SUBMITTED'
        : statuses.some((status) => status !== 'PENDING')
          ? 'IN_PROGRESS'
          : 'PENDING';
    return {
      ...cycle,
      myAssessmentStatus: {
        overall,
        selfAssessment: selfAssessment ?? null,
        stakeholderFeedback,
      },
    };
  });
}

async function getExisting(id: string): Promise<IAssessmentCycle> {
  await AssessmentCycleService.synchronizeAssessmentCycleStatuses();
  const cycle = await AssessmentCycleRepository.findById(id);
  if (!cycle) throw NotFoundError('Assessment cycle not found.');
  return cycle;
}

async function assertTemplateActive(templateId: string, targetRole: RoleName) {
  const template = await AssessmentCycleRepository.findTemplateById(templateId);
  if (!template || !template.isActive || template.status !== 'ACTIVE') {
    throw NotFoundError('Assessment template not found or inactive.');
  }
  if (
    !template.sections?.length ||
    template.sections.some((section) => section.questions.length === 0)
  ) {
    throw UnprocessableError(
      'Assessment template must have at least one section and one question before use.',
    );
  }
  const sortedSectionOrders = (template.sections ?? [])
    .map((section) => section.order)
    .sort((left, right) => left - right);
  for (const [index, order] of sortedSectionOrders.entries()) {
    if (order !== index + 1) {
      throw UnprocessableError(
        'Assessment template section order must be sequential with no gaps before use.',
      );
    }
  }
  for (const section of template.sections ?? []) {
    const sortedQuestionOrders = section.questions
      .map((question) => question.order)
      .sort((left, right) => left - right);
    for (const [index, order] of sortedQuestionOrders.entries()) {
      if (order !== index + 1) {
        throw UnprocessableError(
          'Assessment template question order must be sequential with no gaps before use.',
        );
      }
    }
  }
  if (template.targetRoles.length > 0 && !template.targetRoles.includes(targetRole)) {
    throw UnprocessableError(
      `Assessment template is not configured for the ${targetRole} respondent role.`,
    );
  }
  return template;
}

async function assertCycleTemplatesActive(cycle: {
  creationMode: 'TEMPLATE_BASED' | 'CUSTOM';
  roleTemplateIds?: unknown;
  targetRoles: RoleName[];
}): Promise<void> {
  if (cycle.creationMode === 'CUSTOM') {
    if (
      cycle.roleTemplateIds &&
      typeof cycle.roleTemplateIds === 'object' &&
      Object.keys(cycle.roleTemplateIds).length > 0
    ) {
      throw UnprocessableError('Custom cycles cannot reference assessment templates.');
    }
    return;
  }
  const configuredRoleTemplateIds =
    cycle.roleTemplateIds && typeof cycle.roleTemplateIds === 'object'
      ? (cycle.roleTemplateIds as Partial<Record<RoleName, string>>)
      : {};
  for (const role of cycle.targetRoles) {
    const templateId = configuredRoleTemplateIds[role];
    if (!templateId) {
      throw UnprocessableError(
        `A ${role} assessment template is required when ${role} is targeted.`,
      );
    }
    await assertTemplateActive(templateId, role);
  }
}

async function assertProvidedCycleTemplatesActive(cycle: {
  creationMode: 'TEMPLATE_BASED' | 'CUSTOM';
  roleTemplateIds?: unknown;
}): Promise<void> {
  const configuredRoleTemplateIds =
    cycle.roleTemplateIds && typeof cycle.roleTemplateIds === 'object'
      ? (cycle.roleTemplateIds as Partial<Record<RoleName, string>>)
      : {};
  const configuredEntries = Object.entries(configuredRoleTemplateIds).filter(
    ([, templateId]) => typeof templateId === 'string' && templateId.length > 0,
  ) as Array<[RoleName, string]>;

  if (cycle.creationMode === 'CUSTOM') {
    if (configuredEntries.length > 0) {
      throw UnprocessableError('Custom cycles cannot reference assessment templates.');
    }
    return;
  }

  for (const [role, templateId] of configuredEntries) {
    await assertTemplateActive(templateId, role);
  }
}

function withDefaultReviewEndDate<T extends { endDate: Date; reviewEndDate?: Date | null }>(
  cycle: T,
): T & { reviewEndDate: Date } {
  return {
    ...cycle,
    reviewEndDate:
      cycle.reviewEndDate ?? new Date(cycle.endDate.getTime() + 7 * 24 * 60 * 60 * 1000),
  };
}

function withDerivedPeriodYear<
  T extends { frequency: 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'AD_HOC'; startDate: Date },
>(cycle: T & { period?: IAssessmentCycle['period']; year?: number }) {
  return resolveCyclePeriodYear(cycle);
}

function assertCycleStructureComplete(cycle: {
  targetRoles: RoleName[];
  sections?: Array<{
    audience: 'SELF' | 'STAKEHOLDER';
    targetRole?: RoleName | null;
    targetRoles?: RoleName[] | null;
    order: number;
    questions?: Array<{ order: number }>;
  }>;
}): void {
  const sections = cycle.sections ?? [];
  const selfSections = sections.filter((section) => section.audience === 'SELF');
  const stakeholderSections = sections.filter((section) => section.audience === 'STAKEHOLDER');
  if (sections.some((section) => (section.questions ?? []).length === 0)) {
    throw UnprocessableError(
      'Every assessment cycle section must contain at least one question before use.',
    );
  }
  if (cycle.targetRoles.includes(RoleNames.PM) && selfSections.length === 0) {
    throw UnprocessableError('A self-assessment section is required when PM is targeted.');
  }
  for (const role of cycle.targetRoles) {
    const matchingSections = sections.filter(
      (section) =>
        section.targetRole === role ||
        section.targetRoles?.includes(role) ||
        (!section.targetRole &&
          !section.targetRoles?.length &&
          ((role === RoleNames.PM && section.audience === 'SELF') ||
            (role !== RoleNames.PM && section.audience === 'STAKEHOLDER'))),
    );
    if (matchingSections.length === 0) {
      throw UnprocessableError(
        `An assessment section is required for the ${role} respondent role.`,
      );
    }
  }
  if (
    cycle.targetRoles.some((role) => role === RoleNames.BA || role === RoleNames.LCI) &&
    stakeholderSections.length === 0
  ) {
    throw UnprocessableError(
      'An external stakeholder feedback section is required when BA or LCI is targeted.',
    );
  }
  const sectionsByGroup = new Map<string, typeof sections>();
  for (const section of sections) {
    const sectionGroups = section.targetRoles?.length
      ? section.targetRoles
      : section.targetRole
        ? [section.targetRole]
        : [section.audience];
    for (const key of sectionGroups) {
      const grouped = sectionsByGroup.get(key) ?? [];
      grouped.push(section);
      sectionsByGroup.set(key, grouped);
    }
  }
  for (const [group, groupedSections] of sectionsByGroup.entries()) {
    const sortedSectionOrders = groupedSections
      .map((section) => section.order)
      .sort((left, right) => left - right);
    for (const [index, order] of sortedSectionOrders.entries()) {
      if (order !== index + 1) {
        throw UnprocessableError(
          `Assessment cycle section order must be sequential with no gaps within ${group} before publishing.`,
        );
      }
    }
  }
  for (const section of sections) {
    const sortedQuestionOrders = (section.questions ?? [])
      .map((question) => question.order)
      .sort((left, right) => left - right);
    for (const [index, order] of sortedQuestionOrders.entries()) {
      if (order !== index + 1) {
        throw UnprocessableError(
          'Assessment cycle question order must be sequential with no gaps before publishing.',
        );
      }
    }
  }
}

function assertCycleStructureValid(cycle: {
  sections?: Array<{
    id?: string;
    title?: string;
    description?: string | null;
    audience: 'SELF' | 'STAKEHOLDER';
    targetRole?: RoleName | null;
    targetRoles?: RoleName[] | null;
    order: number;
    questions?: Array<{
      id?: string;
      questionText?: string;
      description?: string | null;
      helpText?: string | null;
      narrativePrompt?: string | null;
      requiresNarrative?: boolean;
      questionType?: 'RATING' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'DROPDOWN' | 'BOOLEAN';
      scoringMode?: 'NONE' | 'MANUAL';
      trueOptionValue?: string | null;
      isRequired?: boolean;
      order: number;
      scaleSize?: number | null;
      minScore?: number | null;
      maxScore?: number | null;
      minLabel?: string | null;
      maxLabel?: string | null;
      options?: Array<{
        id?: string;
        label: string;
        value?: string;
        score: number;
        order: number;
      }>;
    }>;
  }>;
}): void {
  const structure = assessmentTemplateSectionSchema
    .array()
    .min(1)
    .safeParse(
      (cycle.sections ?? []).map((section) => ({
        id: section.id,
        title: section.title,
        description: section.description,
        order: section.order,
        questions: (section.questions ?? []).map((question) => ({
          id: question.id,
          questionText: question.questionText,
          description: question.description,
          helpText: question.helpText,
          narrativePrompt: question.narrativePrompt,
          requiresNarrative: question.requiresNarrative,
          questionType: question.questionType,
          scoringMode: question.scoringMode,
          trueOptionValue: question.trueOptionValue ?? undefined,
          isRequired: question.isRequired,
          order: question.order,
          scaleSize: question.scaleSize ?? undefined,
          minScore: question.minScore ?? undefined,
          maxScore: question.maxScore ?? undefined,
          minLabel: question.minLabel ?? undefined,
          maxLabel: question.maxLabel ?? undefined,
          options: (question.options ?? []).map((option) => ({
            id: option.id,
            label: option.label,
            value: option.value,
            score: option.score,
            order: option.order,
          })),
        })),
      })),
    );
  if (!structure.success) {
    throw UnprocessableError(
      'Assessment cycle has invalid or incomplete sections/questions and cannot be published.',
      structure.error.flatten(),
    );
  }
}

async function assertNoOverlap(cycle: {
  id?: string;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
  regionIds?: string[];
}): Promise<void> {
  if (assessmentCycleConfig.allowOverlappingCycles) return;
  const overlap = await AssessmentCycleRepository.findOverlapping(cycle);
  if (overlap) {
    throw ConflictError(
      'Another assessment cycle is already scheduled or running during this period for one or more selected participant roles. Choose different dates or participant roles.',
    );
  }
}

async function assertRegionScopeValid(regionIds: string[] | undefined): Promise<void> {
  const uniqueIds = [...new Set(regionIds ?? [])];
  if (uniqueIds.length === 0) return;
  const regions = await RegionRepository.findActiveByIds(uniqueIds);
  if (regions.length !== uniqueIds.length) {
    throw NotFoundError('One or more selected regions were not found or are inactive.');
  }
}

function scopedRegionIds(cycle: {
  regionIds?: string[];
  regions?: Array<{ region: { id: string } }>;
}): string[] {
  return cycle.regionIds ?? cycle.regions?.map(({ region }) => region.id) ?? [];
}

function assertEndDateNotPast(endDate: Date): void {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (endDate < today) {
    throw UnprocessableError('Assessment cycle end date cannot be in the past.');
  }
}

async function emitCycleEvent(
  event: JobEvent,
  actorId: string | undefined,
  entityId: string,
  oldValue?: unknown,
  newValue?: unknown,
): Promise<void> {
  await BackgroundJobService.emit(event, {
    actorId,
    entityId,
    oldValue,
    newValue,
    metadata: { entityType: 'assessmentCycle' },
  });
}

function assessmentUrl(
  cycle: Pick<IAssessmentCycle, 'id' | 'frontendUrl'>,
  targetPmId?: string,
): string {
  return UrlUtil.mergeQuery(cycle.frontendUrl ?? UrlUtil.frontend('/assessments'), {
    cycleId: cycle.id,
    targetPmId,
  });
}

function dateText(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function lagosCalendarDay(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return Date.UTC(Number(value.year), Number(value.month) - 1, Number(value.day));
}

function calendarDaysBetween(from: Date, to: Date): number {
  return Math.round((lagosCalendarDay(to) - lagosCalendarDay(from)) / 86_400_000);
}

function cycleNotificationTitle(
  type: 'assessment_assigned' | 'assessment_reminder',
  recipient: CycleEmailRecipient,
): string {
  if (recipient.pmName) {
    return type === 'assessment_reminder' ? 'PM feedback reminder' : 'PM feedback assessment ready';
  }
  return type === 'assessment_reminder'
    ? 'PM self-assessment reminder'
    : 'PM self-assessment ready';
}

function cycleNotificationMessage(
  type: 'assessment_assigned' | 'assessment_reminder',
  cycle: IAssessmentCycle,
  recipient: CycleEmailRecipient,
): string {
  const endDate = dateText(cycle.endDate);
  if (recipient.feedbackPmCount && recipient.feedbackPmCount > 1) {
    const pms = recipient.pmNames ?? 'assigned Partnership Managers';
    return type === 'assessment_reminder'
      ? `Reminder: ${cycle.name} closes on ${endDate}. Submit your ${recipient.roleLabel} feedback for ${recipient.feedbackPmCount} Partnership Managers (${pms}) before the window closes.`
      : `${cycle.name} is active and ready for your ${recipient.roleLabel} feedback across ${recipient.feedbackPmCount} Partnership Managers (${pms}). Submit feedback before ${endDate}.`;
  }

  if (recipient.pmName) {
    return type === 'assessment_reminder'
      ? `Reminder: ${cycle.name} closes on ${endDate}. Submit your ${recipient.roleLabel} feedback for ${recipient.pmName} before the window closes.`
      : `${cycle.name} is active and ready for your ${recipient.roleLabel} feedback. Submit feedback for ${recipient.pmName} before ${endDate}.`;
  }
  return type === 'assessment_reminder'
    ? `Reminder: ${cycle.name} closes on ${endDate}. Complete your PM self-assessment before the window closes.`
    : `${cycle.name} is active and ready for your PM self-assessment. Complete it before ${endDate}.`;
}

async function emitCycleEmail(
  type: 'assessment_assigned' | 'assessment_reminder',
  cycle: IAssessmentCycle,
  recipient: CycleEmailRecipient,
  daysRemaining?: number,
): Promise<void> {
  const url = assessmentUrl(cycle, recipient.pmId);
  let inviteUrl: string | undefined;
  if (recipient.status === UserStatus.PENDING) {
    const token = TokenHashUtil.generate();
    const inviteTokenExpiresAt = DateUtil.addDuration(jwtConfig.inviteExpiresIn);
    const updated = await AssessmentCycleRepository.refreshPendingUserInvite(
      recipient.id,
      token.hashed,
      inviteTokenExpiresAt,
    );
    if (updated.count > 0) {
      inviteUrl = UrlUtil.frontend('/accept-invite', {
        token: token.raw,
        email: recipient.email,
      });
    }
  }
  logger.info(
    {
      event: 'assessment_cycle_email_emit_started',
      cycleId: cycle.id,
      cycleName: cycle.name,
      emailType: type,
      recipientId: recipient.id,
      recipientEmail: recipient.email,
      recipientFirstName: recipient.firstName,
      roleLabel: recipient.roleLabel,
      assessmentKind: recipient.assessmentKind,
      pmId: recipient.pmId,
      pmName: recipient.pmName,
      assessmentUrl: url,
    },
    'Emitting assessment cycle email and notification jobs',
  );
  await BackgroundJobService.emit(JobEvents.SEND_EMAIL, {
    userId: recipient.id,
    email: recipient.email,
    firstName: recipient.firstName,
    metadata: {
      email: {
        type,
        to: recipient.email,
        firstName: recipient.firstName,
        assessmentUrl: url,
        inviteUrl,
        cycleName: cycle.name,
        startDate: dateText(cycle.startDate),
        endDate: dateText(cycle.endDate),
        daysRemaining: daysRemaining?.toString(),
        assessmentKind: recipient.assessmentKind,
        roleLabel: recipient.roleLabel,
        pmName: recipient.pmName,
        pmNames: recipient.pmNames,
        feedbackPmCount: recipient.feedbackPmCount?.toString(),
      },
    },
  });
  await BackgroundJobService.emit(JobEvents.SEND_NOTIFICATION, {
    metadata: {
      userId: recipient.id,
      type,
      title: cycleNotificationTitle(type, recipient),
      message: cycleNotificationMessage(type, cycle, recipient),
      entityType: 'assessmentCycle',
      entityId: cycle.id,
      actionUrl: url,
      metadata: {
        cycleName: cycle.name,
        pmId: recipient.pmId,
        pmName: recipient.pmName,
        roleLabel: recipient.roleLabel,
        assessmentKind: recipient.assessmentKind,
        requiresInviteAcceptance: Boolean(inviteUrl),
      },
    },
  });
  logger.info(
    {
      event: 'assessment_cycle_email_emit_completed',
      cycleId: cycle.id,
      emailType: type,
      recipientId: recipient.id,
      recipientEmail: recipient.email,
      pmId: recipient.pmId,
    },
    'Assessment cycle email and notification jobs emitted',
  );
}

function userFullName(user: { firstName: string; lastName?: string | null }) {
  return [user.firstName, user.lastName].filter(Boolean).join(' ');
}

function stakeholderRoles(roles: RoleName[]): RoleName[] {
  return roles.filter((role) => role === RoleNames.BA || role === RoleNames.LCI);
}

function stakeholderRoleLabel(
  assignment: {
    assignee: { roles?: Array<{ role: { name: string } }> };
  },
  targetedRoles: RoleName[],
): string {
  return (
    assignment.assignee.roles
      ?.map(({ role }) => role.name)
      .find((role) => targetedRoles.includes(role as RoleName)) ?? targetedRoles.join('/')
  );
}

function aggregateFeedbackRecipients(
  assignments: PendingFeedbackAssignment[],
  targetedRoles: RoleName[],
  type: 'assessment_assigned' | 'assessment_reminder',
): CycleEmailRecipient[] {
  const grouped = new Map<
    string,
    {
      id: string;
      email: string;
      firstName: string;
      status: UserStatusType;
      roleLabels: Set<string>;
      pmById: Map<string, string>;
    }
  >();

  for (const assignment of assignments) {
    const key = assignment.assignee.id;
    const entry = grouped.get(key) ?? {
      id: assignment.assignee.id,
      email: assignment.assignee.email,
      firstName: assignment.assignee.firstName,
      status: assignment.assignee.status,
      roleLabels: new Set<string>(),
      pmById: new Map<string, string>(),
    };
    entry.roleLabels.add(stakeholderRoleLabel(assignment, targetedRoles));
    entry.pmById.set(assignment.pm.id, userFullName(assignment.pm));
    grouped.set(key, entry);
  }

  return [...grouped.values()].map((entry) => {
    const pmIds = [...entry.pmById.keys()];
    const pmNames = [...entry.pmById.values()].sort((left, right) => left.localeCompare(right));
    const roleLabel = [...entry.roleLabels]
      .sort((left, right) => left.localeCompare(right))
      .join('/');
    const count = pmNames.length;
    const assessmentKind =
      count > 1
        ? `${roleLabel} feedback assessments ${type === 'assessment_reminder' ? 'reminder' : 'available'}`
        : `${roleLabel} feedback assessment ${type === 'assessment_reminder' ? 'reminder' : 'available'}`;

    return {
      id: entry.id,
      email: entry.email,
      firstName: entry.firstName,
      status: entry.status,
      pmId: pmIds.length === 1 ? pmIds[0] : undefined,
      pmName: pmNames.length === 1 ? pmNames[0] : undefined,
      pmNames: pmNames.join(', '),
      feedbackPmCount: count,
      roleLabel,
      assessmentKind,
    };
  });
}

async function notifyTargetUsers(cycle: IAssessmentCycle): Promise<number> {
  let sent = 0;
  logger.info(
    {
      event: 'assessment_cycle_target_notification_started',
      cycleId: cycle.id,
      cycleName: cycle.name,
      status: cycle.status,
      targetRoles: cycle.targetRoles,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
    },
    'Resolving assessment cycle notification recipients',
  );
  if (cycle.targetRoles.includes(RoleNames.PM)) {
    const userDiagnostics = await AssessmentCycleRepository.findTargetUserDiagnostics({
      ...cycle,
      targetRoles: [RoleNames.PM],
    });
    const users = await AssessmentCycleRepository.findTargetUsers({
      ...cycle,
      targetRoles: [RoleNames.PM],
    });
    logger.info(
      {
        event: 'assessment_cycle_pm_recipients_resolved',
        cycleId: cycle.id,
        count: users.length,
        recipients: users.map((user) => ({
          id: user.id,
          email: user.email,
          firstName: user.firstName,
        })),
        statusBreakdown: userDiagnostics.map((item) => ({
          status: item.status,
          count: item._count._all,
        })),
      },
      'Resolved PM self-assessment recipients',
    );
    for (const user of users) {
      await emitCycleEmail('assessment_assigned', cycle, {
        ...user,
        roleLabel: 'PM',
        assessmentKind: 'PM self-assessment available',
      });
      sent += 1;
    }
  }

  const feedbackRoles = stakeholderRoles(cycle.targetRoles);
  if (feedbackRoles.length > 0) {
    const userDiagnostics = await AssessmentCycleRepository.findTargetUserDiagnostics({
      ...cycle,
      targetRoles: feedbackRoles,
    });
    const assignments = await AssessmentCycleRepository.findPendingFeedbackAssignments({
      ...cycle,
      targetRoles: feedbackRoles,
    });
    const recipients = aggregateFeedbackRecipients(
      assignments,
      feedbackRoles,
      'assessment_assigned',
    );
    logger.info(
      {
        event: 'assessment_cycle_feedback_recipients_resolved',
        cycleId: cycle.id,
        feedbackRoles,
        count: assignments.length,
        uniqueRecipientCount: recipients.length,
        assignments: assignments.map((assignment) => ({
          assigneeId: assignment.assignee.id,
          assigneeEmail: assignment.assignee.email,
          assigneeFirstName: assignment.assignee.firstName,
          pmId: assignment.pm.id,
          pmName: userFullName(assignment.pm),
        })),
        assigneeStatusBreakdown: userDiagnostics.map((item) => ({
          status: item.status,
          count: item._count._all,
        })),
      },
      'Resolved stakeholder feedback recipients',
    );
    for (const recipient of recipients) {
      await emitCycleEmail('assessment_assigned', cycle, {
        ...recipient,
      });
      sent += 1;
    }
  }
  logger.info(
    {
      event: 'assessment_cycle_target_notification_completed',
      cycleId: cycle.id,
      sent,
    },
    'Assessment cycle notification recipient processing completed',
  );
  if (sent === 0) {
    logger.warn(
      {
        event: 'assessment_cycle_no_notification_recipients',
        cycleId: cycle.id,
        cycleName: cycle.name,
        status: cycle.status,
        targetRoles: cycle.targetRoles,
        reason:
          'No active users matched the PM target role or no active BA/LCI PM assignments matched the stakeholder target roles.',
      },
      'Assessment cycle published without notification recipients',
    );
  }
  return sent;
}

async function emitLifecycleMessage(
  email: {
    type: 'assessment_closed' | 'all_feedback_received' | 'supervisor_review_pending';
    to: string;
    firstName: string;
    cycleName: string;
    endDate?: string;
    pmName?: string;
    completionDate?: string;
    assessmentUrl?: string;
  },
  notification: {
    userId: string;
    type: string;
    title: string;
    message: string;
    cycleId: string;
    actionUrl?: string;
  },
): Promise<void> {
  await BackgroundJobService.emit(JobEvents.SEND_EMAIL, {
    userId: notification.userId,
    email: email.to,
    firstName: email.firstName,
    metadata: { email },
  });
  await BackgroundJobService.emit(JobEvents.SEND_NOTIFICATION, {
    metadata: {
      userId: notification.userId,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      entityType: 'assessmentCycle',
      entityId: notification.cycleId,
      actionUrl: notification.actionUrl,
    },
  });
}

async function notifyReviewStarted(cycle: IAssessmentCycle): Promise<number> {
  const recipients = await AssessmentCycleRepository.findReviewTransitionRecipients(cycle.id);
  const submittedPmIds = new Set(
    recipients.participants
      .filter(
        (participant) => participant.role === RoleNames.PM && participant.status === 'SUBMITTED',
      )
      .map((participant) => participant.user.id),
  );
  let sent = 0;

  for (const participant of recipients.participants.filter((item) => item.status !== 'SUBMITTED')) {
    await emitLifecycleMessage(
      {
        type: 'assessment_closed',
        to: participant.user.email,
        firstName: participant.user.firstName,
        cycleName: cycle.name,
        endDate: dateText(cycle.endDate),
      },
      {
        userId: participant.user.id,
        type: 'assessment_closed',
        title: 'Assessment window closed',
        message: `${cycle.name} closed on ${dateText(cycle.endDate)} without a completed submission from you.`,
        cycleId: cycle.id,
      },
    );
    sent += 1;
  }

  for (const request of recipients.feedbackRequests.filter((item) => item.status !== 'SUBMITTED')) {
    await emitLifecycleMessage(
      {
        type: 'assessment_closed',
        to: request.stakeholder.email,
        firstName: request.stakeholder.firstName,
        cycleName: cycle.name,
        endDate: dateText(cycle.endDate),
      },
      {
        userId: request.stakeholder.id,
        type: 'assessment_closed',
        title: 'Feedback window closed',
        message: `${cycle.name} closed on ${dateText(cycle.endDate)} before your feedback for ${userFullName(request.targetPm)} was submitted.`,
        cycleId: cycle.id,
      },
    );
    sent += 1;
  }

  void submittedPmIds;

  return sent;
}

async function validateReadyForScheduling(cycle: {
  id?: string;
  creationMode: 'TEMPLATE_BASED' | 'CUSTOM';
  roleTemplateIds?: unknown;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
  sections?: Array<{
    audience: 'SELF' | 'STAKEHOLDER';
    targetRole?: RoleName | null;
    order: number;
    questions?: Array<{ order: number }>;
  }>;
  classificationThresholds?: unknown;
  phiAllocation?: unknown;
  gradeBands?: unknown;
  regionIds?: string[];
  regions?: Array<{ region: { id: string } }>;
}) {
  AssessmentCyclePolicy.validateCycle(cycle);
  AssessmentCyclePolicy.assertAssessableRoles(cycle.targetRoles);
  assertEndDateNotPast(cycle.endDate);
  await assertRegionScopeValid(scopedRegionIds(cycle));
  await assertCycleTemplatesActive(cycle);
  if (cycle.creationMode === 'CUSTOM' || cycle.id) {
    assertCycleStructureComplete(cycle);
    assertCycleStructureValid(cycle);
  }
  const thresholds = publishableClassificationThresholdsSchema.safeParse(
    cycle.classificationThresholds ?? DEFAULT_CLASSIFICATION_THRESHOLDS,
  );
  if (!thresholds.success) {
    throw UnprocessableError(
      'Assessment cycle must define four valid classification thresholds before publishing.',
      thresholds.error.flatten(),
    );
  }
  if (cycle.phiAllocation != null) {
    const phiAllocation = phiAllocationSchema.safeParse(cycle.phiAllocation);
    if (!phiAllocation.success) {
      throw UnprocessableError(
        'Assessment cycle has an invalid PHI allocation and cannot be published.',
        phiAllocation.error.flatten(),
      );
    }
  }
  if (cycle.gradeBands != null) {
    const gradeBands = gradeBandsSchema.safeParse(cycle.gradeBands);
    if (!gradeBands.success) {
      throw UnprocessableError(
        'Assessment cycle has invalid grade bands and cannot be published.',
        gradeBands.error.flatten(),
      );
    }
  }
  await assertNoOverlap({ ...cycle, regionIds: scopedRegionIds(cycle) });
}

async function validateDraft(cycle: {
  creationMode: 'TEMPLATE_BASED' | 'CUSTOM';
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
  regionIds?: string[];
  regions?: Array<{ region: { id: string } }>;
  roleTemplateIds?: unknown;
}) {
  AssessmentCyclePolicy.validateCycle(cycle);
  AssessmentCyclePolicy.assertDraftTargetRoles(cycle.targetRoles);
  assertEndDateNotPast(cycle.endDate);
  await assertRegionScopeValid(scopedRegionIds(cycle));
  await assertProvidedCycleTemplatesActive(cycle);
}

function roleSections(cycle: IAssessmentCycle, role: RoleName) {
  return (cycle.sections ?? []).filter((section) => section.targetRole === role);
}

export const AssessmentCycleService = {
  async createAssessmentCycle(dto: CreateAssessmentCycleDto, actorId: string) {
    const normalized = withDerivedPeriodYear(
      withDefaultReviewEndDate({
        ...dto,
        creationMode: dto.creationMode ?? 'TEMPLATE_BASED',
        targetRoles: dto.targetRoles ?? [],
        regionIds: dto.regionIds ?? [],
        sections: normalizeAssessmentCycleSectionsInput(dto.sections ?? []),
      }),
    );
    if (normalized.status === 'ACTIVE') {
      await validateReadyForScheduling(normalized);
      if (normalized.startDate > new Date()) {
        throw UnprocessableError('Active cycles must start immediately or have a past start date.');
      }
    } else {
      await validateDraft(normalized);
    }

    try {
      const cycle = await AssessmentCycleRepository.create({
        ...normalized,
        createdById: actorId,
      });
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CREATED, actorId, cycle.id, undefined, cycle);
      if (cycle.status === 'ACTIVE') {
        await emitCycleEvent(
          JobEvents.ASSESSMENT_CYCLE_PUBLISHED,
          actorId,
          cycle.id,
          undefined,
          cycle,
        );
        const notifiedCount = await notifyTargetUsers(cycle);
        logger.info(
          {
            event: 'assessment_cycle_created_active_notifications_dispatched',
            cycleId: cycle.id,
            cycleName: cycle.name,
            status: cycle.status,
            notifiedCount,
          },
          'Active assessment cycle creation notifications dispatched',
        );
      }
      return cycle;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw ConflictError('Assessment cycle already exists.');
      }
      throw error;
    }
  },

  async getAssessmentCycles(query: Record<string, unknown>, scope?: ActorScope) {
    if (scope?.actorRoles?.includes(RoleNames.ADMIN)) {
      return AssessmentCycleRepository.findAll(query);
    }
    const result = await AssessmentCycleRepository.findAll({
      ...query,
      excludedStatuses: ['DRAFT'],
      participantUserId: scope?.actorId,
    });
    return { ...result, data: await withUserAssessmentStatuses(result.data, scope?.actorId) };
  },

  async getTrashedAssessmentCycles(query: Record<string, unknown>) {
    return AssessmentCycleRepository.findTrash(query);
  },

  async getTrashedAssessmentCycleById(id: string) {
    const cycle = await AssessmentCycleRepository.findDeletedById(id);
    if (!cycle) throw NotFoundError('Assessment cycle not found in trash.');
    return cycle;
  },

  async getAssessmentCycleById(id: string, scope?: ActorScope) {
    const cycle = await getExisting(id);
    if (!scope?.actorRoles?.includes(RoleNames.ADMIN)) {
      if (cycle.status === 'DRAFT') {
        throw NotFoundError('Assessment cycle not found.');
      }
      const isParticipant = await AssessmentCycleRepository.isUserParticipant(
        id,
        scope?.actorId ?? '',
      );
      if (!isParticipant) {
        throw NotFoundError('Assessment cycle not found.');
      }
    }
    return (await withUserAssessmentStatuses([cycle], scope?.actorId))[0];
  },

  async importRoleStructureFromCycle(
    cycleId: string,
    dto: ImportAssessmentCycleStructureDto,
    actorId: string,
  ) {
    const destination = await getExisting(cycleId);
    if (destination.status !== 'DRAFT') {
      throw ForbiddenError('Only draft cycles can import role structure.');
    }
    if (destination.creationMode !== 'CUSTOM') {
      throw UnprocessableError('Only custom draft cycles can import role structure from a cycle.');
    }
    if (!destination.targetRoles.includes(dto.targetRole)) {
      throw UnprocessableError(
        `Cannot import ${dto.targetRole} structure because the role is not targeted in this cycle.`,
      );
    }

    const source = await getExisting(dto.sourceCycleId);
    if (roleSections(source, dto.targetRole).length === 0) {
      throw UnprocessableError(
        `The selected source cycle does not contain any sections for the ${dto.targetRole} role.`,
      );
    }

    const updated = await AssessmentCycleRepository.importRoleStructureFromCycle(
      cycleId,
      dto,
      actorId,
    );
    if (!updated) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(
      JobEvents.ASSESSMENT_CYCLE_UPDATED,
      actorId,
      cycleId,
      destination,
      updated,
    );
    return updated;
  },

  async updateAssessmentCycle(id: string, dto: UpdateAssessmentCycleDto, actorId: string) {
    const existing = await getExisting(id);
    const normalizedDto: UpdateAssessmentCycleDto = dto.sections
      ? {
          ...dto,
          sections: normalizeAssessmentCycleSectionsInput(dto.sections),
        }
      : dto;
    AssessmentCyclePolicy.assertEditable(existing, normalizedDto);
    const nextCreationMode = normalizedDto.creationMode ?? existing.creationMode;
    if (normalizedDto.sections && existing.status !== 'DRAFT') {
      throw UnprocessableError('Only draft cycles can replace section structure.');
    }
    if (normalizedDto.sections && nextCreationMode !== 'CUSTOM') {
      throw UnprocessableError(
        'Cycle sections can only be replaced directly on custom draft cycles.',
      );
    }
    if (normalizedDto.classificationThresholds && nextCreationMode !== 'CUSTOM') {
      throw UnprocessableError(
        'Classification thresholds can only be edited directly on custom cycles.',
      );
    }
    if (normalizedDto.phiAllocation && nextCreationMode !== 'CUSTOM') {
      throw UnprocessableError('PHI allocation can only be edited directly on custom cycles.');
    }
    if (normalizedDto.gradeBands && nextCreationMode !== 'CUSTOM') {
      throw UnprocessableError('Grade bands can only be edited directly on custom cycles.');
    }
    const next = withDerivedPeriodYear(
      withDefaultReviewEndDate(AssessmentCyclePolicy.mergeCycle(existing, normalizedDto)),
    );
    if (normalizedDto.sections) {
      assertCycleStructureValid({
        sections: normalizedDto.sections,
      });
    }
    const nextDraftValidationCycle =
      existing.status === 'DRAFT' && nextCreationMode === 'CUSTOM' && !normalizedDto.roleTemplateIds
        ? { ...next, roleTemplateIds: {} }
        : next;
    AssessmentCyclePolicy.validateCycle(next);
    if (normalizedDto.endDate instanceof Date) assertEndDateNotPast(normalizedDto.endDate);
    if (normalizedDto.targetRoles) {
      AssessmentCyclePolicy.assertDraftTargetRoles(normalizedDto.targetRoles);
    }
    if (
      existing.status === 'DRAFT' &&
      (normalizedDto.creationMode || normalizedDto.targetRoles || normalizedDto.roleTemplateIds)
    ) {
      await assertProvidedCycleTemplatesActive(nextDraftValidationCycle);
    }

    if (
      normalizedDto.startDate ||
      normalizedDto.endDate ||
      normalizedDto.regionIds ||
      normalizedDto.targetRoles ||
      existing.status === 'ACTIVE'
    ) {
      if (existing.status !== 'DRAFT') {
        await assertNoOverlap({
          id: existing.id,
          targetRoles: next.targetRoles,
          startDate: next.startDate,
          endDate: next.endDate,
          regionIds: scopedRegionIds(next),
        });
      }
    }

    try {
      const updated = await AssessmentCycleRepository.update(id, {
        ...normalizedDto,
        period: next.period as AssessmentCyclePeriod,
        year: next.year,
        updatedById: actorId,
      });
      if (!updated) throw NotFoundError('Assessment cycle not found.');
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_UPDATED, actorId, id, existing, updated);
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error)) throw ConflictError('Assessment cycle already exists.');
      throw error;
    }
  },

  async withdrawAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertWithdrawable(existing);

    const withdrawn = await AssessmentCycleRepository.withdraw(id, actorId);
    if (!withdrawn) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_WITHDRAWN, actorId, id, existing, withdrawn);
    logger.info(
      {
        event: 'assessment_cycle_withdrawn',
        cycleId: withdrawn.id,
        cycleName: withdrawn.name,
        previousStatus: existing.status,
      },
      'Assessment cycle withdrawn successfully',
    );
    return withdrawn;
  },

  async publishAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertPublishable(existing);
    await validateReadyForScheduling(existing);

    const published = await AssessmentCycleRepository.publish(id, actorId, 'ACTIVE');
    if (!published) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_PUBLISHED, actorId, id, existing, published);
    const notifiedCount = published.status === 'ACTIVE' ? await notifyTargetUsers(published) : 0;
    logger.info(
      {
        event: 'assessment_cycle_published_notifications_dispatched',
        cycleId: published.id,
        cycleName: published.name,
        status: published.status,
        notifiedCount,
      },
      'Assessment cycle publish notifications dispatched',
    );
    return published;
  },

  async enablePublicShare(id: string) {
    const existing = await getExisting(id);
    if (existing.status === 'DRAFT') {
      throw UnprocessableError('Only published assessment cycles can be shared publicly.');
    }
    const token = TokenHashUtil.generate();
    const cycle = await AssessmentCycleRepository.enablePublicShare(id, token.hashed);
    return {
      cycle,
      shareUrl: `${appConfig.baseUrl.replace(/\/+$/, '')}${appConfig.apiPrefix}/public/assessment-cycles/${token.raw}`,
    };
  },

  async revokePublicShare(id: string) {
    await getExisting(id);
    return AssessmentCycleRepository.revokePublicShare(id);
  },

  async getPublicPreview(token: string) {
    const cycle = await AssessmentCycleRepository.findPublicByTokenHash(TokenHashUtil.hash(token));
    if (!cycle) throw NotFoundError('Shared assessment cycle not found or no longer available.');
    return cycle;
  },

  async closeAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertCompletable(existing);
    const closed = await AssessmentCycleRepository.close(id, actorId);
    if (!closed) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CLOSED, actorId, id, existing, closed);
    return closed;
  },

  async deleteAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    if (existing.status !== 'DRAFT') {
      throw UnprocessableError('Only draft cycles can be deleted.');
    }
    const deleted = await AssessmentCycleRepository.softDelete(id);
    if (!deleted) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_DELETED, actorId, id, existing, deleted);
    return deleted;
  },

  async restoreAssessmentCycle(id: string, actorId: string) {
    const existing = await AssessmentCycleRepository.findDeletedById(id);
    if (!existing) throw NotFoundError('Assessment cycle not found in trash.');
    const restored = await AssessmentCycleRepository.restore(id);
    if (!restored) throw NotFoundError('Assessment cycle not found in trash.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_RESTORED, actorId, id, existing, restored);
    return restored;
  },

  async permanentlyDeleteAssessmentCycle(id: string, actorId: string) {
    const existing = await AssessmentCycleRepository.findDeletedById(id);
    if (!existing) throw NotFoundError('Assessment cycle not found in trash.');
    const deleted = await AssessmentCycleRepository.permanentlyDelete(id);
    if (!deleted) throw NotFoundError('Assessment cycle not found in trash.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_PERMANENTLY_DELETED, actorId, id, existing);
    return existing;
  },

  async restoreTrashedAssessmentCycles(ids: string[], actorId: string) {
    const restored = await AssessmentCycleRepository.restoreMany(ids);
    if (!restored) {
      throw NotFoundError('One or more assessment cycles were not found in trash.');
    }
    await Promise.all(
      restored.map((cycle) =>
        emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_RESTORED, actorId, cycle.id, cycle, {
          ...cycle,
          deletedAt: null,
        }),
      ),
    );
    return { restoredCount: restored.length };
  },

  async permanentlyDeleteTrashedAssessmentCycles(ids: string[], actorId: string) {
    const deleted = await AssessmentCycleRepository.permanentlyDeleteMany(ids);
    if (!deleted) {
      throw NotFoundError('One or more assessment cycles were not found in trash.');
    }
    await Promise.all(
      deleted.map((cycle) =>
        emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_PERMANENTLY_DELETED, actorId, cycle.id, cycle),
      ),
    );
    return { deletedCount: deleted.length };
  },

  async restoreAllTrashedAssessmentCycles(actorId: string) {
    const restored = await AssessmentCycleRepository.restoreAll();
    await Promise.all(
      restored.map((cycle) =>
        emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_RESTORED, actorId, cycle.id, cycle, {
          ...cycle,
          deletedAt: null,
        }),
      ),
    );
    return { restoredCount: restored.length };
  },

  async clearAssessmentCycleTrash(actorId: string) {
    const deleted = await AssessmentCycleRepository.clearTrash();
    await Promise.all(
      deleted.map((cycle) =>
        emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_PERMANENTLY_DELETED, actorId, cycle.id, cycle),
      ),
    );
    return { deletedCount: deleted.length };
  },

  async purgeExpiredAssessmentCycleTrash(now = new Date()) {
    const cutoff = new Date(now);
    cutoff.setUTCDate(cutoff.getUTCDate() - assessmentCycleConfig.trashRetentionDays);
    const deleted = await AssessmentCycleRepository.purgeExpiredTrash(cutoff);
    await Promise.all(
      deleted.map((cycle) =>
        emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_EXPIRED_FROM_TRASH, undefined, cycle.id, cycle),
      ),
    );
    return { deletedCount: deleted.length, cutoff };
  },

  async getActiveAssessmentCyclesForUser(scope: ActorScope) {
    const roles = scope.actorRoles ?? [];
    const data = await AssessmentCycleRepository.findActiveForUser({
      id: scope.actorId,
      roles,
    });
    const decorated = await withUserAssessmentStatuses(data, scope.actorId);
    return { data: decorated, meta: { total: decorated.length } };
  },

  async sendPendingAssessmentReminders(now = new Date()) {
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(now);
    const cycles = await AssessmentCycleRepository.findActiveCyclesForReminders(now);
    let sent = 0;
    for (const cycle of cycles) {
      const daysRemaining = calendarDaysBetween(now, cycle.endDate);
      if (![7, 3, 1].includes(daysRemaining)) continue;
      if (cycle.targetRoles.includes(RoleNames.PM)) {
        const users = await AssessmentCycleRepository.findUsersWithoutAttempt({
          ...cycle,
          targetRoles: [RoleNames.PM],
        });
        for (const user of users) {
          await emitCycleEmail(
            'assessment_reminder',
            cycle,
            {
              ...user,
              roleLabel: 'PM',
              assessmentKind: 'PM self-assessment reminder',
            },
            daysRemaining,
          );
          sent += 1;
        }
      }
      const feedbackRoles = stakeholderRoles(cycle.targetRoles);
      if (feedbackRoles.length > 0) {
        const pendingFeedback = await AssessmentCycleRepository.findPendingFeedbackAssignments({
          ...cycle,
          targetRoles: feedbackRoles,
        });
        const recipients = aggregateFeedbackRecipients(
          pendingFeedback,
          feedbackRoles,
          'assessment_reminder',
        );
        for (const recipient of recipients) {
          await emitCycleEmail(
            'assessment_reminder',
            cycle,
            {
              ...recipient,
            },
            daysRemaining,
          );
          sent += 1;
        }
      }
    }
    return { cycles: cycles.length, sent };
  },

  async sendOverdueDraftCycleReminders(now = new Date()) {
    const [cycles, admins, activeCycle] = await Promise.all([
      AssessmentCycleRepository.findOverdueDraftCycles(now),
      AssessmentCycleRepository.findActiveAdmins(),
      AssessmentCycleRepository.hasActiveCycle(now),
    ]);
    if (activeCycle) {
      return {
        cycles: cycles.length,
        admins: admins.length,
        sent: 0,
        suppressedBecauseActiveCycle: true,
      };
    }
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const groupedByAdmin = new Map<
      string,
      { admin: (typeof admins)[number]; cycles: typeof cycles }
    >();
    let sent = 0;

    for (const cycle of cycles) {
      for (const admin of admins) {
        if (
          await AssessmentCycleRepository.hasDraftCycleReminderToday(cycle.id, admin.id, startOfDay)
        ) {
          continue;
        }
        const actionUrl = UrlUtil.frontend(`/assessment-cycles/${cycle.id}`);
        await BackgroundJobService.emit(JobEvents.SEND_NOTIFICATION, {
          metadata: {
            userId: admin.id,
            type: 'draft_cycle_overdue',
            title: 'Assessment cycle still in draft',
            message: `${cycle.name} was due to start on ${dateText(cycle.startDate)} but has not been published.`,
            entityType: 'assessmentCycle',
            entityId: cycle.id,
            actionUrl,
          },
        });
        const current = groupedByAdmin.get(admin.id) ?? { admin, cycles: [] };
        current.cycles.push(cycle);
        groupedByAdmin.set(admin.id, current);
      }
    }

    for (const { admin, cycles: dueCycles } of groupedByAdmin.values()) {
      const sorted = [...dueCycles].sort(
        (left, right) => left.startDate.getTime() - right.startDate.getTime(),
      );
      const first = sorted[0];
      const isSingle = sorted.length === 1;
      await BackgroundJobService.emit(JobEvents.SEND_EMAIL, {
        userId: admin.id,
        email: admin.email,
        firstName: admin.firstName,
        metadata: {
          email: {
            type: 'draft_cycle_overdue',
            to: admin.email,
            firstName: admin.firstName,
            cycleName: first.name,
            startDate: dateText(first.startDate),
            assessmentUrl: isSingle
              ? UrlUtil.frontend(`/assessment-cycles/${first.id}`)
              : UrlUtil.frontend('/assessment-cycles?status=DRAFT'),
            overdueCycleCount: String(sorted.length),
            overdueCycleNames: sorted.map((currentCycle) => ({
              name: currentCycle.name,
              startDate: dateText(currentCycle.startDate),
            })),
          },
        },
      });
      sent += 1;
    }

    return {
      cycles: cycles.length,
      admins: admins.length,
      sent,
      suppressedBecauseActiveCycle: false,
    };
  },

  async synchronizeAssessmentCycleStatuses(now = new Date()) {
    const transitions = await AssessmentCycleRepository.transitionPublishedStatuses(now);
    let notifiedCount = 0;
    for (const cycle of transitions.closedWindows) {
      notifiedCount += await notifyReviewStarted({ ...cycle, status: 'ACTIVE' });
    }
    return {
      assessmentClosedCount: transitions.closedWindows.length,
      closedCount: transitions.closed.length,
      notifiedCount,
    };
  },

  async addSection(cycleId: string, dto: CreateAssessmentCycleSectionsDto, actorId: string) {
    const existing = await getExisting(cycleId);
    if (existing.status !== 'DRAFT') {
      throw UnprocessableError('Cycle structure can only be changed while the cycle is in draft.');
    }
    const normalizedDto = Array.isArray(dto)
      ? normalizeAssessmentCycleSectionsInput(dto)
      : normalizeAssessmentCycleSectionInput(dto);
    try {
      const updated = await AssessmentCycleRepository.addSection(cycleId, normalizedDto, actorId);
      if (!updated) throw NotFoundError('Assessment cycle not found.');
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw ConflictError('Section order already exists in this cycle.');
      }
      throw error;
    }
  },

  async updateSection(sectionId: string, dto: UpdateAssessmentCycleSectionDto, actorId: string) {
    const section = await AssessmentCycleRepository.findSectionById(sectionId);
    if (!section) throw NotFoundError('Assessment cycle section not found.');
    if (section.cycle.status !== 'DRAFT') {
      throw UnprocessableError('Cycle structure can only be changed while the cycle is in draft.');
    }
    const updated = await AssessmentCycleRepository.updateSection(sectionId, dto, actorId);
    if (!updated) throw NotFoundError('Assessment cycle section not found.');
    return updated;
  },

  async deleteSection(sectionId: string, actorId: string) {
    const section = await AssessmentCycleRepository.findSectionById(sectionId);
    if (!section) throw NotFoundError('Assessment cycle section not found.');
    if (section.cycle.status !== 'DRAFT') {
      throw UnprocessableError('Cycle structure can only be changed while the cycle is in draft.');
    }
    const updated = await AssessmentCycleRepository.deleteSection(sectionId, actorId);
    if (!updated) throw NotFoundError('Assessment cycle section not found.');
    return updated;
  },

  async addQuestions(sectionId: string, dto: CreateAssessmentCycleQuestionsDto, actorId: string) {
    const section = await AssessmentCycleRepository.findSectionById(sectionId);
    if (!section) throw NotFoundError('Assessment cycle section not found.');
    if (section.cycle.status !== 'DRAFT') {
      throw UnprocessableError('Cycle structure can only be changed while the cycle is in draft.');
    }
    const updated = await AssessmentCycleRepository.addQuestions(sectionId, dto, actorId);
    if (!updated) throw NotFoundError('Assessment cycle section not found.');
    return updated;
  },

  async updateQuestion(questionId: string, dto: UpdateAssessmentCycleQuestionDto, actorId: string) {
    const question = await AssessmentCycleRepository.findQuestionById(questionId);
    if (!question) throw NotFoundError('Assessment cycle question not found.');
    if (question.cycleSection.cycle.status !== 'DRAFT') {
      throw UnprocessableError('Cycle structure can only be changed while the cycle is in draft.');
    }
    const updated = await AssessmentCycleRepository.updateQuestion(questionId, dto, actorId);
    if (!updated) throw NotFoundError('Assessment cycle question not found.');
    return updated;
  },

  async deleteQuestion(questionId: string, actorId: string) {
    const question = await AssessmentCycleRepository.findQuestionById(questionId);
    if (!question) throw NotFoundError('Assessment cycle question not found.');
    if (question.cycleSection.cycle.status !== 'DRAFT') {
      throw UnprocessableError('Cycle structure can only be changed while the cycle is in draft.');
    }
    const updated = await AssessmentCycleRepository.deleteQuestion(questionId, actorId);
    if (!updated) throw NotFoundError('Assessment cycle question not found.');
    return updated;
  },

  async getMyPmsForCycle(cycleId: string, stakeholderId: string) {
    const cycle = await AssessmentCycleRepository.findById(cycleId);
    if (!cycle) throw NotFoundError('Assessment cycle not found.');

    const feedbackRequests = await AssessmentCycleRepository.findFeedbackRequestsForCycle(
      cycleId,
      stakeholderId,
    );

    return feedbackRequests.map((request) => ({
      id: request.id,
      status: request.status,
      dueAt: request.dueAt,
      createdAt: request.createdAt,
      startedAt: request.startedAt,
      submittedAt: request.submittedAt,
      targetPm: request.targetPm,
      attempt: request.attempt
        ? {
            id: request.attempt.id,
            status: request.attempt.status,
            audience: request.attempt.audience,
            startedAt: request.attempt.startedAt,
            submittedAt: request.attempt.submittedAt,
            totalScore: request.attempt.totalScore,
            averageScore: request.attempt.averageScore,
            maxScore: request.attempt.maxScore,
          }
        : null,
    }));
  },
};
