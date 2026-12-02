import test from "node:test";
import {
  ProjectStatus,
  TaskPriority,
  TaskStatus,
} from "../../../generated/prisma/enums";
import { prisma } from "../../prisma";
import type { Prisma } from "../../../generated/prisma/client";
import { createActivity } from "../activity/activity.service";

export class TaskServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
  ) {
    super(message);

    this.name = "TaskServiceError ";
  }
}

type CreateTaskInput = {
  title: string;
  description?: string | null;
  assignedToId?: string | null;
  priority?: TaskPriority;
  dueDate?: Date | null;
  featureId?: string | null;
  teamId?: string | null;
};

export type UpdateTaskInput = {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  dueDate?: Date | null;
  assignedToId?: string | null;
  featureId?: string | null;
  teamId?: string | null;
};

export const createTask = async (
  userId: string,
  projectId: string,
  input: CreateTaskInput,
) => {
  const { title, description, assignedToId, priority, dueDate, featureId } = input;

  const normalisedTitle = title.trim();

  if (!normalisedTitle) {
    throw new TaskServiceError("Task title is required", 400, "TITLE_REQUIRED");
  }

  if (normalisedTitle.length > 160) {
    throw new TaskServiceError(
      "Task title cannot exceed 160 characters",
      400,
      "TITLE_TOO_LONG",
    );
  }

  if (dueDate && Number.isNaN(dueDate.getTime())) {
    throw new TaskServiceError("Invalid due date", 400, "INVALID_DUE_DATE");
  }

  const currectUser = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: {
        projectId,
        userId,
      },
    },
    select: {
      role: true,
      project: {
        select: {
          id: true,
          name: true,
          status: true,
        },
      },
    },
  });

  if (!currectUser) {
    throw new TaskServiceError(
      "Project not found or you are not a member of this project",
      404,
      "PROJECT_NOT_FOUND",
    );
  }

  if (currectUser.project.status !== ProjectStatus.ACTIVE) {
    throw new TaskServiceError(
      "Cannot create tasks in an inactive project",
      409,
      "PROJECT_NOT_ACTIVE",
    );
  }

  const normalisedAssigneeId = assignedToId?.trim() || null;
  const normalizedFeatureId = featureId?.trim() || null;

  if (!normalizedFeatureId) {
    throw new TaskServiceError(
      "Every new task must belong to a project feature",
      400,
      "FEATURE_REQUIRED",
    );
  }

  const selectedFeature = await prisma.projectFeature.findFirst({
    where: { id: normalizedFeatureId, projectId },
    select: { id: true, name: true, teamId: true },
  });

  if (!selectedFeature) {
    throw new TaskServiceError(
      "Feature must belong to this project",
      400,
      "INVALID_FEATURE",
    );
  }

  // Default new tasks to the Feature's owning team. A project manager can
  // explicitly select another team when multiple teams contribute to a Feature.
  const normalizedTeamId =
    input.teamId !== undefined
      ? input.teamId?.trim() || null
      : selectedFeature.teamId;

  if (normalizedTeamId) {
    const team = await prisma.projectTeam.findFirst({
      where: { id: normalizedTeamId, projectId },
      select: { id: true },
    });
    if (!team) {
      throw new TaskServiceError(
        "Assigned team must belong to this project",
        400,
        "INVALID_TEAM",
      );
    }

    if (currectUser.role !== "OWNER" && currectUser.role !== "ADMIN") {
      const teamMembership = await prisma.projectTeamMember.findUnique({
        where: { teamId_userId: { teamId: normalizedTeamId, userId } },
        select: { teamId: true },
      });
      if (!teamMembership) {
        throw new TaskServiceError(
          "You can only create tasks for a team you belong to",
          403,
          "TASK_TEAM_ACCESS_DENIED",
        );
      }
    }
  } else if (currectUser.role !== "OWNER" && currectUser.role !== "ADMIN") {
    throw new TaskServiceError(
      "Choose one of your teams before creating a task",
      403,
      "TASK_TEAM_REQUIRED",
    );
  }

  if (normalisedAssigneeId) {
    const assignee = await prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId,
          userId: normalisedAssigneeId,
        },
      },
      select: { id: true },
    });

    if (!assignee) {
      throw new TaskServiceError(
        "Assigned user is not a member of this project",
        400,
        "ASSIGNEE_NOT_PROJECT_MEMBER",
      );
    }

    if (normalizedTeamId) {
      const teamAssignee = await prisma.projectTeamMember.findUnique({
        where: { teamId_userId: { teamId: normalizedTeamId, userId: normalisedAssigneeId } },
        select: { userId: true },
      });
      if (!teamAssignee) {
        throw new TaskServiceError(
          "The assignee must belong to the task's team",
          400,
          "ASSIGNEE_NOT_TEAM_MEMBER",
        );
      }
    }
  }

  const lastTask = await prisma.task.aggregate({
    where: {
      projectId,
    },
    _max: {
      position: true,
    },
  });

  const nextPosition = (lastTask._max.position ?? -1) + 1;

  const task = await prisma.task.create({
    data: {
      title: normalisedTitle,
      description: description?.trim() || null,
      projectId,
      createdById: userId,
      assignedToId: normalisedAssigneeId,
      priority: priority ?? TaskPriority.MEDIUM,
      dueDate: dueDate ?? null,
      featureId: normalizedFeatureId,
      teamId: normalizedTeamId,
      position: nextPosition,
    },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      dueDate: true,
      position: true,
      featureId: true,
      feature: {
        select: { id: true, name: true },
      },
      teamId: true,
      team: { select: { id: true, name: true, leadUserId: true } },
      createdAt: true,
      updatedAt: true,
      project: {
        select: {
          id: true,
          name: true,
        },
      },
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
        },
      },
      assignedTo: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
        },
      },
    },
  });

  await createActivity({
  projectId: task.project.id,
  actorId: userId,
  action: "TASK_CREATED",
  entityType: "TASK",
  entityId: task.id,
  metadata: {
    taskTitle: task.title,
    assignedTo: task.assignedTo?.name ?? null,
    featureId: task.featureId,
    featureName: task.feature?.name ?? null,
    teamId: task.teamId,
    teamName: task.team?.name ?? null,
  },
});

  return task;
};

const taskListSelect = (userId: string) => ({
  id: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  position: true,
  featureId: true,
  feature: { select: { id: true, name: true } },
  teamId: true,
  team: {
    select: {
      id: true,
      name: true,
      leadUserId: true,
      members: {
        where: { userId },
        select: { userId: true },
      },
    },
  },
  reviewFeedback: true,
  submittedForReviewAt: true,
  reviewedAt: true,
  reviewedBy: {
    select: { id: true, name: true, avatarUrl: true },
  },
  createdAt: true,
  updatedAt: true,
  createdById: true,
  assignedToId: true,
  project: {
    select: {
      id: true,
      name: true,
      status: true,
      members: {
        where: { userId },
        select: { role: true },
      },
    },
  },
  createdBy: {
    select: { id: true, name: true, email: true, avatarUrl: true },
  },
  assignedTo: {
    select: { id: true, name: true, email: true, avatarUrl: true },
  },
});

const addTaskWorkflowPermissions = <T extends {
  id: string;
  status: TaskStatus;
  createdById: string;
  assignedToId: string | null;
  assignedTo: { id: string } | null;
  project: { id: string; name: string; status: ProjectStatus; members: { role: string }[] };
  team: { id: string; name: string; leadUserId: string | null; members: { userId: string }[] } | null;
}>(task: T, userId: string) => {
  const membershipRole = task.project.members[0]?.role;
  const isProjectManager = membershipRole === "OWNER" || membershipRole === "ADMIN";
  const isAssignee = task.assignedToId === userId;
  const isCreator = task.createdById === userId;
  const isTeamMember = Boolean(task.team?.members.length);

  const canStart = task.status === TaskStatus.TODO && (
    isAssignee ||
    (!task.assignedToId && (isTeamMember || isProjectManager || isCreator))
  );
  const canSubmitForReview = task.status === TaskStatus.IN_PROGRESS && isAssignee;
  const canReview = task.status === TaskStatus.IN_REVIEW && (
    isProjectManager ||
    (!isAssignee && (isCreator || task.team?.leadUserId === userId))
  );

  const { createdById: _createdById, assignedToId: _assignedToId, project, team, ...publicTask } = task;
  return {
    ...publicTask,
    project: { id: project.id, name: project.name, status: project.status },
    team: team ? { id: team.id, name: team.name, leadUserId: team.leadUserId } : null,
    workflowPermissions: { canStart, canSubmitForReview, canReview },
  };
};

export const getProjectTasks = async (userId: string, projectId: string) => {
  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { id: true },
  });

  if (!membership) {
    throw new TaskServiceError(
      "Project not found or you are not a member of this project",
      404,
      "PROJECT_NOT_FOUND",
    );
  }

  const tasks = await prisma.task.findMany({
    where: { projectId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: taskListSelect(userId),
  });

  return tasks.map((task) => addTaskWorkflowPermissions(task, userId));
};

// One request returns every task visible to this user across all their projects.
// This replaces the dashboard's previous N+1 request fan-out (one call per project).
export const getAllProjectTasks = async (userId: string) => {
  const tasks = await prisma.task.findMany({
    where: { project: { members: { some: { userId } } } },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    select: taskListSelect(userId),
  });

  return tasks.map((task) => addTaskWorkflowPermissions(task, userId));
};

export const getTasks = async (userId: string) => {
  const tasks = await prisma.task.findMany({
    where: {
      assignedToId: userId,
      project: { members: { some: { userId } } },
    },
    orderBy: [
      { dueDate: { sort: "asc", nulls: "last" } },
      { createdAt: "desc" },
    ],
    select: taskListSelect(userId),
  });

  return tasks.map((task) => addTaskWorkflowPermissions(task, userId));
};

export const getTaskById = async (userId: string, taskId: string) => {
  const task = await prisma.task.findFirst({
    where: {
      id: taskId,
      project: { members: { some: { userId } } },
    },
    select: taskListSelect(userId),
  });

  return task ? addTaskWorkflowPermissions(task, userId) : null;
};

export const updateTask = async (
  userId: string,
  taskId: string,
  input: UpdateTaskInput,
) => {
  return await prisma.$transaction(async (tx) => {
    // 1. Find the task only if the user belongs to its project.
    const task = await tx.task.findFirst({
      where: {
        id: taskId,
        project: {
          members: {
            some: { userId },
          },
        },
      },
      select: {
        id: true,
        projectId: true,
        createdById: true,
        assignedToId: true,
        featureId: true,
        teamId: true,
        team: { select: { id: true, name: true, leadUserId: true } },
        feature: {
          select: { id: true, name: true },
        },
        title: true,
        description: true,
        status: true,

        project: {
          select: {
            members: {
              where: { userId },
              select: {
                role: true,
              },
            },
          },
        },
      },
    });

    if (!task) {
      throw new TaskServiceError(
        "Task not found or you don't have access to it",
        404,
        "TASK_NOT_FOUND",
      );
    }

    // 2. Determine the user's permissions.
    const membership = task.project.members[0];

    if (!membership) {
      throw new TaskServiceError(
        "You are not a member of this project",
        403,
        "PROJECT_ACCESS_DENIED",
      );
    }

    const isCreator = task.createdById === userId;

    const isOwnerOrAdmin =
      membership.role === "OWNER" || membership.role === "ADMIN";

    const isAssignee = task.assignedToId === userId;

    // Creator, project owner and admin have full update access.
    const canFullyUpdate = isCreator || isOwnerOrAdmin || task.team?.leadUserId === userId;

    // Task status transitions are handled only by the dedicated workflow endpoint.
    if (!canFullyUpdate) {
      throw new TaskServiceError(
        "Only the task creator, project owners/admins, or the team lead can edit task details",
        403,
        "TASK_UPDATE_FORBIDDEN",
      );
    }

    // Validate the task's resulting Feature and Team before changing assignments.
    const nextFeatureId = input.featureId !== undefined ? input.featureId : task.featureId;
    let nextFeatureTeamId: string | null = null;
    if (input.featureId !== undefined && nextFeatureId) {
      const feature = await tx.projectFeature.findFirst({
        where: { id: nextFeatureId, projectId: task.projectId },
        select: { id: true, teamId: true },
      });
      if (!feature) {
        throw new TaskServiceError(
          "Feature must belong to this project",
          400,
          "INVALID_FEATURE",
        );
      }
      nextFeatureTeamId = feature.teamId;
    }

    const nextTeamId =
      input.teamId !== undefined
        ? input.teamId?.trim() || null
        : task.teamId ?? (input.featureId !== undefined ? nextFeatureTeamId : null);

    // A normal assignee is still allowed to complete their own task, including
    // older tasks that predate Features and team assignments.
    if (canFullyUpdate) {
      if (nextTeamId) {
        const team = await tx.projectTeam.findFirst({
          where: { id: nextTeamId, projectId: task.projectId },
          select: { id: true },
        });
        if (!team) {
          throw new TaskServiceError(
            "Assigned team must belong to this project",
            400,
            "INVALID_TEAM",
          );
        }

        if (!isOwnerOrAdmin && nextTeamId !== task.teamId) {
          const teamMembership = await tx.projectTeamMember.findUnique({
            where: { teamId_userId: { teamId: nextTeamId, userId } },
            select: { teamId: true },
          });
          if (!teamMembership) {
            throw new TaskServiceError(
              "You can only move this task into a team you belong to",
              403,
              "TASK_TEAM_ACCESS_DENIED",
            );
          }
        }
      } else if (!isOwnerOrAdmin && nextTeamId !== task.teamId) {
        throw new TaskServiceError(
          "A task must be assigned to one of your teams",
          403,
          "TASK_TEAM_REQUIRED",
        );
      }

      const nextAssigneeId =
        input.assignedToId !== undefined ? input.assignedToId?.trim() || null : task.assignedToId;

      if (input.assignedToId !== undefined && nextAssigneeId) {
        const assignee = await tx.projectMember.findUnique({
          where: {
            projectId_userId: {
              projectId: task.projectId,
              userId: nextAssigneeId,
            },
          },
          select: { id: true },
        });
        if (!assignee) {
          throw new TaskServiceError(
            "Assignee must be a member of this project",
            400,
            "INVALID_ASSIGNEE",
          );
        }
      }

      if (
        nextAssigneeId &&
        nextTeamId &&
        (input.assignedToId !== undefined || nextTeamId !== task.teamId)
      ) {
        const teamAssignee = await tx.projectTeamMember.findUnique({
          where: { teamId_userId: { teamId: nextTeamId, userId: nextAssigneeId } },
          select: { userId: true },
        });
        if (!teamAssignee) {
          throw new TaskServiceError(
            "The assignee must belong to the task's team",
            400,
            "ASSIGNEE_NOT_TEAM_MEMBER",
          );
        }
      }
    }

    // 5. Prepare the update data.
    const data: Prisma.TaskUncheckedUpdateInput = {};

    if (input.title !== undefined) {
      data.title = input.title.trim();
    }

    if (input.description !== undefined) {
      data.description = input.description;
    }

    if (input.priority !== undefined) {
      data.priority = input.priority;
    }

    if (input.dueDate !== undefined) {
      data.dueDate = input.dueDate;
    }

    if (input.assignedToId !== undefined) {
      data.assignedToId = input.assignedToId;
    }

    if (input.featureId !== undefined) {
      data.featureId = input.featureId;
    }

    if (input.teamId !== undefined || (input.featureId !== undefined && task.teamId === null)) {
      data.teamId = nextTeamId;
    }

    // 6. Update and return the task.
    const updatedTask = await tx.task.update({
      where: {
        id: taskId,
      },
      data,
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        dueDate: true,
        position: true,
        featureId: true,
        feature: {
          select: { id: true, name: true },
        },
        teamId: true,
        team: { select: { id: true, name: true, leadUserId: true } },
        createdAt: true,
        updatedAt: true,

        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },

        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
    });

    // Record the activity in the same transaction as the task update.
    // This keeps completion history consistent with the task's persisted status.
    const featureTransition =
      input.featureId !== undefined && input.featureId !== task.featureId;
    const teamTransition =
      input.teamId !== undefined && input.teamId !== task.teamId;
    const action = featureTransition
      ? "TASK_FEATURE_CHANGED"
      : teamTransition
        ? "TASK_TEAM_CHANGED"
        : "TASK_UPDATED";

    await tx.activityLog.create({
      data: {
        projectId: task.projectId,
        actorId: userId,
        action,
        entityType: "TASK",
        entityId: task.id,
        metadata: {
          taskTitle: updatedTask.title,
          taskDescription: updatedTask.description,
          assignedToId: updatedTask.assignedTo?.id ?? null,
          assignedToName: updatedTask.assignedTo?.name ?? null,
          featureId: updatedTask.featureId,
          featureName: updatedTask.feature?.name ?? null,
          previousFeatureId: task.featureId,
          previousFeatureName: task.feature?.name ?? null,
          teamId: updatedTask.teamId,
          teamName: updatedTask.team?.name ?? null,
          previousTeamId: task.teamId,
          previousTeamName: task.team?.name ?? null,
          changedFields: Object.keys(input),
        },
      },
    });

    return updatedTask
  },{
    maxWait:10000,
    timeout:20000
  });
};

export type TaskWorkflowAction =
  | "START"
  | "SUBMIT_FOR_REVIEW"
  | "APPROVE"
  | "REQUEST_CHANGES";

export const updateTaskWorkflow = async (
  userId: string,
  taskId: string,
  action: TaskWorkflowAction,
  feedback?: string,
) => {
  return prisma.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: {
        id: taskId,
        project: { members: { some: { userId } } },
      },
      select: {
        id: true,
        projectId: true,
        title: true,
        status: true,
        createdById: true,
        assignedToId: true,
        team: {
          select: {
            leadUserId: true,
            members: {
              where: { userId },
              select: { userId: true },
            },
          },
        },
        project: {
          select: {
            members: {
              where: { userId },
              select: { role: true },
            },
          },
        },
      },
    });

    if (!task) {
      throw new TaskServiceError(
        "Task not found or you don't have access to it",
        404,
        "TASK_NOT_FOUND",
      );
    }

    const role = task.project.members[0]?.role;
    const isProjectManager = role === "OWNER" || role === "ADMIN";
    const isTaskCreator = task.createdById === userId;
    const isAssignee = task.assignedToId === userId;
    const isTeamMember = Boolean(task.team?.members.length);
    const data: Prisma.TaskUncheckedUpdateInput = {};
    let activityAction = "";
    let nextStatus = task.status;
    const now = new Date();

    if (action === "START") {
      if (task.status !== TaskStatus.TODO) {
        throw new TaskServiceError("Only a To do task can be started", 409, "INVALID_TASK_TRANSITION");
      }
      if (task.assignedToId && !isAssignee) {
        throw new TaskServiceError("This task is assigned to another teammate", 403, "TASK_NOT_ASSIGNED_TO_USER");
      }
      if (!task.assignedToId && !isTeamMember && !isProjectManager && !isTaskCreator) {
        throw new TaskServiceError("Join this task's team before accepting the work", 403, "TASK_TEAM_ACCESS_DENIED");
      }
      data.status = TaskStatus.IN_PROGRESS;
      if (!task.assignedToId) data.assignedToId = userId;
      nextStatus = TaskStatus.IN_PROGRESS;
      activityAction = "TASK_STARTED";
    } else if (action === "SUBMIT_FOR_REVIEW") {
      if (task.status !== TaskStatus.IN_PROGRESS) {
        throw new TaskServiceError("Only an In progress task can be submitted for review", 409, "INVALID_TASK_TRANSITION");
      }
      if (!isAssignee) {
        throw new TaskServiceError("Only the task assignee can submit this work for review", 403, "TASK_SUBMISSION_FORBIDDEN");
      }
      data.status = TaskStatus.IN_REVIEW;
      data.submittedForReviewAt = now;
      data.reviewedAt = null;
      data.reviewedById = null;
      data.reviewFeedback = null;
      nextStatus = TaskStatus.IN_REVIEW;
      activityAction = "TASK_SUBMITTED_FOR_REVIEW";
    } else {
      if (task.status !== TaskStatus.IN_REVIEW) {
        throw new TaskServiceError("Only an In review task can be reviewed", 409, "INVALID_TASK_TRANSITION");
      }

      const canReview =
        isProjectManager ||
        (!isAssignee && (isTaskCreator || task.team?.leadUserId === userId));
      if (!canReview) {
        throw new TaskServiceError(
          "Only the project owner/admin, task creator, or team lead can review this submission",
          403,
          "TASK_REVIEW_FORBIDDEN",
        );
      }

      data.reviewedAt = now;
      data.reviewedById = userId;

      if (action === "APPROVE") {
        data.status = TaskStatus.COMPLETED;
        data.reviewFeedback = null;
        nextStatus = TaskStatus.COMPLETED;
        activityAction = "TASK_APPROVED";
      } else {
        const normalizedFeedback = feedback?.trim() ?? "";
        if (!normalizedFeedback) {
          throw new TaskServiceError("Add a reason so the assignee knows what needs to change", 400, "REVIEW_FEEDBACK_REQUIRED");
        }
        if (normalizedFeedback.length > 2000) {
          throw new TaskServiceError("Review feedback cannot exceed 2000 characters", 400, "REVIEW_FEEDBACK_TOO_LONG");
        }
        data.status = TaskStatus.IN_PROGRESS;
        data.reviewFeedback = normalizedFeedback;
        nextStatus = TaskStatus.IN_PROGRESS;
        activityAction = "TASK_CHANGES_REQUESTED";
      }
    }

    const updated = await tx.task.update({
      where: { id: taskId },
      data,
      select: {
        id: true,
        title: true,
        status: true,
        reviewFeedback: true,
        submittedForReviewAt: true,
        reviewedAt: true,
        reviewedBy: {
          select: { id: true, name: true, avatarUrl: true },
        },
        assignedTo: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });

    await tx.activityLog.create({
      data: {
        projectId: task.projectId,
        actorId: userId,
        action: activityAction,
        entityType: "TASK",
        entityId: task.id,
        metadata: {
          taskTitle: task.title,
          previousStatus: task.status,
          status: nextStatus,
          ...(action === "REQUEST_CHANGES" ? { reviewFeedback: data.reviewFeedback } : {}),
        },
      },
    });

    return updated;
  }, { maxWait: 10000, timeout: 20000 });
};

export const deleteTask = async (userId: string, taskId: string) => {
  return await prisma.$transaction( async (tx) => {

    const task = await tx.task.findFirst({
      where:{
        id: taskId,
        project:{
          members:{
            some:{
              userId
            }
          }
        }
      },
      select:{
        id: true,
        title: true,
        createdById: true,
        team: { select: { leadUserId: true } },

        project:{
          select:{
            id: true,
            members:{
              where:{
                userId
              },
              select:{
                role: true
              }
            }
          }
        }
      }
    })

    if(!task){
       throw new TaskServiceError(
        "Task not found or you don't have access to it",
        404,
        "TASK_NOT_FOUND"
      );
    }
    

    const membership = task.project.members[0];

    if(!membership){
      throw new TaskServiceError(
        "You are not a member of this project",
        403,
        "PROJECT_ACCESS_DENIED"
      );
    }

    const isCreator = task.createdById === userId;

    const isOwnerOrAdmin = membership.role === 'OWNER' || membership.role === 'ADMIN'

    const canDelete = isCreator || isOwnerOrAdmin || task.team?.leadUserId === userId

    if(!canDelete){
       throw new TaskServiceError(
        "You don't have permission to delete this task",
        403,
        "TASK_DELETE_FORBIDDEN"
      );
    }

    const del = await tx.task.delete({
      where:{
        id: taskId
      },
      select:{
        id: true,
        title: true,
        description: true,
        projectId: true
      }
    })

      await createActivity({
  projectId: task.project.id,
  actorId: userId,
  action: "TASK_DELETED",
  entityType: "TASK",
  entityId: task.id,
  metadata: {
    taskTitle: task.title
  },
});

    return del

  },{
    maxWait:10000,
    timeout:20000
  } )
}