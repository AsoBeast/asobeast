-- AlterTable
ALTER TABLE "App" ADD COLUMN     "folderId" TEXT;

-- CreateTable
CREATE TABLE "AppFolder" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppFolder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppFolder_workspaceId_idx" ON "AppFolder"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "AppFolder_workspaceId_name_key" ON "AppFolder"("workspaceId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "AppFolder_id_workspaceId_key" ON "AppFolder"("id", "workspaceId");

-- AddForeignKey
ALTER TABLE "AppFolder" ADD CONSTRAINT "AppFolder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "App" ADD CONSTRAINT "App_folderId_workspaceId_fkey" FOREIGN KEY ("folderId", "workspaceId") REFERENCES "AppFolder"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON "AppFolder" TO asobeast_app;

ALTER TABLE "AppFolder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppFolder" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AppFolder"
  USING (app_tenancy_bypassed() OR "workspaceId" = app_current_workspace());
