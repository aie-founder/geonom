-- WorldNews / VeritasEngine — Initial PostgreSQL Migration & Row-Level Security (RLS)
-- Generated for Stage 2 (Google Antigravity) Cloud SQL PostgreSQL deployment.
-- Every tenant-scoped table enforces strict isolation via app.current_tenant_id.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper function for PostgreSQL Row-Level Security evaluation
CREATE OR REPLACE FUNCTION current_app_tenant_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '');
$$ LANGUAGE sql STABLE;

-- Core table DDL reference (generated/synced via `prisma migrate deploy` in Stage 2)
-- Note: RLS policies below bind every tenant-scoped table to app.current_tenant_id.
-- Apply after Prisma creates tables so isolation holds at the database engine layer.

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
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
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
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
END $$;
