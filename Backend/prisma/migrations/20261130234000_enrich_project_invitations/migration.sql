ALTER TABLE "Invitation"
ADD COLUMN "role" "ProjectRole" NOT NULL DEFAULT 'MEMBER',
ADD COLUMN "title" VARCHAR(120) NOT NULL DEFAULT 'Project invitation',
ADD COLUMN "message" TEXT;
