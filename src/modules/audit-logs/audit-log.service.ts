import { BackgroundJobService } from '../../jobs/background-job.service';
import { AuditJobData, JobEvents } from '../../jobs/job.types';
import { prisma } from '../../database/prisma';
import { AuditLogRepository } from './audit-log.repository';
import { AuditLogQuery } from './audit-log.dto';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const AuditLogService = {
  saveImmediate(data: AuditJobData) {
    return AuditLogRepository.create(data);
  },
  async saveAsync(data: AuditJobData): Promise<void> {
    await BackgroundJobService.dispatch(JobEvents.AUDIT_LOG, data);
  },
  async getAuditLogs(params: AuditLogQuery) {
    const result = await AuditLogRepository.findPaginated(params as Record<string, unknown>);
    const actorIds = [
      ...new Set(
        result.data
          .map((entry) => entry.actorId)
          .filter((actorId): actorId is string => Boolean(actorId && uuidPattern.test(actorId))),
      ),
    ];
    const actors = actorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : [];
    const actorsById = new Map(actors.map((actor) => [actor.id, actor]));

    return {
      ...result,
      data: result.data.map((entry) => ({
        ...entry,
        actor: entry.actorId ? (actorsById.get(entry.actorId) ?? null) : null,
      })),
    };
  },
};
