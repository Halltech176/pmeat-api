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

  complete(id: string, filename: string, contentType: string, fileData: Buffer) {
    return prisma.reportExport.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        filename,
        contentType,
        fileData: Uint8Array.from(fileData),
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
      include: { assessmentResult: { select: { pmId: true } } },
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
