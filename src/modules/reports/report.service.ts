import {
  InsightType,
  PartnershipHealthClassification,
  RecommendationPriority,
  ResultClassification,
  RiskSeverity,
  RoleName,
} from '@prisma/client';
import { RECOMMENDATION_SCORE_THRESHOLD } from '../../common/constants/assessment.constants';
import { RoleNames } from '../../common/constants/app.constants';
import { AuditActions } from '../../common/constants/audit.actions';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../common/errors/http.errors';
import { logger } from '../../common/logging/logger';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { aiConfig, appConfig } from '../../config';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { ReportAiAnalysis, ReportAiService } from './report.ai';
import {
  BulkReportGenerationDto,
  CreateLearningResourceDto,
  ReportGenerationDto,
  SaveCommentaryDto,
  UpdateLearningResourceDto,
} from './report.dto';
import { ReportRepository } from './report.repository';

type ReportScope = {
  actorId: string;
  actorRoles?: RoleName[];
};

type SourceBundle = NonNullable<Awaited<ReturnType<typeof ReportRepository.sourceBundle>>>;
type Attempt = SourceBundle['attempts'][number];
type Response = Attempt['responses'][number];

type Competency = {
  competencyKey: string;
  competencyName: string;
  selfScore: number | null;
  stakeholderScore: number | null;
  combinedScore: number | null;
  classification: ResultClassification;
  alignmentGap: number | null;
  evidenceCount: number;
  order: number;
  evidence: Array<{
    id: string;
    audience: 'SELF' | 'STAKEHOLDER';
    question: string;
    narrative: string | null;
    score: number | null;
  }>;
};

type Threshold = {
  classification: ResultClassification;
  minPercent: number;
};

const defaultThresholds: Threshold[] = [
  { classification: 'EXCEPTIONAL', minPercent: 90 },
  { classification: 'STRONG', minPercent: 75 },
  { classification: 'DEVELOPING', minPercent: 60 },
  { classification: 'NEEDS_SUPPORT', minPercent: 0 },
];
function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function round(value: number): number {
  return Number(value.toFixed(2));
}

function average(values: Array<number | null>): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length
    ? round(present.reduce((sum, value) => sum + value, 0) / present.length)
    : null;
}

function responseScore(response: Response): number | null {
  const question = response.question;
  if (question.questionType === 'RATING' && response.ratingValue !== null) {
    const min = question.minScore ?? 0;
    const max = question.maxScore ?? 0;
    return max > min ? round(((response.ratingValue - min) / (max - min)) * 100) : null;
  }
  if (question.questionType === 'BOOLEAN' && response.booleanValue !== null) {
    return response.booleanValue ? 100 : 0;
  }
  if (question.questionType === 'SINGLE_CHOICE' && response.selectedOptionValue) {
    const selected = question.options.find(
      (option) => option.value === response.selectedOptionValue,
    );
    const max = Math.max(...question.options.map((option) => option.score), 0);
    return selected && max > 0 ? round((selected.score / max) * 100) : null;
  }
  if (question.questionType === 'MULTIPLE_CHOICE' && response.selectedOptionValues.length) {
    const selected = new Set(response.selectedOptionValues);
    const selectedScores = question.options
      .filter((option) => selected.has(option.value))
      .map((option) => option.score);
    const max = Math.max(...question.options.map((option) => option.score), 0);
    return selectedScores.length && max > 0
      ? round(((average(selectedScores) ?? 0) / max) * 100)
      : null;
  }
  return null;
}

function thresholdsFrom(value: unknown): Threshold[] {
  if (!Array.isArray(value)) return defaultThresholds;
  const parsed = value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const source = item as Record<string, unknown>;
      if (
        typeof source.classification !== 'string' ||
        typeof source.minPercent !== 'number' ||
        !defaultThresholds.some((threshold) => threshold.classification === source.classification)
      ) {
        return null;
      }
      return {
        classification: source.classification as ResultClassification,
        minPercent: source.minPercent,
      };
    })
    .filter((item): item is Threshold => Boolean(item))
    .sort((left, right) => right.minPercent - left.minPercent);
  return parsed.length ? parsed : defaultThresholds;
}

function classify(score: number | null, thresholds: Threshold[]): ResultClassification {
  if (score === null) return 'INSUFFICIENT_DATA';
  return (
    thresholds.find((threshold) => score >= threshold.minPercent)?.classification ?? 'NEEDS_SUPPORT'
  );
}

function competencyResults(bundle: SourceBundle): Competency[] {
  const thresholds = thresholdsFrom(bundle.classificationThresholds);
  const grouped = new Map<
    string,
    {
      name: string;
      order: number;
      self: number[];
      stakeholder: number[];
      evidence: Competency['evidence'];
    }
  >();

  for (const attempt of bundle.attempts) {
    for (const response of attempt.responses) {
      const section = response.question.cycleSection;
      const key = slug(section.title) || section.id;
      const current = grouped.get(key) ?? {
        name: section.title,
        order: section.order,
        self: [],
        stakeholder: [],
        evidence: [],
      };
      const score = responseScore(response);
      if (score !== null) {
        if (attempt.audience === 'SELF') current.self.push(score);
        else current.stakeholder.push(score);
      }
      const narrative = response.narrativeEvidence ?? response.textValue;
      if (narrative || score !== null) {
        current.evidence.push({
          id: response.id,
          audience: attempt.audience,
          question: response.question.questionText,
          narrative,
          score,
        });
      }
      grouped.set(key, current);
    }
  }

  return [...grouped.entries()]
    .map(([competencyKey, item]) => {
      const selfScore = average(item.self);
      const stakeholderScore = average(item.stakeholder);
      const combinedScore =
        selfScore !== null && stakeholderScore !== null
          ? round(selfScore * 0.4 + stakeholderScore * 0.6)
          : (selfScore ?? stakeholderScore);
      return {
        competencyKey,
        competencyName: item.name,
        selfScore,
        stakeholderScore,
        combinedScore,
        classification: classify(combinedScore, thresholds),
        alignmentGap:
          selfScore !== null && stakeholderScore !== null
            ? round(Math.abs(selfScore - stakeholderScore))
            : null,
        evidenceCount: item.evidence.length,
        order: item.order,
        evidence: item.evidence,
      };
    })
    .sort((left, right) => left.order - right.order);
}

function fallbackAnalysis(competencies: Competency[], commentary: string): ReportAiAnalysis {
  const scored = competencies.filter((item) => item.combinedScore !== null);
  const strengths = [...scored].sort(
    (left, right) => (right.combinedScore ?? 0) - (left.combinedScore ?? 0),
  );
  const development = [...strengths]
    .reverse()
    .filter((item) => (item.combinedScore ?? 100) < RECOMMENDATION_SCORE_THRESHOLD);
  const gaps = scored.filter((item) => (item.alignmentGap ?? 0) >= 20);
  const insights: ReportAiAnalysis['insights'] = [];

  for (const item of strengths.slice(0, 3)) {
    insights.push({
      type: 'STRENGTH',
      title: `${item.competencyName} is a demonstrated strength`,
      narrative: `Available self and stakeholder evidence places ${item.competencyName} among the strongest assessed competencies.`,
      competencyKey: item.competencyKey,
      evidenceRefs: item.evidence.slice(0, 4).map((evidence) => evidence.id),
      confidence: Math.min(95, 60 + item.evidenceCount * 5),
    });
  }
  for (const item of development.slice(0, 3)) {
    insights.push({
      type: 'DEVELOPMENT_AREA',
      title: `Prioritize development in ${item.competencyName}`,
      narrative: `${item.competencyName} has the lowest current combined classification and should be addressed through a specific development action.`,
      competencyKey: item.competencyKey,
      evidenceRefs: item.evidence.slice(0, 4).map((evidence) => evidence.id),
      confidence: Math.min(95, 60 + item.evidenceCount * 5),
    });
  }
  for (const item of gaps.slice(0, 2)) {
    insights.push({
      type: 'ALIGNMENT_GAP',
      title: `Perception gap in ${item.competencyName}`,
      narrative: `Self and stakeholder scores differ by ${item.alignmentGap} percentage points and should be discussed with the supervisor.`,
      competencyKey: item.competencyKey,
      evidenceRefs: item.evidence.slice(0, 6).map((evidence) => evidence.id),
      confidence: 90,
    });
  }

  const recommendations: ReportAiAnalysis['recommendations'] = development
    .slice(0, 5)
    .map((item) => ({
      title: `Strengthen ${item.competencyName}`,
      rationale: `This competency is currently classified as ${item.classification.toLowerCase().replace(/_/g, ' ')}.`,
      action: `Agree one observable behavior for ${item.competencyName}, practice it during the next cycle, and review progress monthly with the supervisor.`,
      successMeasure: `Demonstrate the agreed behavior in at least three documented partnership interactions.`,
      competencyKey: item.competencyKey,
      priority: (item.combinedScore ?? 100) < 60 ? ('HIGH' as const) : ('MEDIUM' as const),
    }));
  if (!recommendations.length && !scored.length) {
    recommendations.push({
      title: 'Build a measurable development plan',
      rationale:
        'The available assessment data is insufficient for competency-specific prioritization.',
      action:
        'Agree measurable development goals with the supervisor and collect evidence during the next cycle.',
      successMeasure:
        'Complete at least three documented development actions before the next assessment.',
      competencyKey: null,
      priority: 'MEDIUM',
    });
  }

  const overall = average(scored.map((item) => item.combinedScore));
  const alignment = average(scored.map((item) => item.alignmentGap));
  const health =
    overall === null
      ? 'INSUFFICIENT_DATA'
      : overall >= 80 && (alignment ?? 0) < 15
        ? 'THRIVING'
        : overall >= 65 && (alignment ?? 0) < 25
          ? 'STABLE'
          : overall >= 50
            ? 'WATCH'
            : 'AT_RISK';
  const risks = development
    .filter((item) => (item.combinedScore ?? 100) < 50 || (item.alignmentGap ?? 0) >= 30)
    .map((item) => ({
      severity: (item.combinedScore ?? 100) < 35 ? ('HIGH' as const) : ('MEDIUM' as const),
      title: `${item.competencyName} requires attention`,
      description: `The current score or perception gap indicates a material development concern in ${item.competencyName}.`,
      competencyKey: item.competencyKey,
      evidenceRefs: item.evidence.slice(0, 6).map((evidence) => evidence.id),
    }));

  return {
    executiveSummary: `This report combines the PM self-assessment, submitted stakeholder feedback, and supervisor commentary. ${commentary}`,
    insights,
    recommendations,
    partnershipHealth: {
      classification: health,
      narrative:
        health === 'INSUFFICIENT_DATA'
          ? 'There is not enough submitted evidence to classify partnership health.'
          : `Partnership health is classified as ${health.toLowerCase().replace(/_/g, ' ')} based on performance, alignment, and submitted evidence.`,
    },
    risks,
  };
}

function evidenceById(competencies: Competency[]) {
  return new Map(
    competencies.flatMap((competency) =>
      competency.evidence.map((evidence) => [evidence.id, evidence] as const),
    ),
  );
}

function sanitizeAnalysis(
  analysis: ReportAiAnalysis,
  competencies: Competency[],
): ReportAiAnalysis {
  const keys = new Set(competencies.map((item) => item.competencyKey));
  const evidence = evidenceById(competencies);
  const validKey = (key: string | null) => (key && keys.has(key) ? key : null);
  const validRefs = (refs: string[]) => refs.filter((ref) => evidence.has(ref));
  return {
    ...analysis,
    insights: analysis.insights.map((item) => ({
      ...item,
      competencyKey: validKey(item.competencyKey),
      evidenceRefs: validRefs(item.evidenceRefs),
      confidence: Math.round(item.confidence),
    })),
    recommendations: analysis.recommendations
      .map((item) => ({
        ...item,
        competencyKey: validKey(item.competencyKey),
      }))
      .filter((item) => {
        if (!item.competencyKey) {
          const overall = average(competencies.map((competency) => competency.combinedScore));
          return overall === null || overall < RECOMMENDATION_SCORE_THRESHOLD;
        }
        const competency = competencies.find(
          (candidate) => candidate.competencyKey === item.competencyKey,
        );
        return (competency?.combinedScore ?? 100) < RECOMMENDATION_SCORE_THRESHOLD;
      }),
    risks: analysis.risks.map((item) => ({
      ...item,
      competencyKey: validKey(item.competencyKey),
      evidenceRefs: validRefs(item.evidenceRefs),
    })),
  };
}

function resourceMatches(
  resource: Awaited<ReturnType<typeof ReportRepository.activeResources>>[number],
  competencyKey: string | null,
): boolean {
  if (!competencyKey) return false;
  const normalized = competencyKey.toLowerCase();
  return resource.competencyTags.some(
    (tag) => slug(tag) === normalized || tag.toLowerCase() === normalized,
  );
}

function scopeForList(scope: ReportScope) {
  if (scope.actorRoles?.includes(RoleNames.ADMIN)) return {};
  if (scope.actorRoles?.includes(RoleNames.SUPERVISOR)) {
    return { supervisorId: scope.actorId };
  }
  if (scope.actorRoles?.includes(RoleNames.PM)) return { pmId: scope.actorId };
  throw ForbiddenError('Assessment reports are not available for this role.');
}

async function assertCanAccessPm(pmId: string, scope: ReportScope): Promise<void> {
  if (scope.actorRoles?.includes(RoleNames.ADMIN)) return;
  if (scope.actorRoles?.includes(RoleNames.PM) && scope.actorId === pmId) return;
  const pm = await ReportRepository.findPm(pmId);
  if (scope.actorRoles?.includes(RoleNames.SUPERVISOR) && pm?.supervisorId === scope.actorId) {
    return;
  }
  throw NotFoundError('Assessment report not found.');
}

async function notifyPmReportReady(
  result: NonNullable<Awaited<ReturnType<typeof ReportRepository.findById>>>,
) {
  const reportUrl = `${appConfig.frontendUrl.replace(/\/+$/, '')}/reports/${result.id}`;
  await Promise.all([
    BackgroundJobService.emit(JobEvents.SEND_EMAIL, {
      userId: result.pm.id,
      metadata: {
        email: {
          type: 'report_ready',
          to: result.pm.email,
          firstName: result.pm.firstName,
          cycleName: result.assessmentCycle.name,
          reportUrl,
          classification: result.overallClassification,
        },
      },
    }),
    BackgroundJobService.emit(JobEvents.SEND_NOTIFICATION, {
      metadata: {
        userId: result.pm.id,
        type: 'report_ready',
        title: 'Your assessment report is ready',
        message: `Your report for ${result.assessmentCycle.name} is ready. Review your classification, insights, and development recommendations.`,
        entityType: 'AssessmentResult',
        entityId: result.id,
        actionUrl: reportUrl,
        metadata: {
          assessmentCycleId: result.assessmentCycleId,
          classification: result.overallClassification,
        },
      },
    }),
  ]);
}

export const ReportService = {
  async generate(dto: ReportGenerationDto, scope?: ReportScope) {
    if (scope) {
      if (
        !scope.actorRoles?.some((role) => role === RoleNames.ADMIN || role === RoleNames.SUPERVISOR)
      ) {
        throw ForbiddenError('Only administrators and supervisors can generate reports.');
      }
      await assertCanAccessPm(dto.pmId, scope);
    }
    const existingResult = await ReportRepository.findByCycleAndPm(dto.assessmentCycleId, dto.pmId);
    if (existingResult && existingResult.status !== 'FAILED') {
      throw ConflictError(
        existingResult.status === 'COMPLETED'
          ? 'A completed report already exists for this PM and assessment cycle.'
          : 'Report generation is already in progress for this PM and assessment cycle.',
      );
    }
    const bundle = await ReportRepository.sourceBundle(dto.assessmentCycleId, dto.pmId);
    if (!bundle) throw NotFoundError('Assessment cycle not found.');
    if (!['UNDER_REVIEW', 'COMPLETED'].includes(bundle.status)) {
      throw UnprocessableError('Reports can only be generated after the assessment closes.');
    }
    const selfAttempt = bundle.attempts.find((attempt) => attempt.audience === 'SELF');
    if (!selfAttempt) throw UnprocessableError('The PM self-assessment has not been submitted.');
    const commentary = bundle.supervisorCommentaries[0];
    if (!commentary || commentary.status !== 'SUBMITTED' || !commentary.commentary) {
      throw UnprocessableError('Supervisor commentary must be submitted before report generation.');
    }

    let pending;
    try {
      pending = existingResult
        ? await ReportRepository.retryFailed(existingResult.id)
        : await ReportRepository.createPending(dto.assessmentCycleId, dto.pmId);
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002'
      ) {
        throw ConflictError(
          'Report generation is already in progress for this PM and assessment cycle.',
        );
      }
      throw error;
    }
    try {
      const competencies = competencyResults(bundle);
      const fallback = fallbackAnalysis(competencies, commentary.commentary);
      const sourceSnapshot = {
        assessmentCycleId: bundle.id,
        pmId: dto.pmId,
        generatedFrom: bundle.attempts.map((attempt) => ({
          attemptId: attempt.id,
          audience: attempt.audience,
          submittedAt: attempt.submittedAt,
          respondentRole: attempt.user.roles[0]?.role.name,
          responseIds: attempt.responses.map((response) => response.id),
        })),
        supervisorCommentaryId: commentary.id,
      };
      let analysis = fallback;
      let analysisModel = 'deterministic-v1';
      try {
        analysis = sanitizeAnalysis(
          await ReportAiService.analyze({
            competencies,
            evidence: competencies.flatMap((item) => item.evidence),
            supervisorCommentary: {
              id: commentary.id,
              text: commentary.commentary,
            },
          }),
          competencies,
        );
        analysisModel = aiConfig.model;
      } catch (error) {
        logger.warn(
          { error, assessmentCycleId: dto.assessmentCycleId, pmId: dto.pmId },
          'AI report enrichment failed; deterministic analysis used',
        );
      }

      const resources = await ReportRepository.activeResources();
      const evidence = evidenceById(competencies);
      const overallScore = average(competencies.map((item) => item.combinedScore));
      const thresholds = thresholdsFrom(bundle.classificationThresholds);
      const alignmentScore = average(
        competencies.map((item) =>
          item.alignmentGap === null ? null : Math.max(0, 100 - item.alignmentGap),
        ),
      );
      const stakeholderCount = new Set(
        bundle.attempts
          .filter((attempt) => attempt.audience === 'STAKEHOLDER')
          .map((attempt) => attempt.userId),
      ).size;

      const result = await ReportRepository.replaceGenerated(pending.id, {
        overallScore,
        overallClassification: classify(overallScore, thresholds),
        responseCount: bundle.attempts.reduce((sum, attempt) => sum + attempt.responses.length, 0),
        stakeholderCount,
        sourceSnapshot,
        executiveSummary: analysis.executiveSummary,
        analysisModel,
        competencies: competencies.map(({ evidence: _evidence, ...item }) => item),
        insights: analysis.insights.map((item, index) => ({
          type: item.type as InsightType,
          title: item.title,
          narrative: item.narrative,
          competencyKey: item.competencyKey,
          evidence: item.evidenceRefs.map((ref) => evidence.get(ref)).filter(Boolean) as never,
          confidence: item.confidence,
          order: index + 1,
        })),
        recommendations: analysis.recommendations.map((item, index) => ({
          title: item.title,
          rationale: item.rationale,
          action: item.action,
          successMeasure: item.successMeasure,
          competencyKey: item.competencyKey,
          priority: item.priority as RecommendationPriority,
          order: index + 1,
          resources: resources
            .filter((resource) => resourceMatches(resource, item.competencyKey))
            .slice(0, 3)
            .map((resource, resourceIndex) => ({
              sourceResourceId: resource.id,
              title: resource.title,
              description: resource.description,
              provider: resource.provider,
              url: resource.url,
              resourceType: resource.resourceType,
              order: resourceIndex + 1,
            })),
        })),
        partnershipHealth: {
          classification: analysis.partnershipHealth
            .classification as PartnershipHealthClassification,
          alignmentScore,
          trustScore: average(
            competencies
              .filter((item) => /trust|relationship|communication/i.test(item.competencyName))
              .map((item) => item.combinedScore),
          ),
          executionScore: average(
            competencies
              .filter((item) => /execution|delivery|impact|planning/i.test(item.competencyName))
              .map((item) => item.combinedScore),
          ),
          narrative: analysis.partnershipHealth.narrative,
          dimensions: competencies.map((item) => ({
            key: item.competencyKey,
            name: item.competencyName,
            score: item.combinedScore,
            alignmentGap: item.alignmentGap,
          })),
        },
        risks: analysis.risks.map((item) => ({
          severity: item.severity as RiskSeverity,
          title: item.title,
          description: item.description,
          competencyKey: item.competencyKey,
          evidence: item.evidenceRefs.map((ref) => evidence.get(ref)).filter(Boolean) as never,
        })),
      });
      if (scope && result) {
        await AuditLogService.saveAsync({
          actorId: scope.actorId,
          actorRole: scope.actorRoles?.[0],
          action: AuditActions.REPORT_GENERATED,
          entityType: 'AssessmentResult',
          entityId: result.id,
          metadata: {
            assessmentCycleId: dto.assessmentCycleId,
            pmId: dto.pmId,
            analysisModel,
          },
        });
      }
      if (result) {
        try {
          await notifyPmReportReady(result);
        } catch (error) {
          logger.error(
            { error, reportId: result.id, pmId: result.pmId },
            'Report generated but report-ready delivery could not be queued',
          );
        }
      }
      return result;
    } catch (error) {
      await ReportRepository.markFailed(
        pending.id,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  },

  async generateBulk(dto: BulkReportGenerationDto, scope: ReportScope) {
    const results: Array<{
      pmId: string;
      status: 'GENERATED' | 'SKIPPED' | 'FAILED';
      reportId?: string;
      message?: string;
    }> = [];

    for (const pmId of dto.pmIds) {
      try {
        const report = await ReportService.generate(
          { assessmentCycleId: dto.assessmentCycleId, pmId },
          scope,
        );
        results.push({ pmId, status: 'GENERATED', reportId: report?.id });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({
          pmId,
          status: message.includes('already exists') ? 'SKIPPED' : 'FAILED',
          message,
        });
      }
    }

    return {
      assessmentCycleId: dto.assessmentCycleId,
      requestedCount: dto.pmIds.length,
      generatedCount: results.filter((item) => item.status === 'GENERATED').length,
      skippedCount: results.filter((item) => item.status === 'SKIPPED').length,
      failedCount: results.filter((item) => item.status === 'FAILED').length,
      results,
    };
  },

  list(query: Record<string, unknown>, scope: ReportScope) {
    return ReportRepository.list(query, scopeForList(scope));
  },

  async getById(id: string, scope: ReportScope) {
    const result = await ReportRepository.findById(id);
    if (!result) throw NotFoundError('Assessment report not found.');
    await assertCanAccessPm(result.pmId, scope);
    return result;
  },

  async getByCycleAndPm(assessmentCycleId: string, pmId: string, scope: ReportScope) {
    await assertCanAccessPm(pmId, scope);
    const result = await ReportRepository.findByCycleAndPm(assessmentCycleId, pmId);
    if (!result) throw NotFoundError('Assessment report not found.');
    return result;
  },

  listCommentaries(query: Record<string, unknown>, scope: ReportScope) {
    if (scope.actorRoles?.includes(RoleNames.ADMIN)) {
      return ReportRepository.listCommentaries(query, {});
    }
    if (scope.actorRoles?.includes(RoleNames.SUPERVISOR)) {
      return ReportRepository.listCommentaries(query, { supervisorId: scope.actorId });
    }
    throw ForbiddenError('Supervisor commentary is not available for this role.');
  },

  async saveCommentary(id: string, dto: SaveCommentaryDto, scope: ReportScope) {
    const commentary = await ReportRepository.findCommentary(id);
    if (!commentary) throw NotFoundError('Supervisor commentary task not found.');
    if (!scope.actorRoles?.includes(RoleNames.ADMIN) && commentary.supervisorId !== scope.actorId) {
      throw NotFoundError('Supervisor commentary task not found.');
    }
    if (!['UNDER_REVIEW', 'COMPLETED'].includes(commentary.assessmentCycle.status)) {
      throw UnprocessableError('Commentary can only be submitted after the assessment closes.');
    }
    if (
      commentary.assessmentCycle.reviewEndDate &&
      commentary.assessmentCycle.reviewEndDate < new Date()
    ) {
      throw UnprocessableError('The supervisor commentary window has closed.');
    }
    const saved = await ReportRepository.saveCommentary(id, dto.commentary, dto.submit);
    await AuditLogService.saveAsync({
      actorId: scope.actorId,
      actorRole: scope.actorRoles?.[0],
      action: AuditActions.SUPERVISOR_COMMENTARY_SAVED,
      entityType: 'SupervisorCommentary',
      entityId: id,
      metadata: { submitted: dto.submit, pmId: commentary.pmId },
    });
    return saved;
  },

  async acknowledgeRisk(id: string, scope: ReportScope) {
    const risk = await ReportRepository.findRisk(id);
    if (!risk) throw NotFoundError('Risk alert not found.');
    const result = await ReportRepository.findById(risk.assessmentResultId);
    if (!result) throw NotFoundError('Risk alert not found.');
    await assertCanAccessPm(result.pmId, scope);
    const acknowledged = await ReportRepository.acknowledgeRisk(id, scope.actorId);
    await AuditLogService.saveAsync({
      actorId: scope.actorId,
      actorRole: scope.actorRoles?.[0],
      action: AuditActions.RISK_ACKNOWLEDGED,
      entityType: 'RiskAlert',
      entityId: id,
    });
    return acknowledged;
  },

  listResources(query: Record<string, unknown>) {
    return ReportRepository.listResources(query);
  },

  async createResource(dto: CreateLearningResourceDto, scope: ReportScope) {
    const resource = await ReportRepository.createResource(dto, scope.actorId);
    await AuditLogService.saveAsync({
      actorId: scope.actorId,
      actorRole: scope.actorRoles?.[0],
      action: AuditActions.LEARNING_RESOURCE_CREATED,
      entityType: 'LearningResource',
      entityId: resource.id,
    });
    return resource;
  },

  async updateResource(id: string, dto: UpdateLearningResourceDto, scope?: ReportScope) {
    const resource = await ReportRepository.updateResource(id, dto);
    if (scope) {
      await AuditLogService.saveAsync({
        actorId: scope.actorId,
        actorRole: scope.actorRoles?.[0],
        action: AuditActions.LEARNING_RESOURCE_UPDATED,
        entityType: 'LearningResource',
        entityId: id,
      });
    }
    return resource;
  },

  async deleteResource(id: string, scope?: ReportScope) {
    const resource = await ReportRepository.deleteResource(id);
    if (scope) {
      await AuditLogService.saveAsync({
        actorId: scope.actorId,
        actorRole: scope.actorRoles?.[0],
        action: AuditActions.LEARNING_RESOURCE_DELETED,
        entityType: 'LearningResource',
        entityId: id,
      });
    }
    return resource;
  },
};
