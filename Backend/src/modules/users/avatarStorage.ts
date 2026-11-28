import { mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const avatarDirectory = fileURLToPath(
  new URL("../../../uploads/avatars/", import.meta.url),
);

export async function ensureAvatarDirectory() {
  await mkdir(avatarDirectory, { recursive: true });
}

export async function removeStoredAvatar(avatarUrl: string | null | undefined) {
  const prefix = "/uploads/avatars/";
  if (!avatarUrl?.startsWith(prefix)) return;

  const filename = avatarUrl.slice(prefix.length);
  if (!filename || path.basename(filename) !== filename) return;

  try {
    await unlink(path.join(avatarDirectory, filename));
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }
    throw error;
  }
}
