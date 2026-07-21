import { RoleNames } from '@/common/constants/app.constants';
import { BackgroundJobService } from '@/jobs/background-job.service';
import { JobEvents } from '@/jobs/job.types';
import { prisma } from '@/database/prisma';
import { RoleRepository } from '@/modules/roles/role.repository';
import { UserRepository } from '@/modules/users/user.repository';
import { UserService } from '@/modules/users/user.service';
import { onboardUserSchema } from '@/modules/users/user.dto';
import { seedTestRegion } from '../../../tests/helpers/db.helper';

describe('UserService', () => {
  let regionId: string;

  beforeEach(async () => {
    regionId = (await seedTestRegion()).id;
  });
  it('creates users', async () => {
    const user = await UserService.createUser({
      firstName: 'Test',
      lastName: 'User',
      email: 'test@test.com',
      password: 'Password1!',
      regionId,
    });

    expect(user.email).toBe('test@test.com');
    expect(user).toMatchObject({
      regionId,
      region: expect.objectContaining({ id: regionId, code: 'AFRICA' }),
    });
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
    const role = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const actor = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@test.com',
      password: 'Password1!',
      status: 'active',
    });
    const ba = await UserRepository.create({
      firstName: 'Bea',
      lastName: 'Associate',
      email: 'lci-ba@test.com',
      status: 'active',
      regionId,
      roles: [baRole.id],
    });

    await expect(
      UserService.onboardUser(
        {
          firstName: 'Ben',
          lastName: 'User',
          email: 'b@test.com',
          regionId,
          roleId: role.id.toString(),
          organizationName: 'Ben Community',
          baIds: [ba.id],
        },
        { actorId: actor.id.toString(), actorRole: RoleNames.ADMIN, actorRoles: [RoleNames.ADMIN] },
      ),
    ).resolves.toMatchObject({ regionId });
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

    BackgroundJobService.clearRecordedEvents();
    await UserService.onboardUser(
      {
        firstName: 'Dee',
        lastName: 'User',
        email: 'd@test.com',
        regionId,
        roleId: role.id.toString(),
        organizationName: 'Dee Community',
        baIds: [ba.id],
        frontendUrl: 'https://portal.example.com/app/accept-invite',
      },
      { actorId: actor.id.toString(), actorRole: RoleNames.ADMIN, actorRoles: [RoleNames.ADMIN] },
    );
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({
              inviteUrl: expect.stringMatching(
                /^https:\/\/portal\.example\.com\/app\/accept-invite\?token=.+&email=d%40test\.com$/,
              ),
            }),
          }),
        }),
      ]),
    );

    await expect(
      UserService.onboardUser(
        {
          firstName: 'Cal',
          lastName: 'User',
          email: 'c@test.com',
          regionId,
          roleId: role.id.toString(),
          organizationName: 'Cal Community',
        },
        { actorId: actor.id.toString(), actorRole: RoleNames.BA, actorRoles: [RoleNames.BA] },
      ),
    ).rejects.toThrow('Onboarder role cannot onboard users');
  });

  it('accepts legacy roleIds input when onboarding', async () => {
    const role = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const actor = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'legacy-admin@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [(await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] })).id],
    });
    const ba = await UserRepository.create({
      firstName: 'Legacy',
      lastName: 'BA',
      email: 'legacy-ba@test.com',
      status: 'active',
      regionId,
      roles: [baRole.id],
    });

    const input = {
      firstName: 'Legacy',
      lastName: 'User',
      email: 'legacy-roleids-service@test.com',
      regionId,
      organizationName: 'Legacy Community',
      roleIds: [role.id],
      baIds: [ba.id],
    };

    const parsed = await onboardUserSchema.parseAsync(input);
    const onboarded = await UserService.onboardUser(parsed, {
      actorId: actor.id,
      actorRole: RoleNames.ADMIN,
      actorRoles: [RoleNames.ADMIN],
    });

    expect(onboarded).toMatchObject({
      email: 'legacy-roleids-service@test.com',
      roles: [RoleNames.LCI],
    });
  });

  it('blocks onboarding additional admin users', async () => {
    const adminRole = await prisma.role.upsert({
      where: { name: RoleNames.ADMIN },
      update: {},
      create: { name: RoleNames.ADMIN },
    });
    const actor = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'seeded-admin@test.com',
      password: 'Password1!',
      status: 'active',
    });

    await expect(
      UserService.onboardUser(
        {
          firstName: 'Another',
          lastName: 'Admin',
          email: 'another-admin@test.com',
          regionId,
          roleId: adminRole.id,
        },
        { actorId: actor.id.toString(), actorRole: RoleNames.ADMIN, actorRoles: [RoleNames.ADMIN] },
      ),
    ).rejects.toThrow('You are not allowed to perform this action.');
  });

  it('lets PMs onboard BA and LCI stakeholders with optional organization details', async () => {
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const defaultRegion = await prisma.region.findFirstOrThrow({ where: { isDefault: true } });
    const pm = await UserRepository.create({
      firstName: 'Pam',
      lastName: 'Manager',
      email: 'pm-onboards-stakeholders@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
      regionId: defaultRegion.id,
    });
    const pmScope = {
      actorId: pm.id,
      actorRole: RoleNames.PM,
      actorRoles: [RoleNames.PM],
      actorRegionId: defaultRegion.id,
    };

    const ba = await UserService.onboardUser(
      {
        firstName: 'Bea',
        lastName: 'Associate',
        email: 'pm-onboarded-ba@test.com',
        roleId: baRole.id,
        organizationName: 'Qeola Partners',
        location: 'Lagos',
      },
      pmScope,
    );
    const lci = await UserService.onboardUser(
      {
        firstName: 'Lee',
        lastName: 'Institution',
        email: 'pm-onboarded-lci@test.com',
        regionId: defaultRegion.id,
        roleId: lciRole.id,
        organizationName: 'LCI Cooperative',
        location: 'Ibadan',
        baIds: [ba.id.toString()],
      },
      pmScope,
    );

    expect(ba).toMatchObject({
      email: 'pm-onboarded-ba@test.com',
      roles: [RoleNames.BA],
      regionId: defaultRegion.id,
      organizationName: 'Qeola Partners',
      location: 'Lagos',
    });
    expect(lci).toMatchObject({
      email: 'pm-onboarded-lci@test.com',
      roles: [RoleNames.LCI],
      organizationName: 'LCI Cooperative',
      location: 'Ibadan',
    });
    await expect(UserRepository.findPmAssignment(pm.id, ba.id.toString())).resolves.toMatchObject({
      pmId: pm.id,
      assigneeId: ba.id,
    });
    await expect(UserRepository.findPmAssignment(pm.id, lci.id.toString())).resolves.toMatchObject({
      pmId: pm.id,
      assigneeId: lci.id,
    });
    await expect(
      UserRepository.findLciBaAssignment(lci.id.toString(), ba.id.toString()),
    ).resolves.toMatchObject({
      lciId: lci.id,
      baId: ba.id,
    });
  });

  it('allows admins to onboard BA users without a region and assigns the supervisor region automatically', async () => {
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const defaultRegion = await prisma.region.findFirstOrThrow({ where: { isDefault: true } });
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin-ba-region@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
    });
    const supervisor = await UserRepository.create({
      firstName: 'Sara',
      lastName: 'Supervisor',
      email: 'supervisor-ba-region@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
      regionId: defaultRegion.id,
    });

    const adminOnboardedBa = await UserService.onboardUser(
      {
        firstName: 'No',
        lastName: 'Region',
        email: 'admin-no-region-ba@test.com',
        roleId: baRole.id,
      } as never,
      { actorId: admin.id, actorRole: RoleNames.ADMIN, actorRoles: [RoleNames.ADMIN] },
    );

    const supervisorOnboardedBa = await UserService.onboardUser(
      {
        firstName: 'Scoped',
        lastName: 'Region',
        email: 'supervisor-scoped-ba@test.com',
        roleId: baRole.id,
      } as never,
      {
        actorId: supervisor.id,
        actorRole: RoleNames.SUPERVISOR,
        actorRoles: [RoleNames.SUPERVISOR],
        actorRegionId: defaultRegion.id,
      },
    );

    expect(adminOnboardedBa).toMatchObject({
      email: 'admin-no-region-ba@test.com',
      regionId: null,
      roles: [RoleNames.BA],
    });
    expect(supervisorOnboardedBa).toMatchObject({
      email: 'supervisor-scoped-ba@test.com',
      regionId: defaultRegion.id,
      region: expect.objectContaining({ id: defaultRegion.id }),
      roles: [RoleNames.BA],
    });
  });

  it('requires organizationName for LCI onboarding but allows missing first and last names', async () => {
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const actor = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'lci-org-admin@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
    });
    const ba = await UserRepository.create({
      firstName: 'Org',
      lastName: 'BA',
      email: 'org-lci-ba@test.com',
      status: 'active',
      regionId,
      roles: [baRole.id],
    });

    await expect(
      UserService.onboardUser(
        {
          email: 'missing-lci-org@test.com',
          regionId,
          roleId: lciRole.id,
          baIds: [ba.id],
        } as never,
        { actorId: actor.id, actorRole: RoleNames.ADMIN, actorRoles: [RoleNames.ADMIN] },
      ),
    ).rejects.toThrow('organizationName is required when onboarding an LCI');

    const onboarded = await UserService.onboardUser(
      {
        email: 'org-only-lci@test.com',
        regionId,
        roleId: lciRole.id,
        organizationName: 'Org Only LCI',
        baIds: [ba.id],
      } as never,
      { actorId: actor.id, actorRole: RoleNames.ADMIN, actorRoles: [RoleNames.ADMIN] },
    );

    expect(onboarded).toMatchObject({
      email: 'org-only-lci@test.com',
      organizationName: 'Org Only LCI',
      firstName: 'Org Only LCI',
      lastName: 'LCI',
      roles: [RoleNames.LCI],
    });
  });

  it('validates onboarding regions and requires supervisors for admin-onboarded PMs', async () => {
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const defaultRegion = await prisma.region.findFirstOrThrow({ where: { isDefault: true } });
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'pm-admin@test.com',
      password: 'Password1!',
      status: 'active',
    });
    const supervisor = await UserRepository.create({
      firstName: 'Sue',
      lastName: 'Supervisor',
      email: 'pm-onboard-supervisor@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const lci = await UserRepository.create({
      firstName: 'Lee',
      lastName: 'Initiative',
      email: 'initial-lci@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [lciRole.id],
      regionId: defaultRegion.id,
    });
    const inactiveRegion = await prisma.region.create({
      data: { name: 'Inactive', code: 'INACTIVE', status: 'inactive' },
    });
    const adminScope = {
      actorId: admin.id.toString(),
      actorRole: RoleNames.ADMIN,
      actorRoles: [RoleNames.ADMIN],
    };

    await expect(
      UserService.onboardUser(
        {
          firstName: 'Pam',
          lastName: 'Manager',
          email: 'pm-no-supervisor@test.com',
          regionId: defaultRegion.id,
          roleId: pmRole.id.toString(),
        },
        adminScope,
      ),
    ).rejects.toThrow('supervisorId is required when onboarding a PM');

    await expect(
      UserService.onboardUser(
        {
          firstName: 'Pam',
          lastName: 'Manager',
          email: 'pm-no-lci@test.com',
          regionId: defaultRegion.id,
          roleId: pmRole.id.toString(),
          supervisorId: supervisor.id,
        },
        adminScope,
      ),
    ).rejects.toThrow('At least one LCI is required when onboarding a PM');

    await expect(
      UserService.onboardUser(
        {
          firstName: 'Pam',
          lastName: 'Manager',
          email: 'pm-inactive-region@test.com',
          roleId: pmRole.id.toString(),
          regionId: inactiveRegion.id,
          supervisorId: supervisor.id,
          lciIds: [lci.id],
        },
        adminScope,
      ),
    ).rejects.toThrow('Region not found');

    await UserService.onboardUser(
      {
        firstName: 'Pam',
        lastName: 'Manager',
        email: 'pm-with-supervisor@test.com',
        regionId: defaultRegion.id,
        roleId: pmRole.id.toString(),
        supervisorId: supervisor.id,
        lciIds: [lci.id],
      },
      adminScope,
    );

    const onboarded = await UserRepository.findByEmail('pm-with-supervisor@test.com');
    expect(onboarded?.supervisorId).toBe(supervisor.id);
    await expect(UserRepository.findPmAssignment(onboarded!.id, lci.id)).resolves.toMatchObject({
      pmId: onboarded!.id,
      assigneeId: lci.id,
    });
  });

  it('updates users through a user-updated domain event', async () => {
    const user = await UserService.createUser({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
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

  it('does not include onboardedBy in user list responses', async () => {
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
      regionId,
      status: 'active',
      onboardedBy: admin.id.toString(),
      onboardedByRole: RoleNames.ADMIN,
    });

    const regularList = await UserService.getUsers({});
    const adminList = await UserService.getUsers({}, { actorRoles: [RoleNames.ADMIN] });
    const regularUser = regularList.data.find((user) => user.email === 'a@test.com');
    const adminUser = adminList.data.find((user) => user.email === 'a@test.com');

    expect(regularUser).not.toHaveProperty('onboardedBy');
    expect(adminUser).not.toHaveProperty('onboardedBy');
    expect(adminUser).not.toHaveProperty('onboardedById');
    expect(adminUser).not.toHaveProperty('onboardedByRole');
  });

  it('searches, sorts, and groups users by region', async () => {
    const africa = await prisma.region.findFirstOrThrow({ where: { isDefault: true } });
    const europe = await prisma.region.create({
      data: { name: 'Europe', code: 'EUROPE', status: 'active' },
    });
    await UserRepository.create({
      firstName: 'Lagos',
      lastName: 'User',
      email: 'lagos-region@test.com',
      password: 'Password1!',
      status: 'active',
      regionId: africa.id,
    });
    await UserRepository.create({
      firstName: 'Paris',
      lastName: 'User',
      email: 'paris-region@test.com',
      password: 'Password1!',
      status: 'active',
      regionId: europe.id,
    });
    await UserRepository.create({
      firstName: 'Berlin',
      lastName: 'User',
      email: 'berlin-region@test.com',
      password: 'Password1!',
      status: 'active',
      regionId: europe.id,
    });

    const searched = await UserService.getUsers(
      { q: 'Europe', sortBy: 'regionName', sortOrder: 'asc' },
      { actorRoles: [RoleNames.ADMIN] },
    );
    expect(searched.data.map((user) => user.email).sort()).toEqual([
      'berlin-region@test.com',
      'paris-region@test.com',
    ]);

    const grouped = await UserService.getUsers(
      { groupBy: 'region', sortBy: 'count', sortOrder: 'desc' },
      { actorRoles: [RoleNames.ADMIN] },
    );
    expect(grouped.data).toEqual([
      expect.objectContaining({
        region: expect.objectContaining({ name: 'Europe', code: 'EUROPE' }),
        count: 2,
      }),
      expect.objectContaining({
        region: expect.objectContaining({ name: 'Africa', code: 'AFRICA' }),
        count: 1,
      }),
    ]);
    expect(grouped.meta).toEqual(
      expect.objectContaining({ groupBy: 'region', total: 2, totalUsers: 3 }),
    );
  });

  it('suspends reactivates and soft deletes', async () => {
    const user = await UserService.createUser({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
    });
    BackgroundJobService.clearRecordedEvents();

    await expect(UserService.suspendUser(user.id.toString())).resolves.toHaveProperty(
      'status',
      'inactive',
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
      regionId,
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

  it('blocks admins from mutating their own account through management actions', async () => {
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'self-protected-admin@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
      regionId,
    });
    const scope = {
      actorId: admin.id,
      actorRole: RoleNames.ADMIN,
      actorRoles: [RoleNames.ADMIN],
    };

    await expect(UserService.updateUser(admin.id, { firstName: 'Changed' }, scope)).rejects.toThrow(
      'Admin users cannot update themselves.',
    );
    await expect(UserService.suspendUser(admin.id, scope)).rejects.toThrow(
      'Admin users cannot deactivate themselves.',
    );
    await expect(UserService.softDeleteUser(admin.id, scope)).rejects.toThrow(
      'Admin users cannot delete themselves.',
    );
    await expect(UserService.assignRolesToUser(admin.id, [pmRole.id], scope)).rejects.toThrow(
      'Admin users cannot change roles for themselves.',
    );
  });

  it('assigns supervisors only to PM users and scopes supervisor lists', async () => {
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const supervisor = await UserRepository.create({
      firstName: 'Sue',
      lastName: 'Supervisor',
      email: 'supervisor@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const pm = await UserRepository.create({
      firstName: 'Pat',
      lastName: 'Pm',
      email: 'pm@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
    });
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'second-admin@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
    });
    const lci = await UserRepository.create({
      firstName: 'Lee',
      lastName: 'Lci',
      email: 'lci@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [lciRole.id],
    });

    const assigned = await UserService.assignSupervisorToUser(pm.id, supervisor.id);
    expect(assigned).toMatchObject({
      supervisorId: supervisor.id,
      supervisor: expect.objectContaining({
        id: supervisor.id,
        email: 'supervisor@test.com',
        roles: [RoleNames.SUPERVISOR],
      }),
    });
    await expect(UserService.unassignSupervisorFromUser(pm.id)).rejects.toThrow(
      'A PM must always have a supervisor',
    );

    await expect(UserService.assignSupervisorToUser(admin.id, supervisor.id)).rejects.toThrow(
      'Only PM users can be assigned to a supervisor',
    );
    await expect(UserService.assignSupervisorToUser(lci.id, supervisor.id)).rejects.toThrow(
      'Only PM users can be assigned to a supervisor',
    );

    const scopedList = await UserService.getUsers(
      {},
      { actorId: supervisor.id, actorRoles: [RoleNames.SUPERVISOR] },
    );
    expect(scopedList.data.map((user) => user.email)).toEqual(['pm@test.com']);

    await expect(
      UserService.getUserById(admin.id, {
        actorId: supervisor.id,
        actorRoles: [RoleNames.SUPERVISOR],
      }),
    ).rejects.toThrow('User not found');
  });

  it('includes rolled up PM, BA, and LCI totals for supervisors in the user list', async () => {
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });

    const supervisor = await UserRepository.create({
      firstName: 'Sue',
      lastName: 'Supervisor',
      email: 'rollup-supervisor@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const pmOne = await UserRepository.create({
      firstName: 'Pam',
      lastName: 'One',
      email: 'rollup-pm-one@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const pmTwo = await UserRepository.create({
      firstName: 'Pam',
      lastName: 'Two',
      email: 'rollup-pm-two@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const ba = await UserRepository.create({
      firstName: 'Bea',
      lastName: 'Associate',
      email: 'rollup-ba@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [baRole.id],
    });
    const lci = await UserRepository.create({
      firstName: 'Lee',
      lastName: 'Initiative',
      email: 'rollup-lci@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [lciRole.id],
    });

    await UserRepository.createPmAssignment(pmOne.id, ba.id, supervisor.id);
    await UserRepository.createPmAssignment(pmOne.id, lci.id, supervisor.id);
    await UserRepository.createPmAssignment(pmTwo.id, ba.id, supervisor.id);

    const users = await UserService.getUsers({}, { actorRoles: [RoleNames.ADMIN] });
    const supervisorRow = users.data.find((user) => user.email === 'rollup-supervisor@test.com');

    expect(supervisorRow).toMatchObject({
      affiliationCounts: {
        total: 4,
        pms: 2,
        bas: 1,
        lcis: 1,
      },
      affiliations: {
        assignedUsers: [],
        assignedPms: [],
        supervisedPms: expect.arrayContaining([
          expect.objectContaining({
            id: pmOne.id,
            email: 'rollup-pm-one@test.com',
            roles: [RoleNames.PM],
            assignedUsers: expect.arrayContaining([
              expect.objectContaining({ id: ba.id, roles: [RoleNames.BA] }),
              expect.objectContaining({ id: lci.id, roles: [RoleNames.LCI] }),
            ]),
          }),
          expect.objectContaining({
            id: pmTwo.id,
            email: 'rollup-pm-two@test.com',
            roles: [RoleNames.PM],
            assignedUsers: [expect.objectContaining({ id: ba.id, roles: [RoleNames.BA] })],
          }),
        ]),
      },
    });
  });

  it('lists supervisor stakeholders with scoped assignment filters and hides unrelated PM links', async () => {
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const supervisor = await UserRepository.create({
      firstName: 'Stake',
      lastName: 'Supervisor',
      email: 'stakeholder-supervisor@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const otherSupervisor = await UserRepository.create({
      firstName: 'Else',
      lastName: 'Supervisor',
      email: 'stakeholder-other-supervisor@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const pm = await UserRepository.create({
      firstName: 'Primary',
      lastName: 'Pm',
      email: 'stakeholder-primary-pm@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const otherPm = await UserRepository.create({
      firstName: 'Secondary',
      lastName: 'Pm',
      email: 'stakeholder-secondary-pm@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: otherSupervisor.id,
    });
    await UserRepository.create({
      firstName: 'Onboarded',
      lastName: 'Only',
      email: 'stakeholder-onboarded-only@test.com',
      password: 'Password1!',
      status: 'pending',
      roles: [baRole.id],
      onboardedBy: supervisor.id,
      onboardedByRole: RoleNames.SUPERVISOR,
    });
    const sharedBa = await UserRepository.create({
      firstName: 'Shared',
      lastName: 'Stakeholder',
      email: 'stakeholder-shared@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [baRole.id],
      onboardedBy: supervisor.id,
      onboardedByRole: RoleNames.SUPERVISOR,
    });

    await UserRepository.createPmAssignment(pm.id, sharedBa.id, supervisor.id);
    await UserRepository.createPmAssignment(otherPm.id, sharedBa.id, otherSupervisor.id);

    const scoped = await UserService.getStakeholders(
      {},
      { actorId: supervisor.id, actorRoles: [RoleNames.SUPERVISOR] },
    );

    expect(scoped.data.map((user) => user.email)).toEqual([
      'stakeholder-shared@test.com',
      'stakeholder-onboarded-only@test.com',
    ]);
    expect(scoped.data.find((user) => user.email === 'stakeholder-shared@test.com')).toMatchObject({
      affiliationCounts: { total: 1, pms: 1 },
    });
    expect(
      scoped.data.find((user) => user.email === 'stakeholder-onboarded-only@test.com'),
    ).toMatchObject({
      affiliationCounts: { total: 0, pms: 0 },
    });

    const unassignedOnly = await UserService.getStakeholders(
      { assigned: false },
      { actorId: supervisor.id, actorRoles: [RoleNames.SUPERVISOR] },
    );
    expect(unassignedOnly.data.map((user) => user.email)).toEqual([
      'stakeholder-onboarded-only@test.com',
    ]);

    await expect(
      UserService.getStakeholders({}, { actorId: pm.id, actorRoles: [RoleNames.PM] }),
    ).rejects.toThrow('Cannot access stakeholder users');
  });

  it('assigns BA and LCI users to PMs with supervisor scoping', async () => {
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const supervisor = await UserRepository.create({
      firstName: 'Sue',
      lastName: 'Supervisor',
      email: 'pm-supervisor@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const otherSupervisor = await UserRepository.create({
      firstName: 'Other',
      lastName: 'Supervisor',
      email: 'other-supervisor@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const pm = await UserRepository.create({
      firstName: 'Pam',
      lastName: 'Manager',
      email: 'assignment-pm@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const otherPm = await UserRepository.create({
      firstName: 'Other',
      lastName: 'Manager',
      email: 'other-pm@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: otherSupervisor.id,
    });
    const ba = await UserRepository.create({
      firstName: 'Bea',
      lastName: 'Associate',
      email: 'assignment-ba@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [baRole.id],
    });
    const lci = await UserRepository.create({
      firstName: 'Lee',
      lastName: 'Initiative',
      email: 'assignment-lci@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [lciRole.id],
    });
    const admin = await UserRepository.create({
      firstName: 'Ada',
      lastName: 'Admin',
      email: 'assignment-admin@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
    });

    const scope = { actorId: supervisor.id, actorRoles: [RoleNames.SUPERVISOR] };
    const baAssignment = await UserService.assignUserToPm(
      { pmId: pm.id, assigneeId: ba.id },
      scope,
    );
    expect(baAssignment.pm).toMatchObject({ id: pm.id, roles: [RoleNames.PM] });
    expect(baAssignment.assignee).toMatchObject({ id: ba.id, roles: [RoleNames.BA] });

    await UserService.assignUserToPm({ pmId: pm.id, assigneeId: lci.id }, scope);

    await expect(
      UserService.assignUserToPm({ pmId: pm.id, assigneeId: ba.id }, scope),
    ).rejects.toThrow('User is already assigned to this PM');
    await expect(
      UserService.assignUserToPm({ pmId: otherPm.id, assigneeId: ba.id }, scope),
    ).rejects.toThrow('Supervisors can only assign users to PMs they supervise');
    await expect(
      UserService.assignUserToPm({ pmId: pm.id, assigneeId: admin.id }, scope),
    ).rejects.toThrow('assigneeId must belong to a BA or LCI user');
    await expect(
      UserService.assignUserToPm({ pmId: ba.id, assigneeId: lci.id }, scope),
    ).rejects.toThrow('pmId must belong to a PM user');
    await expect(
      UserService.assignUserToPm({ pmId: pm.id, assigneeId: pm.id }, scope),
    ).rejects.toThrow('A PM cannot be assigned to themselves');

    const assignedUsers = await UserService.getAssignedUsersForPm(pm.id, {
      actorId: pm.id,
      actorRoles: [RoleNames.PM],
    });
    expect(assignedUsers.map((user) => user.email).sort()).toEqual([
      'assignment-ba@test.com',
      'assignment-lci@test.com',
    ]);

    const baPmsForSupervisor = await UserService.getPmsForAssignedUser(ba.id, scope);
    expect(baPmsForSupervisor.map((user) => user.email)).toEqual(['assignment-pm@test.com']);

    await UserService.assignUserToPm(
      { pmId: otherPm.id, assigneeId: ba.id },
      { actorId: admin.id, actorRoles: [RoleNames.ADMIN] },
    );
    const baPmsForAdmin = await UserService.getPmsForAssignedUser(ba.id, {
      actorId: admin.id,
      actorRoles: [RoleNames.ADMIN],
    });
    expect(baPmsForAdmin.map((user) => user.email).sort()).toEqual([
      'assignment-pm@test.com',
      'other-pm@test.com',
    ]);

    await expect(
      UserService.unassignUserFromPm({ pmId: pm.id, assigneeId: ba.id }, scope),
    ).resolves.toHaveProperty('assignee.email', 'assignment-ba@test.com');
    await expect(
      UserService.unassignUserFromPm({ pmId: pm.id, assigneeId: ba.id }, scope),
    ).rejects.toThrow('PM assignment not found');
  });
});
