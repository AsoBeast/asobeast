BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'asobeast_cross_tenant') THEN
    CREATE ROLE asobeast_cross_tenant NOLOGIN;
  END IF;
END $$;

GRANT asobeast_app TO asobeast_cross_tenant;

GRANT asobeast_cross_tenant TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;

DO $$
DECLARE
  tenant_table text;
BEGIN
  FOREACH tenant_table IN ARRAY ARRAY[
    'ActionEvent', 'ActionItem', 'AiCall', 'AlertEvent', 'AlertRelay', 'App',
    'AppFolder', 'AppGroup', 'AppLocalization', 'AppSetup', 'ChartFollow',
    'EmailAlert', 'FeaturingSync', 'KeywordDiscovery', 'KeywordField',
    'KeywordFieldSync', 'KeywordInspection', 'KeywordRanking', 'ListingTarget',
    'ReviewReply', 'SnapshotScreenshot', 'StoreConnection', 'StoreFunnelDay',
    'StoreFunnelPageDay', 'StoreFunnelSearchTerm', 'StoreReportInstance',
    'StoreReportRequest', 'User', 'Webhook', 'WorkspaceInvite'
  ] LOOP
    EXECUTE format(
      'ALTER POLICY tenant_isolation ON %I TO asobeast_app
         USING ("workspaceId" = app_current_workspace())',
      tenant_table
    );
  END LOOP;

  FOREACH tenant_table IN ARRAY ARRAY[
    'AppAnnotation', 'AppSnapshot', 'AuditInsight', 'AuditScore',
    'CategoryRank', 'ChangeEvent', 'Review', 'SuggestProbe', 'TrackedKeyword'
  ] LOOP
    EXECUTE format(
      'ALTER POLICY tenant_isolation ON %1$I TO asobeast_app
         USING (EXISTS (
           SELECT 1 FROM "App" a
           WHERE a."id" = %1$I."appId"
             AND a."workspaceId" = app_current_workspace()
         ))',
      tenant_table
    );
  END LOOP;
END $$;

ALTER POLICY tenant_isolation ON "Workspace" TO asobeast_app
  USING ("id" = app_current_workspace());

ALTER POLICY tenant_isolation ON "ApiToken" TO asobeast_app
  USING (EXISTS (
    SELECT 1 FROM "User" u
    WHERE u."id" = "ApiToken"."userId"
      AND u."workspaceId" = app_current_workspace()
  ));

ALTER POLICY tenant_isolation ON "AlertDelivery" TO asobeast_app
  USING (
    EXISTS (
      SELECT 1 FROM "Webhook" w
      WHERE w."id" = "AlertDelivery"."webhookId"
        AND w."workspaceId" = app_current_workspace()
    )
    OR EXISTS (
      SELECT 1 FROM "EmailAlert" e
      WHERE e."id" = "AlertDelivery"."emailAlertId"
        AND e."workspaceId" = app_current_workspace()
    )
  );

DO $$
DECLARE
  tenant_table text;
BEGIN
  FOR tenant_table IN
    SELECT tablename FROM pg_policies
    WHERE schemaname = 'public' AND policyname = 'tenant_isolation'
  LOOP
    EXECUTE format(
      'CREATE POLICY cross_tenant ON %I TO asobeast_cross_tenant USING (true)',
      tenant_table
    );
  END LOOP;

  FOR tenant_table IN
    SELECT tablename FROM pg_policies
    WHERE schemaname = 'public' AND policyname = 'operator_only'
  LOOP
    EXECUTE format(
      'ALTER POLICY operator_only ON %I TO asobeast_cross_tenant USING (true)',
      tenant_table
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION app_enter_cross_tenant() RETURNS void
  LANGUAGE plpgsql
  SET search_path = pg_catalog
  AS $$
BEGIN
  SET LOCAL ROLE asobeast_cross_tenant;
END $$;

DROP FUNCTION app_tenancy_bypassed();

COMMIT;
