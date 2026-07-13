import { renderEmailTemplate } from './email.templates';
import { EmailJobData } from '../jobs/job.types';
import { appConfig } from '../config';

describe('Email templates', () => {
  const expectedSubjects: Partial<Record<EmailJobData['type'], string>> = {
    welcome: 'Your PMEAT Account is Ready',
    invite: "You've Been Invited to PMEAT",
    password_reset: 'Reset Your PMEAT Password',
    password_changed: 'Your Password Has Been Changed',
    account_suspended: 'Your PMEAT Account Has Been Deactivated',
    account_reactivated: 'Your PMEAT Account Has Been Reactivated',
    assessment_assigned: 'Pat Manager needs your Feedback',
    assessment_reminder: 'Reminder: Feedback Request Pending',
    assessment_submitted: 'Assessment Submitted Successfully',
    assessment_closed: 'Feedback Window Closed',
    all_feedback_received: 'Assessment Ready for Your Review',
    supervisor_review_pending: 'Supervisor Review Pending',
    feedback_submitted: 'New Feedback Submitted',
    report_ready: 'Your Assessment Report is Ready',
  };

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

    if (expectedSubjects[type]) {
      expect(rendered.subject).toBe(expectedSubjects[type]);
    } else {
      expect(rendered.subject).toContain(appConfig.name);
    }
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
    const reminder = renderEmailTemplate({
      ...base,
      type: 'assessment_reminder',
      pmName: undefined,
      roleLabel: 'PM',
      daysRemaining: '7',
    });

    expect(assigned.html).toContain(base.assessmentUrl);
    expect(assigned.subject).toBe('Pat Manager needs your Feedback');
    expect(assigned.html).not.toContain('Feedback Request');
    expect(assigned.html).not.toContain('Action Needed');
    expect(assigned.html).toContain('Feedback opens');
    expect(assigned.html).toContain('Feedback closes');
    expect(assigned.html).not.toContain('2026-01-01 to 2026-01-31');
    expect(reminder.html).toContain(base.assessmentUrl);
    expect(reminder.subject).toBe('Assessment Window Closes in 7 Days');
  });

  it('uses invitation acceptance as the assessment action for pending users', () => {
    const inviteUrl = `${appConfig.frontendUrl}/accept-invite?token=pending-token`;
    const reminder = renderEmailTemplate({
      ...base,
      type: 'assessment_reminder',
      pmName: undefined,
      roleLabel: 'PM',
      daysRemaining: '3',
      inviteUrl,
    });

    expect(reminder.html).toContain(inviteUrl);
    expect(reminder.html).toContain('Accept Invitation');
    expect(reminder.html).not.toContain(`href="${base.assessmentUrl}"`);
  });

  it('renders aggregated stakeholder feedback content when multiple PMs are pending', () => {
    const assigned = renderEmailTemplate({
      ...base,
      type: 'assessment_assigned',
      pmName: undefined,
      pmNames: 'Pat Manager, Paul Manager',
      feedbackPmCount: '2',
    });
    const reminder = renderEmailTemplate({
      ...base,
      type: 'assessment_reminder',
      pmName: undefined,
      pmNames: 'Pat Manager, Paul Manager',
      feedbackPmCount: '2',
      daysRemaining: '3',
    });

    expect(assigned.subject).toBe('You have feedback requests for 2 PMs');
    expect(assigned.html).toContain('Pat Manager, Paul Manager');
    expect(reminder.subject).toBe('Reminder: 2 feedback windows closing soon');
    expect(reminder.html).toContain(
      'feedback requests are still pending for 2 Partnership Managers',
    );
    expect(reminder.html).not.toContain('{{#hasMultipleFeedbackPms}}');
    expect(reminder.html).not.toContain('{{#daysRemainingIs3}}');
  });

  it('renders consolidated overdue cycle reminders for admins', () => {
    const overdue = renderEmailTemplate({
      ...base,
      type: 'draft_cycle_overdue',
      overdueCycleCount: '3',
      overdueCycleNames: 'Cycle A (start date: 2026-01-01); Cycle B (start date: 2026-01-02)',
    });

    expect(overdue.subject).toBe(`${appConfig.name} 3 cycles awaiting publication`);
    expect(overdue.html).toContain('3 draft cycles');
    expect(overdue.html).toContain('Cycle A');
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

    expect(reportReady.html).toContain('View Report');
    expect(reportReady.html).toContain(`${appConfig.frontendUrl}/reports`);
  });
});
