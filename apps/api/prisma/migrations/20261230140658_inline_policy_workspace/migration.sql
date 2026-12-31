CREATE OR REPLACE FUNCTION app_current_workspace() RETURNS text
LANGUAGE sql STABLE
RETURN pg_catalog.current_setting('app.workspace_id', true);
