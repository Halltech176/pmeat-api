import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ExportService } from './export.service';

function scope(req: Request) {
  return { actorId: req.currentUser?.id ?? '', actorRoles: req.currentUserRoleNames };
}

function metadata(record: Record<string, unknown>) {
  const result = { ...record };
  delete result.fileData;
  delete result.assessmentResult;
  return result;
}

export const ExportController = {
  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Report export generated successfully.',
      data: await ExportService.create(req.body, scope(req)),
    }),
  ),

  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await ExportService.list(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Report exports retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),

  get: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Report export retrieved successfully.',
      data: metadata(await ExportService.get(req.params.id, scope(req))),
    }),
  ),

  download: asyncWrapper(async (req: Request, res: Response) => {
    const record = await ExportService.download(req.params.id, scope(req));
    res.setHeader('Content-Type', record.contentType!);
    res.setHeader('Content-Disposition', `attachment; filename="${record.filename}"`);
    return res.status(200).send(Buffer.from(record.fileData!));
  }),
};
