/*
  Warnings:

  - A unique constraint covering the columns `[appId,date,territory,pageTitle,sourceType]` on the table `StoreFunnelPageDay` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "StoreFunnelPageDay_appId_date_territory_pageTitle_key";

-- AlterTable
ALTER TABLE "StoreFunnelPageDay" ADD COLUMN     "sourceType" TEXT NOT NULL DEFAULT 'all';

-- CreateIndex
CREATE UNIQUE INDEX "StoreFunnelPageDay_appId_date_territory_pageTitle_sourceTyp_key" ON "StoreFunnelPageDay"("appId", "date", "territory", "pageTitle", "sourceType");
