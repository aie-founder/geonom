import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from '../src/modules/auth/session';
import { AuditLogger } from '../src/modules/audit/logger';
import { hasTenantPermission } from '../src/modules/auth/rbac';
import { getEnvReadinessReport } from '../src/modules/config/env-status';
import { createSeedDatabase } from '../src/modules/db/seed';
import { resolveTenantByHostOrSlug } from '../src/modules/tenant/types';

test('individual accounts start unclaimed, lock on first-run claim, and verify scrypt passwords', () => {
  const audit = new AuditLogger();
  const auth = new AuthService(audit);

  const profiles = auth.listPublicProfiles();
  assert.ok(profiles.every((p) => !p.claimed));

  // Unclaimed account cannot log in yet
  assert.throws(() => auth.login('editor@business.worldnews.local', 'StrongPass123!'), /ACCOUNT_UNCLAIMED/);

  // Claim with user-chosen password
  const claimed = auth.claimAccount('editor@business.worldnews.local', 'StrongPass123!');
  assert.ok(claimed.token.length >= 32);
  assert.equal(claimed.user.claimed, true);

  // Double-claim is blocked
  assert.throws(() => auth.claimAccount('editor@business.worldnews.local', 'AnotherPass123!'), /ACCOUNT_ALREADY_CLAIMED/);

  // Wrong password rejected; correct password succeeds
  assert.throws(() => auth.login('editor@business.worldnews.local', 'WrongPass999!'), /INVALID_CREDENTIALS/);
  const signedIn = auth.login('editor@business.worldnews.local', 'StrongPass123!');
  const verified = auth.verifyBearerToken(`Bearer ${signedIn.token}`);
  assert.equal(verified?.email, 'editor@business.worldnews.local');

  // Revocation invalidates session immediately
  assert.equal(auth.revokeBearerToken(`Bearer ${signedIn.token}`), true);
  assert.equal(auth.verifyBearerToken(`Bearer ${signedIn.token}`), null);
});

test('cross-tenant RBAC strictly isolates Business Pilot from Arabia Desk', () => {
  const auth = new AuthService(new AuditLogger());
  const pilotEditor = auth.claimAccount('editor@business.worldnews.local', 'PilotEditor123!');
  const ctx = auth.verifyBearerToken(`Bearer ${pilotEditor.token}`)!;

  assert.equal(hasTenantPermission(ctx, 'ten_business_pilot', 'article:publish'), true);
  assert.equal(hasTenantPermission(ctx, 'ten_arabia_desk', 'article:publish'), false);
  assert.equal(hasTenantPermission(ctx, 'ten_arabia_desk', 'member:manage'), false);
});

test('invitation flow creates tenant-scoped individual user without shared passwords', () => {
  const audit = new AuditLogger();
  const auth = new AuthService(audit);
  const owner = auth.claimAccount('owner@worldnews.local', 'OwnerPass123!');

  const invite = auth.createInvitation({
    tenantId: 'ten_business_pilot',
    email: 'new.reporter@business.worldnews.local',
    roleCode: 'REPORTER',
    invitedBy: owner.user.id,
  });

  const accepted = auth.acceptInvitation({
    inviteToken: invite.inviteToken,
    displayName: 'New Desk Reporter',
    password: 'ReporterPassword123!',
  });

  assert.equal(accepted.user.email, 'new.reporter@business.worldnews.local');
  const ctx = auth.verifyBearerToken(`Bearer ${accepted.token}`)!;
  assert.equal(hasTenantPermission(ctx, 'ten_business_pilot', 'article:submit'), true);
  assert.equal(hasTenantPermission(ctx, 'ten_business_pilot', 'article:publish'), false);
  assert.equal(hasTenantPermission(ctx, 'ten_arabia_desk', 'article:submit'), false);

  // Reusing consumed invite token must fail
  assert.throws(
    () =>
      auth.acceptInvitation({
        inviteToken: invite.inviteToken,
        displayName: 'Replay',
        password: 'ReplayPassword123!',
      }),
    /INVALID_INVITATION/,
  );
});

test('audit logger chains SHA-256 hashes and detects tampering', () => {
  const audit = new AuditLogger();
  audit.append({ tenantId: 'ten_business_pilot', action: 'EVENT_ONE', resourceType: 'Article', resourceId: 'a1' });
  audit.append({ tenantId: 'ten_business_pilot', action: 'EVENT_TWO', resourceType: 'Article', resourceId: 'a2' });

  const intact = audit.verifyChain();
  assert.equal(intact.valid, true);
  assert.equal(intact.totalEvents, 2);

  // Mutate internal record directly to verify tamper detection
  const internalEvents = (audit as unknown as { events: { action: string }[] }).events;
  internalEvents[0].action = 'TAMPERED_ACTION';
  const tampered = audit.verifyChain();
  assert.equal(tampered.valid, false);
  assert.equal(tampered.brokenAtSeq, 1);
});

test('host resolver rejects suspended tenants alongside unknown and unverified hosts', () => {
  const seed = createSeedDatabase();
  const suspended = { ...seed.tenants[0], status: 'SUSPENDED' as const };
  const verifiedHost = suspended.domains[0].hostname;

  const res = resolveTenantByHostOrSlug([suspended, seed.tenants[1]], verifiedHost, undefined);
  assert.equal(res.resolved, false);
  assert.equal(res.reason, 'REJECTED_SUSPENDED_OR_INACTIVE');
});

test('env readiness report never returns secret values', () => {
  const items = getEnvReadinessReport();
  assert.ok(items.length >= 8);
  for (const item of items) {
    assert.equal(typeof item.configured, 'boolean');
    assert.equal('value' in item, false);
  }
});
