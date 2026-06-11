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

export function serializeReport(value: unknown, roles: RoleName[] = []) {
  if (!value || typeof value !== 'object') return value;
  const source = value as Serializable;
  return roles.includes(RoleNames.ADMIN) ? source : withoutInternalScores(source);
}

export function serializeReports(values: unknown[], roles: RoleName[] = []) {
  return values.map((value) => serializeReport(value, roles));
}
