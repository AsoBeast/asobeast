UPDATE "AppSnapshot" AS s
SET "ratingAvg" = NULL
FROM "App" AS a
WHERE a."id" = s."appId"
  AND a."store" = 'APP_STORE'
  AND s."ratingAvg" = 0
  AND s."ratingCount" = 0;

UPDATE "SerpEntry" AS e
SET "ratingAvg" = NULL
FROM "Keyword" AS k
WHERE k."id" = e."keywordId"
  AND k."store" = 'APP_STORE'
  AND e."ratingAvg" = 0
  AND e."ratingCount" = 0;
