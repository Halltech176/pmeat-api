import { Queue } from 'bullmq';
import { redisClient } from '../redis/client';
export const notificationQueue = new Queue('notification', {
  connection: redisClient,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});
