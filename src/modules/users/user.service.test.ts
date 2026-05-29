import { RoleNames } from '@/common/constants/app.constants';
import { BackgroundJobService } from '@/jobs/background-job.service';
import { JobEvents } from '@/jobs/job.types';
import { RoleRepository } from '@/modules/roles/role.repository';
import { UserRepository } from '@/modules/users/user.repository';
import { UserService } from '@/modules/users/user.service';
import { seedTestRegion } from '../../../tests/helpers/db.helper';

describe('UserService', () => {
  beforeEach(async () => {
    await seedTestRegion();
  });
  it('creates users', async () => {
    const user = await UserService.createUser({
      firstName: 'Test',
      lastName: 'User',
      email: 'test@test.com',
      password: 'Password1!',
    });

    expect(user.email).toBe('test@test.com');
    expect(user.regionId).toBeTruthy();
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.USER_ONBOARDED,
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({ type: 'welcome', to: 'test@test.com' }),
            audit: expect.objectContaining({ action: 'user.onboarded' }),
          }),
        }),
      ]),
    );
  });

  it('onboards valid roles and rejects invalid onboarder role', async () => {
    const role = await RoleRepository.create({ name: RoleNames.PARTNER, permissions: [] });
    const actor = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@test.com',
      password: 'Password1!',
      status: 'active',
    });

    await expect(
      UserService.onboardUser(
        { firstName: 'Ben', lastName: 'User', email: 'b@test.com', roleIds: [role.id.toString()] },
        actor.id.toString(),
        RoleNames.ADMIN,
      ),
    ).resolves.toHaveProperty('regionId');
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.INVITE_SENT,
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({ type: 'invite', to: 'b@test.com' }),
            audit: expect.objectContaining({ action: 'invite.sent' }),
          }),
        }),
      ]),
    );

    await expect(
      UserService.onboardUser(
        { firstName: 'Cal', lastName: 'User', email: 'c@test.com', roleIds: [role.id.toString()] },
        actor.id.toString(),
        RoleNames.PARTNER,
      ),
    ).rejects.toThrow('Onboarder role cannot onboard users');
  });

  it('updates users through a user-updated domain event', async () => {
    const user = await UserService.createUser({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
    });
    BackgroundJobService.clearRecordedEvents();

    await expect(
      UserService.updateUser(user.id.toString(), { firstName: 'Ada' }),
    ).resolves.toHaveProperty('firstName', 'Ada');
    expect(BackgroundJobService.recordedEvents()).toEqual([
      expect.objectContaining({
        event: JobEvents.USER_UPDATED,
        sideEffects: expect.objectContaining({
          audit: expect.objectContaining({
            action: 'user.updated',
            newValue: { firstName: 'Ada' },
          }),
        }),
      }),
    ]);
  });

  it('only includes onboardedBy when an admin lists users', async () => {
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@test.com',
      password: 'Password1!',
      status: 'active',
    });
    await UserRepository.create({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      status: 'active',
      onboardedBy: admin.id.toString(),
      onboardedByRole: RoleNames.ADMIN,
    });

    const regularList = await UserService.getUsers({});
    const adminList = await UserService.getUsers({}, RoleNames.ADMIN);
    const regularUser = regularList.data.find((user) => user.email === 'a@test.com');
    const adminUser = adminList.data.find((user) => user.email === 'a@test.com');

    expect(regularUser).not.toHaveProperty('onboardedBy');
    expect(adminUser).toHaveProperty('onboardedBy');
  });

  it('suspends reactivates and soft deletes', async () => {
    const user = await UserService.createUser({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
    });
    BackgroundJobService.clearRecordedEvents();

    await expect(UserService.suspendUser(user.id.toString())).resolves.toHaveProperty(
      'status',
      'suspended',
    );
    await expect(UserService.reactivateUser(user.id.toString())).resolves.toHaveProperty(
      'status',
      'active',
    );
    await expect(UserService.softDeleteUser(user.id.toString())).resolves.toHaveProperty(
      'status',
      'deleted',
    );
    expect(BackgroundJobService.recordedEvents().map((item) => item.event)).toEqual([
      JobEvents.USER_SUSPENDED,
      JobEvents.USER_REACTIVATED,
      JobEvents.USER_DELETED,
    ]);
    expect(BackgroundJobService.recordedEvents()[0]?.sideEffects.email).toEqual(
      expect.objectContaining({ type: 'account_suspended', to: 'a@test.com' }),
    );
    expect(BackgroundJobService.recordedEvents()[1]?.sideEffects.email).toEqual(
      expect.objectContaining({ type: 'account_reactivated', to: 'a@test.com' }),
    );
  });

  it('replaces user roles after validating all role ids', async () => {
    const role = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const user = await UserService.createUser({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
    });
    BackgroundJobService.clearRecordedEvents();

    const updated = await UserService.assignRolesToUser(user.id.toString(), [role.id.toString()]);

    expect(updated.roles).toEqual([RoleNames.PM]);
    expect(BackgroundJobService.recordedEvents()).toEqual([
      expect.objectContaining({
        event: JobEvents.ROLE_ASSIGNED,
        sideEffects: expect.objectContaining({
          audit: expect.objectContaining({ action: 'role.assigned' }),
        }),
      }),
    ]);
  });
});
