import { buildReportTemplateData } from './report-html-renderer';

describe('report html renderer payload', () => {
  it('formats report scores as percentages and keeps question evidence outside the summary row', () => {
    const report = {
      overallScore: 82,
      finalPhiScore: 82,
      overallClassification: 'STRONG',
      finalGrade: 'B',
      pmSelfAssessmentScore: 75,
      responseCount: 4,
      stakeholderCount: 2,
      executiveSummary: 'Strong overall outcome.',
      generatedAt: new Date('2026-07-01T00:00:00.000Z'),
      competencies: [
        {
          competencyName: 'Communication',
          combinedScore: 82,
          classification: 'STRONG',
          evidenceCount: 4,
        },
      ],
      insights: [
        {
          type: 'STRENGTH',
          narrative: 'Clear stakeholder communication.',
        },
      ],
      recommendations: [
        {
          action: 'Keep documenting stakeholder decisions.',
          priority: 'MEDIUM',
          title: 'Improve documentation',
          rationale: 'Supports continuity.',
          successMeasure: 'Decision logs stay current.',
          competencyKey: 'communication',
          resources: [],
        },
      ],
      risks: [],
      partnershipHealth: {
        narrative: 'Stable performance trend.',
      },
      assessmentCycle: {
        name: 'Q2 2026',
        period: 'Q2',
        year: 2026,
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2026-06-30T00:00:00.000Z'),
        phiAllocation: { PM: 40, BA: 30, LCI: 30 },
      },
      pm: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        region: { name: 'West' },
        supervisor: { firstName: 'Grace', lastName: 'Hopper' },
      },
    } as any;

    const bundle = {
      attempts: [
        {
          audience: 'SELF',
          responses: [
            {
              cycleQuestionId: 'q1',
              narrativeEvidence:
                'This response includes a longer narrative explanation that should remain intact in the report.',
              textValue: null,
              aiValidationSummary:
                'The selected response is supported by the narrative evidence that was provided.',
              selectedOptionValue: 'often',
              selectedOptionValues: [],
              ratingValue: null,
              booleanValue: null,
              question: {
                questionText: 'How consistently did you communicate next steps?',
                questionType: 'SINGLE_CHOICE',
                scoringMode: 'MANUAL',
                minScore: 0,
                maxScore: 5,
                options: [
                  { value: 'sometimes', label: 'Sometimes', score: 2 },
                  { value: 'often', label: 'Often', score: 4 },
                  { value: 'always', label: 'Always', score: 5 },
                ],
                cycleSection: {
                  title: 'Communication',
                },
              },
            },
          ],
        },
      ],
    } as any;

    const payload = buildReportTemplateData(report, bundle, false, (value) =>
      value === 'STRONG' ? 'Strong' : value,
    );

    expect(payload.summary.kpis.overallScore).toBe('82.0%');
    expect(payload.summary.kpis.selfScore).toBe('75.0%');
    expect(payload.meta.period).toBe('Q2 2026');
    expect(payload.competencies[0]).toEqual(
      expect.objectContaining({
        percentage: 82,
        description: 'Strong classification with 4 supporting responses.',
      }),
    );
    expect(payload.questionAnalysis[0].questions[0]).toEqual(
      expect.objectContaining({
        score: 80,
        comments:
          'This response includes a longer narrative explanation that should remain intact in the report.',
        aiObservation:
          'The selected response is supported by the narrative evidence that was provided.',
      }),
    );
    expect(payload.questionAnalysis[0].questions[0]).not.toHaveProperty('stakeholderAvg');
    expect(payload.questionAnalysis[0].questions[0]).not.toHaveProperty('max');
  });
});
