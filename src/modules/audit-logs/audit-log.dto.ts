import { AuditJobData } from '../../jobs/job.types';

export interface IAuditLog extends AuditJobData {
  id: string;
  createdAt: Date;
}

export interface AuditLogQuery {
  page?: string | number;
  limit?: string | number;
  actorId?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
}

export const AuditLogAllowedFilters = [
  'actorId',
  'actorRole',
  'action',
  'entityType',
  'entityId',
  'requestId',
  'ipAddress',
  'metadata.requestId',
  'metadata.module',
  'metadata.source',
  'createdAt',
] as const;

export const AuditLogAllowedSortFields = [
  'createdAt',
  'action',
  'entityType',
  'actorRole',
] as const;

export const AuditLogSearchableFields = [
  'action',
  'entityType',
  'entityId',
  'actorId',
  'actorRole',
  'requestId',
  'ipAddress',
  'metadata.requestId',
  'metadata.module',
  'metadata.source',
] as const;

export const AuditLogRetention = {
  TWO_YEARS_SECONDS: 60 * 60 * 24 * 365 * 2,
} as const;
