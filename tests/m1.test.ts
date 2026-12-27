import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSeedDatabase } from '../src/modules/db/seed';
import { TenantScopedRepository } from '../src/modules/db/repository';
import { SCHEMA_ENTITY_CATALOG } from '../src/modules/db/schema-catalog';
import {
  canTransitionTenantStatus,
  resolveTenantByHostOrSlug,
} from '../src/modules/tenant/types';
import {
  canTransitionEditorialStatus,
  deduplicateSourceItems,
} from '../src/modules/editorial/state-machine';
import { ROLE_DEFINITIONS, hasTenantPermission } from '../src/modules/auth/rbac';
import { evaluateAiPublishPolicy } from '../src/modules/ai/policy-engine';
import { isSafeExternalSourceUrl } from '../src/modules/ingestion/source-policy';
import {
  convertCurrency,
  renderNewsletterDigestHtml,
} from '../src/modules/widgets/ports';

test('prisma/schema.prisma declares every entity in SCHEMA_ENTITY_CATALOG', () => {
  const schemaText = fs.readFileSync(path.resolve('prisma/schema.prisma'), 'utf8');
  const modelMatches = Array.from(schemaText.matchAll(/^model\s+(\w+)\s+\{/gm)).map((m) => m[1]);
  const modelSet = new Set(modelMatches);

  for (const meta of SCHEMA_ENTITY_CATALOG) {
    assert.ok(modelSet.has(meta.name), `Missing Prisma model for catalog entity: ${meta.name}`);
  }
  assert.equal(
    modelMatches.length,
    SCHEMA_ENTITY_CATALOG.length,
    'Catalog count must match prisma/schema.prisma model count exactly',
  );
});

test('seed creates Business News Pilot (LTR) and Arabia Business Desk (RTL) with strict isolation', () => {
  const seed = createSeedDatabase();
  const repo = new TenantScopedRepository(seed);

  const pilot = repo.getTenantBySlug('business-pilot');
  const arabia = repo.getTenantBySlug('arabia-business-desk');
  assert.ok(pilot && pilot.isReferencePilot && pilot.localeProfile.direction === 'LTR');
  assert.ok(arabia && arabia.localeProfile.direction === 'RTL');

  const pilotArticles = repo.listArticlesByTenant(pilot.id);
  const arabiaArticles = repo.listArticlesByTenant(arabia.id);
  assert.ok(pilotArticles.length > 0);
  assert.ok(arabiaArticles.length > 0);
  assert.ok(pilotArticles.every((a) => a.tenantId === pilot.id));
  assert.ok(arabiaArticles.every((a) => a.tenantId === arabia.id));
});

test('host resolver accepts verified active/staging hosts and rejects unknown hosts', () => {
  const seed = createSeedDatabase();
  const verifiedHost = seed.tenants[0].domains[0].hostname;

  const ok = resolveTenantByHostOrSlug(seed.tenants, verifiedHost, undefined);
  assert.equal(ok.resolved, true);
  assert.equal(ok.tenant?.id, seed.tenants[0].id);

  const unknown = resolveTenantByHostOrSlug(seed.tenants, 'rogue.attacker.invalid', undefined);
  assert.equal(unknown.resolved, false);
  assert.equal(unknown.reason, 'REJECTED_UNKNOWN_HOST');

  const pendingDnsHost = seed.tenants[1].domains[0].hostname;
  const unverified = resolveTenantByHostOrSlug(seed.tenants, pendingDnsHost, undefined);
  assert.equal(unverified.resolved, false);
});

test('tenant and editorial state machines enforce valid transitions', () => {
  assert.equal(canTransitionTenantStatus('DRAFT', 'PENDING_VERIFICATION'), true);
  assert.equal(canTransitionTenantStatus('DRAFT', 'ACTIVE'), false);
  assert.equal(canTransitionEditorialStatus('DRAFT', 'SUBMITTED'), true);
  assert.equal(canTransitionEditorialStatus('DRAFT', 'PUBLISHED'), false);
  assert.equal(canTransitionEditorialStatus('PUBLISHED', 'CORRECTED'), true);
});

test('RBAC covers all 5 network + 12 tenant actors and denies cross-tenant access', () => {
  const networkCount = ROLE_DEFINITIONS.filter((r) => r.scope === 'NETWORK').length;
  const tenantCount = ROLE_DEFINITIONS.filter((r) => r.scope === 'TENANT').length;
  assert.equal(networkCount, 5);
  assert.equal(tenantCount, 12);

  const reporterCtx = {
    userId: 'u_rep',
    email: 'reporter@example.org',
    displayName: 'Reporter',
    networkRoles: [],
    tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['REPORTER'] as const }],
  };
  assert.equal(
    hasTenantPermission({ ...reporterCtx, tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['REPORTER'] }] }, 'ten_business_pilot', 'article:submit'),
    true,
  );
  assert.equal(
    hasTenantPermission({ ...reporterCtx, tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['REPORTER'] }] }, 'ten_business_pilot', 'article:publish'),
    false,
  );
  assert.equal(
    hasTenantPermission({ ...reporterCtx, tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['REPORTER'] }] }, 'ten_arabia_desk', 'article:submit'),
    false,
  );
});

test('AI policy engine enforces kill-switch hierarchy and escalates market-moving content', () => {
  const basePolicy = {
    id: 'p1',
    tenantId: 'ten_business_pilot',
    contentClass: 'ROUTINE_BULLETIN',
    maxRiskLevel: 'LOW' as const,
    allowAutoPublish: true,
    requireHumanReview: false,
    minEvidenceSources: 1,
    rateLimitPerHour: 10,
  };

  const allowed = evaluateAiPublishPolicy({
    tenantId: 'ten_business_pilot',
    agentId: 'a1',
    contentClass: 'ROUTINE_BULLETIN',
    riskLevel: 'LOW',
    evidenceSourceCount: 2,
    isMarketMoving: false,
    policy: basePolicy,
    killSwitches: [],
  });
  assert.equal(allowed.decision, 'ALLOW_AUTO_PUBLISH');

  const escalated = evaluateAiPublishPolicy({
    tenantId: 'ten_business_pilot',
    agentId: 'a1',
    contentClass: 'ROUTINE_BULLETIN',
    riskLevel: 'LOW',
    evidenceSourceCount: 2,
    isMarketMoving: true,
    policy: basePolicy,
    killSwitches: [],
  });
  assert.equal(escalated.decision, 'ESCALATE_TO_HUMAN');

  const blocked = evaluateAiPublishPolicy({
    tenantId: 'ten_business_pilot',
    agentId: 'a1',
    contentClass: 'ROUTINE_BULLETIN',
    riskLevel: 'LOW',
    evidenceSourceCount: 2,
    isMarketMoving: false,
    policy: basePolicy,
    killSwitches: [
      {
        id: 'ks_g',
        networkId: 'net_1',
        tenantId: null,
        agentId: null,
        scope: 'GLOBAL',
        engaged: true,
        reason: 'Manual editorial halt',
        changedBy: 'u_owner',
        updatedAt: '2026-12-27T05:00:00Z',
      },
    ],
  });
  assert.equal(blocked.decision, 'BLOCK_KILL_SWITCH');
  assert.equal(blocked.blockingSwitchScope, 'GLOBAL');
});

test('source URL validation blocks private/SSRF hosts and deduplicates items cleanly', () => {
  assert.equal(isSafeExternalSourceUrl('https://www.bis.org/press/index.htm').valid, true);
  assert.equal(isSafeExternalSourceUrl('http://127.0.0.1:8080/internal').valid, false);
  assert.equal(isSafeExternalSourceUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(isSafeExternalSourceUrl('javascript:alert(1)').valid, false);

  const deduped = deduplicateSourceItems([
    { sourceId: null, externalUrl: 'https://example.com/1', headline: 'Skip null source' },
    { sourceId: 's1', externalUrl: 'https://example.com/2', headline: 'Central Bank Update' },
    { sourceId: 's1', externalUrl: 'https://example.com/2/', headline: 'Central Bank Update' },
    { sourceId: 's2', externalUrl: 'https://example.com/3', headline: 'Trade Report' },
  ]);
  assert.equal(deduped.length, 2);
});

test('ported Global-News widgets escape HTML and compute FX conversions accurately', () => {
  const html = renderNewsletterDigestHtml({
    publicationName: 'Business Ledger',
    editionTitle: 'Morning Brief <script>alert(1)</script>',
    direction: 'LTR',
    items: [
      {
        title: 'Market Open',
        url: 'javascript:alert(1)',
        summary: 'Summary text',
        category: 'Markets',
        publishedAt: '2026-12-27',
      },
    ],
  });
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('javascript:'), false);
  assert.equal(html.includes('&lt;script&gt;'), true);

  const eur = convertCurrency(1000, 'USD', 'EUR');
  assert.ok(eur > 900 && eur < 950);
});
