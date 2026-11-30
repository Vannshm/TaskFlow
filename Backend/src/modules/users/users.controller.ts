import type { RequestHandler } from "express";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  UpdateUser,
  UpdateUserAvatar,
  UpdatePassword,
  SearchUser as findUser,
} from "./users.service";
import {
  avatarDirectory,
  ensureAvatarDirectory,
  removeStoredAvatar,
} from "./avatarStorage";

const MAX_AVATAR_SIZE = 5 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const AVATAR_FORMATS: Record<
  string,
  { extension: string; matches: (file: Buffer) => boolean }
> = {
  "image/jpeg": {
    extension: "jpg",
    matches: (file) =>
      file.length >= 3 &&
      file[0] === 0xff &&
      file[1] === 0xd8 &&
      file[2] === 0xff,
  },
  "image/png": {
    extension: "png",
    matches: (file) =>
      file.length >= PNG_SIGNATURE.length &&
      file.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE),
  },
  "image/webp": {
    extension: "webp",
    matches: (file) =>
      file.length >= 12 &&
      file.toString("ascii", 0, 4) === "RIFF" &&
      file.toString("ascii", 8, 12) === "WEBP",
  },
};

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
      ...(normalizedAvatarUrl !== undefined
        ? { avatarUrl: normalizedAvatarUrl }
        : {}),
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

export const UploadAvatar: RequestHandler = async (req, res, next) => {
  let avatarUrl: string | null = null;
  let avatarSaved = false;

  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Choose an image file to upload",
      });
    }

    if (req.body.length > MAX_AVATAR_SIZE) {
      return res.status(413).json({
        success: false,
        message: "Profile pictures must be 5 MB or smaller",
      });
    }

    const contentType = ((req.get("content-type") ?? "").split(";")[0] ?? "")
      .trim()
      .toLowerCase();
    const format = AVATAR_FORMATS[contentType];

    if (!format || !format.matches(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Choose a valid JPG, PNG, or WebP image",
      });
    }

    await ensureAvatarDirectory();

    const filename = `${userId}-${randomUUID()}.${format.extension}`;
    avatarUrl = `/uploads/avatars/${filename}`;
    await writeFile(join(avatarDirectory, filename), req.body, { flag: "wx" });

    const { user, previousAvatarUrl } = await UpdateUserAvatar({
      userId,
      avatarUrl,
    });
    avatarSaved = true;

    await removeStoredAvatar(previousAvatarUrl).catch(() => undefined);

    return res.status(200).json({
      success: true,
      message: "Profile picture updated successfully",
      data: user,
    });
  } catch (err) {
    if (avatarUrl && !avatarSaved) {
      await removeStoredAvatar(avatarUrl).catch(() => undefined);
    }
    next(err);
  }
};

export const RemoveAvatar: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { user, previousAvatarUrl } = await UpdateUserAvatar({
      userId,
      avatarUrl: null,
    });

    await removeStoredAvatar(previousAvatarUrl).catch(() => undefined);

    return res.status(200).json({
      success: true,
      message: "Profile picture removed successfully",
      data: user,
    });
  } catch (err) {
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
