-- AlterTable
ALTER TABLE "ChangeEvent" ADD COLUMN     "afterTextId" TEXT,
ADD COLUMN     "beforeTextId" TEXT;

-- CreateTable
CREATE TABLE "ListingText" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingText_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ListingText_appId_field_hash_key" ON "ListingText"("appId", "field", "hash");

-- CreateIndex
CREATE INDEX "ChangeEvent_beforeTextId_idx" ON "ChangeEvent"("beforeTextId");

-- CreateIndex
CREATE INDEX "ChangeEvent_afterTextId_idx" ON "ChangeEvent"("afterTextId");

-- AddForeignKey
ALTER TABLE "ListingText" ADD CONSTRAINT "ListingText_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChangeEvent" ADD CONSTRAINT "ChangeEvent_beforeTextId_fkey" FOREIGN KEY ("beforeTextId") REFERENCES "ListingText"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChangeEvent" ADD CONSTRAINT "ChangeEvent_afterTextId_fkey" FOREIGN KEY ("afterTextId") REFERENCES "ListingText"("id") ON DELETE SET NULL ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON "ListingText" TO asobeast_app;

ALTER TABLE "ListingText" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ListingText" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ListingText" TO asobeast_app
  USING (EXISTS (
    SELECT 1 FROM "App" a
    WHERE a."id" = "ListingText"."appId"
      AND a."workspaceId" = app_current_workspace()
  ));
CREATE POLICY cross_tenant ON "ListingText" TO asobeast_cross_tenant
  USING (true);
