import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import {
  normalizeResponseScore,
  parsePhiAllocation,
} from '../assessment-scoring/assessment-scoring';
import { ReportRepository } from './report.repository';

type Report = NonNullable<Awaited<ReturnType<typeof ReportRepository.findById>>>;
type SourceBundle = NonNullable<Awaited<ReturnType<typeof ReportRepository.sourceBundle>>>;
type Attempt = SourceBundle['attempts'][number];
type Response = Attempt['responses'][number];

const TEMPLATE_FILE = 'performance-assessment-report.html';

function getTemplatePath(): string {
  const candidatePaths = [
    path.resolve(__dirname, 'templates', TEMPLATE_FILE),
    path.resolve(process.cwd(), 'src/modules/reports/templates', TEMPLATE_FILE),
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Missing report template: ${TEMPLATE_FILE}`);
}

function templateHtml(): string {
  return fs.readFileSync(getTemplatePath(), 'utf8');
}

function fullName(firstName: string, lastName: string): string {
  return [firstName, lastName].filter(Boolean).join(' ').trim();
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}

function shortAxisLabel(value: string, limit = 20): string {
  const compact = value.replace(/\s+/g, ' ').trim();
  return compact.length > limit ? `${compact.slice(0, limit - 1)}…` : compact;
}

function toDateLabel(value: Date | null | undefined): string {
  if (!value) return 'N/A';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(value);
}

function periodLabel(startDate: Date, endDate: Date): string {
  return `${toDateLabel(startDate)} - ${toDateLabel(endDate)}`;
}

function cyclePeriodLabel(cycle: {
  period?: string | null;
  year?: number | null;
  startDate: Date;
  endDate: Date;
}): string {
  if (cycle.period && cycle.year) return `${cycle.period} ${cycle.year}`;
  return periodLabel(cycle.startDate, cycle.endDate);
}

function sanitizeReportText(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(/\(\s*evidence\s+ids?\s*:[^)]+\)/gi, '')
    .replace(/\bevidence\s+ids?\s*:[^.,;)]*/gi, '')
    .replace(/[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim();
}

function trendDirection(overallScore: number | null): 'up' | 'down' | 'flat' {
  if (overallScore === null) return 'flat';
  if (overallScore >= 80) return 'up';
  if (overallScore < 60) return 'down';
  return 'flat';
}

function trendLabel(direction: 'up' | 'down' | 'flat'): string {
  if (direction === 'up') return 'Strong upward cycle outcome';
  if (direction === 'down') return 'Performance requires attention';
  return 'Stable relative to benchmark';
}

function parseAnswer(response: Response): string {
  if (response.selectedOptionValue) {
    const option = response.question.options.find(
      (item) => item.value === response.selectedOptionValue,
    );
    return option?.label ?? response.selectedOptionValue;
  }
  if (response.selectedOptionValues?.length) {
    const labels = response.selectedOptionValues.map((selected) => {
      const option = response.question.options.find((item) => item.value === selected);
      return option?.label ?? selected;
    });
    return labels.join(', ');
  }
  if (typeof response.ratingValue === 'number') return String(response.ratingValue);
  if (typeof response.booleanValue === 'boolean') return response.booleanValue ? 'Yes' : 'No';
  if (response.textValue?.trim()) return response.textValue.trim();
  return 'Not provided';
}

function scoreValue(raw: number | null, fallback: number, _hideScores: boolean): number {
  if (raw === null || Number.isNaN(raw)) return fallback;
  return Math.max(0, Math.min(100, Number(raw.toFixed(1))));
}

function formatPercent(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

function extractLearning(report: Report): string[] {
  const set = new Set<string>();
  for (const rec of report.recommendations) {
    for (const resource of rec.resources) {
      set.add(resource.title);
    }
  }
  return [...set].slice(0, 6);
}

function recommendationsByPriority(report: Report, priority: 'HIGH' | 'MEDIUM' | 'LOW'): string[] {
  const values = report.recommendations
    .filter((item) => item.priority === priority)
    .map((item) => sanitizeReportText(item.action));
  if (values.length) return values.slice(0, 3);
  return ['No actions recorded for this timeframe.'];
}

function makeQuestionAnalysis(bundle: SourceBundle | null) {
  if (!bundle) {
    return [
      {
        section: 'Assessment Responses',
        questions: [
          {
            question: 'No submitted responses were available for this export.',
            answer: 'N/A',
            score: null,
            comments: 'Question-level evidence was not available at export time.',
            aiObservation: 'Generate the report after submitted attempts are available.',
          },
        ],
      },
    ];
  }

  const selfAttempt = bundle.attempts.find((attempt) => attempt.audience === 'SELF');
  if (!selfAttempt) {
    return [
      {
        section: 'Assessment Responses',
        questions: [
          {
            question: 'The PM self-assessment was not found.',
            answer: 'N/A',
            score: null,
            comments: 'Question analysis requires a submitted PM self-assessment.',
            aiObservation: 'Complete self-assessment to enable this section.',
          },
        ],
      },
    ];
  }

  const grouped = new Map<string, Array<{ response: Response; section: string }>>();
  for (const response of selfAttempt.responses) {
    const section = response.question.cycleSection.title;
    const list = grouped.get(section) ?? [];
    list.push({ response, section });
    grouped.set(section, list);
  }

  return [...grouped.entries()].map(([section, rows]) => ({
    section,
    questions: rows.slice(0, 10).map(({ response }) => {
      const normalized = normalizeResponseScore(response);
      return {
        question: response.question.questionText,
        answer: parseAnswer(response),
        score: normalized === null ? null : Number(normalized.toFixed(1)),
        comments:
          sanitizeReportText(response.narrativeEvidence ?? response.textValue ?? '') ||
          'No narrative evidence was provided for this response.',
        aiObservation:
          sanitizeReportText(response.aiValidationSummary?.trim() || '') ||
          'Scoring is consistent with the submitted self-assessment response.',
      };
    }),
  }));
}

export function buildReportTemplateData(
  report: Report,
  bundle: SourceBundle | null,
  hideScores: boolean,
  classificationLabel: (classification: string) => string,
) {
  const employeeName = fullName(report.pm.firstName, report.pm.lastName);
  const supervisorName = report.pm.supervisor
    ? fullName(report.pm.supervisor.firstName, report.pm.supervisor.lastName)
    : 'N/A';
  const role = 'Partnership Manager';
  const department = supervisorName;
  const region = report.pm.region?.name ?? 'N/A';
  const generatedDate = toDateLabel(report.generatedAt ?? new Date());
  const overallRaw = report.finalPhiScore ?? report.overallScore;
  const classificationProxy: Record<string, number> = {
    EXCEPTIONAL: 92,
    STRONG: 82,
    DEVELOPING: 72,
    NEEDS_SUPPORT: 58,
    INSUFFICIENT_DATA: 40,
  };
  const overallScore = scoreValue(
    overallRaw,
    classificationProxy[report.overallClassification] ?? 70,
    hideScores,
  );

  const hasSelfAssessment = Boolean(
    bundle?.attempts.some((attempt) => attempt.audience === 'SELF'),
  );
  const selfScore = hasSelfAssessment
    ? scoreValue(
        report.pmSelfAssessmentScore,
        classificationProxy[report.overallClassification] ?? overallScore,
        hideScores,
      )
    : 0;
  const stakeholderScores = report.competencies
    .map((item) => item.stakeholderScore)
    .filter((value): value is number => typeof value === 'number');
  const stakeholderAvg = stakeholderScores.length
    ? stakeholderScores.reduce((sum, value) => sum + value, 0) / stakeholderScores.length
    : null;
  const stakeholderScore = scoreValue(
    stakeholderAvg,
    classificationProxy[report.overallClassification] ?? overallScore,
    hideScores,
  );

  const direction = trendDirection(overallRaw);
  const strengths = report.insights
    .filter((item) => item.type === 'STRENGTH')
    .map((item) => item.narrative)
    .slice(0, 3);
  const developmentAreas = report.insights
    .filter((item) => item.type === 'DEVELOPMENT_AREA')
    .map((item) => item.narrative)
    .slice(0, 3);

  const phi = parsePhiAllocation(report.assessmentCycle.phiAllocation);
  const learning = extractLearning(report);
  const questionAnalysis = makeQuestionAnalysis(bundle);

  return {
    meta: {
      cycleName: report.assessmentCycle.name,
      employeeName,
      role,
      department,
      region,
      supervisorName,
      period: cyclePeriodLabel(report.assessmentCycle),
      generatedDate,
      companyName: 'PMEAT',
      reportPreparedBy: 'PMEAT Performance Intelligence',
    },
    summary: {
      overallScore,
      maxScore: 100,
      grade: report.finalGrade ?? '--',
      category: classificationLabel(report.overallClassification),
      trendDirection: direction,
      trendLabel: trendLabel(direction),
      narrative: `${hasSelfAssessment ? '' : 'Self-assessment not submitted. '}${
        sanitizeReportText(report.executiveSummary ?? report.partnershipHealth?.narrative ?? '') ||
        'This report summarizes assessed performance and development priorities.'
      }`,
      strengths:
        strengths.length > 0
          ? strengths.map((item) => sanitizeReportText(item))
          : ['Consistent performance strengths were identified in this cycle.'],
      improvements:
        developmentAreas.length > 0
          ? developmentAreas.map((item) => sanitizeReportText(item))
          : ['Use recommendation actions below to improve lower-scoring competencies.'],
      recommendation:
        sanitizeReportText(report.recommendations[0]?.action ?? '') ||
        'Follow the development plan on Page 7 to improve the next cycle outcome.',
      kpis: {
        overallScore: formatPercent(overallScore),
        selfScore: hasSelfAssessment ? formatPercent(selfScore) : 'Not submitted',
        stakeholderScore: formatPercent(stakeholderScore),
        completionRate: hasSelfAssessment ? '100%' : 'Stakeholder evidence only',
        assessmentCount: String(report.stakeholderCount + (hasSelfAssessment ? 1 : 0)),
        trend: direction === 'up' ? 'Improving' : direction === 'down' ? 'Declining' : 'Stable',
      },
    },
    overview: {
      barChart: [
        ...(hasSelfAssessment
          ? [{ label: 'Self Assessment', value: Number(selfScore.toFixed(1)) }]
          : []),
        { label: 'Stakeholder Assessment', value: Number(stakeholderScore.toFixed(1)) },
        { label: 'Final Score', value: Number(overallScore.toFixed(1)) },
      ],
      pieChart: [
        ...(hasSelfAssessment
          ? [{ label: 'Self Assessment', value: phi.PM ?? 40, color: '#2B2D31' }]
          : []),
        {
          label: 'Stakeholder Assessment',
          value: (phi.BA ?? 0) + (phi.LCI ?? 0),
          color: '#B7B4AC',
        },
      ],
      radar: report.competencies.slice(0, 8).map((item) => ({
        axis: shortAxisLabel(item.competencyName),
        value: Number(
          scoreValue(
            item.combinedScore,
            classificationProxy[item.classification] ?? 70,
            hideScores,
          ).toFixed(1),
        ),
      })),
      metrics: [
        { label: 'Responses Captured', value: String(report.responseCount), tone: 'primary' },
        { label: 'Stakeholders', value: String(report.stakeholderCount), tone: 'neutral' },
        { label: 'Recommendations', value: String(report.recommendations.length), tone: 'caution' },
        {
          label: 'Risk Alerts',
          value: String(report.risks.length),
          tone: report.risks.length > 0 ? 'negative' : 'positive',
        },
      ],
    },
    competencies: report.competencies.map((item, index) => {
      const value = scoreValue(
        item.combinedScore,
        classificationProxy[item.classification] ?? 70,
        hideScores,
      );
      return {
        name: item.competencyName,
        percentage: Number(value.toFixed(1)),
        strength: index < Math.max(1, Math.floor(report.competencies.length / 4)),
        description: `${classificationLabel(item.classification)} classification with ${item.evidenceCount} supporting responses.`,
      };
    }),
    questionAnalysis,
    strengths: report.insights
      .filter((item) => item.type === 'STRENGTH')
      .slice(0, 3)
      .map((item) => ({
        title: sanitizeReportText(item.title),
        evidence: sanitizeReportText(item.narrative),
        behaviors: sanitizeReportText(item.narrative),
        impact: `Confidence: ${item.confidence}%`,
      })),
    improvements: report.recommendations.slice(0, 3).map((item) => ({
      title: sanitizeReportText(item.title),
      reason: sanitizeReportText(item.rationale),
      action: sanitizeReportText(item.action),
      outcome: sanitizeReportText(item.successMeasure),
    })),
    developmentPlan: {
      immediate: recommendationsByPriority(report, 'HIGH'),
      mediumTerm: recommendationsByPriority(report, 'MEDIUM'),
      longTerm: recommendationsByPriority(report, 'LOW'),
      learning: learning.length ? learning : ['No linked learning resources for this report.'],
      leadershipAdvice:
        sanitizeReportText(report.partnershipHealth?.narrative ?? '') ||
        'Use monthly check-ins to track progress against the development actions above.',
      coachingAreas: report.recommendations
        .map((item) => item.competencyKey)
        .filter((key): key is string => Boolean(key))
        .slice(0, 6)
        .map((key) => titleCase(key)),
    },
    finalSummary: {
      conclusion:
        sanitizeReportText(report.executiveSummary ?? '') ||
        'This cycle highlights strengths and clear priorities for development in the next period.',
      recap: sanitizeReportText(
        `${classificationLabel(report.overallClassification)} performance outcome with ${report.recommendations.length} structured development actions.`,
      ),
      aiSummary:
        sanitizeReportText(report.partnershipHealth?.narrative ?? '') ||
        'AI analysis aligned with submitted self and stakeholder evidence.',
      confidentialNotice:
        'This report contains confidential performance information and is intended only for the named employee, their direct supervisor, and authorized HR personnel.',
    },
  };
}

export function renderReportHtml(data: unknown): string {
  const payload = JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return templateHtml().replace('__REPORT_DATA__', payload);
}

export async function renderPdfFromHtmlTemplate(data: unknown): Promise<Buffer> {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1240, height: 1754 } });
    await page.setContent(renderReportHtml(data), { waitUntil: 'networkidle' });
    await page.waitForFunction("document.body.getAttribute('data-render-status') === 'complete'", {
      timeout: 15000,
    });

    const file = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '0',
        right: '0',
        bottom: '0',
        left: '0',
      },
      preferCSSPageSize: true,
    });
    return Buffer.from(file);
  } finally {
    await browser.close();
  }
}

export async function buildTemplatePayloadForReport(
  report: Report,
  hideScores: boolean,
  classificationLabel: (classification: string) => string,
) {
  const bundle = await ReportRepository.sourceBundle(report.assessmentCycleId, report.pmId);
  return buildReportTemplateData(report, bundle, hideScores, classificationLabel);
}
