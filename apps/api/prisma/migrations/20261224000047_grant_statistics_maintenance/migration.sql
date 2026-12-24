DO $$
BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    EXECUTE 'GRANT MAINTAIN ON "SerpEntry", "KeywordRanking", "KeywordMetric", "AppSnapshot" TO asobeast_cross_tenant';
  END IF;
END $$;
