-- CreateIndex
CREATE INDEX CONCURRENTLY "SerpEntry_date_position_idx" ON "SerpEntry"("date", "position");
