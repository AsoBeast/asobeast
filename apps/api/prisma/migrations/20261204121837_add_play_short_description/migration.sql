CREATE TABLE "PlayShortDescription" (
    "storeAppId" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayShortDescription_pkey" PRIMARY KEY ("storeAppId","country","day")
);

CREATE INDEX "PlayShortDescription_day_idx" ON "PlayShortDescription"("day");

GRANT SELECT, INSERT, UPDATE, DELETE ON "PlayShortDescription" TO asobeast_app;
