-- AlterTable
ALTER TABLE "FeaturingSync" ADD COLUMN     "eventsDraft" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "eventsError" TEXT,
ADD COLUMN     "eventsInReview" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "eventsNextEnd" TIMESTAMP(3),
ADD COLUMN     "eventsNextStart" TIMESTAMP(3),
ADD COLUMN     "eventsReadAt" TIMESTAMP(3),
ADD COLUMN     "lastEventEnd" TIMESTAMP(3);
