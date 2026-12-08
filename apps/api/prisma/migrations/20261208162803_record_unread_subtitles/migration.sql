-- AlterTable
ALTER TABLE "AppSnapshot" ADD COLUMN     "subtitleUnread" BOOLEAN NOT NULL DEFAULT false;

UPDATE "AppSnapshot"
SET "subtitleUnread" = ("subtitle" IS NULL AND "raw" -> 'subtitleUnread' = 'true'::jsonb),
    "raw" = "raw" - 'subtitleUnread'
WHERE "raw" ? 'subtitleUnread';
