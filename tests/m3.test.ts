import test from 'node:test';
import assert from 'node:assert/strict';
import { TenantScopedRepository } from '../src/modules/db/repository';
import { createSeedDatabase } from '../src/modules/db/seed';
import { AuditLogger } from '../src/modules/audit/logger';
import { PUBLICATION_SETUP_STEPS } from '../src/modules/tenant/wizard';

test('10-step Publication Setup Wizard lists all canonical BRD v2.0 steps in order', () => {
  assert.equal(PUBLICATION_SETUP_STEPS.length, 10);
  PUBLICATION_SETUP_STEPS.forEach((step, idx) => {
    assert.equal(step.step, idx + 1);
  });
});

test('idempotent tenant creation, DNS TXT verification, and provisioning drive DRAFT -> ACTIVE', () => {
  const audit = new AuditLogger();
  const repo = new TenantScopedRepository(createSeedDatabase(), audit);

  const first = repo.createTenant({
    name: 'Asia Maritime Desk',
    slug: 'asia-maritime',
    kind: 'SAAS_CUSTOMER',
    primaryCategory: 'Trade & Shipping',
    editorialMission: 'Independent maritime and port throughput journalism.',
    hostname: 'asia-maritime.worldnews.local',
    language: 'en',
    locale: 'en-SG',
    script: 'Latn',
    direction: 'LTR',
    country: 'SG',
    timezone: 'Asia/Singapore',
    currency: 'SGD',
    planCode: 'SAAS_GROWTH',
    actorUserId: 'usr_founder_owner',
    idempotencyKey: 'create-asia-maritime-01',
  });
  assert.equal(first.idempotentReplay, false);
  assert.equal(first.tenant.status, 'DRAFT');

  // Replaying with the same idempotency key returns the identical draft tenant
  const replay = repo.createTenant({
    name: 'Asia Maritime Desk',
    slug: 'asia-maritime',
    kind: 'SAAS_CUSTOMER',
    primaryCategory: 'Trade & Shipping',
    editorialMission: 'Independent maritime and port throughput journalism.',
    hostname: 'asia-maritime.worldnews.local',
    language: 'en',
    locale: 'en-SG',
    script: 'Latn',
    direction: 'LTR',
    country: 'SG',
    timezone: 'Asia/Singapore',
    currency: 'SGD',
    planCode: 'SAAS_GROWTH',
    actorUserId: 'usr_founder_owner',
    idempotencyKey: 'create-asia-maritime-01',
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.tenant.id, first.tenant.id);

  // Provisioning before DNS verification must fail
  assert.throws(
    () =>
      repo.provisionTenant({
        tenantId: first.tenant.id,
        idempotencyKey: 'prov-before-dns',
        targetStatus: 'ACTIVE',
        actorUserId: 'usr_founder_owner',
      }),
    /DOMAIN_UNVERIFIED/,
  );

  // Wrong DNS TXT token fails; exact token succeeds
  const badVerify = repo.verifyTenantDomain({
    tenantId: first.tenant.id,
    providedToken: 'wrong-token',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(badVerify.verified, false);

  const expectedToken = first.tenant.domains[0].verificationToken;
  const goodVerify = repo.verifyTenantDomain({
    tenantId: first.tenant.id,
    providedToken: expectedToken,
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(goodVerify.verified, true);
  assert.equal(goodVerify.tenant.status, 'PENDING_VERIFICATION');

  // Idempotent provisioning drives tenant to ACTIVE
  const prov1 = repo.provisionTenant({
    tenantId: first.tenant.id,
    idempotencyKey: 'prov-asia-maritime-active',
    targetStatus: 'ACTIVE',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(prov1.idempotentReplay, false);
  assert.equal(prov1.tenant.status, 'ACTIVE');
  assert.equal(prov1.tenant.wizardStepCompleted, 10);

  const prov2 = repo.provisionTenant({
    tenantId: first.tenant.id,
    idempotencyKey: 'prov-asia-maritime-active',
    targetStatus: 'ACTIVE',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(prov2.idempotentReplay, true);
  assert.equal(prov2.job.id, prov1.job.id);

  // Suspend and reactivate lifecycle check
  const suspended = repo.setTenantSuspended({
    tenantId: first.tenant.id,
    suspended: true,
    reason: 'Routine audit hold',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(suspended.status, 'SUSPENDED');

  const reactivated = repo.setTenantSuspended({
    tenantId: first.tenant.id,
    suspended: false,
    reason: 'Hold cleared',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(reactivated.status, 'ACTIVE');

  assert.equal(audit.verifyChain().valid, true);
});

test('kill-switch toggles and compliance operator-marked completion record audit trails', () => {
  const audit = new AuditLogger();
  const repo = new TenantScopedRepository(createSeedDatabase(), audit);

  const engaged = repo.toggleKillSwitch({
    scope: 'GLOBAL',
    tenantId: null,
    agentId: null,
    engaged: true,
    reason: 'Breaking incident review',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(engaged.engaged, true);

  const released = repo.toggleKillSwitch({
    scope: 'GLOBAL',
    tenantId: null,
    agentId: null,
    engaged: false,
    reason: 'Incident cleared',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(released.engaged, false);

  const tasks = repo.listComplianceTasksByTenant('ten_business_pilot');
  const pending = tasks.find((t) => t.status === 'PENDING')!;
  const updated = repo.markComplianceTaskComplete({
    tenantId: 'ten_business_pilot',
    taskId: pending.id,
    evidenceNote: 'Licence addendum stored in legal archive ref #D8-01',
    actorUserId: 'usr_founder_owner',
  });
  assert.equal(updated.status, 'OPERATOR_MARKED_COMPLETE');
  assert.ok(updated.evidenceNote.includes('does not constitute legal approval'));
  assert.equal(audit.verifyChain().valid, true);
});
