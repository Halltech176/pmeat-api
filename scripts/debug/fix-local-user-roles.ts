/* eslint-disable no-console */
import '../../src/config';
import { prisma } from '../../src/database/prisma';
import { RoleNames, RoleName } from '../../src/common/constants/app.constants';

type InferenceReason =
  | 'existing-admin-email'
  | 'has-supervisees'
  | 'has-supervisor'
  | 'has-pm-assignments'
  | 'assigned-to-pm-lci-heuristic'
  | 'assigned-to-pm-ba-heuristic';

type ProposedRole = {
  role: RoleName;
  reasons: InferenceReason[];
};

const APPLY = process.argv.includes('--apply');
const ADMIN_EMAILS = new Set(['admin@pmeat.org']);

function includesLciHint(user: {
  firstName: string;
  lastName: string;
  email: string;
  organizationName: string | null;
}) {
  const haystacks = [
    user.firstName,
    user.lastName,
    user.email,
    user.organizationName ?? '',
  ].join(' ');
  return /\blci\b/i.test(haystacks) || Boolean(user.organizationName);
}

function inferRole(user: {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  organizationName: string | null;
  supervisorId: string | null;
  roles: Array<{ role: { name: RoleName } }>;
  pmAssignments: Array<{ id: string }>;
  assignedPmAssignments: Array<{ id: string }>;
  supervisees: Array<{ id: string }>;
}): ProposedRole | null {
  const existingRoles = user.roles.map(({ role }) => role.name);
  if (existingRoles.length > 0) return null;

  const reasons: InferenceReason[] = [];

  if (ADMIN_EMAILS.has(user.email.toLowerCase())) {
    reasons.push('existing-admin-email');
    return { role: RoleNames.ADMIN, reasons };
  }

  if (user.supervisees.length > 0) {
    reasons.push('has-supervisees');
    return { role: RoleNames.SUPERVISOR, reasons };
  }

  if (user.supervisorId || user.pmAssignments.length > 0) {
    if (user.supervisorId) reasons.push('has-supervisor');
    if (user.pmAssignments.length > 0) reasons.push('has-pm-assignments');
    return { role: RoleNames.PM, reasons };
  }

  if (user.assignedPmAssignments.length > 0) {
    if (includesLciHint(user)) {
      reasons.push('assigned-to-pm-lci-heuristic');
      return { role: RoleNames.LCI, reasons };
    }
    reasons.push('assigned-to-pm-ba-heuristic');
    return { role: RoleNames.BA, reasons };
  }

  return null;
}

void (async () => {
  const roleCatalog = await prisma.role.findMany({
    select: { id: true, name: true },
  });
  const roleIdByName = new Map(roleCatalog.map((role) => [role.name, role.id]));
  const users = await prisma.user.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      organizationName: true,
      supervisorId: true,
      onboardedByRole: true,
      roles: { select: { role: { select: { name: true } } } },
      pmAssignments: { select: { id: true } },
      assignedPmAssignments: { select: { id: true } },
      supervisees: { where: { deletedAt: null }, select: { id: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  const proposals = users
    .map((user) => ({ user, proposal: inferRole(user as never) }))
    .filter(
      (
        entry,
      ): entry is {
        user: (typeof users)[number];
        proposal: ProposedRole;
      } => Boolean(entry.proposal),
    );

  console.log(
    JSON.stringify(
      {
        mode: APPLY ? 'apply' : 'dry-run',
        totalUsers: users.length,
        usersMissingRoles: users.filter((user) => user.roles.length === 0).length,
        proposedFixes: proposals.map(({ user, proposal }) => ({
          id: user.id,
          email: user.email,
          name: `${user.firstName} ${user.lastName}`.trim(),
          role: proposal.role,
          reasons: proposal.reasons,
          onboardedByRole: user.onboardedByRole,
        })),
      },
      null,
      2,
    ),
  );

  if (!APPLY) {
    await prisma.$disconnect();
    return;
  }

  let applied = 0;
  for (const { user, proposal } of proposals) {
    const roleId = roleIdByName.get(proposal.role);
    if (!roleId) {
      throw new Error(`Missing role record for ${proposal.role}`);
    }
    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: user.id,
          roleId,
        },
      },
      update: {},
      create: {
        userId: user.id,
        roleId,
      },
    });
    applied += 1;
  }

  console.log(
    JSON.stringify(
      {
        applied,
        roleAssignmentsRestored: proposals.map(({ user, proposal }) => ({
          email: user.email,
          role: proposal.role,
        })),
      },
      null,
      2,
    ),
  );

  await prisma.$disconnect();
})().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
