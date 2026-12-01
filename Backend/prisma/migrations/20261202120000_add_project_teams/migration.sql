-- Add a first-class activity entity for project team changes.
ALTER TYPE "ActivityEntityType" ADD VALUE 'TEAM';

-- CreateTable
CREATE TABLE "ProjectTeam" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "leadUserId" UUID,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ProjectTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectTeamMember" (
    "teamId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectTeamMember_pkey" PRIMARY KEY ("teamId", "userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectTeam_projectId_name_key"
ON "ProjectTeam"("projectId", "name");

-- CreateIndex
CREATE INDEX "ProjectTeam_projectId_createdAt_idx"
ON "ProjectTeam"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectTeam_leadUserId_idx"
ON "ProjectTeam"("leadUserId");

-- CreateIndex
CREATE INDEX "ProjectTeamMember_userId_idx"
ON "ProjectTeamMember"("userId");

-- AddForeignKey
ALTER TABLE "ProjectTeam"
ADD CONSTRAINT "ProjectTeam_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "Project"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectTeam"
ADD CONSTRAINT "ProjectTeam_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectTeam"
ADD CONSTRAINT "ProjectTeam_leadUserId_fkey"
FOREIGN KEY ("leadUserId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectTeamMember"
ADD CONSTRAINT "ProjectTeamMember_teamId_fkey"
FOREIGN KEY ("teamId") REFERENCES "ProjectTeam"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectTeamMember"
ADD CONSTRAINT "ProjectTeamMember_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
