import type { RequestHandler } from "express";

import { UpdateUser, UpdatePassword, SearchUser as findUser } from "./users.service";

export const UserUpdate: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { name, avatarUrl } = req.body ?? {};

    if (typeof name !== "string") {
      return res.status(400).json({
        success: false,
        message: "A valid profile name is required",
      });
    }

    const normalizedName = name.trim();
    if (!normalizedName || normalizedName.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Name must contain between 1 and 100 characters",
      });
    }

    let normalizedAvatarUrl: string | null | undefined;
    if (avatarUrl !== undefined) {
      if (avatarUrl !== null && typeof avatarUrl !== "string") {
        return res.status(400).json({
          success: false,
          message: "Profile image URL must be a string or null",
        });
      }

      normalizedAvatarUrl = typeof avatarUrl === "string" ? avatarUrl.trim() : null;
      if (normalizedAvatarUrl && normalizedAvatarUrl.length > 2048) {
        return res.status(400).json({
          success: false,
          message: "Profile image URL cannot exceed 2048 characters",
        });
      }

      if (normalizedAvatarUrl) {
        try {
          const parsedUrl = new URL(normalizedAvatarUrl);
          if (parsedUrl.protocol !== "https:") {
            return res.status(400).json({
              success: false,
              message: "Profile image URL must use HTTPS",
            });
          }
        } catch {
          return res.status(400).json({
            success: false,
            message: "Profile image URL must be a valid HTTPS URL",
          });
        }
      } else {
        normalizedAvatarUrl = null;
      }
    }

    const user = await UpdateUser({
      userId,
      name: normalizedName,
      avatarUrl: normalizedAvatarUrl,
    });

    return res.status(200).json({
      success: true,
      message: "User updated successfully",
      data: user,
    });
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      err.code === "P2002"
    ) {
      return res.status(409).json({
        success: false,
        message: "That profile name is already in use",
      });
    }
    next(err);
  }
};

export const UpdatePass: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { opass, npass } = req.body ?? {};

    if (
      typeof opass !== "string" ||
      typeof npass !== "string" ||
      !opass ||
      !npass
    ) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required",
      });
    }

    if (npass.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 8 characters",
      });
    }

    if (new TextEncoder().encode(npass).length > 72) {
      return res.status(400).json({
        success: false,
        message: "New password cannot exceed 72 UTF-8 bytes",
      });
    }

    await UpdatePassword({
      userId,
      Opassword: opass,
      Npassword: npass,
    });

    return res.status(200).json({
      success: true,
      message: "Password updated successfully",
    });
  } catch (err) {
    next(err);
  }
};

export const SearchUser: RequestHandler = async (req, res, next) => {
  try {
    const query = req.query.q;

    if (typeof query !== "string" || !query.trim()) {
      return res.status(400).json({
        success: false,
        message: "Search query is required",
      });
    }

    const users = await findUser(query.trim());

    return res.status(200).json({
      success: true,
      message: "Users fetched successfully",
      results: users.length,
      data: users,
    });
  } catch (err) {
    next(err);
  }
};
