import fs from 'fs';
import path from 'path';
import { appConfig } from '../config';
import { EmailJobData } from '../jobs/job.types';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

type EmailTemplateName = EmailJobData['type'];

interface TemplateDefinition {
  subject: string | ((data: EmailJobData) => string);
}

type TemplateContext = Record<string, string | undefined>;

const templateDefinitions: Record<EmailTemplateName, TemplateDefinition> = {
  welcome: { subject: 'Your PMEAT Account is Ready' },
  invite: { subject: "You've Been Invited to PMEAT" },
  password_reset: { subject: 'Reset Your PMEAT Password' },
  password_changed: { subject: 'Your Password Has Been Changed' },
  account_suspended: { subject: 'Your PMEAT Account Has Been Deactivated' },
  account_reactivated: { subject: 'Your PMEAT Account Has Been Reactivated' },
  assessment_assigned: {
    subject: (data) =>
      data.pmName
        ? `${data.pmName} needs your Feedback`
        : 'You Have a New Assessment Waiting on PMEAT',
  },
  assessment_reminder: {
    subject: (data) => {
      if (data.pmName) {
        if (data.daysRemaining === '1') return 'Final Reminder: Feedback Window Closes Tomorrow';
        if (data.daysRemaining === '3') return 'Reminder: Feedback Window Closing Soon';
        return 'Reminder: Feedback Request Pending';
      }
      if (data.daysRemaining === '1') return 'Final Reminder: Assessment Closes Tomorrow';
      if (data.daysRemaining === '3') return 'Reminder: Assessment Deadline Approaching';
      return 'Assessment Window Closes in 7 Days';
    },
  },
  assessment_started: { subject: `${appConfig.name} assessment started` },
  assessment_submitted: { subject: 'Assessment Submitted Successfully' },
  assessment_closed: {
    subject: (data) => (data.pmName ? 'Feedback Window Closed' : 'Assessment Window Closed'),
  },
  all_feedback_received: { subject: 'Assessment Ready for Your Review' },
  supervisor_review_pending: { subject: 'Supervisor Review Pending' },
  results_published: { subject: `${appConfig.name} assessment results available` },
  supervisor_results_published: { subject: `${appConfig.name} results published successfully` },
  draft_cycle_overdue: { subject: `${appConfig.name} cycle awaiting publication` },
  feedback_submitted: { subject: 'New Feedback Submitted' },
  report_ready: { subject: 'Your Assessment Report is Ready' },
};

const templateCache = new Map<string, string>();

function templatesRoot(): string {
  const candidates = [
    path.join(__dirname, 'templates'),
    path.join(process.cwd(), 'src', 'email', 'templates'),
  ];

  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error(`Email templates directory not found: ${candidates.join(', ')}`);

  return found;
}

function readTemplate(relativePath: string): string {
  const fullPath = path.join(templatesRoot(), relativePath);
  const cached = templateCache.get(fullPath);
  if (cached) return cached;

  const template = fs.readFileSync(fullPath, 'utf8');
  templateCache.set(fullPath, template);
  return template;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderString(template: string, context: TemplateContext): string {
  const withSections = template.replace(
    /{{#\s*([\w]+)\s*}}([\s\S]*?){{\/\s*\1\s*}}/g,
    (_, key: string, body: string) => (context[key] ? body : ''),
  );

  return withSections
    .replace(/{{{\s*([\w]+)\s*}}}/g, (_, key: string) => context[key] ?? '')
    .replace(/{{\s*([\w]+)\s*}}/g, (_, key: string) => escapeHtml(context[key] ?? ''));
}

function frontendBase(frontendUrl?: string): string {
  return (frontendUrl ?? appConfig.frontendUrl).replace(/\/+$/, '');
}

function dashboardUrl(dashboardTarget?: string): string {
  return frontendBase(dashboardTarget);
}

function withQueryParams(urlValue: string, params: Record<string, string | undefined>): string {
  const url = new URL(urlValue);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|section|article|header|footer|br)>/gi, '\n')
    .replace(/<li>/gi, '- ')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function actionUrl(
  pathname: string,
  token?: string,
  frontendUrl?: string,
  params?: Record<string, string | undefined>,
): string | undefined {
  if (!token) return undefined;
  const targetUrl = frontendUrl ? frontendBase(frontendUrl) : `${frontendBase()}${pathname}`;
  return withQueryParams(targetUrl, { token, ...params });
}

function contextFrom(data: EmailJobData): TemplateContext {
  const baseUrl = dashboardUrl(data.dashboardUrl);
  const normalizedRole = data.roleLabel?.toUpperCase();
  return {
    appName: appConfig.name,
    firstName: data.firstName || 'there',
    dashboardUrl: baseUrl,
    inviteUrl:
      data.inviteUrl ??
      actionUrl('/accept-invite', data.token, data.frontendUrl, { email: data.to }),
    resetUrl: data.resetUrl ?? actionUrl('/reset-password', data.token, data.frontendUrl),
    assessmentUrl: data.assessmentUrl ?? `${baseUrl}/assessments`,
    cycleName: data.cycleName,
    startDate: data.startDate,
    endDate: data.endDate,
    assessmentKind: data.assessmentKind,
    roleLabel: data.roleLabel,
    pmName: data.pmName,
    reportUrl: data.reportUrl ?? `${baseUrl}/reports`,
    classification: data.classification,
    expiryDate: data.expiryDate,
    submissionDate: data.submissionDate,
    completionDate: data.completionDate,
    generatedDate: data.generatedDate,
    daysRemaining: data.daysRemaining,
    submitterName: data.submitterName,
    hasAttachments: data.attachments?.length ? 'true' : undefined,
    isFeedback: data.pmName ? 'true' : undefined,
    isAssessment: data.pmName ? undefined : 'true',
    daysRemainingIs1: data.daysRemaining === '1' ? 'true' : undefined,
    daysRemainingIs3: data.daysRemaining === '3' ? 'true' : undefined,
    daysRemainingIs7: data.daysRemaining === '7' ? 'true' : undefined,
    isPmRole: normalizedRole === 'PM' ? 'true' : undefined,
    isSupervisorRole: normalizedRole === 'SUPERVISOR' ? 'true' : undefined,
    isLciRole: normalizedRole === 'LCI' ? 'true' : undefined,
    isBaRole: normalizedRole === 'BA' ? 'true' : undefined,
    hasSpecificWelcomeRole:
      normalizedRole && ['PM', 'SUPERVISOR', 'LCI', 'BA'].includes(normalizedRole)
        ? 'true'
        : undefined,
    showGenericWelcome:
      !normalizedRole || !['PM', 'SUPERVISOR', 'LCI', 'BA'].includes(normalizedRole)
        ? 'true'
        : undefined,
  };
}

export function renderEmailTemplate(data: EmailJobData): RenderedEmail {
  const definition = templateDefinitions[data.type];
  const context = contextFrom(data);
  const subject =
    typeof definition.subject === 'function' ? definition.subject(data) : definition.subject;
  const html = renderString(readTemplate(`${data.type}.html`), {
    ...context,
    title: subject,
  });

  return {
    subject,
    html,
    text: htmlToText(html),
  };
}
