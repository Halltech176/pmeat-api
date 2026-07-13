import { randomUUID } from 'crypto';
import path from 'path';
import { Readable } from 'stream';
import { Upload } from '@aws-sdk/lib-storage';
import { S3Client } from '@aws-sdk/client-s3';
import { v2 as cloudinary } from 'cloudinary';
import { appConfig, storageConfig } from '../../config';
import {
  BadRequestError,
  ExternalServiceError,
  NotFoundError,
} from '../../common/errors/http.errors';
import { logger } from '../../common/logging/logger';
import { FileRepository } from './file.repository';
import {
  assertFilesPresent,
  getUploadCategoryRule,
  normalizeFileExtension,
  UploadCategory,
} from './file.dto';

type UploadTarget = {
  folder: string;
  fileNamePrefix?: string;
};

export type UploadedFileResult = {
  id: string;
  url: string;
  key: string;
  originalName: string;
  contentType: string;
  size: number;
  provider: 'cloudinary' | 's3' | 'r2' | 'mock';
  category: UploadCategory;
};

type StorageUploadInput = {
  file: Express.Multer.File;
  category: UploadCategory;
  key: string;
};

type StorageProvider = {
  upload(
    input: StorageUploadInput,
  ): Promise<{ url: string; key: string; provider: UploadedFileResult['provider'] }>;
};

const mockStorage = new Map<string, { buffer: Buffer; contentType: string }>();

function sanitizePathSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

function sanitizeBaseName(filename: string): string {
  const baseName = path.basename(filename, path.extname(filename));
  return (
    baseName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '') || 'file'
  );
}

function buildStorageKey(file: Express.Multer.File, target: UploadTarget): string {
  const extension = normalizeFileExtension(file.originalname);
  const safeFolder = sanitizePathSegment(target.folder);
  const prefix = sanitizeBaseName(target.fileNamePrefix ?? file.originalname);
  return `${safeFolder}/${prefix}-${randomUUID()}${extension}`;
}

function assertFileMatchesCategory(file: Express.Multer.File, category: UploadCategory): void {
  const rule = getUploadCategoryRule(category);
  const extension = normalizeFileExtension(file.originalname);

  if (!rule.allowedMimeTypes.includes(file.mimetype)) {
    throw BadRequestError(`Unsupported file type for ${category}`, {
      file: file.originalname,
      allowedMimeTypes: rule.allowedMimeTypes,
    });
  }

  if (!rule.allowedExtensions.includes(extension)) {
    throw BadRequestError(`Unsupported file extension for ${category}`, {
      file: file.originalname,
      allowedExtensions: rule.allowedExtensions,
    });
  }

  if (file.size > rule.maxFileSizeBytes) {
    throw BadRequestError(`File exceeds size limit for ${category}`, {
      file: file.originalname,
      maxFileSizeBytes: rule.maxFileSizeBytes,
    });
  }
}

function assertFileBatchValid(files: Express.Multer.File[], category: UploadCategory): void {
  assertFilesPresent(files);
  const rule = getUploadCategoryRule(category);

  if (files.length > rule.maxFiles) {
    throw BadRequestError(`Too many files for ${category}`, {
      maxFiles: rule.maxFiles,
      received: files.length,
    });
  }

  for (const file of files) {
    assertFileMatchesCategory(file, category);
  }
}

function createS3Client(options: {
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}) {
  return new S3Client({
    region: options.region,
    endpoint: options.endpoint,
    forcePathStyle: options.forcePathStyle,
    credentials: {
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
    },
  });
}

function ensureStorageUrl(baseUrl: string | undefined, key: string): string {
  if (!baseUrl) {
    throw ExternalServiceError('storage', {
      message:
        'Uploaded successfully, but no public base URL is configured. Set a provider public URL.',
      key,
    });
  }
  return `${baseUrl.replace(/\/+$/g, '')}/${key}`;
}

const mockProvider: StorageProvider = {
  async upload({ file, key }) {
    mockStorage.set(key, { buffer: Buffer.from(file.buffer), contentType: file.mimetype });
    return {
      url: `https://mock-storage.local/${key}`,
      key,
      provider: 'mock',
    };
  },
};

const cloudinaryProvider: StorageProvider = {
  async upload({ file, key, category }) {
    try {
      const result = await new Promise<{ secure_url: string; public_id: string }>(
        (resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              public_id: key.replace(/\.[^.]+$/, ''),
              folder: undefined,
              resource_type:
                category === 'video' || category === 'audio'
                  ? 'video'
                  : category === 'document' || category === 'attachment'
                    ? 'auto'
                    : 'image',
              overwrite: false,
              use_filename: false,
              unique_filename: false,
            },
            (error, response) => {
              if (error || !response) {
                reject(error ?? new Error('Cloudinary upload failed'));
                return;
              }
              resolve(response as { secure_url: string; public_id: string });
            },
          );
          uploadStream.end(file.buffer);
        },
      );

      return {
        url: result.secure_url,
        key: result.public_id,
        provider: 'cloudinary',
      };
    } catch (error) {
      logger.error({ err: error, key }, 'Cloudinary upload failed');
      throw ExternalServiceError('cloudinary');
    }
  },
};

function createS3LikeProvider(options: {
  provider: 's3' | 'r2';
  bucket: string;
  client: S3Client;
  publicBaseUrl?: string;
}) {
  const provider: StorageProvider = {
    async upload({ file, key }) {
      try {
        const upload = new Upload({
          client: options.client,
          params: {
            Bucket: options.bucket,
            Key: key,
            Body: file.buffer,
            ContentType: file.mimetype,
          },
        });
        await upload.done();

        return {
          url: ensureStorageUrl(options.publicBaseUrl, key),
          key,
          provider: options.provider,
        };
      } catch (error) {
        logger.error({ err: error, key, bucket: options.bucket }, 'Object storage upload failed');
        throw ExternalServiceError(options.provider);
      }
    },
  };

  return provider;
}

function resolveStorageProvider(): StorageProvider {
  if (appConfig.isTest) return mockProvider;

  if (storageConfig.provider === 'cloudinary') {
    cloudinary.config({
      cloud_name: storageConfig.cloudinary.cloudName,
      api_key: storageConfig.cloudinary.apiKey,
      api_secret: storageConfig.cloudinary.apiSecret,
      secure: true,
    });
    return cloudinaryProvider;
  }

  if (storageConfig.provider === 's3') {
    return createS3LikeProvider({
      provider: 's3',
      bucket: storageConfig.s3.bucket,
      publicBaseUrl: storageConfig.s3.publicBaseUrl,
      client: createS3Client({
        region: storageConfig.s3.region,
        endpoint: storageConfig.s3.endpoint,
        accessKeyId: storageConfig.s3.accessKeyId,
        secretAccessKey: storageConfig.s3.secretAccessKey,
        forcePathStyle: storageConfig.s3.forcePathStyle,
      }),
    });
  }

  return createS3LikeProvider({
    provider: 'r2',
    bucket: storageConfig.r2.bucket,
    publicBaseUrl: storageConfig.r2.publicBaseUrl,
    client: createS3Client({
      region: storageConfig.r2.region,
      endpoint: storageConfig.r2.endpoint,
      accessKeyId: storageConfig.r2.accessKeyId,
      secretAccessKey: storageConfig.r2.secretAccessKey,
      forcePathStyle: storageConfig.r2.forcePathStyle,
    }),
  });
}

const storageProvider = resolveStorageProvider();

export const FileService = {
  async uploadBuffer(
    input: {
      buffer: Buffer;
      originalName: string;
      contentType: string;
      category: UploadCategory;
      target: UploadTarget;
    },
    options?: { uploadedById?: string },
  ): Promise<UploadedFileResult> {
    const file = {
      fieldname: 'file',
      originalname: input.originalName,
      encoding: '7bit',
      mimetype: input.contentType,
      size: input.buffer.length,
      buffer: input.buffer,
      stream: Readable.from(input.buffer),
      destination: '',
      filename: input.originalName,
      path: '',
    } as unknown as Express.Multer.File;
    const [uploaded] = await this.uploadFiles([file], input.category, input.target, options);
    return uploaded;
  },

  async uploadFiles(
    files: Express.Multer.File[],
    category: UploadCategory,
    target: UploadTarget,
    options?: { uploadedById?: string },
  ): Promise<UploadedFileResult[]> {
    assertFileBatchValid(files, category);

    const uploads = await Promise.all(
      files.map(async (file) => {
        const key = buildStorageKey(file, target);
        const uploaded = await storageProvider.upload({ file, category, key });
        const storedFile = await FileRepository.create({
          category,
          provider: uploaded.provider,
          key: uploaded.key,
          url: uploaded.url,
          originalName: file.originalname,
          contentType: file.mimetype,
          size: file.size,
          uploadedById: options?.uploadedById,
        });
        return {
          id: storedFile.id,
          url: uploaded.url,
          key: uploaded.key,
          originalName: file.originalname,
          contentType: file.mimetype,
          size: file.size,
          provider: uploaded.provider,
          category,
        } satisfies UploadedFileResult;
      }),
    );

    return uploads;
  },

  async getFileById(id: string) {
    const file = await FileRepository.findById(id);
    if (!file) throw NotFoundError('File not found');
    return file;
  },

  getMockFileBuffer(key: string): Buffer | null {
    return mockStorage.get(key)?.buffer ?? null;
  },
};
