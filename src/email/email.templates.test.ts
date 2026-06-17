import { renderEmailTemplate } from './email.templates';
import { EmailJobData } from '../jobs/job.types';
import { appConfig } from '../config';

describe('Email templates', () => {
  const base: Omit<EmailJobData, 'type'> = {
    to: 'user@test.com',
    firstName: 'Ada',
    token: 'raw-token',
    assessmentUrl: `${appConfig.frontendUrl}/assessments?cycleId=cycle-1`,
    cycleName: 'Q1 2026 Cycle',
    startDate: '2026-01-01',
    endDate: '2026-01-31',
    assessmentKind: 'PM feedback assessment available',
    roleLabel: 'BA',
    pmName: 'Pat Manager',
  };

  it.each<EmailJobData['type']>([
    'welcome',
    'invite',
    'password_reset',
    'password_changed',
    'account_suspended',
    'account_reactivated',
    'assessment_assigned',
    'assessment_reminder',
    'assessment_started',
    'assessment_submitted',
    'assessment_closed',
    'all_feedback_received',
    'supervisor_review_pending',
    'results_published',
    'supervisor_results_published',
    'draft_cycle_overdue',
    'feedback_submitted',
    'report_ready',
  ])('renders %s email consistently', (type) => {
    const rendered = renderEmailTemplate({ ...base, type });

    expect(rendered.subject).toContain(appConfig.name);
    expect(rendered.html).toContain('<!doctype html>');
    expect(rendered.html).toContain(appConfig.name);
    expect(rendered.html).toContain('Ada');
  });

  it('builds invite and reset links from the configured frontend url', () => {
    const invite = renderEmailTemplate({ ...base, type: 'invite' });
    const reset = renderEmailTemplate({ ...base, type: 'password_reset' });
    const welcome = renderEmailTemplate({ ...base, type: 'welcome' });
    const reactivated = renderEmailTemplate({ ...base, type: 'account_reactivated' });

    expect(invite.html).toContain(
      `${appConfig.frontendUrl}/accept-invite?token=raw-token&amp;email=${encodeURIComponent(
        base.to,
      )}`,
    );
    expect(reset.html).toContain(`${appConfig.frontendUrl}/reset-password?token=raw-token`);
    expect(reset.html).not.toContain('&amp;email=');
    expect(welcome.html).toContain(`href="${appConfig.frontendUrl}"`);
    expect(reactivated.html).toContain(`href="${appConfig.frontendUrl}"`);
  });

  it('renders assessment links and cycle details', () => {
    const assigned = renderEmailTemplate({ ...base, type: 'assessment_assigned' });
    const reminder = renderEmailTemplate({ ...base, type: 'assessment_reminder' });

    expect(assigned.html).toContain(base.assessmentUrl);
    expect(assigned.html).toContain('Q1 2026 Cycle');
    expect(reminder.html).toContain(base.assessmentUrl);
    expect(reminder.html).toContain('2026-01-31');
  });

  it('treats a provided frontendUrl as the exact destination for invite/reset actions only', () => {
    const frontendUrl = 'https://portal.example.com/app?source=email';
    const invite = renderEmailTemplate({ ...base, type: 'invite', frontendUrl });
    const reset = renderEmailTemplate({
      ...base,
      type: 'password_reset',
      frontendUrl: 'https://portal.example.com/reset?source=email',
    });
    const welcome = renderEmailTemplate({ ...base, type: 'welcome', frontendUrl });

    expect(invite.html).toContain(
      `https://portal.example.com/app?source=email&amp;token=raw-token&amp;email=${encodeURIComponent(
        base.to,
      )}`,
    );
    expect(invite.html).not.toContain('/accept-invite');
    expect(reset.html).toContain(
      'https://portal.example.com/reset?source=email&amp;token=raw-token',
    );
    expect(reset.html).not.toContain('&amp;email=');
    expect(welcome.html).toContain(`href="${appConfig.frontendUrl}"`);
  });

  it('lets dashboard-focused emails use an explicit dashboard url without affecting action links', () => {
    const welcome = renderEmailTemplate({
      ...base,
      type: 'welcome',
      dashboardUrl: 'https://portal.example.com/app',
    });
    const reactivated = renderEmailTemplate({
      ...base,
      type: 'account_reactivated',
      dashboardUrl: 'https://portal.example.com/app',
    });

    expect(welcome.html).toContain('href="https://portal.example.com/app"');
    expect(reactivated.html).toContain('href="https://portal.example.com/app"');
  });

  it('renders a private report CTA in report-ready emails', () => {
    const reportReady = renderEmailTemplate({ ...base, type: 'report_ready' });

    expect(reportReady.html).toContain('View my report');
    expect(reportReady.html).toContain(`${appConfig.frontendUrl}/reports`);
  });
});
