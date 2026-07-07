import { Request, Response } from 'express';
import { appConfig } from '../../config';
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

function exportRoute(id: string, params?: URLSearchParams): string {
  const base = `${appConfig.baseUrl.replace(/\/+$/, '')}${appConfig.apiPrefix}/report-exports/${id}/download`;
  return params?.size ? `${base}?${params.toString()}` : base;
}

function decorate(record: Record<string, unknown>) {
  const data = metadata(record);
  const id = typeof data.id === 'string' ? data.id : null;
  const storedFile = data.storedFile as Record<string, unknown> | undefined;
  if (!id) return data;
  return {
    ...data,
    storageUrl: typeof storedFile?.url === 'string' ? storedFile.url : null,
    previewUrl: exportRoute(id, new URLSearchParams({ disposition: 'inline' })),
    downloadUrl: exportRoute(id),
  };
}

export const ExportController = {
  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Report export generated successfully.',
      data: decorate(await ExportService.create(req.body, scope(req))),
    }),
  ),

  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await ExportService.list(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Report exports retrieved successfully.',
      data: result.data.map((record) => decorate(record as Record<string, unknown>)),
      meta: result.meta,
    });
  }),

  get: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Report export retrieved successfully.',
      data: decorate(await ExportService.get(req.params.id, scope(req))),
    }),
  ),

  download: asyncWrapper(async (req: Request, res: Response) => {
    const record = await ExportService.download(req.params.id, scope(req));
    if (record.kind === 'redirect') {
      return res.redirect(302, record.url);
    }
    res.setHeader('Content-Type', record.contentType);
    const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';
    res.setHeader('Content-Disposition', `${disposition}; filename="${record.filename}"`);
    return res.status(200).send(record.data);
  }),
};
