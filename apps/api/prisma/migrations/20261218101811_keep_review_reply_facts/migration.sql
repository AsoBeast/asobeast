-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "firstRepliedAt" TIMESTAMP(3),
ADD COLUMN     "firstReviewedAt" TIMESTAMP(3),
ADD COLUMN     "scoreAtReply" INTEGER;

UPDATE "Review"
SET "firstReviewedAt" = CASE WHEN "reviewedAt" <= "createdAt" THEN "reviewedAt" END,
    "firstRepliedAt" = CASE WHEN "reviewedAt" <= "repliedAt" THEN "repliedAt" END,
    "scoreAtReply" = CASE WHEN "reviewedAt" <= "repliedAt" THEN "score" END
WHERE "reviewedAt" <= "createdAt" OR "reviewedAt" <= "repliedAt";
