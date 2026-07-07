import { ExportFormat, RoleName } from '@prisma/client';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { RoleNames } from '../../common/constants/app.constants';
import { AuditActions } from '../../common/constants/audit.actions';
import { NotFoundError, UnprocessableError } from '../../common/errors/http.errors';
import { UrlUtil } from '../../common/utils/app.utils';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { parseClassificationThresholds } from '../assessment-scoring/assessment-scoring';
import { FileService } from '../files/file.service';
import { CreateExportDto } from './report.dto';
import { ExportRepository } from './export.repository';
import { buildTemplatePayloadForReport, renderPdfFromHtmlTemplate } from './report-html-renderer';
import { ReportService } from './report.service';

type Scope = { actorId: string; actorRoles?: RoleName[] };
type Report = Awaited<ReturnType<typeof ReportService.getById>>;

function humanize(value: string): string {
  return value.replace(/_/g, ' ');
}

function resultClassificationLabel(report: Report, classification: string): string {
  const threshold = parseClassificationThresholds(
    report.assessmentCycle.classificationThresholds,
  ).find((item) => item.classification === classification);
  return threshold?.name ?? humanize(classification);
}

function safeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function withoutEvidence<T extends { evidence: unknown }>(item: T): Omit<T, 'evidence'> {
  const { evidence: _evidence, ...publicItem } = item;
  void _evidence;
  return publicItem;
}

function publicSnapshot(report: Report, hideEvidence: boolean) {
  return {
    reportId: report.id,
    generatedAt: report.generatedAt,
    cycle: report.assessmentCycle,
    pm: report.pm,
    overallClassification: report.overallClassification,
    responseCount: report.responseCount,
    stakeholderCount: report.stakeholderCount,
    executiveSummary: report.executiveSummary,
    competencies: report.competencies.map((item) => ({
      competencyName: item.competencyName,
      classification: item.classification,
      alignmentGap: item.alignmentGap,
      evidenceCount: item.evidenceCount,
    })),
    insights: hideEvidence ? report.insights.map(withoutEvidence) : report.insights,
    recommendations: report.recommendations,
    partnershipHealth: report.partnershipHealth,
    risks: hideEvidence ? report.risks.map(withoutEvidence) : report.risks,
  };
}

async function spreadsheet(report: Report, csv: boolean): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PMEAT';
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.subject = `${report.assessmentCycle.name} assessment export`;
  workbook.company = 'PMEAT';
  workbook.properties.date1904 = false;

  const headingFill = {
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: '173F35' },
  };
  const headingFont = {
    name: 'Aptos',
    size: 11,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  const headingAlignment = {
    vertical: 'middle' as const,
    horizontal: 'left' as const,
  };
  const bodyFont = { name: 'Aptos', size: 10, color: { argb: '17221D' } };
  const alternateFill = {
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: 'F5F8F6' },
  };
  const border = {
    bottom: { style: 'thin' as const, color: { argb: 'D6E0DA' } },
  };

  const styleWorksheet = (sheet: ExcelJS.Worksheet, wrapColumns: string[] = []) => {
    sheet.properties.defaultRowHeight = 20;
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    const header = sheet.getRow(1);
    header.height = 24;
    header.eachCell((cell) => {
      cell.fill = headingFill;
      cell.font = headingFont;
      cell.alignment = headingAlignment;
      cell.border = border;
    });

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      row.height = 20;
      if (rowNumber % 2 === 0) {
        row.eachCell((cell) => {
          cell.fill = alternateFill;
        });
      }
      row.eachCell((cell, columnNumber) => {
        const key = sheet.getColumn(columnNumber).key;
        cell.font = bodyFont;
        cell.border = border;
        cell.alignment = {
          vertical: 'top',
          wrapText: typeof key === 'string' && wrapColumns.includes(key),
        };
      });
    });
  };

  const summary = workbook.addWorksheet('Summary');
  summary.columns = [
    { header: 'Field', key: 'field', width: 28 },
    { header: 'Value', key: 'value', width: 70 },
  ];
  summary.addRows([
    { field: 'Partnership Manager', value: `${report.pm.firstName} ${report.pm.lastName}` },
    { field: 'Assessment Cycle', value: report.assessmentCycle.name },
    {
      field: 'Overall Classification',
      value: resultClassificationLabel(report, report.overallClassification),
    },
    {
      field: 'Partnership Health',
      value: report.partnershipHealth?.classification ?? 'Not available',
    },
    { field: 'Generated At', value: report.generatedAt?.toISOString() ?? '' },
    { field: 'Executive Summary', value: report.executiveSummary ?? '' },
  ]);
  styleWorksheet(summary, ['value']);

  const competencies = workbook.addWorksheet('Competencies');
  competencies.columns = [
    { header: 'Competency', key: 'name', width: 35 },
    { header: 'Classification', key: 'classification', width: 24 },
    { header: 'Alignment Gap', key: 'alignmentGap', width: 18 },
    { header: 'Evidence Count', key: 'evidenceCount', width: 18 },
  ];
  competencies.addRows(
    report.competencies.map((item) => ({
      name: item.competencyName,
      classification: resultClassificationLabel(report, item.classification),
      alignmentGap: item.alignmentGap,
      evidenceCount: item.evidenceCount,
    })),
  );
  styleWorksheet(competencies);

  const actions = workbook.addWorksheet('Development Actions');
  actions.columns = [
    { header: 'Priority', key: 'priority', width: 14 },
    { header: 'Title', key: 'title', width: 34 },
    { header: 'Action', key: 'action', width: 70 },
    { header: 'Success Measure', key: 'successMeasure', width: 55 },
  ];
  actions.addRows(report.recommendations);
  styleWorksheet(actions, ['title', 'action', 'successMeasure']);

  const bytes = csv ? await workbook.csv.writeBuffer() : await workbook.xlsx.writeBuffer();
  return Buffer.from(bytes);
}

export function renderReportPdf(report: Report, hideScores: boolean): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      margin: 48,
      bufferPages: true,
      info: {
        Title: `PMEAT Assessment Report - ${report.pm.firstName} ${report.pm.lastName}`,
        Author: 'PMEAT',
        Subject: report.assessmentCycle.name,
      },
    });
    const chunks: Buffer[] = [];
    document.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    document.on('error', reject);
    document.on('end', () => resolve(Buffer.concat(chunks)));

    const palette = {
      ink: '#1E2B39',
      navy: '#24507A',
      green: '#1F8B68',
      gold: '#D19432',
      red: '#C55252',
      blue: '#2D78C8',
      sky: '#4AA9C4',
      paper: '#F3F8FD',
      line: '#D6E3EF',
      muted: '#5F7387',
      white: '#FFFFFF',
      sand: '#F7FAFE',
      softGreen: '#EEF8F3',
      accent: '#2E8FD0',
      barTrack: '#E8F0F8',
      cardHeader: '#EEF5FC',
    };
    const contentWidth = 499;
    const pageBottom = 770;
    const fullName = `${report.pm.firstName} ${report.pm.lastName}`;
    const classificationScore: Record<string, number> = {
      EXCEPTIONAL: 96,
      STRONG: 82,
      DEVELOPING: 67,
      NEEDS_SUPPORT: 45,
      INSUFFICIENT_DATA: 10,
    };
    const classificationColor: Record<string, string> = {
      EXCEPTIONAL: palette.green,
      STRONG: palette.blue,
      DEVELOPING: palette.gold,
      NEEDS_SUPPORT: palette.red,
      INSUFFICIENT_DATA: palette.muted,
    };
    const label = humanize;
    const resultLabel = (value: string) => resultClassificationLabel(report, value);
    const ensureSpace = (height: number) => {
      if (document.y + height > pageBottom) {
        document.addPage();
        document.y = 56;
      }
    };
    const measureTextHeight = (
      text: string,
      options: PDFKit.Mixins.TextOptions,
      font = 'Helvetica',
      fontSize = 9,
    ) => {
      document.font(font).fontSize(fontSize);
      return document.heightOfString(text, options);
    };
    const sectionHeading = (title: string, kicker?: string, bodyAllowance = 36) => {
      ensureSpace(58 + bodyAllowance);
      document.moveDown(0.35);
      if (kicker) {
        document
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(palette.accent)
          .text(kicker.toUpperCase(), 48, document.y, {
            width: contentWidth,
            characterSpacing: 1.1,
          });
      }
      document
        .font('Times-Bold')
        .fontSize(19)
        .fillColor(palette.navy)
        .text(title, 48, document.y, { width: contentWidth });
      document
        .moveTo(48, document.y + 5)
        .lineTo(547, document.y + 5)
        .lineWidth(0.8)
        .strokeColor(palette.line)
        .stroke();
      document.moveDown(0.8);
    };
    const metricCard = (x: number, y: number, width: number, title: string, value: string) => {
      document.roundedRect(x, y, width, 66, 8).fillAndStroke(palette.white, palette.line);
      document.rect(x, y, width, 6).fill(palette.cardHeader);
      document
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(palette.muted)
        .text(title.toUpperCase(), x + 13, y + 13, { width: width - 26, characterSpacing: 0.8 });
      document
        .font('Times-Bold')
        .fontSize(16)
        .fillColor(palette.ink)
        .text(value, x + 13, y + 31, { width: width - 26, lineGap: 1 });
    };
    const horizontalBars = (
      title: string,
      rows: Array<{ label: string; value: number; display: string; color?: string }>,
    ) => {
      const height = 48 + rows.length * 31;
      ensureSpace(height);
      const x = 48;
      const y = document.y;
      document
        .roundedRect(x, y, contentWidth, height, 9)
        .fillAndStroke(palette.white, palette.line);
      document
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor(palette.navy)
        .text(title, x + 15, y + 14);
      rows.forEach((row, index) => {
        const rowY = y + 42 + index * 31;
        document
          .font('Helvetica')
          .fontSize(8)
          .fillColor(palette.ink)
          .text(row.label, x + 15, rowY, { width: 150, ellipsis: true });
        document.roundedRect(x + 171, rowY + 1, 245, 9, 4).fill(palette.barTrack);
        document
          .roundedRect(x + 171, rowY + 1, Math.max(4, (245 * Math.min(row.value, 100)) / 100), 9, 4)
          .fill(row.color ?? palette.green);
        document
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(palette.ink)
          .text(row.display, x + 425, rowY - 1, { width: 56, align: 'right' });
      });
      document.y = y + height + 8;
    };
    const donut = (
      x: number,
      y: number,
      title: string,
      values: Array<{ label: string; value: number; color: string }>,
    ) => {
      const actualTotal = values.reduce((sum, item) => sum + item.value, 0);
      const total = Math.max(1, actualTotal);
      document.font('Helvetica-Bold').fontSize(10).fillColor(palette.navy).text(title, x, y);
      let start = -Math.PI / 2;
      values.forEach((item) => {
        const end = start + (item.value / total) * Math.PI * 2;
        document
          .path(
            `M ${x + 54} ${y + 71} L ${x + 54 + Math.cos(start) * 43} ${y + 71 + Math.sin(start) * 43} A 43 43 0 ${end - start > Math.PI ? 1 : 0} 1 ${x + 54 + Math.cos(end) * 43} ${y + 71 + Math.sin(end) * 43} Z`,
          )
          .fill(item.color);
        start = end;
      });
      document.circle(x + 54, y + 71, 25).fill(palette.white);
      document
        .font('Times-Bold')
        .fontSize(14)
        .fillColor(palette.ink)
        .text(String(actualTotal), x + 34, y + 63, { width: 40, align: 'center' });
      values.forEach((item, index) => {
        const legendY = y + 32 + index * 20;
        document.circle(x + 118, legendY + 4, 4).fill(item.color);
        document
          .font('Helvetica')
          .fontSize(8)
          .fillColor(palette.ink)
          .text(`${item.label}: ${item.value}`, x + 129, legendY, { width: 105 });
      });
    };

    const classificationTint: Record<string, string> = {
      EXCEPTIONAL: '#EAF7F1',
      STRONG: '#EAF2FC',
      DEVELOPING: '#FFF5E8',
      NEEDS_SUPPORT: '#FDEEEE',
      INSUFFICIENT_DATA: '#EFF3F7',
    };

    document.rect(0, 0, 595, 842).fill('#F7FBFF');
    document.rect(0, 0, 595, 8).fill(palette.accent);
    document
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(palette.accent)
      .text('PARTNERSHIP MANAGER EVALUATION', 48, 80, { characterSpacing: 1.6 });
    document
      .font('Times-Bold')
      .fontSize(31)
      .fillColor(palette.navy)
      .text('Assessment Report', 48, 102, { width: 470 });
    document
      .font('Helvetica')
      .fontSize(11)
      .fillColor(palette.muted)
      .text(report.assessmentCycle.name, 48, 144, { width: 470 });
    document.roundedRect(48, 184, 499, 112, 10).fillAndStroke(palette.white, palette.line);
    document
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(palette.muted)
      .text('PARTNERSHIP MANAGER', 66, 205);
    document.font('Times-Bold').fontSize(23).fillColor(palette.ink).text(fullName, 66, 223);
    document
      .font('Helvetica')
      .fontSize(9)
      .fillColor(palette.muted)
      .text(
        `Generated ${report.generatedAt?.toISOString().slice(0, 10) ?? 'Pending'}  |  ${report.responseCount} responses  |  ${report.stakeholderCount} stakeholder submissions`,
        66,
        261,
      );
    const heroColor = classificationColor[report.overallClassification] ?? palette.muted;
    const heroTint = classificationTint[report.overallClassification] ?? '#EFF3F7';
    document.roundedRect(375, 208, 148, 58, 8).fillAndStroke(heroTint, palette.line);
    document
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(palette.muted)
      .text('OVERALL CLASSIFICATION', 389, 220);
    document
      .font('Times-Bold')
      .fontSize(17)
      .fillColor(heroColor)
      .text(resultLabel(report.overallClassification), 389, 238, { width: 120 });

    document.y = 329;
    sectionHeading('At a glance', 'Report overview');
    const cardY = document.y;
    metricCard(48, cardY, 157, 'Overall', resultLabel(report.overallClassification));
    metricCard(
      219,
      cardY,
      157,
      'Partnership health',
      label(report.partnershipHealth?.classification ?? 'Not available'),
    );
    metricCard(390, cardY, 157, 'Development actions', String(report.recommendations.length));
    document.y = cardY + 82;
    document
      .font('Times-Roman')
      .fontSize(11)
      .fillColor(palette.ink)
      .text(report.executiveSummary ?? 'No executive summary is available.', 48, document.y, {
        width: contentWidth,
        lineGap: 3,
        align: 'justify',
      });

    sectionHeading('Competency profile', 'Performance snapshot', 92);
    horizontalBars(
      'Competency classifications',
      report.competencies.map((item) => ({
        label: item.competencyName,
        value: hideScores
          ? (classificationScore[item.classification] ?? 0)
          : (item.combinedScore ?? classificationScore[item.classification] ?? 0),
        display: hideScores
          ? resultLabel(item.classification)
          : item.combinedScore === null
            ? resultLabel(item.classification)
            : `${item.combinedScore.toFixed(1)}%`,
        color: classificationColor[item.classification] ?? palette.muted,
      })),
    );

    if (!hideScores) {
      horizontalBars(
        'Self and stakeholder perspective comparison',
        report.competencies.flatMap((item) => [
          {
            label: `${item.competencyName} - Self`,
            value: item.selfScore ?? 0,
            display: item.selfScore === null ? 'N/A' : `${item.selfScore.toFixed(1)}%`,
            color: palette.blue,
          },
          {
            label: `${item.competencyName} - Stakeholders`,
            value: item.stakeholderScore ?? 0,
            display:
              item.stakeholderScore === null ? 'N/A' : `${item.stakeholderScore.toFixed(1)}%`,
            color: palette.gold,
          },
        ]),
      );
    }

    const maximumEvidence = Math.max(1, ...report.competencies.map((item) => item.evidenceCount));
    horizontalBars(
      'Response coverage by competency',
      report.competencies.map((item) => ({
        label: item.competencyName,
        value: (item.evidenceCount / maximumEvidence) * 100,
        display: `${item.evidenceCount} response${item.evidenceCount === 1 ? '' : 's'}`,
        color: palette.sky,
      })),
    );

    const healthRows = [
      {
        label: 'Alignment',
        value: report.partnershipHealth?.alignmentScore,
        color: palette.blue,
      },
      {
        label: 'Trust and relationships',
        value: report.partnershipHealth?.trustScore,
        color: palette.green,
      },
      {
        label: 'Execution and impact',
        value: report.partnershipHealth?.executionScore,
        color: palette.gold,
      },
    ].filter((item): item is { label: string; value: number; color: string } =>
      Number.isFinite(item.value),
    );
    if (healthRows.length) {
      horizontalBars(
        'Partnership health dimensions',
        healthRows.map((item) => ({
          ...item,
          display: hideScores ? 'Assessed' : `${item.value.toFixed(1)}%`,
        })),
      );
    }

    ensureSpace(190);
    const chartY = document.y;
    document
      .roundedRect(48, chartY, contentWidth, 174, 9)
      .fillAndStroke(palette.white, palette.line);
    const classificationCounts = Object.entries(
      report.competencies.reduce<Record<string, number>>((counts, item) => {
        counts[item.classification] = (counts[item.classification] ?? 0) + 1;
        return counts;
      }, {}),
    ).map(([name, value]) => ({
      label: label(name),
      value,
      color: classificationColor[name] ?? palette.muted,
    }));
    donut(67, chartY + 15, 'Competency distribution', classificationCounts);
    const priorityCounts = ['HIGH', 'MEDIUM', 'LOW'].map((priority) => ({
      label: priority,
      value: report.recommendations.filter((item) => item.priority === priority).length,
      color:
        priority === 'HIGH' ? palette.red : priority === 'MEDIUM' ? palette.gold : palette.green,
    }));
    donut(305, chartY + 15, 'Recommendation priorities', priorityCounts);
    document.y = chartY + 184;

    sectionHeading('Competency detail', 'Detailed breakdown', 84);
    const tableX = 48;
    const columns = [235, 105, 78, 81];
    const headers = ['Competency', 'Classification', 'Responses', 'Alignment gap'];
    let tableY = document.y;
    const drawTableHeader = () => {
      document.rect(tableX, tableY, contentWidth, 28).fill(palette.cardHeader);
      let x = tableX;
      headers.forEach((header, index) => {
        document
          .font('Helvetica-Bold')
          .fontSize(7.6)
          .fillColor(palette.navy)
          .text(header, x + 8, tableY + 9, { width: columns[index] - 12 });
        x += columns[index];
      });
      tableY += 28;
    };
    drawTableHeader();
    report.competencies.forEach((item, index) => {
      const rowValues = [
        item.competencyName,
        resultLabel(item.classification),
        String(item.evidenceCount),
        item.alignmentGap === null
          ? 'N/A'
          : hideScores
            ? 'Available'
            : `${item.alignmentGap.toFixed(1)} pts`,
      ];
      const rowHeight = Math.max(
        34,
        ...rowValues.map((cell, cellIndex) =>
          Math.ceil(
            measureTextHeight(
              cell,
              { width: columns[cellIndex] - 12, align: 'left' },
              cellIndex === 0 ? 'Helvetica-Bold' : 'Helvetica',
              8.5,
            ) + 18,
          ),
        ),
      );
      if (tableY + rowHeight > pageBottom) {
        document.addPage();
        tableY = 56;
        drawTableHeader();
      }
      document
        .rect(tableX, tableY, contentWidth, rowHeight)
        .fill(index % 2 === 0 ? palette.sand : palette.white);
      let x = tableX;
      rowValues.forEach((cell, cellIndex) => {
        document
          .font(cellIndex === 0 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.5)
          .fillColor(palette.ink)
          .text(cell, x + 8, tableY + 9, {
            width: columns[cellIndex] - 12,
            lineGap: 1,
          });
        x += columns[cellIndex];
      });
      tableY += rowHeight;
    });
    document.y = tableY + 8;

    sectionHeading('Key insights', 'What this means for you', 70);
    report.insights.forEach((item, index) => {
      const insightHeight = Math.max(
        74,
        Math.ceil(
          measureTextHeight(item.narrative, { width: 470, lineGap: 1.5 }, 'Helvetica', 8.9) + 48,
        ),
      );
      ensureSpace(insightHeight + 12);
      const y = document.y;
      document
        .roundedRect(48, y, contentWidth, insightHeight, 7)
        .fillAndStroke(index % 2 ? palette.paper : palette.softGreen, palette.line);
      document
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(palette.navy)
        .text(item.title, 62, y + 12, { width: 470 });
      document
        .font('Helvetica')
        .fontSize(8.9)
        .fillColor(palette.ink)
        .text(item.narrative, 62, y + 29, {
          width: 470,
          lineGap: 1.5,
        });
      document.y = y + insightHeight + 8;
    });

    sectionHeading('Development plan', 'Practical next steps', 88);
    if (!report.recommendations.length) {
      document
        .font('Times-Italic')
        .fontSize(11)
        .fillColor(palette.muted)
        .text(
          'No development recommendations were generated because all scored competencies met the recommendation threshold.',
          48,
          document.y,
          { width: contentWidth },
        );
    }
    report.recommendations.forEach((item) => {
      const titleHeight = measureTextHeight(item.title, { width: 455 }, 'Times-Bold', 13);
      const actionHeight = measureTextHeight(
        item.action,
        { width: 455, lineGap: 1.5 },
        'Helvetica',
        8.6,
      );
      const successHeight = measureTextHeight(
        `Success measure: ${item.successMeasure}`,
        { width: 455 },
        'Helvetica-Bold',
        8,
      );
      const cardHeight = Math.max(108, Math.ceil(titleHeight + actionHeight + successHeight + 48));
      ensureSpace(cardHeight + 14);
      const y = document.y;
      const accent =
        item.priority === 'HIGH'
          ? palette.red
          : item.priority === 'MEDIUM'
            ? palette.gold
            : palette.green;
      document
        .roundedRect(48, y, contentWidth, cardHeight, 8)
        .fillAndStroke(palette.white, palette.line);
      document.rect(48, y, 5, cardHeight).fill(accent);
      document
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(accent)
        .text(item.priority, 66, y + 12);
      document
        .font('Times-Bold')
        .fontSize(13)
        .fillColor(palette.navy)
        .text(item.title, 66, y + 28, { width: 455 });
      document
        .font('Helvetica')
        .fontSize(8.6)
        .fillColor(palette.ink)
        .text(item.action, 66, y + 49, {
          width: 455,
          lineGap: 1.5,
        });
      document
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(palette.muted)
        .text(`Success measure: ${item.successMeasure}`, 66, y + cardHeight - successHeight - 12, {
          width: 455,
        });
      document.y = y + cardHeight + 8;
    });

    sectionHeading('Risks and attention areas', 'Areas to monitor', 62);
    if (!report.risks.length) {
      document
        .roundedRect(48, document.y, contentWidth, 52, 8)
        .fillAndStroke(palette.softGreen, '#D3E2DA');
      document
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(palette.green)
        .text('No material risk alerts were generated.', 64, document.y + 18, {
          width: contentWidth - 32,
        });
      document.y += 62;
    } else {
      report.risks.forEach((item) => {
        ensureSpace(72);
        document
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor(palette.red)
          .text(`${item.severity}  |  ${item.title}`, 48, document.y, { width: contentWidth });
        document
          .font('Helvetica')
          .fontSize(9)
          .fillColor(palette.ink)
          .text(item.description, 48, document.y, { width: contentWidth, lineGap: 1.5 });
        document.moveDown(0.6);
      });
    }

    const range = document.bufferedPageRange();
    for (let page = range.start; page < range.start + range.count; page += 1) {
      document.switchToPage(page);
      document
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(palette.muted)
        .text('PMEAT  |  Confidential assessment report', 48, 785, {
          width: 380,
          lineBreak: false,
        });
      document.text(`Page ${page + 1} of ${range.count}`, 447, 785, {
        width: 100,
        align: 'right',
        lineBreak: false,
      });
    }
    document.end();
  });
}

async function artifact(report: Report, format: ExportFormat, hideEvidence: boolean) {
  const base = `pmeat-${safeName(report.pm.firstName)}-${safeName(report.pm.lastName)}-${safeName(report.assessmentCycle.name)}`;
  if (format === 'JSON') {
    return {
      filename: `${base}.json`,
      contentType: 'application/json',
      data: Buffer.from(JSON.stringify(publicSnapshot(report, hideEvidence), null, 2)),
    };
  }
  if (format === 'CSV') {
    return {
      filename: `${base}.csv`,
      contentType: 'text/csv',
      data: await spreadsheet(report, true),
    };
  }
  if (format === 'XLSX') {
    return {
      filename: `${base}.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      data: await spreadsheet(report, false),
    };
  }
  const hideScores = hideEvidence;
  try {
    const payload = await buildTemplatePayloadForReport(report, hideScores, (classification) =>
      resultClassificationLabel(report, classification),
    );
    return {
      filename: `${base}.pdf`,
      contentType: 'application/pdf',
      data: await renderPdfFromHtmlTemplate(payload),
    };
  } catch {
    // Keep legacy PDF output as a safe fallback when browser-based rendering is unavailable.
  }
  return {
    filename: `${base}.pdf`,
    contentType: 'application/pdf',
    data: await renderReportPdf(report, hideScores),
  };
}

function reportUrl(reportId: string): string {
  return UrlUtil.frontend(`/reports/${reportId}`);
}

async function sendExportEmail(
  report: Report,
  output: { filename: string; contentType: string; data: Buffer },
  scope: Scope,
  format: ExportFormat,
) {
  if (format === 'JSON') return;

  await BackgroundJobService.emit(JobEvents.SEND_EMAIL, {
    actorId: scope.actorId,
    actorRole: scope.actorRoles?.[0],
    userId: report.pm.id,
    metadata: {
      email: {
        type: 'report_ready',
        to: report.pm.email,
        firstName: report.pm.firstName,
        cycleName: report.assessmentCycle.name,
        reportUrl: reportUrl(report.id),
        classification: report.overallClassification,
        attachments: [
          {
            filename: output.filename,
            contentType: output.contentType,
            contentBase64: output.data.toString('base64'),
          },
        ],
      },
    },
  });
}

async function storeExportArtifact(
  report: Report,
  output: { filename: string; contentType: string; data: Buffer },
  scope: Scope,
) {
  return FileService.uploadBuffer(
    {
      buffer: output.data,
      originalName: output.filename,
      contentType: output.contentType,
      category: 'document',
      target: {
        folder: `reports/exports/${safeName(report.assessmentCycle.name)}`,
        fileNamePrefix: `${safeName(report.pm.firstName)}-${safeName(report.pm.lastName)}-${safeName(output.filename)}`,
      },
    },
    { uploadedById: scope.actorId },
  );
}

type DownloadResult =
  | { kind: 'buffer'; data: Buffer; filename: string; contentType: string }
  | { kind: 'redirect'; url: string };

export const ExportService = {
  async create(dto: CreateExportDto, scope: Scope) {
    const report = await ReportService.getById(dto.assessmentResultId, scope);
    if (report.status !== 'COMPLETED') {
      throw UnprocessableError('Only completed reports can be exported.');
    }
    const record = await ExportRepository.create(report.id, scope.actorId, dto.format);
    try {
      const output = await artifact(
        report,
        dto.format,
        Boolean(scope.actorRoles?.includes(RoleNames.PM)),
      );
      const storedFile = await storeExportArtifact(report, output, scope);
      const completed = await ExportRepository.complete(record.id, {
        filename: output.filename,
        contentType: output.contentType,
        storedFileId: storedFile.id,
      });
      await sendExportEmail(report, output, scope, dto.format);
      await AuditLogService.saveAsync({
        actorId: scope.actorId,
        actorRole: scope.actorRoles?.[0],
        action: AuditActions.REPORT_EXPORTED,
        entityType: 'ReportExport',
        entityId: completed.id,
        metadata: { assessmentResultId: report.id, format: dto.format },
      });
      return completed;
    } catch (error) {
      await ExportRepository.fail(
        record.id,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  },

  list(query: Record<string, unknown>, scope: Scope) {
    return ExportRepository.list(
      query,
      scope.actorRoles?.includes(RoleNames.ADMIN) ? undefined : scope.actorId,
    );
  },

  async get(id: string, scope: Scope) {
    const record = await ExportRepository.findById(id);
    if (!record) throw NotFoundError('Report export not found.');
    if (!scope.actorRoles?.includes(RoleNames.ADMIN) && record.requestedById !== scope.actorId) {
      throw NotFoundError('Report export not found.');
    }
    return record;
  },

  async download(id: string, scope: Scope): Promise<DownloadResult> {
    const record = await this.get(id, scope);
    if (record.status !== 'COMPLETED' || !record.filename || !record.contentType) {
      throw UnprocessableError('The report export is not ready for download.');
    }
    if (record.storedFile?.url) {
      if (record.storedFile.provider === 'mock') {
        const buffer = FileService.getMockFileBuffer(record.storedFile.key);
        if (!buffer) {
          throw UnprocessableError('The report export file is not available for download.');
        }
        return {
          kind: 'buffer',
          data: buffer,
          filename: record.filename,
          contentType: record.contentType,
        };
      }
      return { kind: 'redirect', url: record.storedFile.url };
    }
    if (!record.fileData) {
      throw UnprocessableError('The report export file is not available for download.');
    }
    return {
      kind: 'buffer',
      data: Buffer.from(record.fileData),
      filename: record.filename,
      contentType: record.contentType,
    };
  },
};
