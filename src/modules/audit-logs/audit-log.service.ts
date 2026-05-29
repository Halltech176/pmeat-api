import { BackgroundJobService } from '../../jobs/background-job.service';
import { AuditJobData, JobEvents } from '../../jobs/job.types';
import { AuditLogRepository } from './audit-log.repository';
import { AuditLogQuery } from './audit-log.dto';
export const AuditLogService = {
  saveImmediate(data: AuditJobData) {
    return AuditLogRepository.create(data);
  },
  async saveAsync(data: AuditJobData): Promise<void> {
    await BackgroundJobService.dispatch(JobEvents.AUDIT_LOG, data);
  },
  getAuditLogs(params: AuditLogQuery) {
    return AuditLogRepository.findPaginated(params as Record<string, unknown>);
  },
};
