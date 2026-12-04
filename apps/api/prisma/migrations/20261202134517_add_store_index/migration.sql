CREATE TABLE "StoreIndexDay" (
    "store" "Store" NOT NULL,
    "country" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "method" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "shareAbove80" DOUBLE PRECISION,
    "leadingAppShare" DOUBLE PRECISION,
    "valueWithoutLeadingApp" DOUBLE PRECISION,
    "sourceShift" DOUBLE PRECISION,
    "meanDistance" DOUBLE PRECISION,
    "medianGapHours" DOUBLE PRECISION,
    "expected" INTEGER NOT NULL,
    "checked" INTEGER NOT NULL,
    "scored" INTEGER NOT NULL,
    "shortLists" INTEGER NOT NULL,
    "baselined" INTEGER NOT NULL,
    "inherited" INTEGER NOT NULL,
    "skipped" TEXT,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreIndexDay_pkey" PRIMARY KEY ("store","country","day","method")
);

CREATE TABLE "SearchSourceEpoch" (
    "store" "Store" NOT NULL,
    "source" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchSourceEpoch_pkey" PRIMARY KEY ("store","firstSeenAt")
);

GRANT SELECT, INSERT, UPDATE, DELETE ON "StoreIndexDay" TO asobeast_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "SearchSourceEpoch" TO asobeast_app;
