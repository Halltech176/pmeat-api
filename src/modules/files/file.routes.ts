import multer from 'multer';
import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { validateRequest } from '../../common/middlewares/validate.middleware';
import { BadRequestError } from '../../common/errors/http.errors';
import { storageConfig } from '../../config';
import { FileController } from './file.controller';
import { uploadRequestBodySchema } from './file.dto';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: storageConfig.maxFileSizeBytes,
    files: storageConfig.maxFilesPerRequest,
  },
});

function handleMulterError(error: unknown) {
  if (!(error instanceof multer.MulterError)) {
    throw error;
  }

  if (error.code === 'LIMIT_FILE_SIZE') {
    throw BadRequestError('File exceeds the maximum request size limit', {
      maxFileSizeBytes: storageConfig.maxFileSizeBytes,
    });
  }

  if (error.code === 'LIMIT_FILE_COUNT') {
    throw BadRequestError('Too many files in a single request', {
      maxFiles: storageConfig.maxFilesPerRequest,
    });
  }

  throw BadRequestError(error.message);
}

function multipartArray(field: string, maxCount: number) {
  const middleware = upload.array(field, maxCount);
  return (
    req: Parameters<typeof middleware>[0],
    res: Parameters<typeof middleware>[1],
    next: Parameters<typeof middleware>[2],
  ) =>
    middleware(req, res, (error) => {
      try {
        if (error) handleMulterError(error);
        next();
      } catch (handledError) {
        next(handledError);
      }
    });
}

export const fileRoutes = Router();

fileRoutes.post(
  '/upload',
  authenticate,
  multipartArray('files', storageConfig.maxFilesPerRequest),
  validateRequest({ body: uploadRequestBodySchema }),
  FileController.upload,
);
