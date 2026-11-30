import { prisma } from "../../prisma";
import bcpt from "bcryptjs";
import type { Prisma } from "../../../generated/prisma/client";

export class AuthServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
  ) {
    super(message);

    this.name = "AuthServiceError";
  }
}

interface UpdateUserInput {
  userId: string;
  name?: string;
  avatarUrl?: string | null;
}

interface UpdatePasswordInput {
  userId: string;
  Opassword: string;
  Npassword: string;
}

export const UpdateUser = async ({
  userId,
  name,
  avatarUrl,
}: UpdateUserInput) => {
  const user = await prisma.user.update({
    where: {
      id: userId,
    },
    data: {
      ...(name !== undefined && { name }),
      ...(avatarUrl !== undefined && { avatarUrl }),
    },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return user;
};

export const UpdateUserAvatar = async ({
  userId,
  avatarUrl,
}: {
  userId: string;
  avatarUrl: string | null;
}) => {
  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarUrl: true },
  });

  if (!currentUser) {
    throw new AuthServiceError("User not found", 404, "USER_NOT_FOUND");
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: { avatarUrl },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return { user, previousAvatarUrl: currentUser.avatarUrl };
};

export const UpdatePassword = async ({
  userId,
  Opassword,
  Npassword,
}: UpdatePasswordInput) => {
  // 1. Find the user in the database
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AuthServiceError("User not found", 404, "USER_NOT_FOUND");
  }

  // 2. Verify the current password
  const isPasswordCorrect = await bcpt.compare(Opassword, user.passwordHash);

  if (!isPasswordCorrect) {
    throw new AuthServiceError(
      "Incorrect current password",
      400,
      "INVALID_CURRENT_PASSWORD",
    );
  }

  // 3. Prevent using the same password again
  const isSamePassword = await bcpt.compare(Npassword, user.passwordHash);

  if (isSamePassword) {
    throw new AuthServiceError(
      "New password must be different",
      400,
      "SAME_PASSWORD",
    );
  }

  // 4. Hash the new password before storing it
  const passwordHash = await bcpt.hash(Npassword, 12);

  // 5. Update the password in the database
  const updatedUser = await prisma.user.update({
    where: { id: userId },

    data: {
      passwordHash,
    },
  });

  return updatedUser;
};

export const SearchUser = async (query: string) => {
  const normalizedQuery = query.trim();
  const isUUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalizedQuery);

  const select = {
    id: true,
    name: true,
    email: true,
    avatarUrl: true,
  } as const;

  // Prioritize names and email addresses that begin with the query. This
  // makes short searches such as "aru" return Arun before unrelated matches
  // that merely contain those characters later in the name or email.
  const prefixConditions: Prisma.UserWhereInput[] = [
    { name: { startsWith: normalizedQuery, mode: "insensitive" } },
    { email: { startsWith: normalizedQuery, mode: "insensitive" } },
  ];
  if (isUUID) prefixConditions.push({ id: normalizedQuery });

  const prefixUsers = await prisma.user.findMany({
    where: { OR: prefixConditions },
    select,
    orderBy: { name: "asc" },
    take: 10,
  });

  if (prefixUsers.length >= 10) return prefixUsers;

  const containsConditions: Prisma.UserWhereInput[] = [
    { name: { contains: normalizedQuery, mode: "insensitive" } },
    { email: { contains: normalizedQuery, mode: "insensitive" } },
  ];
  if (isUUID) containsConditions.push({ id: normalizedQuery });

  const remainingUsers = await prisma.user.findMany({
    where: {
      AND: [
        { OR: containsConditions },
        { id: { notIn: prefixUsers.map((person) => person.id) } },
      ],
    },
    select,
    orderBy: { name: "asc" },
    take: 10 - prefixUsers.length,
  });

  return [...prefixUsers, ...remainingUsers];
};
