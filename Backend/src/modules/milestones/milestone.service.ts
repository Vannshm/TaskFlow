import { ProjectStatus, TaskStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../prisma";

export class MilestoneServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
  ) {
    super(message);
    this.name = "MilestoneServiceError";
  }
}

const assertProjectMembership = async (userId: string, projectId: string) => {
  const membership = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: { projectId, userId },
    },
    select: {
      role: true,
      project: { select: { status: true } },
    },
  });

  if (!membership) {
    throw new MilestoneServiceError(
      "Project not found or you are not a member of this project",
      404,
      "PROJECT_NOT_FOUND",
    );
  }

  return membership;
};

const assertCanManageMilestones = async (userId: string, projectId: string) => {
  const membership = await assertProjectMembership(userId, projectId);

  if (membership.role !== "OWNER" && membership.role !== "ADMIN") {
    throw new MilestoneServiceError(
      "Only project owners and admins can manage milestones",
      403,
      "MILESTONE_MANAGEMENT_FORBIDDEN",
    );
  }

  if (membership.project.status !== ProjectStatus.ACTIVE) {
    throw new MilestoneServiceError(
      "Milestones cannot be changed in an inactive project",
      409,
      "PROJECT_NOT_ACTIVE",
    );
  }

  return membership;
};

const normalizeMilestoneInput = (name: string, description?: string | null) => {
  const normalizedName = name.trim();
  const normalizedDescription = description?.trim() || null;

  if (!normalizedName) {
    throw new MilestoneServiceError(
      "Milestone name is required",
      400,
      "MILESTONE_NAME_REQUIRED",
    );
  }

  if (normalizedName.length > 100) {
    throw new MilestoneServiceError(
      "Milestone name cannot exceed 100 characters",
      400,
      "MILESTONE_NAME_TOO_LONG",
    );
  }

  if (normalizedDescription && normalizedDescription.length > 2000) {
    throw new MilestoneServiceError(
      "Milestone description cannot exceed 2000 characters",
      400,
      "MILESTONE_DESCRIPTION_TOO_LONG",
    );
  }

  return { name: normalizedName, description: normalizedDescription };
};

export const getProjectMilestones = async (userId: string, projectId: string) => {
  await assertProjectMembership(userId, projectId);

  const milestones = await prisma.projectMilestone.findMany({
    where: { projectId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: {
      createdBy: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  if (milestones.length === 0) return [];

  const milestoneIds = milestones.map((milestone) => milestone.id);
  const [taskCounts, completedCounts] = await Promise.all([
    prisma.task.groupBy({
      by: ["milestoneId"],
      where: {
        projectId,
        milestoneId: { in: milestoneIds },
      },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["milestoneId"],
      where: {
        projectId,
        milestoneId: { in: milestoneIds },
        status: TaskStatus.COMPLETED,
      },
      _count: { _all: true },
    }),
  ]);

  const totalByMilestone = new Map<string, number>();
  for (const item of taskCounts) {
    if (item.milestoneId) totalByMilestone.set(item.milestoneId, item._count._all);
  }

  const completedByMilestone = new Map<string, number>();
  for (const item of completedCounts) {
    if (item.milestoneId) completedByMilestone.set(item.milestoneId, item._count._all);
  }

  return milestones.map((milestone) => {
    const taskCount = totalByMilestone.get(milestone.id) ?? 0;
    const completedTaskCount = completedByMilestone.get(milestone.id) ?? 0;

    return {
      ...milestone,
      taskCount,
      completedTaskCount,
      progress: taskCount > 0 ? Math.round((completedTaskCount / taskCount) * 100) : 0,
    };
  });
};

export const createProjectMilestone = async (
  userId: string,
  projectId: string,
  name: string,
  description?: string | null,
) => {
  await assertCanManageMilestones(userId, projectId);
  const normalized = normalizeMilestoneInput(name, description);

  const aggregate = await prisma.projectMilestone.aggregate({
    where: { projectId },
    _max: { position: true },
  });

  const milestone = await prisma.projectMilestone.create({
    data: {
      projectId,
      createdById: userId,
      ...normalized,
      position: (aggregate._max.position ?? -1) + 1,
    },
  });

  return milestone;
};

export const updateProjectMilestone = async (
  userId: string,
  projectId: string,
  milestoneId: string,
  input: { name?: string; description?: string | null },
) => {
  await assertCanManageMilestones(userId, projectId);

  const existing = await prisma.projectMilestone.findFirst({
    where: { id: milestoneId, projectId },
    select: { id: true, name: true, description: true },
  });

  if (!existing) {
    throw new MilestoneServiceError(
      "Milestone not found",
      404,
      "MILESTONE_NOT_FOUND",
    );
  }

  if (Object.keys(input).length === 0) {
    throw new MilestoneServiceError(
      "At least one milestone field is required",
      400,
      "NO_UPDATE_DATA",
    );
  }

  const normalized = normalizeMilestoneInput(
    input.name ?? existing.name,
    input.description !== undefined ? input.description : existing.description,
  );

  return prisma.projectMilestone.update({
    where: { id: milestoneId },
    data: normalized,
  });
};

export const deleteProjectMilestone = async (
  userId: string,
  projectId: string,
  milestoneId: string,
) => {
  await assertCanManageMilestones(userId, projectId);

  const existing = await prisma.projectMilestone.findFirst({
    where: { id: milestoneId, projectId },
    select: { id: true },
  });

  if (!existing) {
    throw new MilestoneServiceError(
      "Milestone not found",
      404,
      "MILESTONE_NOT_FOUND",
    );
  }

  // The Task.milestone relation uses onDelete: SetNull, so tasks are preserved.
  return prisma.projectMilestone.delete({
    where: { id: milestoneId },
    select: { id: true, name: true },
  });
};

export const reorderProjectMilestones = async (
  userId: string,
  projectId: string,
  orderedIds: string[],
) => {
  await assertCanManageMilestones(userId, projectId);

  const existing = await prisma.projectMilestone.findMany({
    where: { projectId },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((milestone) => milestone.id));

  if (
    orderedIds.length !== existingIds.size ||
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.some((id) => !existingIds.has(id))
  ) {
    throw new MilestoneServiceError(
      "Reorder must include every project milestone exactly once",
      400,
      "INVALID_MILESTONE_ORDER",
    );
  }

  await prisma.$transaction(
    orderedIds.map((id, position) =>
      prisma.projectMilestone.update({
        where: { id },
        data: { position },
      }),
    ),
  );

  return getProjectMilestones(userId, projectId);
};
