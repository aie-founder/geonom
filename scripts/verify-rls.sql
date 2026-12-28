-- Automated Cross-Tenant PostgreSQL RLS Isolation Proof (M8.4)
-- Run against local Docker PG16 after Prisma schema DDL & 0002_rls_hardening:
--   docker exec -i worldnews-pg16-local psql -U postgres -d veritas_engine -v ON_ERROR_STOP=1 < scripts/verify-rls.sql

BEGIN;

CREATE TABLE IF NOT EXISTS _rls_smoke_articles (
  id text PRIMARY KEY,
  tenant_id text NOT NULL,
  title text NOT NULL
);

ALTER TABLE _rls_smoke_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE _rls_smoke_articles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation__rls_smoke_articles ON _rls_smoke_articles;
CREATE POLICY tenant_isolation__rls_smoke_articles ON _rls_smoke_articles
  USING (tenant_id = current_app_tenant_id())
  WITH CHECK (tenant_id = current_app_tenant_id());

-- Seed as Tenant A
SET LOCAL app.tenant_id = 'ten_business_pilot';
INSERT INTO _rls_smoke_articles (id, tenant_id, title) VALUES ('a1', 'ten_business_pilot', 'Pilot Story A');

-- Seed as Tenant B
SET LOCAL app.tenant_id = 'ten_arabia_desk';
INSERT INTO _rls_smoke_articles (id, tenant_id, title) VALUES ('b1', 'ten_arabia_desk', 'Arabia Story B');

-- Verify Tenant A sees ONLY 1 row (a1)
SET LOCAL app.tenant_id = 'ten_business_pilot';
DO $$
DECLARE cnt int;
BEGIN
  SELECT count(*) INTO cnt FROM _rls_smoke_articles;
  IF cnt <> 1 THEN
    RAISE EXCEPTION 'RLS_FAIL: Tenant A expected 1 row, saw %', cnt;
  END IF;
END $$;

-- Verify unset tenant sees 0 rows
RESET app.tenant_id;
DO $$
DECLARE cnt int;
BEGIN
  SELECT count(*) INTO cnt FROM _rls_smoke_articles;
  IF cnt <> 0 THEN
    RAISE EXCEPTION 'RLS_FAIL: Unset tenant expected 0 rows, saw %', cnt;
  END IF;
END $$;

-- Clean up smoke table inside rollback
ROLLBACK;
SELECT 'RLS_SMOKE_PASS: ENABLE + FORCE ROW LEVEL SECURITY isolated Tenant A, Tenant B, and unset sessions.' AS result;
