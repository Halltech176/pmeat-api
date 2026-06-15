import { OutboxEvent } from '@prisma/client';
import { logger } from '../../common/logging/logger';
import { OutboxRepository } from './outbox.repository';

const MAX_ATTEMPTS = 8;

type OutboxDelivery = (event: OutboxEvent) => Promise<void>;

export const OutboxService = {
  async processPending(deliver: OutboxDelivery, limit = 10) {
    const events = await OutboxRepository.claimBatch(limit);
    let completed = 0;
    let retried = 0;
    let failed = 0;

    for (const event of events) {
      try {
        await deliver(event);
        await OutboxRepository.complete(event.id);
        completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await OutboxRepository.retry(event.id, event.attempts, message, MAX_ATTEMPTS);
        if (event.attempts >= MAX_ATTEMPTS) failed += 1;
        else retried += 1;
        logger.error(
          { error, outboxEventId: event.id, type: event.type, attempts: event.attempts },
          'Outbox delivery failed',
        );
      }
    }

    return { claimed: events.length, completed, retried, failed };
  },
};
