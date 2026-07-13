import path from 'path';
import { z } from 'zod';
import { BadRequestError } from '../../common/errors/http.errors';

export const uploadCategoryValues = [
  'avatar',
  'image',
  'video',
  'audio',
  'document',
  'attachment',
] as const;
export type UploadCategory = (typeof uploadCategoryValues)[number];

export type UploadCategoryRule = {
  maxFileSizeBytes: number;
  maxFiles: number;
  allowedMimeTypes: string[];
  allowedExtensions: string[];
};

const MB = 1024 * 1024;

export const uploadCategoryRules: Record<UploadCategory, UploadCategoryRule> = {
  avatar: {
    maxFileSizeBytes: 5 * MB,
    maxFiles: 1,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
  },
  image: {
    maxFileSizeBytes: 10 * MB,
    maxFiles: 10,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
  },
  video: {
    maxFileSizeBytes: 100 * MB,
    maxFiles: 5,
    allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'],
    allowedExtensions: ['.mp4', '.webm', '.mov', '.m4v'],
  },
  audio: {
    maxFileSizeBytes: 30 * MB,
    maxFiles: 10,
    allowedMimeTypes: [
      'audio/mpeg',
      'audio/mp4',
      'audio/x-m4a',
      'audio/wav',
      'audio/x-wav',
      'audio/ogg',
    ],
    allowedExtensions: ['.mp3', '.m4a', '.wav', '.ogg'],
  },
  document: {
    maxFileSizeBytes: 20 * MB,
    maxFiles: 10,
    allowedMimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/json',
      'text/csv',
      'text/plain',
    ],
    allowedExtensions: ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.json', '.csv', '.txt'],
  },
  attachment: {
    maxFileSizeBytes: 20 * MB,
    maxFiles: 10,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/json',
      'text/csv',
      'text/plain',
    ],
    allowedExtensions: [
      '.jpg',
      '.jpeg',
      '.png',
      '.webp',
      '.gif',
      '.pdf',
      '.doc',
      '.docx',
      '.xls',
      '.xlsx',
      '.json',
      '.csv',
      '.txt',
    ],
  },
};

export const uploadRequestBodySchema = z.object({
  category: z.enum(uploadCategoryValues),
});

export type UploadRequestBodyDto = z.infer<typeof uploadRequestBodySchema>;

export function getUploadCategoryRule(category: UploadCategory): UploadCategoryRule {
  return uploadCategoryRules[category];
}

export function normalizeFileExtension(filename: string): string {
  return path.extname(filename).toLowerCase();
}

export function assertFilesPresent(files: Express.Multer.File[]): void {
  if (files.length === 0) {
    throw BadRequestError('At least one file is required');
  }
}
