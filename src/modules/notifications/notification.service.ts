import { ForbiddenError, NotFoundError } from '../../common/errors/http.errors';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents, NotificationJobData } from '../../jobs/job.types';
import { NotificationQueryDto } from './notification.dto';
import { CreateNotificationData, NotificationRepository } from './notification.repository';
import { UserPolicy } from '../users/user.policy';
import { UserRepository } from '../users/user.repository';

type NotificationScope = {
  actorId: string;
  actorRoles?: string[];
};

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

  async getSummary(userId: string | undefined, scope: NotificationScope) {
    const targetUserId = userId ?? scope.actorId;
    if (targetUserId === scope.actorId) {
      return NotificationRepository.summaryForUser(targetUserId);
    }
    if (!UserPolicy.isAdmin(scope)) {
      throw ForbiddenError('You are not allowed to access another user notification summary.');
    }
    const user = await UserRepository.findById(targetUserId);
    if (!user) throw NotFoundError('User not found');
    return NotificationRepository.summaryForUser(targetUserId);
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
