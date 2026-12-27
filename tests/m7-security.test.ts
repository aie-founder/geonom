import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AuditLogger } from '../src/modules/audit/logger';
import { AuthService } from '../src/modules/auth/session';
import { hasTenantPermission, type AuthContext } from '../src/modules/auth/rbac';
import { TenantScopedRepository } from '../src/modules/db/repository';
import { EditorialCmsStore } from '../src/modules/editorial/cms-store';
import { SourceIngestionStore } from '../src/modules/ingestion/ingestion-store';
import { AiOrchestratorService } from '../src/modules/ai/orchestrator';
import { NewsletterStore } from '../src/modules/widgets/newsletter-store';
import { isSafeExternalSourceUrl } from '../src/modules/ingestion/source-policy';
import { renderNewsletterDigestHtml } from '../src/modules/widgets/ports';
import { buildSitemapXml } from '../src/modules/seo/json-ld';
import { resolveTenantByHostOrSlug } from '../src/modules/tenant/types';

function makeStack() {
  const audit = new AuditLogger();
  const repo = new TenantScopedRepository(undefined, audit);
  const auth = new AuthService(audit);
  const cms = new EditorialCmsStore(repo, audit);
  const ingestion = new SourceIngestionStore(repo, audit);
  const ai = new AiOrchestratorService(repo, audit);
  const newsletter = new NewsletterStore(audit);
  return { audit, repo, auth, cms, ingestion, ai, newsletter };
}

test('M7 Sec 14.2: complete cross-tenant isolation across every store', async () => {
  const { repo, cms, ingestion, ai, newsletter } = makeStack();

  // Create confidential draft in Business Pilot
  const pilotDraft = cms.createArticle({
    tenantId: 'ten_business_pilot',
    title: 'Confidential Pilot Earnings Preview',
    deck: 'Must never appear inside Arabia Business Desk queries.',
    categorySlug: 'markets',
    contentType: 'ORIGINAL',
    riskLevel: 'HIGH',
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Tenant A only.' }],
    conflictDisclosure: 'None.',
    authorUserId: 'usr_pilot_reporter',
    authorName: 'Pilot Reporter',
    authorRole: 'REPORTER',
  });

  // Subscribe reader in Business Pilot
  newsletter.subscribe({
    tenantId: 'ten_business_pilot',
    email: 'reader@pilot.example',
    categories: ['markets'],
    subscribeAll: false,
    consentGranted: true,
  });

  // Run AI escalation in Business Pilot (force offline deterministic mode for unit test)
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  let run;
  try {
    run = await ai.executeRun({
      tenantId: 'ten_business_pilot',
      agentId: 'agt_research_brief',
      taskType: 'RESEARCH_BRIEF',
      riskLevel: 'MARKET_MOVING',
      isMarketMoving: true,
      evidenceSourceCount: 2,
      sourceTitle: 'Pilot Filing',
      sourceText: 'Confidential pilot filing summary.',
      actorUserId: 'usr_pilot_reporter',
    });
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
  }

  // Verify Arabia Desk sees ZERO Pilot records across every store
  assert.equal(repo.getArticleById('ten_arabia_desk', pilotDraft.article.id), null);
  assert.equal(cms.getArticleDetail('ten_arabia_desk', pilotDraft.article.id), null);
  assert.equal(cms.listRevisions('ten_arabia_desk', pilotDraft.article.id).length, 0);
  assert.equal(newsletter.listByTenant('ten_arabia_desk').length, 0);
  assert.equal(ingestion.listItems('ten_arabia_desk').length, 0);
  assert.equal(ai.listRuns('ten_arabia_desk').length, 0);
  assert.equal(ai.listEscalations('ten_arabia_desk').length, 0);
  assert.ok(run.escalationId);

  // Verify Arabia Desk cannot mutate Pilot article
  assert.throws(
    () =>
      cms.saveRevision({
        tenantId: 'ten_arabia_desk',
        articleId: pilotDraft.article.id,
        title: 'Tampered',
        summary: 'Cross-tenant attempt',
        actorUserId: 'usr_arabia_editor',
        actorName: 'Arabia Editor',
      }),
    /ARTICLE_NOT_FOUND/,
  );
});

test('M7 Sec 14.2: privilege escalation denials across roles and cross-tenant tokens', () => {
  const reporter: AuthContext = {
    userId: 'usr_pilot_reporter',
    email: 'reporter@business.worldnews.local',
    displayName: 'Reporter',
    networkRoles: [],
    tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['REPORTER'] }],
  };
  const advertiser: AuthContext = {
    userId: 'usr_adv_1',
    email: 'sales@business.worldnews.local',
    displayName: 'Sales',
    networkRoles: [],
    tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['ADVERTISER_SALES'] }],
  };
  const reader: AuthContext = {
    userId: 'usr_reader_1',
    email: 'reader@example.com',
    displayName: 'Reader',
    networkRoles: [],
    tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['SUBSCRIBER_READER'] }],
  };
  const arabiaEditor: AuthContext = {
    userId: 'usr_arabia_editor',
    email: 'editor@ar-business.worldnews.local',
    displayName: 'Arabia Editor',
    networkRoles: [],
    tenantMemberships: [{ tenantId: 'ten_arabia_desk', roles: ['EDITOR_IN_CHIEF'] }],
  };

  // Reporter cannot publish, retract, toggle kill switches, or create tenants
  for (const forbidden of ['article:publish', 'article:approve', 'article:retract', 'killswitch:tenant', 'tenant:create', 'audit:read']) {
    assert.equal(hasTenantPermission(reporter, 'ten_business_pilot', forbidden), false);
  }
  // Advertiser has zero editorial permissions
  for (const forbidden of ['article:create', 'article:edit_own', 'article:approve', 'article:publish', 'claim:verify', 'audit:read']) {
    assert.equal(hasTenantPermission(advertiser, 'ten_business_pilot', forbidden), false);
  }
  // Subscriber has zero staff permissions
  for (const forbidden of ['article:create', 'article:publish', 'media:upload', 'member:manage', 'audit:read']) {
    assert.equal(hasTenantPermission(reader, 'ten_business_pilot', forbidden), false);
  }
  // Arabia EIC has zero authority in Business Pilot
  for (const forbidden of ['article:publish', 'article:approve', 'killswitch:tenant', 'audit:read']) {
    assert.equal(hasTenantPermission(arabiaEditor, 'ten_business_pilot', forbidden), false);
  }
});

test('M7 Sec 14.2: SSRF guard blocks metadata, loopback, private IPs, and non-HTTP schemes', () => {
  const blockedUrls = [
    'http://localhost/admin',
    'http://127.0.0.1:3000/api/v1/health',
    'http://169.254.169.254/latest/meta-data/', // Cloud instance metadata endpoint
    'http://10.0.0.5/internal',
    'http://192.168.1.10/router',
    'http://172.16.0.4/service',
    'file:///etc/passwd',
    'javascript:alert(1)',
  ];
  for (const url of blockedUrls) {
    assert.equal(isSafeExternalSourceUrl(url).valid, false, `Expected SSRF block for ${url}`);
  }
  assert.equal(isSafeExternalSourceUrl('https://www.bis.org/press/index.htm').valid, true);
});

test('M7 Sec 14.2: XSS and XML escaping plus single-use invitations and revoked sessions', () => {
  const html = renderNewsletterDigestHtml({
    publicationName: '<script>alert(1)</script>',
    editionTitle: 'Edition "X"',
    direction: 'LTR',
    items: [
      {
        title: '<img src=x onerror=alert(1)>',
        url: 'https://example.com/?a=1&b=2',
        summary: 'Safe & sound <tag>',
        category: 'Markets',
        publishedAt: '2026-12-27',
      },
    ],
  });
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img src=x'), false);
  assert.ok(html.includes('&lt;script&gt;'));

  const { repo, auth } = makeStack();
  const pilot = repo.getTenantById('ten_business_pilot')!;
  const xml = buildSitemapXml(pilot, [
    {
      ...repo.listArticlesByTenant('ten_business_pilot')[0],
      slug: 'a&b<c>',
      status: 'PUBLISHED',
    },
    {
      ...repo.listArticlesByTenant('ten_business_pilot')[0],
      id: 'draft_hidden',
      slug: 'secret-draft',
      status: 'DRAFT',
    },
  ]);
  assert.equal(xml.includes('secret-draft'), false);
  assert.equal(xml.includes('<c>'), false);

  // Unclaimed login rejected; claim succeeds; logout revokes token; invitation is single-use
  assert.throws(() => auth.login('owner@worldnews.local', 'StrongPass123!'), /ACCOUNT_UNCLAIMED/);
  const claimed = auth.claimAccount('owner@worldnews.local', 'StrongPass123!');
  assert.ok(auth.verifyBearerToken(`Bearer ${claimed.token}`));
  assert.equal(auth.revokeBearerToken(`Bearer ${claimed.token}`), true);
  assert.equal(auth.verifyBearerToken(`Bearer ${claimed.token}`), null);

  const invite = auth.createInvitation({
    tenantId: 'ten_business_pilot',
    email: 'new-reporter@worldnews.local',
    roleCode: 'REPORTER',
    invitedBy: claimed.user.id,
  });
  auth.acceptInvitation({
    inviteToken: invite.inviteToken,
    displayName: 'New Reporter',
    password: 'AnotherStrongPassword1!',
  });
  assert.throws(
    () =>
      auth.acceptInvitation({
        inviteToken: invite.inviteToken,
        displayName: 'Replay',
        password: 'AnotherStrongPassword1!',
      }),
    /INVALID_INVITATION/,
  );

  // Unknown host & suspended tenant rejected
  const tenants = repo.listTenants();
  assert.equal(resolveTenantByHostOrSlug(tenants, 'evil.attacker.example', undefined).resolved, false);
  repo.setTenantSuspended({
    tenantId: 'ten_business_pilot',
    suspended: true,
    reason: 'Security incident drill',
    actorUserId: claimed.user.id,
  });
  assert.equal(
    resolveTenantByHostOrSlug(repo.listTenants(), pilot.domains[0].hostname, undefined).resolved,
    false,
  );
});

test('M7 static safety & handoff artifacts check (OpenAPI, Mermaid guide, zero dangerous sinks)', () => {
  const root = process.cwd();
  const openapi = fs.readFileSync(path.join(root, 'docs/openapi-v1.yaml'), 'utf8');
  const handoff = fs.readFileSync(path.join(root, 'docs/ARCHITECTURE_HANDOFF.md'), 'utf8');

  assert.ok(openapi.includes('openapi: 3.1.0'));
  assert.ok(openapi.includes('/api/v1/tenants/{tenantId}/ai/runs'));
  assert.ok(openapi.includes('/api/v1/tenants/{tenantId}/articles/{articleId}/corrections'));
  assert.ok(handoff.includes('```mermaid'));
  assert.ok(handoff.includes('Stage 2'));

  // Scan src/ and server.ts for forbidden client-side sinks
  const filesToScan = [
    path.join(root, 'server.ts'),
    path.join(root, 'src/App.tsx'),
    ...fs.readdirSync(path.join(root, 'src/components')).map((f) => path.join(root, 'src/components', f)),
  ];
  for (const file of filesToScan) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes('dangerouslySetInnerHTML'), false, `Found dangerouslySetInnerHTML in ${file}`);
    assert.equal(content.includes('.innerHTML'), false, `Found innerHTML in ${file}`);
    assert.equal(content.includes('localStorage.setItem'), false, `Found localStorage.setItem in ${file}`);
  }
});

test('M7 QC: NewsArticle JSON-LD correction linkage, SYNDICATED label, and dry-run policy checker', async () => {
  const { buildNewsArticleJsonLd } = await import('../src/modules/seo/json-ld');
  const { evaluateAiPublishPolicy } = await import('../src/modules/ai/policy-engine');
  const { repo, cms } = makeStack();
  const pilot = repo.getTenantById('ten_business_pilot')!;

  const syndicated = cms.createArticle({
    tenantId: pilot.id,
    title: 'Syndicated Regional Energy Outlook',
    deck: 'Licensed wire summary with clear SYNDICATED labeling and source attribution.',
    categorySlug: 'energy',
    contentType: 'SYNDICATED',
    riskLevel: 'LOW',
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Syndicated report summary.' }],
    conflictDisclosure: 'Syndicated wire content under licence.',
    authorUserId: 'usr_pilot_reporter',
    authorName: 'Desk Editor',
    authorRole: 'EDITOR_IN_CHIEF',
  });
  assert.equal(syndicated.article.contentType, 'SYNDICATED');

  const baseLd = buildNewsArticleJsonLd(pilot, syndicated.article, []);
  assert.equal(baseLd['@type'], 'NewsArticle');
  assert.equal(baseLd.articleSection, syndicated.article.categoryName);
  assert.equal('correction' in baseLd, false);

  const correctedLd = buildNewsArticleJsonLd(pilot, syndicated.article, [
    {
      id: 'cor_1',
      type: 'CORRECTION',
      publicSummary: 'Clarified barrel throughput figure.',
      issuedAt: '2026-12-27T06:00:00Z',
    },
  ]);
  assert.ok(Array.isArray((correctedLd as { correction?: unknown[] }).correction));
  assert.equal((correctedLd as { correction: { '@type': string }[] }).correction[0]['@type'], 'CorrectionComment');

  const switches = repo.listKillSwitchesForTenant(pilot.id);
  const policy = repo.listAiPoliciesByTenant(pilot.id)[0] ?? null;
  const highRiskResult = evaluateAiPublishPolicy({
    tenantId: pilot.id,
    agentId: 'agt_research_brief',
    contentClass: policy?.contentClass ?? 'GENERAL_NEWS',
    riskLevel: 'MARKET_MOVING',
    evidenceSourceCount: 3,
    isMarketMoving: true,
    policy,
    killSwitches: switches,
  });
  assert.equal(highRiskResult.decision, 'ESCALATE_TO_HUMAN');

  repo.toggleKillSwitch({
    scope: 'TENANT',
    tenantId: pilot.id,
    agentId: null,
    engaged: true,
    reason: 'QC drill',
    actorUserId: 'usr_owner',
  });
  const blockedResult = evaluateAiPublishPolicy({
    tenantId: pilot.id,
    agentId: 'agt_research_brief',
    contentClass: policy?.contentClass ?? 'GENERAL_NEWS',
    riskLevel: 'LOW',
    evidenceSourceCount: 3,
    isMarketMoving: false,
    policy,
    killSwitches: repo.listKillSwitchesForTenant(pilot.id),
  });
  assert.equal(blockedResult.decision, 'BLOCK_KILL_SWITCH');
  assert.equal(blockedResult.blockingSwitchScope, 'TENANT');
});

