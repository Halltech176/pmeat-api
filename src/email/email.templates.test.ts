import { renderEmailTemplate } from './email.templates';
import { EmailJobData } from '../jobs/job.types';
import { appConfig } from '../config';

describe('Email templates', () => {
  const base: Omit<EmailJobData, 'type'> = {
    to: 'user@test.com',
    firstName: 'Ada',
    token: 'raw-token',
  };

  it.each<EmailJobData['type']>([
    'welcome',
    'invite',
    'password_reset',
    'password_changed',
    'account_suspended',
    'account_reactivated',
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

    expect(invite.html).toContain(`${appConfig.frontendUrl}/accept-invite?token=raw-token`);
    expect(reset.html).toContain(`${appConfig.frontendUrl}/reset-password?token=raw-token`);
    expect(welcome.html).toContain(`href="${appConfig.frontendUrl}"`);
    expect(reactivated.html).toContain(`href="${appConfig.frontendUrl}"`);
  });
});
