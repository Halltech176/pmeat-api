import { RoleNames } from '../../common/constants/app.constants';
import { serializeReport } from './report.serializer';

const report = {
  id: 'report-id',
  status: 'COMPLETED',
  overallScore: 88,
  overallClassification: 'STRONG',
  sourceSnapshot: { private: true },
  newlyAddedPrivateField: 'must-not-leak',
  assessmentCycle: {
    id: 'cycle-id',
    name: 'Cycle',
    period: 'Q2',
    year: 2026,
    internalField: 'private',
  },
  pm: { id: 'pm-id', firstName: 'PM', password: 'private' },
  competencies: [
    {
      id: 'competency-id',
      competencyName: 'Delivery',
      classification: 'STRONG',
      combinedScore: 88,
      internalField: 'private',
    },
  ],
  insights: [{ id: 'insight-id', title: 'Insight', evidence: [{ private: true }] }],
  recommendations: [],
  partnershipHealth: { id: 'health-id', classification: 'STABLE' },
  risks: [{ id: 'risk-id', title: 'Risk', evidence: [{ private: true }] }],
};

describe('report serializer', () => {
  it('uses an explicit PM projection that excludes hidden internals and evidence payloads', () => {
    const result = serializeReport(report, [RoleNames.PM]) as Record<string, unknown>;

    expect(result).toHaveProperty('overallScore', 88);
    expect(result).not.toHaveProperty('sourceSnapshot');
    expect(result).not.toHaveProperty('newlyAddedPrivateField');
    expect(result.assessmentCycle).not.toHaveProperty('internalField');
    expect(result.assessmentCycle).toMatchObject({ period: 'Q2', year: 2026 });
    expect(result.pm).not.toHaveProperty('password');
    expect((result.insights as Array<Record<string, unknown>>)[0]).not.toHaveProperty('evidence');
    expect((result.risks as Array<Record<string, unknown>>)[0]).not.toHaveProperty('evidence');
  });

  it('keeps the complete internal projection for administrators', () => {
    expect(serializeReport(report, [RoleNames.ADMIN])).toBe(report);
  });
});
