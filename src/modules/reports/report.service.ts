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
import { canonicalCompetencyTag } from '../../common/constants/learning-resource.constants';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../common/errors/http.errors';
import { logger } from '../../common/logging/logger';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { aiConfig } from '../../config';
import { ReportAiAnalysis, ReportAiService } from './report.ai';
import { FileService } from '../files/file.service';
import {
  averageScores,
  classifyScore,
  competencyKey,
  gradeForScore,
  normalizeResponseScore,
  parseClassificationThresholds,
  parseGradeBands,
  parsePhiAllocation,
  roundScore,
} from '../assessment-scoring/assessment-scoring';
import {
  BulkReportGenerationDto,
  CreateLearningResourceDto,
  ReportGenerationDto,
  SaveCommentaryDto,
  UpdateLearningResourceDto,
  UpdateRecommendationDto,
  UpdateRecommendedResourceDto,
} from './report.dto';
import { ReportRepository } from './report.repository';

type ReportScope = {
  actorId: string;
  actorRoles?: RoleName[];
};

type SourceBundle = NonNullable<Awaited<ReturnType<typeof ReportRepository.sourceBundle>>>;
type Attempt = SourceBundle['attempts'][number];
type Response = Attempt['responses'][number];
type CommentaryRecord = NonNullable<Awaited<ReturnType<typeof ReportRepository.findCommentary>>>;

type Competency = {
  competencyKey: string;
  competencyName: string;
  selfScore: number | null;
  lciScore: number | null;
  baScore: number | null;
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

function slug(value: string): string {
  return canonicalCompetencyTag(value) ?? competencyKey(value);
}

function round(value: number): number {
  return roundScore(value);
}

function average(values: Array<number | null>): number | null {
  return averageScores(values);
}

function hasScore(value: number | null): value is number {
  return value !== null;
}

function responseScore(response: Response): number | null {
  return normalizeResponseScore(response);
}

function competencyResults(bundle: SourceBundle): Competency[] {
  const thresholds = parseClassificationThresholds(bundle.classificationThresholds);
  const grouped = new Map<
    string,
    {
      name: string;
      order: number;
      self: number[];
      lci: number[];
      ba: number[];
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
        lci: [],
        ba: [],
        stakeholder: [],
        evidence: [],
      };
      const score = responseScore(response);
      if (score !== null) {
        if (attempt.audience === 'SELF') {
          current.self.push(score);
        } else if (attempt.respondentRole === 'LCI') {
          current.lci.push(score);
          current.stakeholder.push(score);
        } else if (attempt.respondentRole === 'BA') {
          current.ba.push(score);
          current.stakeholder.push(score);
        } else {
          current.stakeholder.push(score);
        }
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
      const lciScore = average(item.lci);
      const baScore = average(item.ba);
      const stakeholderScore = average(item.stakeholder);
      const combinedScore =
        selfScore !== null && stakeholderScore !== null
          ? round(selfScore * 0.4 + stakeholderScore * 0.6)
          : (selfScore ?? stakeholderScore);
      return {
        competencyKey,
        competencyName: item.name,
        selfScore,
        lciScore,
        baScore,
        stakeholderScore,
        combinedScore,
        classification: classifyScore(combinedScore, thresholds),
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

function fallbackAnalysis(
  competencies: Competency[],
  commentary?: string | null,
): ReportAiAnalysis {
  const hasSelfAssessment = competencies.some((item) => item.selfScore !== null);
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
      narrative: hasSelfAssessment
        ? `Your self-assessment and stakeholder evidence place ${item.competencyName} among your strongest assessed competencies.`
        : `Submitted stakeholder evidence places ${item.competencyName} among your strongest assessed competencies. Your self-assessment was not submitted.`,
      competencyKey: item.competencyKey,
      evidenceRefs: item.evidence.slice(0, 4).map((evidence) => evidence.id),
      confidence: Math.min(95, 60 + item.evidenceCount * 5),
    });
  }
  for (const item of development.slice(0, 3)) {
    insights.push({
      type: 'DEVELOPMENT_AREA',
      title: `Prioritize development in ${item.competencyName}`,
      narrative: `${item.competencyName} has your lowest current combined classification and should be addressed through a specific development action.`,
      competencyKey: item.competencyKey,
      evidenceRefs: item.evidence.slice(0, 4).map((evidence) => evidence.id),
      confidence: Math.min(95, 60 + item.evidenceCount * 5),
    });
  }
  for (const item of gaps.slice(0, 2)) {
    insights.push({
      type: 'ALIGNMENT_GAP',
      title: `Perception gap in ${item.competencyName}`,
      narrative: `Your self and stakeholder scores differ by ${item.alignmentGap} percentage points and should be discussed with your supervisor.`,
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
      action: `Agree one observable behavior for ${item.competencyName}, practice it during your next cycle, and review progress monthly with your supervisor.`,
      successMeasure: `You demonstrate the agreed behavior in at least three documented partnership interactions.`,
      competencyKey: item.competencyKey,
      priority: (item.combinedScore ?? 100) < 60 ? ('HIGH' as const) : ('MEDIUM' as const),
    }));
  if (!recommendations.length && !scored.length) {
    recommendations.push({
      title: 'Build a measurable development plan',
      rationale:
        'The available assessment data is insufficient for competency-specific prioritization.',
      action:
        'Agree measurable development goals with your supervisor and collect evidence during your next cycle.',
      successMeasure:
        'You complete at least three documented development actions before your next assessment.',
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
      description: `Your current score or perception gap indicates a material development concern in ${item.competencyName}.`,
      competencyKey: item.competencyKey,
      evidenceRefs: item.evidence.slice(0, 6).map((evidence) => evidence.id),
    }));

  return {
    executiveSummary: commentary?.trim()
      ? hasSelfAssessment
        ? `This report combines your self-assessment, submitted stakeholder feedback, and supervisor commentary. ${commentary}`
        : `Your self-assessment was not submitted. This report uses available stakeholder feedback and supervisor commentary. ${commentary}`
      : hasSelfAssessment
        ? 'This report combines your self-assessment and submitted stakeholder feedback to highlight strengths, development priorities, and partnership risks.'
        : 'Your self-assessment was not submitted. This report uses available stakeholder feedback to highlight strengths, development priorities, and partnership risks.',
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

function normalizePmAudienceLanguage(text: string): string {
  return text
    .replace(/\bthe PM's\b/gi, 'your')
    .replace(/\bPM's\b/g, 'your')
    .replace(/\bthe Partnership Manager's\b/gi, 'your')
    .replace(/\bPartnership Manager's\b/g, 'your')
    .replace(/\bthe Partnership Manager\b/gi, 'you')
    .replace(/\bPartnership Manager\b/g, 'you')
    .replace(/\bthe PM\b/gi, 'you')
    .replace(/\bPM self-assessment\b/gi, 'self-assessment');
}

function normalizePmReadableLanguage(text: string): string {
  return text
    .replace(/\bitems\b/gi, 'responses')
    .replace(/\bitem\b/gi, 'response')
    .replace(/\bIDs?\b/g, 'references')
    .replace(/\b(evidence|reference)\s+reference\b/gi, 'evidence')
    .replace(/\b\w*id\b\s*[:#-]?\s*[a-z0-9_-]{6,}/gi, 'supporting evidence')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeAnalysisAudience(analysis: ReportAiAnalysis): ReportAiAnalysis {
  return {
    ...analysis,
    executiveSummary: normalizePmReadableLanguage(
      normalizePmAudienceLanguage(analysis.executiveSummary),
    ),
    insights: analysis.insights.map((item) => ({
      ...item,
      title: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.title)),
      narrative: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.narrative)),
    })),
    recommendations: analysis.recommendations.map((item) => ({
      ...item,
      title: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.title)),
      rationale: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.rationale)),
      action: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.action)),
      successMeasure: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.successMeasure)),
    })),
    partnershipHealth: {
      ...analysis.partnershipHealth,
      narrative: normalizePmReadableLanguage(
        normalizePmAudienceLanguage(analysis.partnershipHealth.narrative),
      ),
    },
    risks: analysis.risks.map((item) => ({
      ...item,
      title: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.title)),
      description: normalizePmReadableLanguage(normalizePmAudienceLanguage(item.description)),
    })),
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
  if (scope.actorRoles?.includes(RoleNames.PM)) {
    return { pmId: scope.actorId, approvedOnly: true };
  }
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

function assertCanManageReport(scope: ReportScope): void {
  if (
    !scope.actorRoles?.some((role) => role === RoleNames.ADMIN || role === RoleNames.SUPERVISOR)
  ) {
    throw ForbiddenError('Only administrators and supervisors can manage reports.');
  }
}

function assertReportIsEditable(report: { status: string; approvedAt: Date | null }): void {
  if (report.status !== 'COMPLETED') {
    throw UnprocessableError('Only completed reports can be edited.');
  }
  if (report.approvedAt) {
    throw ConflictError('An approved report can no longer be edited.');
  }
}

function serializeCommentaryParticipant(
  participant: {
    id: string;
    submittedAt: Date | null;
    user: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      roles: Array<{ role: { name: RoleName } }>;
    };
  } | null,
) {
  if (!participant) return null;
  return {
    attemptId: participant.id,
    submittedAt: participant.submittedAt,
    user: {
      id: participant.user.id,
      firstName: participant.user.firstName,
      lastName: participant.user.lastName,
      fullName: [participant.user.firstName, participant.user.lastName].filter(Boolean).join(' '),
      email: participant.user.email,
      roles: participant.user.roles.map(({ role }) => role.name),
    },
  };
}

async function decorateCommentary(commentary: CommentaryRecord) {
  const participants = await ReportRepository.commentaryParticipants(
    commentary.assessmentCycleId,
    commentary.pmId,
  );
  return {
    ...commentary,
    participants: {
      pm: serializeCommentaryParticipant(participants.pmSelfAssessment),
      stakeholders: participants.stakeholderAttempts
        .map((attempt) => serializeCommentaryParticipant(attempt))
        .filter(Boolean),
    },
  };
}

function supervisorCommentaryPayload(
  commentary:
    | {
        id: string;
        commentary: string | null;
        status: 'PENDING' | 'SUBMITTED';
      }
    | undefined,
) {
  if (!commentary) return null;
  return commentary.commentary?.trim()
    ? {
        id: commentary.id,
        text: commentary.commentary,
      }
    : null;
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
    if (bundle.status !== 'CLOSED') {
      throw UnprocessableError('Reports can only be generated after the assessment closes.');
    }
    const selfAttempt = bundle.attempts.find((attempt) => attempt.audience === 'SELF');
    const attemptAverageByRole = (role: RoleName) =>
      average(
        bundle.attempts
          .filter((attempt) => attempt.respondentRole === role)
          .map((attempt) => attempt.averageScore ?? null),
      );
    const lciAverageScore = attemptAverageByRole(RoleNames.LCI);
    const baAverageScore = attemptAverageByRole(RoleNames.BA);
    const pmSelfAssessmentScore = attemptAverageByRole(RoleNames.PM);
    const phiAllocation = parsePhiAllocation(bundle.phiAllocation);
    const availableCoverageWeight =
      (hasScore(lciAverageScore) ? phiAllocation.LCI : 0) +
      (hasScore(baAverageScore) ? phiAllocation.BA : 0) +
      (hasScore(pmSelfAssessmentScore) ? phiAllocation.PM : 0);
    if (bundle.attempts.length === 0 || (!selfAttempt && availableCoverageWeight < 40)) {
      throw UnprocessableError(
        'At least 40% assessment evidence coverage is required to generate a report.',
        {
          availableCoverageWeight,
          minimumCoverageWeight: 40,
          selfAssessmentStatus: selfAttempt ? 'SUBMITTED' : 'MISSING',
        },
      );
    }
    const commentary = bundle.supervisorCommentaries[0];
    if (commentary?.status !== 'SUBMITTED' || !commentary.commentary?.trim()) {
      throw UnprocessableError(
        'Submitted supervisor commentary is required before a report can be generated.',
      );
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
      const fallback = fallbackAnalysis(competencies, commentary?.commentary);
      let analysis = fallback;
      let analysisModel = 'deterministic-v1';
      try {
        analysis = normalizeAnalysisAudience(
          sanitizeAnalysis(
            await ReportAiService.analyze({
              audience: 'PM',
              voice: 'second_person',
              wordingRule:
                'Address the PM directly as "you" and "your". Avoid phrases like "the PM".',
              competencies,
              allowedCompetencyKeys: [...new Set(competencies.map((item) => item.competencyKey))],
              evidence: competencies.flatMap((item) => item.evidence),
              supervisorCommentary: supervisorCommentaryPayload(commentary),
            }),
            competencies,
          ),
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
      const thresholds = parseClassificationThresholds(bundle.classificationThresholds);
      const gradeBands = parseGradeBands(bundle.gradeBands);
      const weightedContributionTotal =
        (lciAverageScore ?? 0) * (phiAllocation.LCI / 100) +
        (baAverageScore ?? 0) * (phiAllocation.BA / 100) +
        (pmSelfAssessmentScore ?? 0) * (phiAllocation.PM / 100);
      const finalPhiScore =
        availableCoverageWeight < 40
          ? null
          : round(weightedContributionTotal / (availableCoverageWeight / 100));
      const finalGrade = gradeForScore(finalPhiScore, gradeBands);
      const overallScore = finalPhiScore;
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
        dataCoverage: {
          availableCoverageWeight,
          minimumCoverageWeight: 40,
          lciAverageScore,
          baAverageScore,
          pmSelfAssessmentScore,
          selfAssessmentStatus: selfAttempt ? 'SUBMITTED' : 'MISSING',
        },
        supervisorCommentaryId: commentary?.id ?? null,
      };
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
        overallClassification: classifyScore(overallScore, thresholds),
        lciAverageScore,
        baAverageScore,
        pmSelfAssessmentScore,
        finalPhiScore,
        finalGrade: finalGrade?.grade ?? null,
        finalGradeLabel: finalGrade?.label ?? null,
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
        audit: scope
          ? {
              actorId: scope.actorId,
              actorRole: scope.actorRoles?.[0],
              action: AuditActions.REPORT_GENERATED,
              entityType: 'AssessmentResult',
              entityId: pending.id,
              metadata: {
                assessmentCycleId: dto.assessmentCycleId,
                pmId: dto.pmId,
                analysisModel,
              },
            }
          : undefined,
      });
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
    if (scope.actorRoles?.includes(RoleNames.PM) && !result.approvedAt) {
      throw NotFoundError('Assessment report not found.');
    }
    return result;
  },

  async getByCycleAndPm(assessmentCycleId: string, pmId: string, scope: ReportScope) {
    await assertCanAccessPm(pmId, scope);
    const result = await ReportRepository.findByCycleAndPm(assessmentCycleId, pmId);
    if (!result) throw NotFoundError('Assessment report not found.');
    if (scope.actorRoles?.includes(RoleNames.PM) && !result.approvedAt) {
      throw NotFoundError('Assessment report not found.');
    }
    return result;
  },

  async listCommentaries(query: Record<string, unknown>, scope: ReportScope) {
    const result = scope.actorRoles?.includes(RoleNames.ADMIN)
      ? await ReportRepository.listCommentaries(query, {})
      : scope.actorRoles?.includes(RoleNames.SUPERVISOR)
        ? await ReportRepository.listCommentaries(query, { supervisorId: scope.actorId })
        : null;
    if (!result) {
      throw ForbiddenError('Supervisor commentary is not available for this role.');
    }
    return {
      ...result,
      data: await Promise.all(
        result.data.map((commentary) => decorateCommentary(commentary as CommentaryRecord)),
      ),
    };
  },

  async saveCommentary(id: string, dto: SaveCommentaryDto, scope: ReportScope) {
    const commentary = await ReportRepository.findCommentary(id);
    if (!commentary) throw NotFoundError('Supervisor commentary task not found.');
    if (!scope.actorRoles?.includes(RoleNames.ADMIN) && commentary.supervisorId !== scope.actorId) {
      throw NotFoundError('Supervisor commentary task not found.');
    }
    if (commentary.assessmentCycle.status !== 'CLOSED') {
      throw UnprocessableError(
        'Supervisor commentary can only be added after the assessment cycle closes.',
      );
    }
    const participants = await ReportRepository.commentaryParticipants(
      commentary.assessmentCycleId,
      commentary.pmId,
    );
    if (!participants.pmSelfAssessment && participants.stakeholderAttempts.length === 0) {
      throw UnprocessableError(
        'Commentary can only be saved after at least one assessment or feedback submission is received.',
      );
    }
    const shouldGenerate = dto.submit || dto.generateReport;
    const saved = await ReportRepository.saveCommentary(id, dto.commentary, shouldGenerate);
    await AuditLogService.saveAsync({
      actorId: scope.actorId,
      actorRole: scope.actorRoles?.[0],
      action: AuditActions.SUPERVISOR_COMMENTARY_SAVED,
      entityType: 'SupervisorCommentary',
      entityId: id,
      metadata: {
        submitted: shouldGenerate,
        generateReport: shouldGenerate,
        pmId: commentary.pmId,
      },
    });
    const decorated = await decorateCommentary(saved as CommentaryRecord);
    if (!shouldGenerate) return { ...decorated, report: null };
    const report = await ReportService.generate(
      {
        assessmentCycleId: commentary.assessmentCycleId,
        pmId: commentary.pmId,
      },
      scope,
    );
    return { ...decorated, report };
  },

  async updateRecommendation(
    reportId: string,
    recommendationId: string,
    dto: UpdateRecommendationDto,
    scope: ReportScope,
  ) {
    assertCanManageReport(scope);
    const recommendation = await ReportRepository.findRecommendation(recommendationId);
    if (!recommendation || recommendation.assessmentResult.id !== reportId) {
      throw NotFoundError('Report recommendation not found.');
    }
    await assertCanAccessPm(recommendation.assessmentResult.pmId, scope);
    assertReportIsEditable(recommendation.assessmentResult);
    const updated = await ReportRepository.updateRecommendation(recommendationId, dto);
    await AuditLogService.saveAsync({
      actorId: scope.actorId,
      actorRole: scope.actorRoles?.[0],
      action: AuditActions.REPORT_CONTENT_UPDATED,
      entityType: 'DevelopmentRecommendation',
      entityId: recommendationId,
      metadata: { reportId, fields: Object.keys(dto) },
    });
    return updated;
  },

  async updateRecommendedResource(
    reportId: string,
    recommendationId: string,
    resourceId: string,
    dto: UpdateRecommendedResourceDto,
    scope: ReportScope,
  ) {
    assertCanManageReport(scope);
    const resource = await ReportRepository.findRecommendedResource(resourceId);
    if (
      !resource ||
      resource.recommendationId !== recommendationId ||
      resource.recommendation.assessmentResult.id !== reportId
    ) {
      throw NotFoundError('Recommended learning resource not found.');
    }
    await assertCanAccessPm(resource.recommendation.assessmentResult.pmId, scope);
    assertReportIsEditable(resource.recommendation.assessmentResult);
    const updated = await ReportRepository.updateRecommendedResource(resourceId, dto);
    await AuditLogService.saveAsync({
      actorId: scope.actorId,
      actorRole: scope.actorRoles?.[0],
      action: AuditActions.REPORT_CONTENT_UPDATED,
      entityType: 'RecommendedLearningResource',
      entityId: resourceId,
      metadata: { reportId, recommendationId, fields: Object.keys(dto) },
    });
    return updated;
  },

  async approve(id: string, scope: ReportScope) {
    assertCanManageReport(scope);
    const report = await ReportRepository.findById(id);
    if (!report) throw NotFoundError('Assessment report not found.');
    await assertCanAccessPm(report.pmId, scope);
    if (report.status !== 'COMPLETED') {
      throw UnprocessableError('Only completed reports can be approved.');
    }
    if (report.approvedAt) {
      throw ConflictError('This report has already been approved and shared with the PM.');
    }
    return ReportRepository.approve(id, scope.actorId, {
      actorId: scope.actorId,
      actorRole: scope.actorRoles?.[0],
      action: AuditActions.REPORT_APPROVED,
      entityType: 'AssessmentResult',
      entityId: id,
      metadata: { assessmentCycleId: report.assessmentCycleId, pmId: report.pmId },
    });
  },

  async acknowledgeRisk(id: string, scope: ReportScope) {
    const risk = await ReportRepository.findRisk(id);
    if (!risk) throw NotFoundError('Risk alert not found.');
    const result = await ReportRepository.findById(risk.assessmentResultId);
    if (!result) throw NotFoundError('Risk alert not found.');
    await assertCanAccessPm(result.pmId, scope);
    if (scope.actorRoles?.includes(RoleNames.PM) && !result.approvedAt) {
      throw NotFoundError('Risk alert not found.');
    }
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
    const { url, storedFileId, ...metadata } = dto;
    const file = storedFileId ? await FileService.getFileById(storedFileId) : null;
    if (file?.category === 'avatar') {
      throw UnprocessableError('Avatar uploads cannot be used as learning resources.');
    }
    const resource = await ReportRepository.createResource(
      {
        ...metadata,
        url: file?.url ?? (url as string),
        storedFileId: file?.id ?? null,
      },
      scope.actorId,
    );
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
    const { url, storedFileId, ...metadata } = dto;
    const file = storedFileId ? await FileService.getFileById(storedFileId) : null;
    if (file?.category === 'avatar') {
      throw UnprocessableError('Avatar uploads cannot be used as learning resources.');
    }
    const location = file
      ? { url: file.url, storedFileId: file.id }
      : url
        ? { url, storedFileId: null }
        : {};
    const resource = await ReportRepository.updateResource(id, { ...metadata, ...location });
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
