import { ExportFormat, Prisma } from '@prisma/client';
import { PaginationUtil } from '../../common/query/query.builder';
import { prisma } from '../../database/prisma';

export const ExportRepository = {
  create(assessmentResultId: string, requestedById: string, format: ExportFormat) {
    return prisma.reportExport.create({
      data: {
        assessmentResultId,
        requestedById,
        format,
        status: 'PROCESSING',
      },
    });
  },

  complete(
    id: string,
    input: { filename: string; contentType: string; storedFileId?: string | null },
  ) {
    return prisma.reportExport.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        filename: input.filename,
        contentType: input.contentType,
        fileData: null,
        storedFile: input.storedFileId ? { connect: { id: input.storedFileId } } : undefined,
        completedAt: new Date(),
        failureReason: null,
      },
      select: {
        id: true,
        assessmentResultId: true,
        requestedById: true,
        format: true,
        status: true,
        filename: true,
        contentType: true,
        storedFileId: true,
        storedFile: {
          select: {
            id: true,
            provider: true,
            key: true,
            url: true,
            size: true,
          },
        },
        completedAt: true,
        createdAt: true,
      },
    });
  },

  fail(id: string, reason: string) {
    return prisma.reportExport.update({
      where: { id },
      data: { status: 'FAILED', failureReason: reason.slice(0, 2000) },
    });
  },

  findById(id: string) {
    return prisma.reportExport.findUnique({
      where: { id },
      include: {
        assessmentResult: { select: { pmId: true } },
        storedFile: {
          select: {
            id: true,
            provider: true,
            key: true,
            url: true,
            size: true,
          },
        },
      },
    });
  },

  async list(query: Record<string, unknown>, requestedById?: string) {
    const { skip, limit, page } = PaginationUtil.compute(
      query.page as string | undefined,
      query.limit as string | undefined,
    );
    const where: Prisma.ReportExportWhereInput = {
      ...(requestedById ? { requestedById } : {}),
      ...(typeof query.status === 'string' ? { status: query.status as never } : {}),
      ...(typeof query.format === 'string' ? { format: query.format as never } : {}),
    };
    const select = {
      id: true,
      assessmentResultId: true,
      requestedById: true,
      format: true,
      status: true,
      filename: true,
      contentType: true,
      storedFileId: true,
      storedFile: {
        select: {
          id: true,
          provider: true,
          key: true,
          url: true,
          size: true,
        },
      },
      failureReason: true,
      completedAt: true,
      createdAt: true,
    } satisfies Prisma.ReportExportSelect;
    const [data, total] = await Promise.all([
      prisma.reportExport.findMany({
        where,
        select,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.reportExport.count({ where }),
    ]);
    return { data, meta: PaginationUtil.buildMeta(total, page, limit) };
  },
};
