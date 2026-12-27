import assert from 'node:assert/strict';
import test from 'node:test';
import { AuditLogger } from '../src/modules/audit/logger';
import { TenantScopedRepository } from '../src/modules/db/repository';
import { EditorialCmsStore, validateMediaAssetForPublish } from '../src/modules/editorial/cms-store';
import { hasTenantPermission, type AuthContext } from '../src/modules/auth/rbac';

function makeFresh() {
  const audit = new AuditLogger();
  const repo = new TenantScopedRepository(undefined, audit);
  const cms = new EditorialCmsStore(repo, audit);
  return { audit, repo, cms };
}

test('M5 full editorial lifecycle IDEA -> ASSIGNED -> RESEARCHING -> DRAFT -> SUBMITTED -> FACT_CHECK -> EDITOR_REVIEW -> APPROVED -> PUBLISHED -> CORRECTED -> RETRACTED', () => {
  const { cms, audit } = makeFresh();

  const created = cms.createArticle({
    tenantId: 'ten_business_pilot',
    title: 'Treasury Settlement Window Review',
    deck: 'Reviewing clearing deadlines across cross-border settlement participants.',
    categorySlug: 'markets',
    contentType: 'ORIGINAL',
    riskLevel: 'LOW',
    initialStatus: 'IDEA',
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Initial pitch paragraph for review.' }],
    conflictDisclosure: 'No financial holdings declared.',
    authorUserId: 'usr_pilot_reporter',
    authorName: 'Business Desk Reporter',
    authorRole: 'REPORTER',
  });

  // Direct IDEA -> PUBLISHED jump must be rejected
  assert.throws(
    () =>
      cms.transitionStatus({
        tenantId: 'ten_business_pilot',
        articleId: created.article.id,
        toStatus: 'PUBLISHED',
        actorUserId: 'usr_pilot_editor',
      }),
    /INVALID_TRANSITION/,
  );

  const steps = ['ASSIGNED', 'RESEARCHING', 'DRAFT', 'SUBMITTED', 'FACT_CHECK', 'EDITOR_REVIEW', 'APPROVED', 'PUBLISHED'] as const;
  for (const status of steps) {
    const updated = cms.transitionStatus({
      tenantId: 'ten_business_pilot',
      articleId: created.article.id,
      toStatus: status,
      actorUserId: 'usr_pilot_editor',
    });
    assert.equal(updated.status, status);
  }

  const corrected = cms.issueCorrectionNotice({
    tenantId: 'ten_business_pilot',
    articleId: created.article.id,
    type: 'CORRECTION',
    reason: 'Corrected settlement cut-off timezone from CET to UTC.',
    publicSummary: 'Correction: Settlement window timestamp is stated in UTC.',
    previousText: '16:00 CET',
    correctedText: '15:00 UTC',
    actorUserId: 'usr_pilot_editor',
    actorName: 'Editor-in-Chief',
    actorRole: 'EDITOR_IN_CHIEF',
  });
  assert.equal(corrected.article.status, 'CORRECTED');
  assert.equal(cms.listCorrections('ten_business_pilot', created.article.id).length, 1);

  const retracted = cms.issueCorrectionNotice({
    tenantId: 'ten_business_pilot',
    articleId: created.article.id,
    type: 'RETRACTION',
    reason: 'Preliminary memo was superseded prior to official publication.',
    publicSummary: 'Retraction: This article has been withdrawn pending final filing.',
    actorUserId: 'usr_pilot_editor',
    actorName: 'Editor-in-Chief',
    actorRole: 'EDITOR_IN_CHIEF',
  });
  assert.equal(retracted.article.status, 'RETRACTED');
  assert.equal(audit.verifyChain().valid, true);
});

test('M5 immutable revision history and non-destructive restore', () => {
  const { cms } = makeFresh();
  const created = cms.createArticle({
    tenantId: 'ten_business_pilot',
    title: 'Initial Headline v1',
    deck: 'Original standfirst describing pilot draft.',
    categorySlug: 'trade',
    contentType: 'ANALYSIS',
    riskLevel: 'LOW',
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Version one body copy.' }],
    conflictDisclosure: 'None declared.',
    authorUserId: 'usr_pilot_reporter',
    authorName: 'Reporter',
    authorRole: 'REPORTER',
  });

  const rev2 = cms.saveRevision({
    tenantId: 'ten_business_pilot',
    articleId: created.article.id,
    title: 'Revised Headline v2',
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Version two edited copy.' }],
    summary: 'Copy edit',
    actorUserId: 'usr_pilot_editor',
    actorName: 'Editor',
  });
  assert.equal(rev2.currentVersion, 2);
  assert.equal(rev2.article.title, 'Revised Headline v2');

  const rev3 = cms.restoreRevision({
    tenantId: 'ten_business_pilot',
    articleId: created.article.id,
    targetVersion: 1,
    actorUserId: 'usr_pilot_editor',
    actorName: 'Editor',
  });
  assert.equal(rev3.currentVersion, 3);
  assert.equal(rev3.article.title, 'Initial Headline v1');
  const allRevs = cms.listRevisions('ten_business_pilot', created.article.id);
  assert.equal(allRevs.length, 3);
  assert.equal(allRevs[0].restoredFromVersion, 1);
});

test('M5 MediaRights publish gate blocks unapproved, restricted, expired, or missing-alt assets', () => {
  const { cms } = makeFresh();

  const restricted = cms.registerMediaAsset({
    tenantId: 'ten_business_pilot',
    filename: 'embargoed.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 102400,
    licenseType: 'RESTRICTED',
    creditLine: 'Wire Service',
    usageApproved: false,
    altText: '',
    actorUserId: 'usr_pilot_reporter',
  });
  const check = validateMediaAssetForPublish(restricted);
  assert.equal(check.allowed, false);
  assert.ok(check.issues.length >= 3);

  const expired = cms.registerMediaAsset({
    tenantId: 'ten_business_pilot',
    filename: 'old-licence.png',
    mimeType: 'image/png',
    sizeBytes: 102400,
    licenseType: 'LICENSED',
    creditLine: 'Archive',
    expiresAt: '2020-01-01T00:00:00Z',
    usageApproved: true,
    altText: 'Valid alt text',
    actorUserId: 'usr_pilot_editor',
  });
  assert.equal(validateMediaAssetForPublish(expired).allowed, false);

  const created = cms.createArticle({
    tenantId: 'ten_business_pilot',
    title: 'Story With Unapproved Media',
    deck: 'Testing media rights enforcement on publish gate.',
    categorySlug: 'industry',
    contentType: 'ORIGINAL',
    riskLevel: 'LOW',
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Body text.' }],
    conflictDisclosure: 'None.',
    attachedMediaIds: [restricted.id],
    authorUserId: 'usr_pilot_reporter',
    authorName: 'Reporter',
    authorRole: 'REPORTER',
  });

  cms.transitionStatus({ tenantId: 'ten_business_pilot', articleId: created.article.id, toStatus: 'SUBMITTED', actorUserId: 'usr_pilot_reporter' });
  cms.transitionStatus({ tenantId: 'ten_business_pilot', articleId: created.article.id, toStatus: 'EDITOR_REVIEW', actorUserId: 'usr_pilot_editor' });
  cms.transitionStatus({ tenantId: 'ten_business_pilot', articleId: created.article.id, toStatus: 'APPROVED', actorUserId: 'usr_pilot_editor' });

  assert.throws(
    () =>
      cms.transitionStatus({
        tenantId: 'ten_business_pilot',
        articleId: created.article.id,
        toStatus: 'PUBLISHED',
        actorUserId: 'usr_pilot_editor',
      }),
    /PUBLISH_GATE_BLOCKED/,
  );

  // Clear rights and verify publication succeeds
  cms.updateMediaRights({
    tenantId: 'ten_business_pilot',
    mediaId: restricted.id,
    licenseType: 'LICENSED',
    usageApproved: true,
    altText: 'Cleared editorial image description',
    actorUserId: 'usr_pilot_editor',
  });
  const pub = cms.transitionStatus({
    tenantId: 'ten_business_pilot',
    articleId: created.article.id,
    toStatus: 'PUBLISHED',
    actorUserId: 'usr_pilot_editor',
  });
  assert.equal(pub.status, 'PUBLISHED');
});

test('M5 MARKET_MOVING verification gate, reporter RBAC restriction, upload MIME validation, and cross-tenant isolation', () => {
  const { cms } = makeFresh();

  const mm = cms.createArticle({
    tenantId: 'ten_business_pilot',
    title: 'Major Clearing Rate Adjustment Notice',
    deck: 'High-impact market-moving coverage requiring verified evidence.',
    categorySlug: 'markets',
    contentType: 'ORIGINAL',
    riskLevel: 'MARKET_MOVING',
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Draft analysis.' }],
    conflictDisclosure: 'No holdings declared.',
    authorUserId: 'usr_pilot_reporter',
    authorName: 'Reporter',
    authorRole: 'REPORTER',
  });

  cms.transitionStatus({ tenantId: 'ten_business_pilot', articleId: mm.article.id, toStatus: 'SUBMITTED', actorUserId: 'usr_pilot_reporter' });
  cms.transitionStatus({ tenantId: 'ten_business_pilot', articleId: mm.article.id, toStatus: 'EDITOR_REVIEW', actorUserId: 'usr_pilot_editor' });
  cms.transitionStatus({ tenantId: 'ten_business_pilot', articleId: mm.article.id, toStatus: 'APPROVED', actorUserId: 'usr_pilot_editor' });

  // Blocked without VERIFIED claim
  assert.throws(
    () =>
      cms.transitionStatus({
        tenantId: 'ten_business_pilot',
        articleId: mm.article.id,
        toStatus: 'PUBLISHED',
        actorUserId: 'usr_pilot_editor',
      }),
    /MARKET_MOVING requires at least one VERIFIED claim/,
  );

  // Add claim -> still blocked until VERIFIED
  const added = cms.addClaim({
    tenantId: 'ten_business_pilot',
    articleId: mm.article.id,
    claimText: 'Official bulletin states 25 bps margin adjustment.',
    sourceTitle: 'Central Clearing Release',
    sourceUrl: 'https://www.bis.org/press/index.htm',
    evidenceNote: 'Checking Annex A',
    actorUserId: 'usr_pilot_reporter',
  });
  assert.equal(added.verificationStatus, 'NEEDS_EVIDENCE');

  // Verify claim -> now allowed to publish
  const verified = cms.updateClaimStatus({
    tenantId: 'ten_business_pilot',
    articleId: mm.article.id,
    claimId: added.claim.id,
    status: 'VERIFIED',
    reviewerUserId: 'usr_pilot_editor',
  });
  assert.equal(verified.verificationStatus, 'VERIFIED');
  assert.equal(
    cms.transitionStatus({
      tenantId: 'ten_business_pilot',
      articleId: mm.article.id,
      toStatus: 'PUBLISHED',
      actorUserId: 'usr_pilot_editor',
    }).status,
    'PUBLISHED',
  );

  // Cross-tenant isolation check
  assert.equal(cms.getArticleDetail('ten_arabia_desk', mm.article.id), null);

  // Upload session rejects disallowed MIME types
  assert.throws(
    () =>
      cms.createMediaUploadSession({
        tenantId: 'ten_business_pilot',
        filename: 'script.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 1024,
        hasGcsBucket: false,
      }),
    /UNSUPPORTED_MIME_TYPE/,
  );

  // RBAC: Reporter cannot self-publish, approve, or retract
  const reporterCtx: AuthContext = {
    userId: 'usr_pilot_reporter',
    email: 'reporter@business.worldnews.local',
    displayName: 'Reporter',
    networkRoles: [],
    tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['REPORTER'] }],
  };
  assert.equal(hasTenantPermission(reporterCtx, 'ten_business_pilot', 'article:create'), true);
  assert.equal(hasTenantPermission(reporterCtx, 'ten_business_pilot', 'article:publish'), false);
  assert.equal(hasTenantPermission(reporterCtx, 'ten_business_pilot', 'article:retract'), false);
});
