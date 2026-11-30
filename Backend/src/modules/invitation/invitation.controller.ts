import type { RequestHandler } from "express";
import { ProjectRole } from "../../../generated/prisma/enums";
import { createInvitation, getInvitations, acceptInvitation, declineInvitation, cancelInvitation } from "./invitation.service";

export const CreateInvitation: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { projectId } = req.params;

    if (
      typeof projectId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
    }

    const { invitedUserId, role = ProjectRole.MEMBER, title = "Project invitation", message } = req.body ?? {};

    if (
      typeof invitedUserId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invitedUserId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Choose a valid TaskFlow user",
      });
    }

    if (role !== ProjectRole.MEMBER && role !== ProjectRole.ADMIN) {
      return res.status(400).json({
        success: false,
        message: "Invitation role must be MEMBER or ADMIN",
      });
    }

    if (typeof title !== "string" || !title.trim() || title.trim().length > 120) {
      return res.status(400).json({
        success: false,
        message: "Invitation title is required and cannot exceed 120 characters",
      });
    }

    if (message !== undefined && message !== null && typeof message !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invitation message must be text",
      });
    }

    if (typeof message === "string" && message.trim().length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Invitation message cannot exceed 1000 characters",
      });
    }

    const invite = await createInvitation(
      userId,
      projectId,
      invitedUserId,
      role,
      title.trim(),
      typeof message === "string" ? message.trim() : undefined,
    );

    return res.status(201).json({
      success: true,
      message: "Project invitation sent successfully",
      data: invite,
    });
  } catch (err) {
    next(err);
  }
};

export const GetInvitations: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const invitations = await getInvitations(userId);

    return res.status(200).json({
      success: true,
      message: "Invitations Fetched Sucessfully",
      data: invitations,
    });
  } catch (err) {
    next(err);
  }
};

export const AcceptInvitation: RequestHandler = async (req,res,next) => {
  try{

    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { invitationId } = req.params;

    if (typeof invitationId !== "string" || !invitationId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
    }

    const accept = await acceptInvitation(userId,invitationId);

    return res.status(200).json({
      success: true,
      message: "Invitation Accepted Sucuessfully",
      data: accept
    })

  }catch(err){
    next(err)
  }
}

export const DeclineInvitation: RequestHandler = async (req,res,next) => {
  try{

    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { invitationId } = req.params;

    if (typeof invitationId !== "string" || !invitationId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation  ID",
      });
    }

    const decline = await declineInvitation(userId,invitationId)

    return res.status(200).json({
      success: true,
      message: "Invitation Declined Sucessfully",
      data: decline
    })

  }catch(err){
    next(err);
  }
}

export const CancelInvitation: RequestHandler = async (req,res,next) => {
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

    const { invitationId } = req.params;

    if (typeof invitationId !== "string" || !invitationId.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation  ID",
      });
    }

    const cancel = await cancelInvitation(userId,projectId,invitationId);

    return res.status(200).json({
      success: true,
      message: "The Invitation Canceled Sucessfully!",
      data: cancel
    })

  }catch(err){
    next(err);
  }
}
