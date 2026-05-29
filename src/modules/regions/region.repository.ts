import { prisma } from '../../database/prisma';
import { toPrismaWhere } from '../../common/repositories/base.repository';
import { IRegion, RegionDto } from './region.dto';

export const RegionRepository = {
  async findById(id: string): Promise<IRegion | null> {
    const region = await prisma.region.findUnique({ where: { id } });
    return region;
  },

  async findByCode(code: string): Promise<IRegion | null> {
    const region = await prisma.region.findUnique({ where: { code: code.toUpperCase() } });
    return region;
  },

  async findAll(filter: Record<string, unknown> = {}): Promise<IRegion[]> {
    const regions = await prisma.region.findMany({
      where: toPrismaWhere(filter, true),
      orderBy: { name: 'asc' },
    });
    return regions;
  },

  async create(dto: RegionDto): Promise<IRegion> {
    const region = await prisma.region.create({ data: { ...dto, code: dto.code.toUpperCase() } });
    return region;
  },

  async update(id: string, dto: Partial<RegionDto>): Promise<IRegion | null> {
    const region = await prisma.region.update({ where: { id }, data: dto });
    return region;
  },

  unsetDefaultExcept(id?: string) {
    return prisma.region.updateMany({
      where: id ? { id: { not: id }, isDefault: true } : { isDefault: true },
      data: { isDefault: false },
    });
  },

  async findDefault(): Promise<IRegion | null> {
    const region = await prisma.region.findFirst({ where: { isDefault: true, status: 'active' } });
    return region;
  },
};
