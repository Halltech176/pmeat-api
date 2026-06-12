import { RoleName } from '@prisma/client';
import { RoleNames } from '../../common/constants/app.constants';

type Serializable = Record<string, unknown>;

function withoutInternalScores(value: Serializable): Serializable {
  const result = { ...value };
  delete result.overallScore;
  delete result.sourceSnapshot;
  delete result.analysisModel;
  delete result.failureReason;
  result.competencies = Array.isArray(value.competencies)
    ? value.competencies.map((item) => {
        const competency = { ...(item as Serializable) };
        delete competency.selfScore;
        delete competency.stakeholderScore;
        delete competency.combinedScore;
        return competency;
      })
    : value.competencies;
  return result;
}

function withoutStakeholderEvidence(value: Serializable): Serializable {
  const result = { ...value };
  result.insights = Array.isArray(value.insights)
    ? value.insights.map((item) => {
        const insight = { ...(item as Serializable) };
        delete insight.evidence;
        return insight;
      })
    : value.insights;
  result.risks = Array.isArray(value.risks)
    ? value.risks.map((item) => {
        const risk = { ...(item as Serializable) };
        delete risk.evidence;
        return risk;
      })
    : value.risks;
  return result;
}

export function serializeReport(value: unknown, roles: RoleName[] = []) {
  if (!value || typeof value !== 'object') return value;
  const source = value as Serializable;
  if (roles.includes(RoleNames.ADMIN)) return source;
  const withoutScores = withoutInternalScores(source);
  return roles.includes(RoleNames.PM) ? withoutStakeholderEvidence(withoutScores) : withoutScores;
}

export function serializeReports(values: unknown[], roles: RoleName[] = []) {
  return values.map((value) => serializeReport(value, roles));
}
