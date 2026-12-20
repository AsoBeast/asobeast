-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "storeReviewId" TEXT;

UPDATE "Review" AS review
SET "storeReviewId" = reply."storeReviewId"
FROM "ReviewReply" AS reply
WHERE reply."reviewId" = review."id" AND reply."storeReviewId" IS NOT NULL;

-- AlterTable
ALTER TABLE "ReviewReply" DROP COLUMN "storeReviewId";
