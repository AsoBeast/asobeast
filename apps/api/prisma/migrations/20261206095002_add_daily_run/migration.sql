-- CreateTable
CREATE TABLE "DailyRun" (
    "date" DATE NOT NULL,
    "claimedBy" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "fannedOutAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "DailyRun_pkey" PRIMARY KEY ("date")
);

GRANT SELECT, INSERT, UPDATE, DELETE ON "DailyRun" TO asobeast_app;
