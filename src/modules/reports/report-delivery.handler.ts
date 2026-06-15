import { OutboxEvent } from '@prisma/client';
import { appConfig } from '../../config';
import { EmailService } from '../../email/email.service';
import { NotificationService } from '../notifications/notification.service';
import { renderReportPdf } from './export.service';
import { ReportRepository } from './report.repository';

function reportIdFrom(event: OutboxEvent): string {
  const payload = event.payload as { reportId?: unknown };
  if (typeof payload.reportId !== 'string') {
    throw new Error(`Outbox event ${event.id} does not contain a reportId.`);
  }
  return payload.reportId;
}

function reportUrl(reportId: string): string {
  return `${appConfig.frontendUrl.replace(/\/+$/, '')}/reports/${reportId}`;
}

function reportFilename(firstName: string, lastName: string): string {
  const name = `${firstName}-${lastName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `pmeat-assessment-report-${name}.pdf`;
}

export async function deliverReportOutboxEvent(event: OutboxEvent): Promise<void> {
  const reportId = reportIdFrom(event);
  const report = await ReportRepository.findById(reportId);
  if (!report || report.status !== 'COMPLETED') {
    throw new Error(`Completed report ${reportId} was not found.`);
  }
  const url = reportUrl(report.id);

  if (event.type === 'REPORT_READY_EMAIL') {
    const pdf = await renderReportPdf(report, true);
    await EmailService.send({
      type: 'report_ready',
      to: report.pm.email,
      firstName: report.pm.firstName,
      cycleName: report.assessmentCycle.name,
      reportUrl: url,
      classification: report.overallClassification,
      attachments: [
        {
          filename: reportFilename(report.pm.firstName, report.pm.lastName),
          contentType: 'application/pdf',
          contentBase64: pdf.toString('base64'),
        },
      ],
    });
    return;
  }

  if (event.type === 'REPORT_READY_NOTIFICATION') {
    await NotificationService.saveImmediate({
      userId: report.pm.id,
      type: 'report_ready',
      title: 'Your assessment report is ready',
      message: `Your report for ${report.assessmentCycle.name} is ready. Review your classification, insights, and development recommendations.`,
      entityType: 'AssessmentResult',
      entityId: report.id,
      actionUrl: url,
      metadata: {
        assessmentCycleId: report.assessmentCycleId,
        classification: report.overallClassification,
      },
    });
    return;
  }

  if (event.type === 'REPORT_SUPERVISOR_CONFIRMATION') {
    const supervisor = report.pm.supervisor;
    if (!supervisor) return;
    await EmailService.send({
      type: 'supervisor_results_published',
      to: supervisor.email,
      firstName: supervisor.firstName,
      cycleName: report.assessmentCycle.name,
      pmName: `${report.pm.firstName} ${report.pm.lastName}`,
      reportUrl: url,
    });
    await NotificationService.saveImmediate({
      userId: supervisor.id,
      type: 'supervisor_results_published',
      title: 'Assessment results published',
      message: `${report.pm.firstName} ${report.pm.lastName}'s results for ${report.assessmentCycle.name} were generated and shared with the PM.`,
      entityType: 'AssessmentResult',
      entityId: report.id,
      actionUrl: url,
    });
    return;
  }

  throw new Error(`Unsupported report outbox event type: ${event.type}`);
}
