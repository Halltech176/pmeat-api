import { emailConfig } from '../config';
import { EmailService } from './email.service';

describe('EmailService', () => {
  it('sends through the configured mock provider in tests', async () => {
    await expect(
      EmailService.send({
        type: 'welcome',
        to: 'user@test.com',
        firstName: 'Ada',
      }),
    ).resolves.toBeUndefined();
  });

  it('sends rendered templates and attachments through Resend', async () => {
    const originalConfig = {
      provider: emailConfig.provider,
      from: emailConfig.from,
      fromName: emailConfig.fromName,
      replyTo: emailConfig.replyTo,
      apiKey: emailConfig.resend.apiKey,
    };
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ id: 'email-id' }), { status: 200 }));

    emailConfig.provider = 'resend';
    emailConfig.from = 'onboarding@resend.dev';
    emailConfig.fromName = 'PMEAT';
    emailConfig.replyTo = 'support@pmeat.org';
    emailConfig.resend.apiKey = 'test-resend-key';

    try {
      await EmailService.send({
        type: 'welcome',
        to: 'delivered@resend.dev',
        firstName: 'Ada',
        attachments: [
          {
            filename: 'welcome.txt',
            contentType: 'text/plain',
            contentBase64: Buffer.from('Welcome').toString('base64'),
          },
        ],
      });

      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.resend.com/emails',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer test-resend-key',
          },
        }),
      );
      const request = fetchSpy.mock.calls[0]?.[1];
      const body = JSON.parse(String(request?.body));
      expect(body).toEqual(
        expect.objectContaining({
          from: 'PMEAT <onboarding@resend.dev>',
          reply_to: 'support@pmeat.org',
          to: ['delivered@resend.dev'],
          subject: expect.any(String),
          html: expect.any(String),
          text: expect.any(String),
          attachments: [
            {
              filename: 'welcome.txt',
              content: Buffer.from('Welcome').toString('base64'),
            },
          ],
        }),
      );
    } finally {
      emailConfig.provider = originalConfig.provider;
      emailConfig.from = originalConfig.from;
      emailConfig.fromName = originalConfig.fromName;
      emailConfig.replyTo = originalConfig.replyTo;
      emailConfig.resend.apiKey = originalConfig.apiKey;
      fetchSpy.mockRestore();
    }
  });
});
