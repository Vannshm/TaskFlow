import type { RequestHandler } from "express";
import { createTask, getProjectTasks, getAllProjectTasks, getTasks, getTaskById, updateTask, updateTaskWorkflow, deleteTask, TaskServiceError } from "./task.service";
import type { TaskWorkflowAction, UpdateTaskInput } from "./task.service";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const CreateTask: RequestHandler = async (req,res,next) => {
  try{

    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { projectId } = req.params;

    if (typeof projectId !== "string" || !projectId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
    }

     if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "Invalid request body" });
    }

    const {
      title,
      description,
      assignedToId,
      priority,
      dueDate,
      featureId,
      teamId,
    } = req.body;

    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ success: false, message: "Task title is required" });
    }
    if (description !== undefined && description !== null && typeof description !== "string") {
      return res.status(400).json({ success: false, message: "Task description must be text" });
    }
    if (assignedToId !== undefined && assignedToId !== null &&
      (typeof assignedToId !== "string" || !UUID_PATTERN.test(assignedToId))) {
      return res.status(400).json({ success: false, message: "Invalid assignee ID" });
    }

    const validPriorities = ["LOW", "MEDIUM", "HIGH", "URGENT"];
    if (priority !== undefined && !validPriorities.includes(priority)) {
      return res.status(400).json({ success: false, message: "Invalid task priority" });
    }

    let parsedDueDate: Date | null = null;
    if (dueDate !== undefined && dueDate !== null) {
      if (typeof dueDate !== "string" || !Number.isFinite(new Date(dueDate).getTime())) {
        return res.status(400).json({ success: false, message: "Invalid due date" });
      }
      parsedDueDate = new Date(dueDate);
    }

    if (
      featureId !== undefined &&
      featureId !== null &&
      (typeof featureId !== "string" || !UUID_PATTERN.test(featureId))
    ) {
      return res.status(400).json({ success: false, message: "Invalid feature ID" });
    }
    if (
      teamId !== undefined &&
      teamId !== null &&
      (typeof teamId !== "string" || !UUID_PATTERN.test(teamId))
    ) {
      return res.status(400).json({ success: false, message: "Invalid team ID" });
    }

    const task = await createTask(userId,projectId,{
      title,
      description,
      assignedToId,
      priority,
      dueDate: parsedDueDate,
      featureId,
      teamId,
    });

    return res.status(201).json({
      success: true,
      message: "task assigned sucessfully",
      data: task
    })

  }catch(err){
    if (err instanceof TaskServiceError) {
      return res.status(err.statusCode).json({
        success: false,
        message: err.message,
        code: err.code,
      });
    }
    next(err);
  }
}

export const GetProjectTasks: RequestHandler = async (req,res,next) => {
  try{

    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { projectId } = req.params;

    if (typeof projectId !== "string" || !projectId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
    }

    const tasks = await getProjectTasks(userId,projectId);

    return res.status(200).json({
      success: true,
      message: "Tasks Fetched Sucessfully",
      data: tasks
    })

  }catch(err){
    next(err);
  }
}

export const GetAllProjectTasks: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const tasks = await getAllProjectTasks(userId);
    return res.status(200).json({
      success: true,
      message: "Project tasks fetched successfully",
      data: tasks,
    });
  } catch (error) {
    if (error instanceof TaskServiceError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
    }
    next(error);
  }
};

export const GetTasks: RequestHandler = async (req,res,next) => {
  try{

     const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const tasks = await getTasks(userId);

    return res.status(200).json({
      success: true,
      message: "All Tasks Fetched Sucessfully!",
      data: tasks
    })

  }catch(err){
    next(err);
  }
}

export const GetTaskById: RequestHandler = async (req,res,next) => {
  try{

    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { taskId } = req.params;

    if (typeof taskId !== "string" || !taskId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid Task ID",
      });
    }

    const task = await getTaskById(userId,taskId);

    return res.status(200).json({
      success: true,
      message: "Task Fetched Sucessfully!",
      data: task
    })


  }catch(err){
    next(err);
  }
}


export const UpdateTask: RequestHandler = async (req, res, next) => {
  try {
    // 1. Get the authenticated user's ID.
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    // 2. Validate task ID.
    const { taskId } = req.params;

    if (typeof taskId !== "string" || !taskId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid Task ID",
      });
    }

    // 3. Validate request body before accessing its properties.
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid request body",
      });
    }

    if (Object.keys(req.body).length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one field to update",
      });
    }

    // 4. Get fields from request body.
    const {
      title,
      description,
      priority,
      dueDate,
      assignedToId,
      featureId,
      teamId,
    } = req.body;

    // 5. Allow only these fields to be updated.
    const allowedFields = [
      "title",
      "description",
      "priority",
      "dueDate",
      "assignedToId",
      "featureId",
      "teamId",
    ];

    const invalidFields = Object.keys(req.body).filter(
      (field) => !allowedFields.includes(field)
    );

    if (invalidFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid fields: ${invalidFields.join(", ")}`,
      });
    }

    // 6. Validate title.
    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({
          success: false,
          message: "Title cannot be empty",
        });
      }
    }

    // 7. Validate description.
    if (
      description !== undefined &&
      description !== null &&
      typeof description !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid description",
      });
    }

    // 9. Validate task priority.
    const validPriorities = [
      "LOW",
      "MEDIUM",
      "HIGH",
      "URGENT",
    ];

    if (
      priority !== undefined &&
      (typeof priority !== "string" || !validPriorities.includes(priority))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid task priority",
      });
    }

    // 10. Validate and parse due date.
    let parsedDueDate: Date | null | undefined;

    if (dueDate !== undefined) {
      if (dueDate === null) {
        parsedDueDate = null;
      } else {
        if (typeof dueDate !== "string") {
          return res.status(400).json({
            success: false,
            message: "Due date must be a valid date string",
          });
        }

        parsedDueDate = new Date(dueDate);

        if (!Number.isFinite(parsedDueDate.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid due date",
          });
        }
      }
    }

    // 11. Validate assigned user ID.
    if (
      assignedToId !== undefined &&
      assignedToId !== null &&
      (typeof assignedToId !== "string" || !assignedToId.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid assignee ID",
      });
    }

    if (
      featureId !== undefined &&
      featureId !== null &&
      (typeof featureId !== "string" || !UUID_PATTERN.test(featureId))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid feature ID",
      });
    }
    if (
      teamId !== undefined &&
      teamId !== null &&
      (typeof teamId !== "string" || !UUID_PATTERN.test(teamId))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid team ID",
      });
    }

    // 12. Build update object.
    // Only fields provided by the client will be included.
const updateData: UpdateTaskInput = {
  ...(title !== undefined && { title: title.trim() }),
  ...(description !== undefined && { description }),
  ...(priority !== undefined && { priority }),

  ...(dueDate !== undefined && {
    dueDate: parsedDueDate as Date | null,
  }),

  ...(assignedToId !== undefined && { assignedToId }),
  ...(featureId !== undefined && { featureId }),
  ...(teamId !== undefined && { teamId }),
};

    // 13. Call service to perform permission checks and update the task.
    const update = await updateTask(userId, taskId, updateData);

    // 14. Send successful response.
    return res.status(200).json({
      success: true,
      message: "Task updated successfully",
      data: update,
    });

  } catch (err) {
    if (err instanceof TaskServiceError) {
      return res.status(err.statusCode).json({
        success: false,
        message: err.message,
        code: err.code,
      });
    }
    next(err);
  }
};

export const UpdateTaskWorkflow: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const { taskId } = req.params;
    if (typeof taskId !== "string" || !taskId.trim()) {
      return res.status(400).json({ success: false, message: "Invalid Task ID" });
    }

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "Invalid request body" });
    }

    const { action, feedback } = req.body;
    const validActions = ["START", "SUBMIT_FOR_REVIEW", "APPROVE", "REQUEST_CHANGES"];
    if (typeof action !== "string" || !validActions.includes(action)) {
      return res.status(400).json({ success: false, message: "Invalid task workflow action" });
    }
    if (feedback !== undefined && typeof feedback !== "string") {
      return res.status(400).json({ success: false, message: "Review feedback must be text" });
    }
    if (action === "REQUEST_CHANGES" && !feedback?.trim()) {
      return res.status(400).json({ success: false, message: "A reason is required when requesting changes" });
    }
    if (typeof feedback === "string" && feedback.trim().length > 2000) {
      return res.status(400).json({ success: false, message: "Review feedback cannot exceed 2000 characters" });
    }

    const updated = await updateTaskWorkflow(userId, taskId, action as TaskWorkflowAction, feedback);
    return res.status(200).json({
      success: true,
      message: "Task workflow updated successfully",
      data: updated,
    });
  } catch (error) {
    if (error instanceof TaskServiceError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
    }
    next(error);
  }
};

export const DeleteTask: RequestHandler = async (req,res,next) => {
  try{

     const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    // 2. Validate task ID.
    const { taskId } = req.params;

    if (typeof taskId !== "string" || !taskId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid Task ID",
      });
    }

    const delTask = await deleteTask(userId,taskId);

    return res.status(200).json({
      success: true,
      message: "Task Deleted Sucessfully",
      data: delTask
    })

  }catch(err){
    next(err);
  }
}