import { prisma } from '../../database/prisma';
import { EmailService } from '../../email/email.service';
import { dispatchOutboxEvent } from '../../jobs/outbox.dispatcher';
import { OutboxService } from './outbox.service';

describe('OutboxService', () => {
  it('delivers a generic email event and marks it completed', async () => {
    const event = await prisma.outboxEvent.create({
      data: {
        type: 'EMAIL_DELIVERY',
        aggregateType: 'TEST_EMAIL',
        payload: {
          type: 'welcome',
          to: 'recipient@example.com',
          firstName: 'Recipient',
        },
      },
    });
    const send = jest.spyOn(EmailService, 'send').mockResolvedValue();

    const result = await OutboxService.processPending(dispatchOutboxEvent);

    expect(result).toMatchObject({ claimed: 1, completed: 1, retried: 0, failed: 0 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'welcome', to: 'recipient@example.com' }),
    );
    await expect(prisma.outboxEvent.findUnique({ where: { id: event.id } })).resolves.toMatchObject(
      {
        status: 'COMPLETED',
        attempts: 1,
      },
    );
  });

  it('returns a failed delivery to pending with backoff', async () => {
    const event = await prisma.outboxEvent.create({
      data: {
        type: 'EMAIL_DELIVERY',
        aggregateType: 'TEST_EMAIL',
        payload: {
          type: 'welcome',
          to: 'recipient@example.com',
          firstName: 'Recipient',
        },
      },
    });

    const result = await OutboxService.processPending(async () => {
      throw new Error('Provider unavailable');
    });

    expect(result).toMatchObject({ claimed: 1, completed: 0, retried: 1, failed: 0 });
    const retried = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } });
    expect(retried).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      lastError: 'Provider unavailable',
    });
    expect(retried.availableAt.getTime()).toBeGreaterThan(Date.now());
  });
});
