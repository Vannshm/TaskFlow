import {
  ActivityEntityType,
  ProjectRole,
  ProjectStatus,
} from "../../../generated/prisma/enums";
import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../prisma";

export class TeamServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
  ) {
    super(message);
    this.name = "TeamServiceError";
  }
}

type TeamTransaction = Prisma.TransactionClient;

const getProjectMembership = async (
  db: TeamTransaction,
  userId: string,
  projectId: string,
) => {
  const membership = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: {
      role: true,
      project: { select: { status: true } },
    },
  });

  if (!membership) {
    throw new TeamServiceError(
      "Project not found or you are not a member of this project",
      404,
      "PROJECT_NOT_FOUND",
    );
  }

  return membership;
};

const assertActiveProject = (status: ProjectStatus) => {
  if (status !== ProjectStatus.ACTIVE) {
    throw new TeamServiceError(
      "Teams cannot be changed in an inactive project",
      409,
      "PROJECT_NOT_ACTIVE",
    );
  }
};

const assertProjectOwner = async (
  db: TeamTransaction,
  userId: string,
  projectId: string,
) => {
  const membership = await getProjectMembership(db, userId, projectId);

  if (membership.role !== ProjectRole.OWNER) {
    throw new TeamServiceError(
      "Only the project owner can change the project team structure",
      403,
      "TEAM_STRUCTURE_FORBIDDEN",
    );
  }

  assertActiveProject(membership.project.status);
  return membership;
};

const normalizeTeamName = (value: string) => {
  const name = value.trim();

  if (!name) {
    throw new TeamServiceError("Team name is required", 400, "TEAM_NAME_REQUIRED");
  }

  if (name.length > 100) {
    throw new TeamServiceError(
      "Team name cannot exceed 100 characters",
      400,
      "TEAM_NAME_TOO_LONG",
    );
  }

  return name;
};

const normalizeDescription = (value?: string | null) => {
  const description = value?.trim() || null;

  if (description && description.length > 2000) {
    throw new TeamServiceError(
      "Team description cannot exceed 2000 characters",
      400,
      "TEAM_DESCRIPTION_TOO_LONG",
    );
  }

  return description;
};

const assertEligibleTeamLead = async (
  db: TeamTransaction,
  projectId: string,
  leadUserId: string,
) => {
  const membership = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: leadUserId } },
    select: { role: true, user: { select: { id: true } } },
  });

  if (!membership) {
    throw new TeamServiceError(
      "The selected team lead must already belong to this project",
      400,
      "TEAM_LEAD_NOT_PROJECT_MEMBER",
    );
  }

  if (membership.role !== ProjectRole.ADMIN) {
    throw new TeamServiceError(
      "A team lead must be a project Admin. Ask the project owner to update this member's role first.",
      400,
      "TEAM_LEAD_MUST_BE_ADMIN",
    );
  }
};

const recordTeamActivity = async (
  db: TeamTransaction,
  input: {
    projectId: string;
    actorId: string;
    teamId: string;
    action: string;
    metadata: Record<string, string | null>;
  },
) => {
  await db.activityLog.create({
    data: {
      projectId: input.projectId,
      actorId: input.actorId,
      action: input.action,
      entityType: ActivityEntityType.TEAM,
      entityId: input.teamId,
      metadata: input.metadata,
    },
  });
};

export const getProjectTeams = async (userId: string, projectId: string) => {
  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { id: true },
  });

  if (!membership) {
    throw new TeamServiceError(
      "Project not found or you are not a member of this project",
      404,
      "PROJECT_NOT_FOUND",
    );
  }

  const teams = await prisma.projectTeam.findMany({
    where: { projectId },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    include: {
      createdBy: {
        select: { id: true, name: true, avatarUrl: true },
      },
      lead: {
        select: { id: true, name: true, avatarUrl: true },
      },
      members: {
        orderBy: { joinedAt: "asc" },
        include: {
          user: {
            select: { id: true, name: true, email: true, avatarUrl: true },
          },
        },
      },
    },
  });

  const memberIds = [...new Set(teams.flatMap((team) => team.members.map((member) => member.userId)))];
  const projectMemberships = memberIds.length
    ? await prisma.projectMember.findMany({
        where: { projectId, userId: { in: memberIds } },
        select: { userId: true, role: true },
      })
    : [];
  const roleByUserId = new Map(projectMemberships.map((item) => [item.userId, item.role]));

  return teams.map((team) => ({
    id: team.id,
    projectId: team.projectId,
    name: team.name,
    description: team.description,
    leadUserId: team.leadUserId,
    lead: team.lead,
    createdBy: team.createdBy,
    createdAt: team.createdAt,
    updatedAt: team.updatedAt,
    members: team.members.map((member) => ({
      userId: member.userId,
      joinedAt: member.joinedAt,
      user: member.user,
      projectRole: roleByUserId.get(member.userId) ?? ProjectRole.MEMBER,
    })),
  }));
};

export const createProjectTeam = async (
  userId: string,
  projectId: string,
  input: { name: string; description?: string | null; leadUserId?: string | null },
) => {
  const name = normalizeTeamName(input.name);
  const description = normalizeDescription(input.description);

  const teamId = await prisma.$transaction(async (tx) => {
    await assertProjectOwner(tx, userId, projectId);

    const duplicate = await tx.projectTeam.findFirst({
      where: { projectId, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) {
      throw new TeamServiceError(
        "A team with this name already exists in the project",
        409,
        "TEAM_NAME_ALREADY_EXISTS",
      );
    }

    if (input.leadUserId) {
      await assertEligibleTeamLead(tx, projectId, input.leadUserId);
    }

    const team = await tx.projectTeam.create({
      data: {
        projectId,
        createdById: userId,
        name,
        description,
        leadUserId: input.leadUserId || null,
      },
      select: { id: true },
    });

    if (input.leadUserId) {
      await tx.projectTeamMember.create({
        data: { teamId: team.id, userId: input.leadUserId },
      });
    }

    await recordTeamActivity(tx, {
      projectId,
      actorId: userId,
      teamId: team.id,
      action: "TEAM_CREATED",
      metadata: {
        teamName: name,
        leadUserId: input.leadUserId || null,
      },
    });

    return team.id;
  });

  const teams = await getProjectTeams(userId, projectId);
  return teams.find((team) => team.id === teamId) ?? null;
};

export const updateProjectTeam = async (
  userId: string,
  projectId: string,
  teamId: string,
  input: {
    name?: string;
    description?: string | null;
    leadUserId?: string | null;
  },
) => {
  await prisma.$transaction(async (tx) => {
    await assertProjectOwner(tx, userId, projectId);

    const team = await tx.projectTeam.findFirst({
      where: { id: teamId, projectId },
      select: { id: true, name: true, description: true, leadUserId: true },
    });
    if (!team) {
      throw new TeamServiceError("Team not found", 404, "TEAM_NOT_FOUND");
    }

    const data: Prisma.ProjectTeamUpdateInput = {};
    let nextName = team.name;
    let nextDescription = team.description;

    if (input.name !== undefined) {
      nextName = normalizeTeamName(input.name);
      const duplicate = await tx.projectTeam.findFirst({
        where: {
          projectId,
          id: { not: teamId },
          name: { equals: nextName, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new TeamServiceError(
          "A team with this name already exists in the project",
          409,
          "TEAM_NAME_ALREADY_EXISTS",
        );
      }
      data.name = nextName;
    }

    if (input.description !== undefined) {
      nextDescription = normalizeDescription(input.description);
      data.description = nextDescription;
    }

    if (input.leadUserId !== undefined) {
      if (input.leadUserId) {
        await assertEligibleTeamLead(tx, projectId, input.leadUserId);
        data.lead = { connect: { id: input.leadUserId } };

        await tx.projectTeamMember.upsert({
          where: { teamId_userId: { teamId, userId: input.leadUserId } },
          update: {},
          create: { teamId, userId: input.leadUserId },
        });
      } else {
        data.lead = { disconnect: true };
      }
    }

    if (Object.keys(data).length === 0) {
      throw new TeamServiceError(
        "At least one team field is required to update",
        400,
        "NO_UPDATE_DATA",
      );
    }

    await tx.projectTeam.update({ where: { id: teamId }, data });

    if (input.leadUserId !== undefined && input.leadUserId !== team.leadUserId) {
      await recordTeamActivity(tx, {
        projectId,
        actorId: userId,
        teamId,
        action: input.leadUserId ? "TEAM_LEAD_ASSIGNED" : "TEAM_LEAD_CLEARED",
        metadata: {
          teamName: nextName,
          previousLeadUserId: team.leadUserId,
          leadUserId: input.leadUserId || null,
        },
      });
    }

    if (input.name !== undefined || input.description !== undefined) {
      await recordTeamActivity(tx, {
        projectId,
        actorId: userId,
        teamId,
        action: "TEAM_UPDATED",
        metadata: { teamName: nextName, previousTeamName: team.name },
      });
    }

    void nextDescription;
  });

  const teams = await getProjectTeams(userId, projectId);
  return teams.find((team) => team.id === teamId) ?? null;
};

export const deleteProjectTeam = async (
  userId: string,
  projectId: string,
  teamId: string,
) => {
  await prisma.$transaction(async (tx) => {
    await assertProjectOwner(tx, userId, projectId);

    const team = await tx.projectTeam.findFirst({
      where: { id: teamId, projectId },
      select: { id: true, name: true },
    });
    if (!team) {
      throw new TeamServiceError("Team not found", 404, "TEAM_NOT_FOUND");
    }

    await recordTeamActivity(tx, {
      projectId,
      actorId: userId,
      teamId,
      action: "TEAM_DELETED",
      metadata: { teamName: team.name },
    });

    await tx.projectTeam.delete({ where: { id: teamId } });
  });

  return { id: teamId };
};

export const addProjectTeamMember = async (
  userId: string,
  projectId: string,
  teamId: string,
  memberUserId: string,
) => {
  await prisma.$transaction(async (tx) => {
    const actorMembership = await getProjectMembership(tx, userId, projectId);
    assertActiveProject(actorMembership.project.status);

    const team = await tx.projectTeam.findFirst({
      where: { id: teamId, projectId },
      select: { id: true, name: true, leadUserId: true },
    });
    if (!team) {
      throw new TeamServiceError("Team not found", 404, "TEAM_NOT_FOUND");
    }

    const canManageRoster =
      actorMembership.role === ProjectRole.OWNER ||
      actorMembership.role === ProjectRole.ADMIN ||
      team.leadUserId === userId;
    if (!canManageRoster) {
      throw new TeamServiceError(
        "Only project owners, admins, or this team's lead can manage its members",
        403,
        "TEAM_ROSTER_FORBIDDEN",
      );
    }

    const targetMembership = await tx.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: memberUserId } },
      select: { id: true },
    });
    if (!targetMembership) {
      throw new TeamServiceError(
        "Team members must already belong to this project",
        400,
        "TEAM_MEMBER_NOT_PROJECT_MEMBER",
      );
    }

    const existing = await tx.projectTeamMember.findUnique({
      where: { teamId_userId: { teamId, userId: memberUserId } },
      select: { teamId: true },
    });
    if (existing) {
      throw new TeamServiceError(
        "This person is already a member of the team",
        409,
        "TEAM_MEMBER_ALREADY_EXISTS",
      );
    }

    await tx.projectTeamMember.create({
      data: { teamId, userId: memberUserId },
    });

    await recordTeamActivity(tx, {
      projectId,
      actorId: userId,
      teamId,
      action: "TEAM_MEMBER_ADDED",
      metadata: { teamName: team.name, memberUserId },
    });
  });

  const teams = await getProjectTeams(userId, projectId);
  return teams.find((team) => team.id === teamId) ?? null;
};

export const removeProjectTeamMember = async (
  userId: string,
  projectId: string,
  teamId: string,
  memberUserId: string,
) => {
  await prisma.$transaction(async (tx) => {
    const actorMembership = await getProjectMembership(tx, userId, projectId);
    assertActiveProject(actorMembership.project.status);

    const team = await tx.projectTeam.findFirst({
      where: { id: teamId, projectId },
      select: { id: true, name: true, leadUserId: true },
    });
    if (!team) {
      throw new TeamServiceError("Team not found", 404, "TEAM_NOT_FOUND");
    }

    const canManageRoster =
      actorMembership.role === ProjectRole.OWNER ||
      actorMembership.role === ProjectRole.ADMIN ||
      team.leadUserId === userId;
    if (!canManageRoster) {
      throw new TeamServiceError(
        "Only project owners, admins, or this team's lead can manage its members",
        403,
        "TEAM_ROSTER_FORBIDDEN",
      );
    }

    if (team.leadUserId === memberUserId) {
      throw new TeamServiceError(
        "Reassign or clear the team lead before removing this person from the team",
        409,
        "TEAM_LEAD_REASSIGN_REQUIRED",
      );
    }

    const existing = await tx.projectTeamMember.findUnique({
      where: { teamId_userId: { teamId, userId: memberUserId } },
      select: { teamId: true },
    });
    if (!existing) {
      throw new TeamServiceError(
        "This person is not a member of the team",
        404,
        "TEAM_MEMBER_NOT_FOUND",
      );
    }

    await tx.projectTeamMember.delete({
      where: { teamId_userId: { teamId, userId: memberUserId } },
    });

    await recordTeamActivity(tx, {
      projectId,
      actorId: userId,
      teamId,
      action: "TEAM_MEMBER_REMOVED",
      metadata: { teamName: team.name, memberUserId },
    });
  });

  const teams = await getProjectTeams(userId, projectId);
  return teams.find((team) => team.id === teamId) ?? null;
};
