import { RoleName, RoleNames } from '../../common/constants/app.constants';
import { ConflictError, NotFoundError, UnprocessableError } from '../../common/errors/http.errors';
import { logger } from '../../common/logging/logger';
import { TokenHashUtil } from '../../common/utils/app.utils';
import { appConfig } from '../../config';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvent, JobEvents } from '../../jobs/job.types';
import { RegionService } from '../regions/region.service';
import {
  CancelAssessmentCycleDto,
  CreateAssessmentCycleQuestionsDto,
  CreateAssessmentCycleSectionDto,
  CreateAssessmentCycleDto,
  IAssessmentCycle,
  UpdateAssessmentCycleDto,
  UpdateAssessmentCycleQuestionDto,
  UpdateAssessmentCycleSectionDto,
} from './assessment-cycles.dto';
import { AssessmentCyclePolicy } from './assessment-cycles.policy';
import { AssessmentCycleRepository, isUniqueConstraintError } from './assessment-cycles.repository';

type ActorScope = {
  actorId: string;
  actorRoles?: RoleName[];
  regionId?: string | null;
};

type CycleEmailRecipient = {
  id: string;
  email: string;
  firstName: string;
  pmId?: string;
  pmName?: string;
  roleLabel: string;
  assessmentKind: string;
};

async function getExisting(id: string): Promise<IAssessmentCycle> {
  await AssessmentCycleService.synchronizeAssessmentCycleStatuses();
  const cycle = await AssessmentCycleRepository.findById(id);
  if (!cycle) throw NotFoundError('Assessment cycle not found.');
  return cycle;
}

async function requiredDefaultRegionId(): Promise<string> {
  const region = await RegionService.getDefaultRegion();
  if (!region) throw NotFoundError('Default region not found.');
  return region.id;
}

async function assertTemplateActive(assessmentTemplateId: string): Promise<void> {
  const template = await AssessmentCycleRepository.findTemplateById(assessmentTemplateId);
  if (!template || !template.isActive) {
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
}

async function assertCycleTemplatesActive(cycle: {
  creationMode: 'TEMPLATE_BASED' | 'CUSTOM';
  assessmentTemplateId?: string | null;
  stakeholderFeedbackTemplateId?: string | null;
  targetRoles: RoleName[];
}): Promise<void> {
  if (cycle.creationMode === 'CUSTOM') {
    if (cycle.assessmentTemplateId || cycle.stakeholderFeedbackTemplateId) {
      throw UnprocessableError('Custom cycles cannot reference assessment templates.');
    }
    return;
  }
  if (!cycle.assessmentTemplateId) {
    throw UnprocessableError('assessmentTemplateId is required for template-based cycles.');
  }
  await assertTemplateActive(cycle.assessmentTemplateId);
  const requiresStakeholderTemplate = cycle.targetRoles.some(
    (role) => role === RoleNames.BA || role === RoleNames.LCI,
  );
  if (requiresStakeholderTemplate && !cycle.stakeholderFeedbackTemplateId) {
    throw UnprocessableError(
      'A stakeholder feedback template is required when BA or LCI roles are targeted.',
    );
  }
  if (cycle.stakeholderFeedbackTemplateId) {
    await assertTemplateActive(cycle.stakeholderFeedbackTemplateId);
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

function assertCycleStructureComplete(cycle: {
  targetRoles: RoleName[];
  sections?: Array<{
    audience: 'SELF' | 'STAKEHOLDER';
    questions: Array<unknown>;
  }>;
}): void {
  const sections = cycle.sections ?? [];
  const selfSections = sections.filter((section) => section.audience === 'SELF');
  const stakeholderSections = sections.filter((section) => section.audience === 'STAKEHOLDER');
  if (sections.some((section) => section.questions.length === 0)) {
    throw UnprocessableError(
      'Every assessment cycle section must contain at least one question before use.',
    );
  }
  if (cycle.targetRoles.includes(RoleNames.PM) && selfSections.length === 0) {
    throw UnprocessableError('A self-assessment section is required when PM is targeted.');
  }
  if (
    cycle.targetRoles.some((role) => role === RoleNames.BA || role === RoleNames.LCI) &&
    stakeholderSections.length === 0
  ) {
    throw UnprocessableError(
      'An external stakeholder feedback section is required when BA or LCI is targeted.',
    );
  }
}

async function assertNoOverlap(cycle: {
  id?: string;
  regionId: string;
  assessmentTemplateId?: string | null;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
}): Promise<void> {
  const overlap = await AssessmentCycleRepository.findOverlapping(cycle);
  if (overlap) {
    throw ConflictError(
      'An overlapping assessment cycle already exists for one or more target roles.',
    );
  }
}

async function emitCycleEvent(
  event: JobEvent,
  actorId: string,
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

function assessmentUrl(cycleId: string, targetPmId?: string): string {
  const url = `${appConfig.frontendUrl}/assessments?cycleId=${encodeURIComponent(cycleId)}`;
  return targetPmId ? `${url}&targetPmId=${encodeURIComponent(targetPmId)}` : url;
}

function dateText(date: Date): string {
  return date.toISOString().slice(0, 10);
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
): Promise<void> {
  const url = assessmentUrl(cycle.id, recipient.pmId);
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
        cycleName: cycle.name,
        startDate: dateText(cycle.startDate),
        endDate: dateText(cycle.endDate),
        assessmentKind: recipient.assessmentKind,
        roleLabel: recipient.roleLabel,
        pmName: recipient.pmName,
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

async function notifyTargetUsers(cycle: IAssessmentCycle): Promise<number> {
  let sent = 0;
  logger.info(
    {
      event: 'assessment_cycle_target_notification_started',
      cycleId: cycle.id,
      cycleName: cycle.name,
      status: cycle.status,
      regionId: cycle.regionId,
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
    logger.info(
      {
        event: 'assessment_cycle_feedback_recipients_resolved',
        cycleId: cycle.id,
        feedbackRoles,
        count: assignments.length,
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
    for (const assignment of assignments) {
      await emitCycleEmail('assessment_assigned', cycle, {
        ...assignment.assignee,
        pmId: assignment.pm.id,
        pmName: userFullName(assignment.pm),
        roleLabel: feedbackRoles.join('/'),
        assessmentKind: 'PM feedback assessment available',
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
        regionId: cycle.regionId,
        targetRoles: cycle.targetRoles,
        reason:
          'No active users matched the PM target role or no active BA/LCI PM assignments matched the stakeholder target roles.',
      },
      'Assessment cycle published without notification recipients',
    );
  }
  return sent;
}

async function validateReadyForScheduling(cycle: {
  id?: string;
  regionId: string;
  creationMode: 'TEMPLATE_BASED' | 'CUSTOM';
  assessmentTemplateId?: string | null;
  stakeholderFeedbackTemplateId?: string | null;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
  sections?: Array<{
    audience: 'SELF' | 'STAKEHOLDER';
    questions: Array<unknown>;
  }>;
}) {
  AssessmentCyclePolicy.validateCycle(cycle);
  AssessmentCyclePolicy.assertAssessableRoles(cycle.targetRoles);
  await assertCycleTemplatesActive(cycle);
  if (cycle.creationMode === 'CUSTOM' || cycle.id) {
    assertCycleStructureComplete(cycle);
  }
  await assertNoOverlap(cycle);
}

async function validateDraft(cycle: {
  creationMode: 'TEMPLATE_BASED' | 'CUSTOM';
  assessmentTemplateId?: string | null;
  stakeholderFeedbackTemplateId?: string | null;
  targetRoles: RoleName[];
  startDate: Date;
  endDate: Date;
}) {
  AssessmentCyclePolicy.validateCycle(cycle);
  AssessmentCyclePolicy.assertAssessableRoles(cycle.targetRoles);
  await assertCycleTemplatesActive(cycle);
}

export const AssessmentCycleService = {
  async createAssessmentCycle(dto: CreateAssessmentCycleDto, actorId: string) {
    const regionId = await requiredDefaultRegionId();
    const normalized = withDefaultReviewEndDate({
      ...dto,
      creationMode: dto.creationMode ?? 'TEMPLATE_BASED',
      sections: dto.sections ?? [],
    });
    if (normalized.status === 'ACTIVE') {
      await validateReadyForScheduling({ ...normalized, regionId });
      if (normalized.startDate > new Date()) {
        throw UnprocessableError('Active cycles must start immediately or have a past start date.');
      }
    } else {
      await validateDraft(normalized);
    }

    try {
      const cycle = await AssessmentCycleRepository.create({
        ...normalized,
        regionId,
        createdById: actorId,
      });
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CREATED, actorId, cycle.id, undefined, cycle);
      if (cycle.status === 'ACTIVE') {
        await AssessmentCycleRepository.ensureParticipationSnapshot(cycle.id);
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

  async getAssessmentCycles(query: Record<string, unknown>) {
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses();
    return AssessmentCycleRepository.findAll(query);
  },

  getAssessmentCycleById(id: string) {
    return getExisting(id);
  },

  async updateAssessmentCycle(id: string, dto: UpdateAssessmentCycleDto, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertEditable(existing, dto);
    if (dto.assessmentTemplateId && dto.assessmentTemplateId !== existing.assessmentTemplateId) {
      throw UnprocessableError(
        'Assessment template cannot be changed after cycle creation. Create a new cycle from the desired template.',
      );
    }
    if (dto.classificationThresholds && existing.creationMode !== 'CUSTOM') {
      throw UnprocessableError(
        'Classification thresholds can only be edited directly on custom cycles.',
      );
    }
    const next = withDefaultReviewEndDate(AssessmentCyclePolicy.mergeCycle(existing, dto));
    AssessmentCyclePolicy.validateCycle(next);
    if (dto.targetRoles) AssessmentCyclePolicy.assertAssessableRoles(dto.targetRoles);
    if (dto.assessmentTemplateId || dto.stakeholderFeedbackTemplateId || dto.targetRoles) {
      await assertCycleTemplatesActive(next);
    }

    if (
      dto.startDate ||
      dto.endDate ||
      dto.assessmentTemplateId ||
      dto.targetRoles ||
      ['SCHEDULED', 'ACTIVE', 'UNDER_REVIEW'].includes(existing.status)
    ) {
      if (existing.status !== 'DRAFT') {
        await assertNoOverlap({
          id: existing.id,
          regionId: existing.regionId,
          assessmentTemplateId: next.assessmentTemplateId,
          targetRoles: next.targetRoles,
          startDate: next.startDate,
          endDate: next.endDate,
        });
      }
    }

    try {
      const updated = await AssessmentCycleRepository.update(id, { ...dto, updatedById: actorId });
      if (!updated) throw NotFoundError('Assessment cycle not found.');
      await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_UPDATED, actorId, id, existing, updated);
      return updated;
    } catch (error) {
      if (isUniqueConstraintError(error)) throw ConflictError('Assessment cycle already exists.');
      throw error;
    }
  },

  async publishAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertPublishable(existing);
    await validateReadyForScheduling(existing);

    const status = AssessmentCyclePolicy.publishedStatus(existing);
    const published = await AssessmentCycleRepository.publish(id, actorId, status);
    if (!published) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_PUBLISHED, actorId, id, existing, published);
    await AssessmentCycleRepository.ensureParticipationSnapshot(published.id);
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

  async startAssessmentCycleReview(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertReviewable(existing);
    const underReview = await AssessmentCycleRepository.startReview(id, actorId);
    if (!underReview) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_UPDATED, actorId, id, existing, underReview);
    return underReview;
  },

  async enablePublicShare(id: string) {
    const existing = await getExisting(id);
    if (['DRAFT', 'CANCELLED'].includes(existing.status)) {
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

  async cancelAssessmentCycle(id: string, dto: CancelAssessmentCycleDto, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertCancellable(existing);
    const cancelled = await AssessmentCycleRepository.cancel(id, actorId, dto);
    if (!cancelled) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_CANCELLED, actorId, id, existing, cancelled);
    return cancelled;
  },

  async completeAssessmentCycle(id: string, actorId: string) {
    const existing = await getExisting(id);
    AssessmentCyclePolicy.assertCompletable(existing);
    const completed = await AssessmentCycleRepository.complete(id, actorId);
    if (!completed) throw NotFoundError('Assessment cycle not found.');
    await emitCycleEvent(JobEvents.ASSESSMENT_CYCLE_COMPLETED, actorId, id, existing, completed);
    return completed;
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

  async getActiveAssessmentCyclesForUser(scope: ActorScope) {
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses();
    if (!scope.regionId) return { data: [], meta: { total: 0 } };
    const roles = scope.actorRoles ?? [];
    const data = await AssessmentCycleRepository.findActiveForUser({
      id: scope.actorId,
      regionId: scope.regionId,
      roles,
    });
    return { data, meta: { total: data.length } };
  },

  async sendPendingAssessmentReminders(now = new Date()) {
    await AssessmentCycleService.synchronizeAssessmentCycleStatuses(now);
    const cycles = await AssessmentCycleRepository.findActiveCyclesForReminders(now);
    let sent = 0;
    for (const cycle of cycles) {
      if (cycle.targetRoles.includes(RoleNames.PM)) {
        const users = await AssessmentCycleRepository.findUsersWithoutAttempt({
          ...cycle,
          targetRoles: [RoleNames.PM],
        });
        for (const user of users) {
          await emitCycleEmail('assessment_reminder', cycle, {
            ...user,
            roleLabel: 'PM',
            assessmentKind: 'PM self-assessment reminder',
          });
          sent += 1;
        }
      }
      const feedbackRoles = stakeholderRoles(cycle.targetRoles);
      if (feedbackRoles.length > 0) {
        const pendingFeedback = await AssessmentCycleRepository.findPendingFeedbackAssignments({
          ...cycle,
          targetRoles: feedbackRoles,
        });
        for (const assignment of pendingFeedback) {
          await emitCycleEmail('assessment_reminder', cycle, {
            ...assignment.assignee,
            pmId: assignment.pm.id,
            pmName: userFullName(assignment.pm),
            roleLabel: feedbackRoles.join('/'),
            assessmentKind: 'PM feedback assessment reminder',
          });
          sent += 1;
        }
      }
    }
    return { cycles: cycles.length, sent };
  },

  async synchronizeAssessmentCycleStatuses(now = new Date()) {
    const transitions = await AssessmentCycleRepository.transitionPublishedStatuses(now);
    let notifiedCount = 0;
    for (const cycle of transitions.activated) {
      await AssessmentCycleRepository.ensureParticipationSnapshot(cycle.id);
      notifiedCount += await notifyTargetUsers({ ...cycle, status: 'ACTIVE' });
    }
    return {
      activatedCount: transitions.activated.length,
      underReviewCount: transitions.underReview.length,
      completedCount: transitions.completed.length,
      notifiedCount,
    };
  },

  async addSection(cycleId: string, dto: CreateAssessmentCycleSectionDto, actorId: string) {
    const existing = await getExisting(cycleId);
    if (existing.status !== 'DRAFT') {
      throw UnprocessableError('Cycle structure can only be changed while the cycle is in draft.');
    }
    const updated = await AssessmentCycleRepository.addSection(cycleId, dto, actorId);
    if (!updated) throw NotFoundError('Assessment cycle not found.');
    return updated;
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
};
