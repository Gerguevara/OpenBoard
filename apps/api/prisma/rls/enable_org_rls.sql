-- =============================================================================
-- OpenBoard Phase 7: PostgreSQL Row-Level Security (RLS) Multi-Tenant Policies
-- Enforces defense-in-depth tenant isolation when `SET LOCAL app.current_org_id`
-- is set inside database transactions. When `app.current_org_id` is unset/empty
-- (e.g., migrations, background system workers, or global auth lookup), bypasses
-- only if `app.rls_bypass = 'on'`.
-- =============================================================================

CREATE OR REPLACE FUNCTION current_tenant_org_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION is_rls_bypassed() RETURNS boolean AS $$
  SELECT COALESCE(current_setting('app.rls_bypass', true), 'off') = 'on';
$$ LANGUAGE sql STABLE;

ALTER TABLE "Project" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_tenant_isolation ON "Project";
CREATE POLICY project_tenant_isolation ON "Project"
  USING (is_rls_bypassed() OR "orgId" = current_tenant_org_id())
  WITH CHECK (is_rls_bypassed() OR "orgId" = current_tenant_org_id());

ALTER TABLE "SavedFilter" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS saved_filter_tenant_isolation ON "SavedFilter";
CREATE POLICY saved_filter_tenant_isolation ON "SavedFilter"
  USING (is_rls_bypassed() OR "orgId" = current_tenant_org_id())
  WITH CHECK (is_rls_bypassed() OR "orgId" = current_tenant_org_id());

ALTER TABLE "Attachment" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attachment_tenant_isolation ON "Attachment";
CREATE POLICY attachment_tenant_isolation ON "Attachment"
  USING (is_rls_bypassed() OR "orgId" = current_tenant_org_id())
  WITH CHECK (is_rls_bypassed() OR "orgId" = current_tenant_org_id());

ALTER TABLE "Issue" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS issue_tenant_isolation ON "Issue";
CREATE POLICY issue_tenant_isolation ON "Issue"
  USING (
    is_rls_bypassed() OR EXISTS (
      SELECT 1 FROM "Project" p
      WHERE p.id = "Issue"."projectId"
        AND p."orgId" = current_tenant_org_id()
    )
  );

ALTER TABLE "Comment" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS comment_tenant_isolation ON "Comment";
CREATE POLICY comment_tenant_isolation ON "Comment"
  USING (
    is_rls_bypassed() OR EXISTS (
      SELECT 1 FROM "Issue" i
      JOIN "Project" p ON p.id = i."projectId"
      WHERE i.id = "Comment"."issueId"
        AND p."orgId" = current_tenant_org_id()
    )
  );

ALTER TABLE "Page" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS page_tenant_isolation ON "Page";
CREATE POLICY page_tenant_isolation ON "Page"
  USING (
    is_rls_bypassed() OR EXISTS (
      SELECT 1 FROM "Project" p
      WHERE p.id = "Page"."projectId"
        AND p."orgId" = current_tenant_org_id()
    )
  );
