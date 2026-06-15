import { OutboxEvent, Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';

const STALE_LOCK_MS = 10 * 60 * 1000;

export const OutboxRepository = {
  enqueue(data: {
    type: string;
    aggregateType: string;
    aggregateId?: string | null;
    payload: Prisma.InputJsonValue;
  }) {
    return prisma.outboxEvent.create({ data });
  },

  enqueueMany(
    events: Array<{
      type: string;
      aggregateType: string;
      aggregateId?: string | null;
      payload: Prisma.InputJsonValue;
    }>,
  ) {
    return prisma.outboxEvent.createMany({ data: events });
  },

  async claimBatch(limit = 10): Promise<OutboxEvent[]> {
    const now = new Date();
    await prisma.outboxEvent.updateMany({
      where: {
        status: 'PROCESSING',
        lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_MS) },
      },
      data: { status: 'PENDING', lockedAt: null, availableAt: now },
    });

    const candidates = await prisma.outboxEvent.findMany({
      where: { status: 'PENDING', availableAt: { lte: now } },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    const claimed: OutboxEvent[] = [];
    for (const candidate of candidates) {
      const updated = await prisma.outboxEvent.updateMany({
        where: { id: candidate.id, status: 'PENDING' },
        data: {
          status: 'PROCESSING',
          lockedAt: now,
          attempts: { increment: 1 },
        },
      });
      if (updated.count === 1) {
        const event = await prisma.outboxEvent.findUnique({ where: { id: candidate.id } });
        if (event) claimed.push(event);
      }
    }
    return claimed;
  },

  complete(id: string) {
    return prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        processedAt: new Date(),
        lockedAt: null,
        lastError: null,
      },
    });
  },

  retry(id: string, attempts: number, error: string, maxAttempts: number) {
    const failed = attempts >= maxAttempts;
    const delaySeconds = Math.min(60 * 60, 30 * 2 ** Math.max(0, attempts - 1));
    return prisma.outboxEvent.update({
      where: { id },
      data: {
        status: failed ? 'FAILED' : 'PENDING',
        lockedAt: null,
        lastError: error.slice(0, 2000),
        availableAt: failed ? new Date() : new Date(Date.now() + delaySeconds * 1000),
      },
    });
  },
};
