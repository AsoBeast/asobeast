-- CreateTable
CREATE TABLE "ReviewReplyTemplate" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "store" "Store",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewReplyTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReviewReplyTemplate_workspaceId_name_key" ON "ReviewReplyTemplate"("workspaceId", "name");

-- AddForeignKey
ALTER TABLE "ReviewReplyTemplate" ADD CONSTRAINT "ReviewReplyTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON "ReviewReplyTemplate" TO asobeast_app;

ALTER TABLE "ReviewReplyTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReviewReplyTemplate" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ReviewReplyTemplate" TO asobeast_app
  USING ("workspaceId" = app_current_workspace());
CREATE POLICY cross_tenant ON "ReviewReplyTemplate" TO asobeast_cross_tenant
  USING (true);
