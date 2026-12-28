-- WorldNews / VeritasEngine — M8.4 RLS Hardening Migration
-- Standardizes session variables (app.tenant_id with fallback to app.current_tenant_id),
-- adds current_app_user_id(), enforces ENABLE + FORCE ROW LEVEL SECURITY on all
-- tenant-scoped tables, and adds explicit policies for nullable-tenant ops tables.

CREATE OR REPLACE FUNCTION current_app_tenant_id() RETURNS text AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.tenant_id', true), ''),
    NULLIF(current_setting('app.current_tenant_id', true), '')
  );
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION current_app_user_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION is_network_admin_session() RETURNS boolean AS $$
  SELECT COALESCE(current_setting('app.network_admin', true), 'false') = 'true';
$$ LANGUAGE sql STABLE;

DO $$
DECLARE
  tbl text;
  strict_tenant_tables text[] := ARRAY[
    'tenant_domains',
    'tenant_brands',
    'tenant_themes',
    'tenant_settings',
    'tenant_features',
    'user_tenant_memberships',
    'invitations',
    'categories',
    'tags',
    'topics',
    'author_profiles',
    'articles',
    'article_revisions',
    'article_translations',
    'article_blocks',
    'article_authors',
    'assignments',
    'editorial_comments',
    'approvals',
    'entity_mentions',
    'corrections',
    'retractions',
    'embargoes',
    'sources',
    'source_policies',
    'story_clusters',
    'source_items',
    'claims',
    'evidence',
    'verification_records',
    'syndication_grants',
    'ai_agents',
    'ai_policies',
    'ai_execution_logs',
    'media_assets',
    'media_variants',
    'media_rights',
    'media_credits',
    'upload_sessions',
    'media_usages',
    'reader_profiles',
    'reader_preferences',
    'saved_stories',
    'newsletters',
    'newsletter_subscriptions',
    'notifications',
    'comments',
    'comment_reports',
    'moderation_actions',
    'subscription_plans',
    'subscriptions',
    'payment_customers',
    'payment_events',
    'ad_placements',
    'sponsors',
    'campaigns',
    'invoices',
    'provisioning_jobs',
    'integrations',
    'webhooks',
    'usage_records',
    'cost_records',
    'compliance_tasks'
  ];
  nullable_tenant_tables text[] := ARRAY[
    'audit_events',
    'incidents',
    'background_jobs',
    'deployments'
  ];
BEGIN
  FOREACH tbl IN ARRAY strict_tenant_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_%I ON %I USING (tenant_id = current_app_tenant_id()) WITH CHECK (tenant_id = current_app_tenant_id())',
        tbl, tbl
      );
    END IF;
  END LOOP;

  -- Nullable-tenant operational tables: tenant rows isolated to current tenant;
  -- NULL tenant_id rows visible/writable strictly to explicit network admin sessions.
  FOREACH tbl IN ARRAY nullable_tenant_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS nullable_tenant_isolation_%I ON %I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY nullable_tenant_isolation_%I ON %I USING (tenant_id = current_app_tenant_id() OR (tenant_id IS NULL AND is_network_admin_session())) WITH CHECK (tenant_id = current_app_tenant_id() OR (tenant_id IS NULL AND is_network_admin_session()))',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;
