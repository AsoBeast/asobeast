-- CreateIndex
CREATE INDEX CONCURRENTLY "SerpEntry_top_ten_idx" ON "SerpEntry"("keywordId", "date", "position") INCLUDE ("storeAppId") WHERE "position" <= 10;
