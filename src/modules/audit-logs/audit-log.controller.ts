import { Request, Response } from 'express';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ApiResponse } from '../../common/responses/api.response';
import { AuditLogService } from './audit-log.service';
export const AuditLogController = {
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AuditLogService.getAuditLogs(req.query);
    return ApiResponse.success(res, {
      message: 'Audit logs retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
};
