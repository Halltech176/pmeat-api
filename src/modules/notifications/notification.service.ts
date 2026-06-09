import { NotFoundError } from '../../common/errors/http.errors';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents, NotificationJobData } from '../../jobs/job.types';
import { NotificationQueryDto } from './notification.dto';
import {
  CreateNotificationData,
  NotificationRepository,
} from './notification.repository';

export const NotificationService = {
  saveImmediate(data: CreateNotificationData) {
    return NotificationRepository.create(data);
  },

  async saveAsync(data: NotificationJobData): Promise<void> {
    await BackgroundJobService.dispatch(JobEvents.SEND_NOTIFICATION, {
      metadata: data,
    });
  },

  getMine(userId: string, query: NotificationQueryDto) {
    return NotificationRepository.findForUser(userId, query);
  },

  async markRead(userId: string, ids: string[]) {
    const result = await NotificationRepository.markRead(userId, ids);
    return { updatedCount: result.count };
  },

  async markAllRead(userId: string) {
    const result = await NotificationRepository.markAllRead(userId);
    return { updatedCount: result.count };
  },

  async deleteMine(userId: string, id: string) {
    const result = await NotificationRepository.deleteForUser(userId, id);
    if (result.count === 0) throw NotFoundError('Notification not found');
    return { deleted: true };
  },
};
