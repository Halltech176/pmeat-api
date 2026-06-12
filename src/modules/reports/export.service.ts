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

function pdf(report: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      margin: 54,
      info: { Title: 'PMEAT Assessment Report' },
    });
    const chunks: Buffer[] = [];
    document.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    document.on('error', reject);
    document.on('end', () => resolve(Buffer.concat(chunks)));

    const heading = (text: string) => {
      document.moveDown(0.8).fontSize(15).fillColor('#17365D').text(text).moveDown(0.3);
    };
    document.fontSize(22).fillColor('#17365D').text('PMEAT Assessment Report');
    document.fontSize(11).fillColor('#333333');
    document.text(`Partnership Manager: ${report.pm.firstName} ${report.pm.lastName}`);
    document.text(`Assessment Cycle: ${report.assessmentCycle.name}`);
    document.text(`Overall Classification: ${report.overallClassification}`);
    document.text(
      `Partnership Health: ${report.partnershipHealth?.classification ?? 'Not available'}`,
    );
    document.text(`Generated: ${report.generatedAt?.toISOString() ?? 'Pending'}`);

    heading('Executive Summary');
    document.text(report.executiveSummary ?? 'No executive summary is available.');

    heading('Competency Results');
    report.competencies.forEach((item) => {
      document.font('Helvetica-Bold').text(`${item.competencyName}: ${item.classification}`);
      document
        .font('Helvetica')
        .text(
          `Evidence items: ${item.evidenceCount}${item.alignmentGap === null ? '' : ` | Alignment gap: ${item.alignmentGap}`}`,
        );
    });

    heading('Key Insights');
    report.insights.forEach((item) => {
      document.font('Helvetica-Bold').text(item.title);
      document.font('Helvetica').text(item.narrative).moveDown(0.25);
    });

    heading('Development Recommendations');
    report.recommendations.forEach((item) => {
      document.font('Helvetica-Bold').text(`${item.priority}: ${item.title}`);
      document.font('Helvetica').text(item.action);
      document.text(`Success measure: ${item.successMeasure}`);
      item.resources.forEach((resource) =>
        document
          .fillColor('#1F5A94')
          .text(`${resource.title} - ${resource.provider}: ${resource.url ?? ''}`),
      );
      document.fillColor('#333333').moveDown(0.3);
    });

    heading('Risks and Attention Areas');
    if (!report.risks.length) document.text('No material risk alerts were generated.');
    report.risks.forEach((item) => {
      document.font('Helvetica-Bold').text(`${item.severity}: ${item.title}`);
      document.font('Helvetica').text(item.description);
    });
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
  return { filename: `${base}.pdf`, contentType: 'application/pdf', data: await pdf(report) };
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
