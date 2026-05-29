import { appConfig } from '../../config';
import { ConflictError, NotFoundError } from '../../common/errors/http.errors';
import { RegionRepository } from './region.repository';
import { RegionDto } from './region.dto';

async function ensureSingleDefault(
  regionId: string | undefined,
  isDefault?: boolean,
): Promise<void> {
  if (regionId && isDefault) await RegionRepository.unsetDefaultExcept(regionId);
}

export const RegionService = {
  getRegions() {
    return RegionRepository.findAll({ status: 'active' });
  },
  async getRegionById(id: string) {
    const region = await RegionRepository.findById(id);
    if (!region) throw NotFoundError('Region not found');
    return region;
  },
  async getRegionByCode(code: string) {
    const region = await RegionRepository.findByCode(code);
    if (!region) throw NotFoundError('Region not found');
    return region;
  },
  async getDefaultRegion() {
    const region = await RegionRepository.findDefault();
    return region ?? RegionRepository.findByCode(appConfig.defaultRegionCode);
  },
  async createRegion(dto: RegionDto) {
    const existing = await RegionRepository.findByCode(dto.code);
    if (existing) throw ConflictError('Region code already exists');
    await ensureSingleDefault(undefined, dto.isDefault);
    const region = await RegionRepository.create({ ...dto, code: dto.code.toUpperCase() });
    return region;
  },
  async updateRegion(id: string, dto: Partial<RegionDto>) {
    const update = dto.code ? { ...dto, code: dto.code.toUpperCase() } : dto;
    const region = await RegionRepository.update(id, update);
    if (!region) throw NotFoundError('Region not found');
    await ensureSingleDefault(region.id.toString(), dto.isDefault);
    return region;
  },
};
