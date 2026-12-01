import { ProjectRole, ProjectStatus, TaskStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../prisma";
import { createActivity } from "../activity/activity.service";

export class FeatureServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
  ) {
    super(message);
    this.name = "FeatureServiceError";
  }
}

type FeatureInput = {
  name: string;
  description?: string | null;
  teamId?: string | null;
};

type FeatureUpdateInput = {
  name?: string;
  description?: string | null;
  teamId?: string | null;
};

const assertProjectMembership = async (userId: string, projectId: string) => {
  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: {
      role: true,
      project: { select: { status: true } },
    },
  });

  if (!membership) {
    throw new FeatureServiceError(
      "Project not found or you are not a member of this project",
      404,
      "PROJECT_NOT_FOUND",
    );
  }
  return membership;
};

const assertActiveProject = (status: ProjectStatus) => {
  if (status !== ProjectStatus.ACTIVE) {
    throw new FeatureServiceError(
      "Features cannot be changed in an inactive project",
      409,
      "PROJECT_NOT_ACTIVE",
    );
  }
};

const isProjectManager = (role: ProjectRole) =>
  role === ProjectRole.OWNER || role === ProjectRole.ADMIN;

const normalizeFeatureInput = (name: string, description?: string | null) => {
  const normalizedName = name.trim();
  const normalizedDescription = description?.trim() || null;

  if (!normalizedName) {
    throw new FeatureServiceError("Feature name is required", 400, "FEATURE_NAME_REQUIRED");
  }
  if (normalizedName.length > 100) {
    throw new FeatureServiceError("Feature name cannot exceed 100 characters", 400, "FEATURE_NAME_TOO_LONG");
  }
  if (normalizedDescription && normalizedDescription.length > 2000) {
    throw new FeatureServiceError("Feature description cannot exceed 2000 characters", 400, "FEATURE_DESCRIPTION_TOO_LONG");
  }
  return { name: normalizedName, description: normalizedDescription };
};

const assertTeamBelongsToProject = async (teamId: string, projectId: string) => {
  const team = await prisma.projectTeam.findFirst({
    where: { id: teamId, projectId },
    select: { id: true, name: true },
  });
  if (!team) {
    throw new FeatureServiceError("The selected team does not belong to this project", 400, "INVALID_FEATURE_TEAM");
  }
  return team;
};

const assertFeatureNameAvailable = async (
  projectId: string,
  name: string,
  exceptId?: string,
) => {
  const duplicate = await prisma.projectFeature.findFirst({
    where: {
      projectId,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new FeatureServiceError("A feature with this name already exists in the project", 409, "FEATURE_NAME_ALREADY_EXISTS");
  }
};

const assertTeamMember = async (userId: string, teamId: string) => {
  const membership = await prisma.projectTeamMember.findUnique({
    where: { teamId_userId: { teamId, userId } },
    select: { teamId: true },
  });
  return Boolean(membership);
};

export const getProjectFeatures = async (userId: string, projectId: string) => {
  await assertProjectMembership(userId, projectId);

  const features = await prisma.projectFeature.findMany({
    where: { projectId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: {
      createdBy: { select: { id: true, name: true, avatarUrl: true } },
      team: {
        select: {
          id: true,
          name: true,
          leadUserId: true,
          lead: { select: { id: true, name: true, avatarUrl: true } },
        },
      },
    },
  });

  if (features.length === 0) return [];

  const featureIds = features.map((feature) => feature.id);
  const [taskCounts, completedCounts] = await Promise.all([
    prisma.task.groupBy({
      by: ["featureId"],
      where: { projectId, featureId: { in: featureIds } },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["featureId"],
      where: { projectId, featureId: { in: featureIds }, status: TaskStatus.COMPLETED },
      _count: { _all: true },
    }),
  ]);

  const totalByFeature = new Map<string, number>();
  for (const item of taskCounts) {
    if (item.featureId) totalByFeature.set(item.featureId, item._count._all);
  }

  const completedByFeature = new Map<string, number>();
  for (const item of completedCounts) {
    if (item.featureId) completedByFeature.set(item.featureId, item._count._all);
  }

  return features.map((feature) => {
    const taskCount = totalByFeature.get(feature.id) ?? 0;
    const completedTaskCount = completedByFeature.get(feature.id) ?? 0;
    return {
      ...feature,
      taskCount,
      completedTaskCount,
      progress: taskCount > 0 ? Math.round((completedTaskCount / taskCount) * 100) : 0,
    };
  });
};

export const createProjectFeature = async (
  userId: string,
  projectId: string,
  input: FeatureInput,
) => {
  const membership = await assertProjectMembership(userId, projectId);
  assertActiveProject(membership.project.status);
  const normalized = normalizeFeatureInput(input.name, input.description);
  const teamId = input.teamId?.trim() || null;

  if (teamId) {
    await assertTeamBelongsToProject(teamId, projectId);
    if (!isProjectManager(membership.role) && !(await assertTeamMember(userId, teamId))) {
      throw new FeatureServiceError("You can only create features for a team you belong to", 403, "FEATURE_TEAM_ACCESS_DENIED");
    }
  } else if (!isProjectManager(membership.role)) {
    throw new FeatureServiceError("Choose one of your teams before creating a feature", 403, "FEATURE_TEAM_REQUIRED");
  }

  await assertFeatureNameAvailable(projectId, normalized.name);
  const aggregate = await prisma.projectFeature.aggregate({
    where: { projectId },
    _max: { position: true },
  });

  const feature = await prisma.projectFeature.create({
    data: {
      projectId,
      createdById: userId,
      teamId,
      ...normalized,
      position: (aggregate._max.position ?? -1) + 1,
    },
    include: {
      createdBy: { select: { id: true, name: true, avatarUrl: true } },
      team: { select: { id: true, name: true, leadUserId: true } },
    },
  });

  await createActivity({
    projectId,
    actorId: userId,
    action: "FEATURE_CREATED",
    entityType: "FEATURE",
    entityId: feature.id,
    metadata: { featureName: feature.name, teamId: feature.teamId, teamName: feature.team?.name ?? null },
  });
  return feature;
};

export const updateProjectFeature = async (
  userId: string,
  projectId: string,
  featureId: string,
  input: FeatureUpdateInput,
) => {
  const membership = await assertProjectMembership(userId, projectId);
  assertActiveProject(membership.project.status);

  const existing = await prisma.projectFeature.findFirst({
    where: { id: featureId, projectId },
    select: { id: true, name: true, description: true, teamId: true, createdById: true },
  });
  if (!existing) {
    throw new FeatureServiceError("Feature not found", 404, "FEATURE_NOT_FOUND");
  }

  const isManager = isProjectManager(membership.role);
  const belongsToOwningTeam = existing.teamId
    ? await assertTeamMember(userId, existing.teamId)
    : false;
  const canManageFeature = isManager || belongsToOwningTeam || existing.createdById === userId;
  if (!canManageFeature) {
    throw new FeatureServiceError("You do not have permission to manage this feature", 403, "FEATURE_UPDATE_FORBIDDEN");
  }

  if (input.teamId !== undefined && !isManager) {
    throw new FeatureServiceError("Only project owners and admins can change a feature's owning team", 403, "FEATURE_TEAM_CHANGE_FORBIDDEN");
  }

  if (Object.keys(input).length === 0) {
    throw new FeatureServiceError("At least one feature field is required", 400, "NO_UPDATE_DATA");
  }

  const normalized = normalizeFeatureInput(
    input.name ?? existing.name,
    input.description !== undefined ? input.description : existing.description,
  );
  await assertFeatureNameAvailable(projectId, normalized.name, featureId);

  const nextTeamId = input.teamId === undefined ? existing.teamId : input.teamId?.trim() || null;
  if (nextTeamId) await assertTeamBelongsToProject(nextTeamId, projectId);

  const updated = await prisma.projectFeature.update({
    where: { id: featureId },
    data: {
      ...normalized,
      ...(input.teamId !== undefined ? { teamId: nextTeamId } : {}),
    },
    include: {
      createdBy: { select: { id: true, name: true, avatarUrl: true } },
      team: { select: { id: true, name: true, leadUserId: true } },
    },
  });

  await createActivity({
    projectId,
    actorId: userId,
    action: "FEATURE_UPDATED",
    entityType: "FEATURE",
    entityId: featureId,
    metadata: {
      featureName: updated.name,
      previousFeatureName: existing.name,
      teamId: updated.teamId,
      teamName: updated.team?.name ?? null,
    },
  });
  return updated;
};

export const deleteProjectFeature = async (
  userId: string,
  projectId: string,
  featureId: string,
) => {
  const membership = await assertProjectMembership(userId, projectId);
  assertActiveProject(membership.project.status);

  const existing = await prisma.projectFeature.findFirst({
    where: { id: featureId, projectId },
    select: { id: true, name: true, teamId: true, createdById: true },
  });
  if (!existing) {
    throw new FeatureServiceError("Feature not found", 404, "FEATURE_NOT_FOUND");
  }

  const belongsToOwningTeam = existing.teamId
    ? await assertTeamMember(userId, existing.teamId)
    : false;
  if (!isProjectManager(membership.role) && !belongsToOwningTeam && existing.createdById !== userId) {
    throw new FeatureServiceError("You do not have permission to delete this feature", 403, "FEATURE_DELETE_FORBIDDEN");
  }

  await prisma.projectFeature.delete({ where: { id: featureId } });
  await createActivity({
    projectId,
    actorId: userId,
    action: "FEATURE_DELETED",
    entityType: "FEATURE",
    entityId: featureId,
    metadata: { featureName: existing.name },
  });
  return { id: featureId, name: existing.name };
};

export const reorderProjectFeatures = async (
  userId: string,
  projectId: string,
  orderedIds: string[],
) => {
  const membership = await assertProjectMembership(userId, projectId);
  assertActiveProject(membership.project.status);
  if (!isProjectManager(membership.role)) {
    throw new FeatureServiceError("Only project owners and admins can reorder all project features", 403, "FEATURE_REORDER_FORBIDDEN");
  }

  const existing = await prisma.projectFeature.findMany({
    where: { projectId },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((feature) => feature.id));
  if (
    orderedIds.length !== existingIds.size ||
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.some((id) => !existingIds.has(id))
  ) {
    throw new FeatureServiceError("Reorder must include every project feature exactly once", 400, "INVALID_FEATURE_ORDER");
  }

  await prisma.$transaction(
    orderedIds.map((id, position) =>
      prisma.projectFeature.update({ where: { id }, data: { position } }),
    ),
  );
  return getProjectFeatures(userId, projectId);
};
