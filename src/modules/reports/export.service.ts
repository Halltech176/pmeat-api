import { ExportFormat, RoleName } from '@prisma/client';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { RoleNames } from '../../common/constants/app.constants';
import { AuditActions } from '../../common/constants/audit.actions';
import { NotFoundError, UnprocessableError } from '../../common/errors/http.errors';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { CreateExportDto } from './report.dto';
import { ExportRepository } from './export.repository';
import { ReportService } from './report.service';

type Scope = { actorId: string; actorRoles?: RoleName[] };
type Report = Awaited<ReturnType<typeof ReportService.getById>>;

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
  const summary = workbook.addWorksheet('Summary');
  summary.columns = [
    { header: 'Field', key: 'field', width: 28 },
    { header: 'Value', key: 'value', width: 70 },
  ];
  summary.addRows([
    { field: 'Partnership Manager', value: `${report.pm.firstName} ${report.pm.lastName}` },
    { field: 'Assessment Cycle', value: report.assessmentCycle.name },
    { field: 'Overall Classification', value: report.overallClassification },
    {
      field: 'Partnership Health',
      value: report.partnershipHealth?.classification ?? 'Not available',
    },
    { field: 'Generated At', value: report.generatedAt?.toISOString() ?? '' },
    { field: 'Executive Summary', value: report.executiveSummary ?? '' },
  ]);
  summary.getRow(1).font = { bold: true };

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
      classification: item.classification,
      alignmentGap: item.alignmentGap,
      evidenceCount: item.evidenceCount,
    })),
  );
  competencies.getRow(1).font = { bold: true };

  const actions = workbook.addWorksheet('Development Actions');
  actions.columns = [
    { header: 'Priority', key: 'priority', width: 14 },
    { header: 'Title', key: 'title', width: 34 },
    { header: 'Action', key: 'action', width: 70 },
    { header: 'Success Measure', key: 'successMeasure', width: 55 },
  ];
  actions.addRows(report.recommendations);
  actions.getRow(1).font = { bold: true };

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
      ink: '#172A3A',
      navy: '#183B56',
      green: '#2E6B57',
      gold: '#C58A35',
      red: '#A64B45',
      blue: '#4C78A8',
      sky: '#8BB8D8',
      paper: '#F5F7F4',
      line: '#D9E1DC',
      muted: '#65766F',
      white: '#FFFFFF',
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
    const label = (value: string) => value.replace(/_/g, ' ');
    const ensureSpace = (height: number) => {
      if (document.y + height > pageBottom) {
        document.addPage();
        document.y = 56;
      }
    };
    const sectionHeading = (title: string, kicker?: string) => {
      ensureSpace(52);
      document.moveDown(0.65);
      if (kicker) {
        document
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(palette.gold)
          .text(kicker.toUpperCase(), 48, document.y, {
            width: contentWidth,
            characterSpacing: 1.4,
          });
      }
      document
        .font('Times-Bold')
        .fontSize(20)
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
      document.roundedRect(x, y, width, 66, 8).fillAndStroke(palette.paper, palette.line);
      document
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(palette.muted)
        .text(title.toUpperCase(), x + 13, y + 13, { width: width - 26, characterSpacing: 0.8 });
      document
        .font('Times-Bold')
        .fontSize(16)
        .fillColor(palette.ink)
        .text(value, x + 13, y + 32, { width: width - 26 });
    };
    const horizontalBars = (
      title: string,
      rows: Array<{ label: string; value: number; display: string; color?: string }>,
    ) => {
      const height = 48 + rows.length * 31;
      ensureSpace(height);
      const x = 48;
      const y = document.y;
      document.roundedRect(x, y, contentWidth, height, 9).fillAndStroke('#FBFCFB', palette.line);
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
        document.roundedRect(x + 171, rowY + 1, 245, 9, 4).fill('#E7ECE9');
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

    document.rect(0, 0, 595, 842).fill(palette.paper);
    document.rect(0, 0, 595, 190).fill(palette.navy);
    document.rect(48, 50, 4, 86).fill(palette.gold);
    document
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#C9D9D2')
      .text('PARTNERSHIP MANAGER EVALUATION', 68, 52, { characterSpacing: 1.6 });
    document
      .font('Times-Bold')
      .fontSize(31)
      .fillColor(palette.white)
      .text('Assessment Report', 68, 76, { width: 450 });
    document
      .font('Helvetica')
      .fontSize(11)
      .fillColor('#DCE7E2')
      .text(report.assessmentCycle.name, 68, 119, { width: 450 });
    document.roundedRect(48, 160, 499, 112, 10).fillAndStroke(palette.white, palette.line);
    document
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(palette.muted)
      .text('PARTNERSHIP MANAGER', 66, 181);
    document.font('Times-Bold').fontSize(23).fillColor(palette.ink).text(fullName, 66, 199);
    document
      .font('Helvetica')
      .fontSize(9)
      .fillColor(palette.muted)
      .text(
        `Generated ${report.generatedAt?.toISOString().slice(0, 10) ?? 'Pending'}  |  ${report.responseCount} responses  |  ${report.stakeholderCount} stakeholder submissions`,
        66,
        237,
      );
    const heroColor = classificationColor[report.overallClassification] ?? palette.muted;
    document.roundedRect(375, 184, 148, 58, 8).fill(heroColor);
    document
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor('#EAF2EE')
      .text('OVERALL CLASSIFICATION', 389, 196);
    document
      .font('Times-Bold')
      .fontSize(17)
      .fillColor(palette.white)
      .text(label(report.overallClassification), 389, 214, { width: 120 });

    document.y = 305;
    sectionHeading('At a glance', 'Report overview');
    const cardY = document.y;
    metricCard(48, cardY, 157, 'Overall', label(report.overallClassification));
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
        lineGap: 4,
        align: 'justify',
      });

    sectionHeading('Competency profile', 'Performance');
    horizontalBars(
      'Classification by competency',
      report.competencies.map((item) => ({
        label: item.competencyName,
        value: hideScores
          ? (classificationScore[item.classification] ?? 0)
          : (item.combinedScore ?? classificationScore[item.classification] ?? 0),
        display: hideScores
          ? label(item.classification)
          : item.combinedScore === null
            ? label(item.classification)
            : `${item.combinedScore.toFixed(1)}%`,
        color: classificationColor[item.classification] ?? palette.muted,
      })),
    );

    if (!hideScores) {
      horizontalBars(
        'Self and stakeholder comparison',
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

    ensureSpace(190);
    const chartY = document.y;
    document.roundedRect(48, chartY, contentWidth, 174, 9).fillAndStroke('#FBFCFB', palette.line);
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

    sectionHeading('Competency detail', 'Evidence');
    const tableX = 48;
    const columns = [235, 105, 78, 81];
    const headers = ['Competency', 'Classification', 'Evidence', 'Alignment'];
    let tableY = document.y;
    const drawTableHeader = () => {
      document.rect(tableX, tableY, contentWidth, 28).fill(palette.navy);
      let x = tableX;
      headers.forEach((header, index) => {
        document
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(palette.white)
          .text(header, x + 8, tableY + 9, { width: columns[index] - 12 });
        x += columns[index];
      });
      tableY += 28;
    };
    drawTableHeader();
    report.competencies.forEach((item, index) => {
      if (tableY + 36 > pageBottom) {
        document.addPage();
        tableY = 56;
        drawTableHeader();
      }
      document
        .rect(tableX, tableY, contentWidth, 36)
        .fill(index % 2 === 0 ? '#F8FAF8' : palette.white);
      const cells = [
        item.competencyName,
        label(item.classification),
        String(item.evidenceCount),
        item.alignmentGap === null
          ? 'N/A'
          : hideScores
            ? 'Available'
            : `${item.alignmentGap.toFixed(1)} pts`,
      ];
      let x = tableX;
      cells.forEach((cell, cellIndex) => {
        document
          .font(cellIndex === 0 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.5)
          .fillColor(palette.ink)
          .text(cell, x + 8, tableY + 10, { width: columns[cellIndex] - 12, ellipsis: true });
        x += columns[cellIndex];
      });
      tableY += 36;
    });
    document.y = tableY + 8;

    sectionHeading('Key insights', 'Interpretation');
    report.insights.forEach((item, index) => {
      ensureSpace(72);
      const y = document.y;
      document
        .roundedRect(48, y, contentWidth, 60, 7)
        .fillAndStroke(index % 2 ? '#F8FAF8' : '#F1F6F3', palette.line);
      document
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(palette.navy)
        .text(item.title, 62, y + 12, { width: 470 });
      document
        .font('Helvetica')
        .fontSize(8.8)
        .fillColor(palette.ink)
        .text(item.narrative, 62, y + 29, { width: 470, height: 25, ellipsis: true });
      document.y = y + 68;
    });

    sectionHeading('Development plan', 'Next actions');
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
      ensureSpace(118);
      const y = document.y;
      const accent =
        item.priority === 'HIGH'
          ? palette.red
          : item.priority === 'MEDIUM'
            ? palette.gold
            : palette.green;
      document.roundedRect(48, y, contentWidth, 104, 8).fillAndStroke(palette.white, palette.line);
      document.rect(48, y, 5, 104).fill(accent);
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
        .text(item.action, 66, y + 49, { width: 455, height: 27, ellipsis: true });
      document
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(palette.muted)
        .text(`Success measure: ${item.successMeasure}`, 66, y + 80, {
          width: 455,
          height: 16,
          ellipsis: true,
        });
      document.y = y + 112;
    });

    sectionHeading('Risks and attention areas', 'Watch list');
    if (!report.risks.length) {
      document.roundedRect(48, document.y, contentWidth, 52, 8).fillAndStroke('#EEF6F1', '#CDE0D5');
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
          .text(item.description, 48, document.y, { width: contentWidth, lineGap: 2 });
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
        .text('PMEAT  |  Confidential assessment report', 48, 806, { width: 380 });
      document.text(`Page ${page + 1} of ${range.count}`, 447, 806, { width: 100, align: 'right' });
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
  return {
    filename: `${base}.pdf`,
    contentType: 'application/pdf',
    data: await renderReportPdf(report, hideEvidence),
  };
}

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
      const completed = await ExportRepository.complete(
        record.id,
        output.filename,
        output.contentType,
        output.data,
      );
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

  async download(id: string, scope: Scope) {
    const record = await this.get(id, scope);
    if (
      record.status !== 'COMPLETED' ||
      !record.fileData ||
      !record.filename ||
      !record.contentType
    ) {
      throw UnprocessableError('The report export is not ready for download.');
    }
    return record;
  },
};
