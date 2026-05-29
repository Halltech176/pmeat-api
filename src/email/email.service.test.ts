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
});
