import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import { FileService } from './file.service';

function requestFiles(req: Request): Express.Multer.File[] {
  if (Array.isArray(req.files)) return req.files;
  return [];
}

export const FileController = {
  upload: asyncWrapper(async (req: Request, res: Response) => {
    const files = requestFiles(req);
    const uploaded = await FileService.uploadFiles(
      files,
      req.body.category,
      {
        folder: `uploads/${req.body.category}`,
        fileNamePrefix: req.body.category,
      },
      {
        uploadedById: req.currentUser?.id,
      },
    );

    return ApiResponse.created(res, {
      message: `${uploaded.length} file${uploaded.length === 1 ? '' : 's'} uploaded successfully.`,
      data: {
        category: req.body.category,
        files: uploaded,
      },
      meta: {
        total: uploaded.length,
      },
    });
  }),
};
