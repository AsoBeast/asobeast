-- CreateTable
CREATE TABLE "ShelfEntry" (
    "store" "Store" NOT NULL,
    "hostStoreAppId" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "position" INTEGER NOT NULL,
    "shelf" TEXT NOT NULL,
    "listedStoreAppId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "developer" TEXT,
    "iconUrl" TEXT,
    "capturedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShelfEntry_pkey" PRIMARY KEY ("store","hostStoreAppId","country","date","position")
);

-- CreateIndex
CREATE INDEX "ShelfEntry_store_listedStoreAppId_country_date_idx" ON "ShelfEntry"("store", "listedStoreAppId", "country", "date");

GRANT SELECT, INSERT, UPDATE, DELETE ON "ShelfEntry" TO asobeast_app;

-- CreateTable
CREATE TABLE "ShelfRead" (
    "store" "Store" NOT NULL,
    "hostStoreAppId" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "size" INTEGER NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShelfRead_pkey" PRIMARY KEY ("store","hostStoreAppId","country","date")
);

GRANT SELECT, INSERT, UPDATE, DELETE ON "ShelfRead" TO asobeast_app;
