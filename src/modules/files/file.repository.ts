import { prisma } from '../../database/prisma';

type CreateStoredFileInput = {
  category: string;
  provider: string;
  key: string;
  url: string;
  originalName: string;
  contentType: string;
  size: number;
  uploadedById?: string;
};

export const FileRepository = {
  async create(data: CreateStoredFileInput) {
    return prisma.storedFile.create({
      data: {
        category: data.category,
        provider: data.provider,
        key: data.key,
        url: data.url,
        originalName: data.originalName,
        contentType: data.contentType,
        size: data.size,
        uploadedBy: data.uploadedById ? { connect: { id: data.uploadedById } } : undefined,
      },
    });
  },

  async findById(id: string) {
    return prisma.storedFile.findUnique({
      where: { id },
    });
  },
};
