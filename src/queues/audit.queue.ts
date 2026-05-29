import { Queue } from 'bullmq';
import { redisClient } from '../redis/client';
export const auditQueue = new Queue('audit', {
  connection: redisClient,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: 200,
    removeOnFail: 500,
  },
});
