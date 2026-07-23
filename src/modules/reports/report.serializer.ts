import { RoleName } from '@prisma/client';
import { RoleNames } from '../../common/constants/app.constants';

type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue {
  return value && typeof value === 'object' ? (value as RecordValue) : {};
}

function pick(source: RecordValue, fields: string[]): RecordValue {
  return Object.fromEntries(
    fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]),
  );
}

function projectMany(value: unknown, fields: string[]): RecordValue[] {
  return Array.isArray(value) ? value.map((item) => pick(record(item), fields)) : [];
}

function projectRecommendations(value: unknown): RecordValue[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const source = record(item);
    return {
      ...pick(source, [
        'id',
        'assessmentResultId',
        'title',
        'rationale',
        'action',
        'successMeasure',
        'targetDate',
        'competencyKey',
        'priority',
        'order',
        'createdAt',
      ]),
      resources: projectMany(source.resources, [
        'id',
        'recommendationId',
        'sourceResourceId',
        'title',
        'description',
        'provider',
        'url',
        'resourceType',
        'order',
      ]),
    };
  });
}

function restrictedProjection(value: RecordValue, includeEvidence: boolean): RecordValue {
  const dataCoverage = record(record(value.sourceSnapshot).dataCoverage);
  const projected = {
    ...pick(value, [
      'id',
      'assessmentCycleId',
      'pmId',
      'status',
      'overallScore',
      'overallClassification',
      'lciAverageScore',
      'baAverageScore',
      'pmSelfAssessmentScore',
      'finalPhiScore',
      'finalGrade',
      'finalGradeLabel',
      'responseCount',
      'stakeholderCount',
      'executiveSummary',
      'generatedAt',
      'approvedAt',
      'approvedById',
      'createdAt',
      'updatedAt',
    ]),
    selfAssessmentStatus:
      dataCoverage.selfAssessmentStatus ??
      (value.pmSelfAssessmentScore === null ? 'MISSING' : 'SUBMITTED'),
    assessmentCycle: pick(record(value.assessmentCycle), [
      'id',
      'name',
      'frequency',
      'period',
      'year',
      'startDate',
      'endDate',
      'reviewEndDate',
      'status',
      'phiAllocation',
      'gradeBands',
    ]),
    pm: pick(record(value.pm), [
      'id',
      'firstName',
      'lastName',
      'email',
      'regionId',
      'supervisorId',
    ]),
    competencies: projectMany(value.competencies, [
      'id',
      'assessmentResultId',
      'competencyKey',
      'competencyName',
      'selfScore',
      'lciScore',
      'baScore',
      'stakeholderScore',
      'combinedScore',
      'classification',
      'alignmentGap',
      'evidenceCount',
      'order',
    ]),

    insights: projectMany(value.insights, [
      'id',
      'assessmentResultId',
      'type',
      'title',
      'narrative',
      'competencyKey',
      ...(includeEvidence ? ['evidence'] : []),
      'confidence',
      'order',
    ]),
    recommendations: projectRecommendations(value.recommendations),
    partnershipHealth: pick(record(value.partnershipHealth), [
      'id',
      'assessmentResultId',
      'classification',
      'alignmentScore',
      'trustScore',
      'executionScore',
      'narrative',
      'dimensions',
    ]),
    risks: projectMany(value.risks, [
      'id',
      'assessmentResultId',
      'severity',
      'title',
      'description',
      'competencyKey',
      ...(includeEvidence ? ['evidence'] : []),
      'acknowledgedAt',
      'acknowledgedById',
      'createdAt',
    ]),
  };
  return projected;
}

export function serializeReport(value: unknown, roles: RoleName[] = []) {
  if (!value || typeof value !== 'object') return value;
  if (roles.includes(RoleNames.ADMIN)) return value;
  return restrictedProjection(value as RecordValue, !roles.includes(RoleNames.PM));
}

export function serializeReports(values: unknown[], roles: RoleName[] = []) {
  return values.map((value) => serializeReport(value, roles));
}
