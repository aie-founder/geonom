import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSetLocalRlsStatements,
  assertSafeRlsIdentifier,
} from '../src/modules/db/prisma-rls';

test('M8.4 RLS SQL migrations enforce ENABLE + FORCE ROW LEVEL SECURITY and standardize app.tenant_id', () => {
  const m1 = fs.readFileSync(
    path.resolve('prisma/migrations/0001_init/migration.sql'),
    'utf8',
  );
  const m2 = fs.readFileSync(
    path.resolve('prisma/migrations/0002_rls_hardening/migration.sql'),
    'utf8',
  );

  assert.ok(m1.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(m1.includes('FORCE ROW LEVEL SECURITY'));
  assert.ok(m2.includes('FORCE ROW LEVEL SECURITY'));
  assert.ok(m2.includes("current_setting('app.tenant_id', true)"));
  assert.ok(m2.includes("current_setting('app.user_id', true)"));
  assert.ok(m2.includes('is_network_admin_session()'));
  assert.ok(m2.includes("'audit_events'"));
  assert.ok(m2.includes("'articles'"));
});

test('M8.4 prisma-rls helper blocks injection attempts and produces safe SET LOCAL config calls', () => {
  const built = buildSetLocalRlsStatements({
    tenantId: 'ten_business_pilot',
    userId: 'usr_owner_1',
    isNetworkAdmin: false,
  });

  assert.equal(built.tenantId, 'ten_business_pilot');
  assert.equal(built.userId, 'usr_owner_1');
  assert.equal(built.networkAdmin, 'false');
  assert.equal(built.statements.length, 4);
  assert.ok(built.statements[0].includes("set_config('app.tenant_id', 'ten_business_pilot', true)"));

  assert.throws(
    () => assertSafeRlsIdentifier("ten_a'; DROP TABLE articles; --", 'tenant_id'),
    /INVALID_RLS_TENANT_ID/,
  );
});
