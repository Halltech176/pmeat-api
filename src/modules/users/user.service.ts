import { RoleNames, UserStatus } from '../../common/constants/app.constants';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/http.errors';
import { DateUtil, TokenHashUtil } from '../../common/utils/app.utils';
import { jwtConfig } from '../../config';
import { RoleRepository } from '../roles/role.repository';
import { RegionService } from '../regions/region.service';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { UserRepository } from './user.repository';
import { CreateUserDto, OnboardUserDto, UpdateUserDto } from './user.dto';
import { serializeUser } from './user.serializer';

async function defaultRegionId(): Promise<string | undefined> {
  const region = await RegionService.getDefaultRegion();
  return region?.id;
}

export const UserService = {
  async createUser(dto: CreateUserDto, actorId?: string, actorRole?: string) {
    if (await UserRepository.findByEmail(dto.email))
      throw ConflictError('Email already registered');
    if (dto.roles?.length) {
      const existingRoles = await Promise.all(dto.roles.map((id) => RoleRepository.findById(id)));
      if (existingRoles.some((role) => !role))
        throw BadRequestError('One or more roles do not exist');
    }
    const user = await UserRepository.create({
      ...dto,
      status: dto.status ?? UserStatus.ACTIVE,
      regionId: await defaultRegionId(),
    });

    await BackgroundJobService.emit(JobEvents.USER_ONBOARDED, {
      actorId,
      actorRole,
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      newValue: { email: user.email },
    });

    const created = await UserRepository.findById(user.id);
    return serializeUser(created ?? user);
  },

  async onboardUser(dto: OnboardUserDto, onboardedById: string, onboardedByRole: string) {
    if (![RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM].includes(onboardedByRole as never))
      throw ForbiddenError('Onboarder role cannot onboard users');
    if (await UserRepository.findByEmail(dto.email))
      throw ConflictError('Email already registered');
    const existingRoles = await Promise.all(dto.roleIds.map((id) => RoleRepository.findById(id)));
    if (existingRoles.some((role) => !role))
      throw BadRequestError('One or more roles do not exist');

    const token = TokenHashUtil.generate();
    const user = await UserRepository.create({
      ...dto,
      roles: dto.roleIds,
      status: UserStatus.INVITED,
      regionId: await defaultRegionId(),
      onboardedBy: onboardedById,
      onboardedByRole,
    });
    await UserRepository.update(user.id, {
      inviteToken: token.hashed,
      inviteTokenExpiresAt: DateUtil.addDuration(jwtConfig.inviteExpiresIn),
    });

    await BackgroundJobService.emit(JobEvents.INVITE_SENT, {
      actorId: onboardedById,
      actorRole: onboardedByRole,
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      token: token.raw,
    });

    const onboarded = await UserRepository.findById(user.id);
    return serializeUser(onboarded ?? user);
  },

  async getUserById(id: string) {
    const user = await UserRepository.findById(id);
    if (!user) throw NotFoundError('User not found');

    return serializeUser(user);
  },

  async getUsers(params: Record<string, unknown>, actorRole?: string) {
    const result = await UserRepository.findAll(params, {
      includeOnboardedBy: actorRole === RoleNames.ADMIN,
    });
    return { ...result, data: result.data.map(serializeUser) };
  },

  async updateUser(id: string, dto: UpdateUserDto) {
    const user = await UserRepository.update(id, dto as never);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_UPDATED, {
      userId: id,
      newValue: dto,
    });

    return serializeUser(user);
  },

  async suspendUser(id: string, actorId?: string) {
    const user = await UserRepository.suspend(id);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_SUSPENDED, {
      actorId,
      userId: id,
      email: user.email,
      firstName: user.firstName,
    });

    return serializeUser(user);
  },

  async reactivateUser(id: string, actorId?: string) {
    const user = await UserRepository.reactivate(id);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_REACTIVATED, {
      actorId,
      userId: id,
      email: user.email,
      firstName: user.firstName,
    });

    return serializeUser(user);
  },

  async softDeleteUser(id: string, actorId?: string) {
    const user = await UserRepository.softDelete(id);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_DELETED, {
      actorId,
      userId: id,
    });

    return serializeUser(user);
  },

  async assignRolesToUser(userId: string, roleIds: string[], actorId?: string) {
    const existingRoles = await Promise.all(roleIds.map((id) => RoleRepository.findById(id)));
    if (existingRoles.some((role) => !role))
      throw BadRequestError('One or more roles do not exist');

    const user = await UserRepository.update(userId, {
      roles: roleIds,
    });
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.ROLE_ASSIGNED, {
      actorId,
      userId,
      newValue: { roleIds },
    });

    return serializeUser(user);
  },
};
