/**
 * M5 Editorial CMS Store — Block editor revisions, MediaAsset/MediaRights enforcement,
 * Claim/Evidence VerificationRecord checklists, role-gated lifecycle transitions,
 * and public Correction / Retraction notices with SHA-256 hash-chained AuditEvents.
 *
 * Mirrors Prisma models: Article, ArticleRevision, MediaAsset, MediaRights,
 * VerificationRecord, and CorrectionNotice (BRD v2.0 Sec 4.4, 4.5, 4.6, 4.9, 8.3).
 */

import crypto from 'node:crypto';
import {
  canTransitionEditorialStatus,
  type ArticleSummary,
  type ContentTypeLabel,
  type EditorialStatus,
  type RiskClassification,
  type VerificationStatus,
} from './state-machine';
import { defaultRepository, type TenantScopedRepository } from '../db/repository';
import { defaultAuditLogger, type AuditLogger } from '../audit/logger';

export type ArticleBlockType = 'paragraph' | 'heading' | 'quote' | 'callout' | 'bullet_list';

export interface ArticleBlock {
  id: string;
  type: ArticleBlockType;
  content: string;
  attribution?: string;
}

export interface ArticleRevisionRecord {
  id: string;
  tenantId: string;
  articleId: string;
  version: number;
  title: string;
  deck: string;
  blocks: ArticleBlock[];
  summary: string;
  authorUserId: string;
  authorName: string;
  restoredFromVersion: number | null;
  createdAt: string;
}

export type MediaLicenseType =
  | 'OWNED'
  | 'LICENSED'
  | 'CREATIVE_COMMONS'
  | 'PRESS_KIT'
  | 'FAIR_USE_PENDING'
  | 'RESTRICTED';

export interface MediaRightsRecord {
  licenseType: MediaLicenseType;
  creditLine: string;
  sourceUrl: string | null;
  expiresAt: string | null;
  territoryScope: string;
  usageApproved: boolean;
  altText: string;
  updatedByUserId: string;
  updatedAt: string;
}

export interface MediaAssetRecord {
  id: string;
  tenantId: string;
  objectKey: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string | null;
  uploadedByUserId: string;
  createdAt: string;
  rights: MediaRightsRecord;
}

export interface MediaUploadSessionRecord {
  sessionId: string;
  tenantId: string;
  objectKey: string;
  filename: string;
  mimeType: string;
  maxSizeBytes: number;
  uploadMethod: 'PUT';
  uploadEndpointHint: string;
  expiresAt: string;
  storageMode: 'stage1-simulated-session' | 'gcs-signed-url';
}

export interface VerificationClaimRecord {
  id: string;
  tenantId: string;
  articleId: string;
  claimText: string;
  sourceUrl: string;
  sourceTitle: string;
  evidenceNote: string;
  status: VerificationStatus;
  createdByUserId: string;
  reviewerUserId: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export type CorrectionNoticeType = 'UPDATE' | 'CORRECTION' | 'RETRACTION' | 'CLARIFICATION';

export interface CorrectionNoticeRecord {
  id: string;
  tenantId: string;
  articleId: string;
  articleTitle: string;
  articleSlug: string;
  type: CorrectionNoticeType;
  reason: string;
  publicSummary: string;
  previousText: string | null;
  correctedText: string | null;
  issuedByUserId: string;
  issuedByName: string;
  issuedByRole: string;
  isPublic: boolean;
  issuedAt: string;
}

export interface ArticleEditorialMeta {
  ownerUserId: string;
  attachedMediaIds: string[];
  updatedAt: string;
}

export interface ArticleDetailPayload {
  article: ArticleSummary;
  blocks: ArticleBlock[];
  currentVersion: number;
  attachedMedia: MediaAssetRecord[];
  claims: VerificationClaimRecord[];
  corrections: CorrectionNoticeRecord[];
  revisionCount: number;
}

export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export const MAX_MEDIA_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function sanitizeFilename(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base.slice(0, 80) || 'asset.jpg';
}

function deriveOverallVerificationStatus(claims: VerificationClaimRecord[]): VerificationStatus {
  if (claims.length === 0) return 'UNASSESSED';
  if (claims.some((c) => c.status === 'FALSE')) return 'FALSE';
  if (claims.some((c) => c.status === 'DISPUTED')) return 'DISPUTED';
  if (claims.some((c) => c.status === 'MISLEADING')) return 'MISLEADING';
  if (claims.every((c) => c.status === 'VERIFIED')) return 'VERIFIED';
  if (claims.some((c) => c.status === 'VERIFIED' || c.status === 'PARTIALLY_VERIFIED')) {
    return 'PARTIALLY_VERIFIED';
  }
  if (claims.some((c) => c.status === 'NEEDS_EVIDENCE')) return 'NEEDS_EVIDENCE';
  return 'UNASSESSED';
}

export interface MediaRightsValidationResult {
  allowed: boolean;
  issues: string[];
}

export function validateMediaAssetForPublish(asset: MediaAssetRecord, nowMs = Date.now()): MediaRightsValidationResult {
  const issues: string[] = [];
  const { rights } = asset;

  if (rights.licenseType === 'RESTRICTED') {
    issues.push(`"${asset.filename}" is marked RESTRICTED and cannot be published.`);
  }
  if (rights.licenseType === 'FAIR_USE_PENDING') {
    issues.push(`"${asset.filename}" has pending fair-use clearance and requires rights approval.`);
  }
  if (!rights.usageApproved) {
    issues.push(`"${asset.filename}" is not approved for publication.`);
  }
  if (!rights.creditLine.trim()) {
    issues.push(`"${asset.filename}" is missing a required credit line.`);
  }
  if (!rights.altText.trim()) {
    issues.push(`"${asset.filename}" is missing accessible alt text.`);
  }
  if (rights.expiresAt) {
    const expiry = Date.parse(rights.expiresAt);
    if (!Number.isNaN(expiry) && expiry < nowMs) {
      issues.push(`"${asset.filename}" licence expired on ${rights.expiresAt.slice(0, 10)}.`);
    }
  }

  return { allowed: issues.length === 0, issues };
}

export interface CreateArticleInput {
  tenantId: string;
  title: string;
  deck: string;
  categorySlug: string;
  contentType: ContentTypeLabel;
  riskLevel: RiskClassification;
  initialStatus?: 'IDEA' | 'DRAFT';
  blocks: ArticleBlock[];
  conflictDisclosure?: string | null;
  dataDelayNotice?: string | null;
  attachedMediaIds?: string[];
  authorUserId: string;
  authorName: string;
  authorRole: string;
}

export interface SaveArticleRevisionInput {
  tenantId: string;
  articleId: string;
  title?: string;
  deck?: string;
  categorySlug?: string;
  contentType?: ContentTypeLabel;
  riskLevel?: RiskClassification;
  conflictDisclosure?: string | null;
  dataDelayNotice?: string | null;
  blocks?: ArticleBlock[];
  attachedMediaIds?: string[];
  summary: string;
  actorUserId: string;
  actorName: string;
}

export class EditorialCmsStore {
  private readonly repo: TenantScopedRepository;
  private readonly audit: AuditLogger;
  private readonly revisions = new Map<string, ArticleRevisionRecord[]>(); // key: tenantId:articleId
  private readonly mediaAssets = new Map<string, MediaAssetRecord>();
  private readonly claims = new Map<string, VerificationClaimRecord[]>(); // key: tenantId:articleId
  private readonly corrections: CorrectionNoticeRecord[] = [];
  private readonly meta = new Map<string, ArticleEditorialMeta>(); // key: tenantId:articleId

  constructor(repo: TenantScopedRepository = defaultRepository, audit: AuditLogger = defaultAuditLogger) {
    this.repo = repo;
    this.audit = audit;
    this.seedInitialEditorialData();
  }

  private key(tenantId: string, articleId: string): string {
    return `${tenantId}:${articleId}`;
  }

  private seedInitialEditorialData() {
    const now = '2026-12-27T04:15:00Z';

    const seedMedia: MediaAssetRecord[] = [
      {
        id: 'med_pilot_exchange',
        tenantId: 'ten_business_pilot',
        objectKey: 'tenants/ten_business_pilot/media/pilot_hero_exchange.jpg',
        filename: 'pilot_hero_exchange.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 412800,
        previewUrl: '/src/assets/images/pilot_hero_exchange_1798379094772.jpg',
        uploadedByUserId: 'usr_pilot_editor',
        createdAt: now,
        rights: {
          licenseType: 'OWNED',
          creditLine: 'WorldNews Reference Pilot Archive',
          sourceUrl: null,
          expiresAt: null,
          territoryScope: 'GLOBAL',
          usageApproved: true,
          altText: 'Neoclassical central bank plaza and glass financial towers at early morning light',
          updatedByUserId: 'usr_pilot_editor',
          updatedAt: now,
        },
      },
      {
        id: 'med_pilot_port',
        tenantId: 'ten_business_pilot',
        objectKey: 'tenants/ten_business_pilot/media/pilot_trade_port.jpg',
        filename: 'pilot_trade_port.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 389120,
        previewUrl: '/src/assets/images/pilot_trade_port_1798379098459.jpg',
        uploadedByUserId: 'usr_pilot_editor',
        createdAt: now,
        rights: {
          licenseType: 'LICENSED',
          creditLine: 'Maritime Logistics Reference Library (Seed)',
          sourceUrl: 'https://www.worldbank.org/',
          expiresAt: '2028-12-31T23:59:59Z',
          territoryScope: 'GLOBAL',
          usageApproved: true,
          altText: 'Deep-water container port with gantry cranes at dusk',
          updatedByUserId: 'usr_pilot_editor',
          updatedAt: now,
        },
      },
      {
        id: 'med_pilot_pending_rights',
        tenantId: 'ten_business_pilot',
        objectKey: 'tenants/ten_business_pilot/media/semiconductor_lab_pending.jpg',
        filename: 'semiconductor_lab_pending.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 344064,
        previewUrl: '/src/assets/images/pilot_industrial_lab_1798379094203.jpg',
        uploadedByUserId: 'usr_pilot_reporter',
        createdAt: now,
        rights: {
          licenseType: 'FAIR_USE_PENDING',
          creditLine: 'Industrial Filing Desk — Pending Clearance',
          sourceUrl: null,
          expiresAt: null,
          territoryScope: 'GLOBAL',
          usageApproved: false,
          altText: 'Engineer working inside a precision semiconductor cleanroom facility',
          updatedByUserId: 'usr_pilot_reporter',
          updatedAt: now,
        },
      },
      {
        id: 'med_ar_exchange',
        tenantId: 'ten_arabia_desk',
        objectKey: 'tenants/ten_arabia_desk/media/pilot_hero_exchange_ar.jpg',
        filename: 'pilot_hero_exchange_ar.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 412800,
        previewUrl: '/src/assets/images/pilot_hero_exchange_1798379094772.jpg',
        uploadedByUserId: 'usr_arabia_editor',
        createdAt: now,
        rights: {
          licenseType: 'OWNED',
          creditLine: 'أرشيف مكتب الأعمال الإقليمي',
          sourceUrl: null,
          expiresAt: null,
          territoryScope: 'MENA',
          usageApproved: true,
          altText: 'ساحة البنك المركزي والأبراج المالية الحديثة عند الصباح الباكر',
          updatedByUserId: 'usr_arabia_editor',
          updatedAt: now,
        },
      },
    ];
    for (const asset of seedMedia) {
      this.mediaAssets.set(asset.id, asset);
    }

    const tenants = this.repo.listTenants();
    for (const tenant of tenants) {
      const articles = this.repo.listArticlesByTenant(tenant.id);
      for (const art of articles) {
        const k = this.key(tenant.id, art.id);
        const blocks: ArticleBlock[] = [
          {
            id: `blk_${art.id}_1`,
            type: 'paragraph',
            content: art.deck,
          },
          {
            id: `blk_${art.id}_2`,
            type: 'heading',
            content: art.direction === 'RTL' ? 'السياق والمصادر' : 'Context & Source Governance',
          },
          {
            id: `blk_${art.id}_3`,
            type: 'paragraph',
            content:
              art.direction === 'RTL'
                ? 'تم إعداد هذه المسودة ضمن نظام التحرير المتعدد المستأجرين مع توثيق سلسلة المراجعة والتحقق من الحقائق قبل النشر.'
                : `Prepared inside the tenant-isolated newsroom workflow (${tenant.brand.wordmark}). All material claims require traceable evidence records before editor sign-off.`,
          },
          {
            id: `blk_${art.id}_4`,
            type: 'callout',
            content: art.sourceAttribution,
          },
        ];

        this.revisions.set(k, [
          {
            id: `rev_${art.id}_1`,
            tenantId: tenant.id,
            articleId: art.id,
            version: 1,
            title: art.title,
            deck: art.deck,
            blocks,
            summary: 'Initial seeded editorial version',
            authorUserId: art.tenantId === 'ten_arabia_desk' ? 'usr_arabia_editor' : 'usr_pilot_reporter',
            authorName: art.authorName,
            restoredFromVersion: null,
            createdAt: art.publishedAt ?? now,
          },
        ]);

        const mediaIds =
          art.id === 'art_pilot_001'
            ? ['med_pilot_exchange']
            : art.id === 'art_pilot_002'
              ? ['med_pilot_port']
              : art.id === 'art_pilot_003'
                ? ['med_pilot_pending_rights']
                : ['med_ar_exchange'];

        this.meta.set(k, {
          ownerUserId: art.tenantId === 'ten_arabia_desk' ? 'usr_arabia_editor' : 'usr_pilot_reporter',
          attachedMediaIds: mediaIds,
          updatedAt: art.publishedAt ?? now,
        });
      }
    }

    // Seed claim verification checklists
    this.claims.set(this.key('ten_business_pilot', 'art_pilot_001'), [
      {
        id: 'clm_pilot_001_a',
        tenantId: 'ten_business_pilot',
        articleId: 'art_pilot_001',
        claimText: 'Consultation covers liquidity reporting frequency across participating clearing hubs.',
        sourceUrl: 'https://www.bis.org/press/index.htm',
        sourceTitle: 'Central Bank Official Press Feed (Reference Template)',
        evidenceNote: 'Matched consultation scope summary in Section 2.',
        status: 'VERIFIED',
        createdByUserId: 'usr_pilot_reporter',
        reviewerUserId: 'usr_pilot_editor',
        reviewedAt: '2026-12-27T04:10:00Z',
        createdAt: '2026-12-27T03:50:00Z',
      },
      {
        id: 'clm_pilot_001_b',
        tenantId: 'ten_business_pilot',
        articleId: 'art_pilot_001',
        claimText: 'Final implementation schedule remains subject to industry feedback window.',
        sourceUrl: 'https://www.bis.org/press/index.htm',
        sourceTitle: 'Consultation Timeline Annex (Reference)',
        evidenceNote: 'Confirmed open consultation status; no binding rate change declared.',
        status: 'VERIFIED',
        createdByUserId: 'usr_pilot_reporter',
        reviewerUserId: 'usr_pilot_editor',
        reviewedAt: '2026-12-27T04:12:00Z',
        createdAt: '2026-12-27T03:55:00Z',
      },
    ]);

    this.claims.set(this.key('ten_business_pilot', 'art_pilot_002'), [
      {
        id: 'clm_pilot_002_a',
        tenantId: 'ten_business_pilot',
        articleId: 'art_pilot_002',
        claimText: 'Monthly container throughput calendars align reporting cut-off dates across terminal groups.',
        sourceUrl: 'https://data.worldbank.org/',
        sourceTitle: 'Port Reporting Standards Reference',
        evidenceNote: 'Secondary port authority filing pending confirmation.',
        status: 'PARTIALLY_VERIFIED',
        createdByUserId: 'usr_pilot_reporter',
        reviewerUserId: null,
        reviewedAt: null,
        createdAt: '2026-12-27T03:15:00Z',
      },
    ]);

    this.claims.set(this.key('ten_business_pilot', 'art_pilot_003'), [
      {
        id: 'clm_pilot_003_a',
        tenantId: 'ten_business_pilot',
        articleId: 'art_pilot_003',
        claimText: 'Committed cleanroom capital expenditure exceeds preliminary guidance range.',
        sourceUrl: 'https://data.worldbank.org/',
        sourceTitle: 'Corporate Filing Template',
        evidenceNote: 'Awaiting primary quarterly filing URL before publication approval.',
        status: 'NEEDS_EVIDENCE',
        createdByUserId: 'usr_pilot_reporter',
        reviewerUserId: null,
        reviewedAt: null,
        createdAt: '2026-12-27T04:05:00Z',
      },
    ]);

    // Seed one transparent public clarification notice on the pilot edition
    this.corrections.push({
      id: 'cor_seed_001',
      tenantId: 'ten_business_pilot',
      articleId: 'art_pilot_002',
      articleTitle: 'Automated Port Operators Align Monthly Container Throughput Disclosures',
      articleSlug: 'automated-port-throughput-reporting-standards',
      type: 'CLARIFICATION',
      reason: 'Added clearer labelling distinguishing standardized reporting calendars from live freight pricing.',
      publicSummary: 'Clarification: Reference throughput disclosures reflect reporting schedules rather than spot shipping rates.',
      previousText: 'Trade desks can compare freight capacity.',
      correctedText: 'Trade desks can compare berth capacity and customs turnaround schedules.',
      issuedByUserId: 'usr_pilot_editor',
      issuedByName: 'Business Pilot Editor-in-Chief',
      issuedByRole: 'EDITOR_IN_CHIEF',
      isPublic: true,
      issuedAt: '2026-12-27T03:55:00Z',
    });
  }

  getArticleOwnerId(tenantId: string, articleId: string): string | null {
    return this.meta.get(this.key(tenantId, articleId))?.ownerUserId ?? null;
  }

  getArticleDetail(tenantId: string, articleId: string): ArticleDetailPayload | null {
    const article = this.repo.getArticleById(tenantId, articleId);
    if (!article) return null;
    const k = this.key(tenantId, articleId);
    const revs = this.revisions.get(k) ?? [];
    const latest = revs[revs.length - 1];
    const m = this.meta.get(k);
    const attachedMedia = (m?.attachedMediaIds ?? [])
      .map((id) => this.mediaAssets.get(id))
      .filter((a): a is MediaAssetRecord => Boolean(a && a.tenantId === tenantId));

    return {
      article,
      blocks: latest?.blocks ?? [],
      currentVersion: latest?.version ?? 0,
      attachedMedia,
      claims: [...(this.claims.get(k) ?? [])],
      corrections: this.corrections
        .filter((c) => c.tenantId === tenantId && c.articleId === articleId && c.isPublic)
        .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)),
      revisionCount: revs.length,
    };
  }

  listRevisions(tenantId: string, articleId: string): ArticleRevisionRecord[] {
    const k = this.key(tenantId, articleId);
    return [...(this.revisions.get(k) ?? [])].sort((a, b) => b.version - a.version);
  }

  listClaims(tenantId: string, articleId: string): VerificationClaimRecord[] {
    return [...(this.claims.get(this.key(tenantId, articleId)) ?? [])];
  }

  listMedia(tenantId: string): MediaAssetRecord[] {
    return Array.from(this.mediaAssets.values())
      .filter((m) => m.tenantId === tenantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listCorrections(tenantId: string, articleId?: string): CorrectionNoticeRecord[] {
    return this.corrections
      .filter((c) => c.tenantId === tenantId && c.isPublic && (!articleId || c.articleId === articleId))
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  }

  listWorkspaceSummary(tenantId: string) {
    const articles = this.repo.listArticlesByTenant(tenantId).map((article) => {
      const k = this.key(tenantId, article.id);
      const m = this.meta.get(k);
      const revs = this.revisions.get(k) ?? [];
      const claimList = this.claims.get(k) ?? [];
      const corrCount = this.corrections.filter(
        (c) => c.tenantId === tenantId && c.articleId === article.id,
      ).length;
      return {
        article,
        ownerUserId: m?.ownerUserId ?? null,
        attachedMediaIds: m?.attachedMediaIds ?? [],
        revisionCount: revs.length,
        currentVersion: revs[revs.length - 1]?.version ?? 0,
        claimCounts: {
          total: claimList.length,
          verified: claimList.filter((c) => c.status === 'VERIFIED').length,
          flagged: claimList.filter((c) => c.status === 'FALSE' || c.status === 'DISPUTED').length,
        },
        correctionCount: corrCount,
      };
    });
    return {
      articles,
      media: this.listMedia(tenantId),
      corrections: this.listCorrections(tenantId),
    };
  }

  createArticle(input: CreateArticleInput): ArticleDetailPayload {
    const tenant = this.repo.getTenantById(input.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    const cat =
      tenant.categories.find((c) => c.slug === input.categorySlug) ?? tenant.categories[0];
    const id = `art_${crypto.randomBytes(5).toString('hex')}`;
    const slugBase = input.title
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    const slug = `${slugBase || 'story'}-${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();

    const validMediaIds = (input.attachedMediaIds ?? []).filter((mid) => {
      const m = this.mediaAssets.get(mid);
      return m && m.tenantId === tenant.id;
    });
    const heroMedia = validMediaIds.length > 0 ? this.mediaAssets.get(validMediaIds[0]) : undefined;

    const wordCount = input.blocks
      .map((b) => b.content)
      .join(' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    const article: ArticleSummary = {
      id,
      tenantId: tenant.id,
      storyGroupId: `sg_${crypto.randomBytes(4).toString('hex')}`,
      slug,
      categorySlug: cat.slug,
      categoryName: cat.name,
      title: input.title.trim(),
      deck: input.deck.trim(),
      language: tenant.localeProfile.language,
      locale: tenant.localeProfile.locale,
      direction: tenant.localeProfile.direction,
      status: input.initialStatus ?? 'DRAFT',
      contentType: input.contentType,
      riskLevel: input.riskLevel,
      verificationStatus: 'UNASSESSED',
      authorName: input.authorName,
      authorRole: input.authorRole,
      conflictDisclosure: input.conflictDisclosure?.trim() || null,
      dataDelayNotice: input.dataDelayNotice?.trim() || null,
      aiAssisted: false,
      aiDisclosureNote: null,
      heroImageUrl: heroMedia?.previewUrl ?? null,
      heroImageAlt: heroMedia?.rights.altText ?? null,
      readTimeMinutes: Math.max(1, Math.ceil(wordCount / 180)),
      publishedAt: null,
      sourceAttribution: 'Newsroom Original Draft — Attach verification claims prior to publishing',
    };

    this.repo.upsertArticle(article);

    const k = this.key(tenant.id, id);
    this.revisions.set(k, [
      {
        id: `rev_${crypto.randomBytes(4).toString('hex')}`,
        tenantId: tenant.id,
        articleId: id,
        version: 1,
        title: article.title,
        deck: article.deck,
        blocks: input.blocks.map((b, i) => ({
          id: b.id || `blk_${crypto.randomBytes(3).toString('hex')}_${i}`,
          type: b.type,
          content: b.content.trim(),
          ...(b.attribution ? { attribution: b.attribution.trim() } : {}),
        })),
        summary: `Initial ${article.status} created`,
        authorUserId: input.authorUserId,
        authorName: input.authorName,
        restoredFromVersion: null,
        createdAt: now,
      },
    ]);
    this.claims.set(k, []);
    this.meta.set(k, {
      ownerUserId: input.authorUserId,
      attachedMediaIds: validMediaIds,
      updatedAt: now,
    });

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: input.authorUserId,
      action: 'ARTICLE_CREATED',
      resourceType: 'Article',
      resourceId: id,
      classification: 'INTERNAL',
      payload: { status: article.status, riskLevel: article.riskLevel, contentType: article.contentType },
    });

    return this.getArticleDetail(tenant.id, id)!;
  }

  saveRevision(input: SaveArticleRevisionInput): ArticleDetailPayload {
    const tenant = this.repo.getTenantById(input.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');
    const article = this.repo.getArticleById(input.tenantId, input.articleId);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    const k = this.key(tenant.id, article.id);
    const revs = this.revisions.get(k) ?? [];
    const latest = revs[revs.length - 1];
    const now = new Date().toISOString();

    const nextTitle = input.title !== undefined ? input.title.trim() : article.title;
    const nextDeck = input.deck !== undefined ? input.deck.trim() : article.deck;
    const nextBlocks =
      input.blocks !== undefined
        ? input.blocks.map((b, i) => ({
            id: b.id || `blk_${crypto.randomBytes(3).toString('hex')}_${i}`,
            type: b.type,
            content: b.content.trim(),
            ...(b.attribution ? { attribution: b.attribution.trim() } : {}),
          }))
        : (latest?.blocks ?? []);

    if (input.categorySlug) {
      const cat = tenant.categories.find((c) => c.slug === input.categorySlug);
      if (cat) {
        article.categorySlug = cat.slug;
        article.categoryName = cat.name;
      }
    }
    if (input.contentType) article.contentType = input.contentType;
    if (input.riskLevel) article.riskLevel = input.riskLevel;
    if (input.conflictDisclosure !== undefined) {
      article.conflictDisclosure = input.conflictDisclosure?.trim() || null;
    }
    if (input.dataDelayNotice !== undefined) {
      article.dataDelayNotice = input.dataDelayNotice?.trim() || null;
    }
    article.title = nextTitle;
    article.deck = nextDeck;

    const currentMeta = this.meta.get(k) ?? {
      ownerUserId: input.actorUserId,
      attachedMediaIds: [],
      updatedAt: now,
    };
    if (input.attachedMediaIds !== undefined) {
      const validIds = input.attachedMediaIds.filter((mid) => {
        const m = this.mediaAssets.get(mid);
        return m && m.tenantId === tenant.id;
      });
      currentMeta.attachedMediaIds = validIds;
      const hero = validIds.length > 0 ? this.mediaAssets.get(validIds[0]) : undefined;
      article.heroImageUrl = hero?.previewUrl ?? null;
      article.heroImageAlt = hero?.rights.altText ?? null;
    }
    currentMeta.updatedAt = now;
    this.meta.set(k, currentMeta);

    const words = nextBlocks
      .map((b) => b.content)
      .join(' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    article.readTimeMinutes = Math.max(1, Math.ceil(words / 180));
    this.repo.upsertArticle(article);

    const nextVersion = (latest?.version ?? 0) + 1;
    revs.push({
      id: `rev_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: tenant.id,
      articleId: article.id,
      version: nextVersion,
      title: nextTitle,
      deck: nextDeck,
      blocks: nextBlocks,
      summary: input.summary.trim(),
      authorUserId: input.actorUserId,
      authorName: input.actorName,
      restoredFromVersion: null,
      createdAt: now,
    });
    this.revisions.set(k, revs);

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: input.actorUserId,
      action: 'ARTICLE_REVISION_SAVED',
      resourceType: 'ArticleRevision',
      resourceId: `${article.id}@v${nextVersion}`,
      classification: 'INTERNAL',
      payload: { version: nextVersion, summary: input.summary.trim() },
    });

    return this.getArticleDetail(tenant.id, article.id)!;
  }

  restoreRevision(params: {
    tenantId: string;
    articleId: string;
    targetVersion: number;
    actorUserId: string;
    actorName: string;
  }): ArticleDetailPayload {
    const article = this.repo.getArticleById(params.tenantId, params.articleId);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    const k = this.key(params.tenantId, params.articleId);
    const revs = this.revisions.get(k) ?? [];
    const target = revs.find((r) => r.version === params.targetVersion);
    if (!target) throw new Error('REVISION_NOT_FOUND');

    const now = new Date().toISOString();
    const nextVersion = revs[revs.length - 1].version + 1;

    article.title = target.title;
    article.deck = target.deck;
    this.repo.upsertArticle(article);

    // Append new immutable head revision referencing the restored source version
    revs.push({
      id: `rev_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: params.tenantId,
      articleId: params.articleId,
      version: nextVersion,
      title: target.title,
      deck: target.deck,
      blocks: target.blocks.map((b) => ({ ...b })),
      summary: `Restored from v${target.version}`,
      authorUserId: params.actorUserId,
      authorName: params.actorName,
      restoredFromVersion: target.version,
      createdAt: now,
    });
    this.revisions.set(k, revs);

    this.audit.append({
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: 'ARTICLE_REVISION_RESTORED',
      resourceType: 'ArticleRevision',
      resourceId: `${params.articleId}@v${nextVersion}`,
      classification: 'INTERNAL',
      payload: { restoredFromVersion: target.version, newVersion: nextVersion },
    });

    return this.getArticleDetail(params.tenantId, params.articleId)!;
  }

  addClaim(params: {
    tenantId: string;
    articleId: string;
    claimText: string;
    sourceUrl: string;
    sourceTitle: string;
    evidenceNote: string;
    actorUserId: string;
  }): { claim: VerificationClaimRecord; verificationStatus: VerificationStatus } {
    const article = this.repo.getArticleById(params.tenantId, params.articleId);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    const k = this.key(params.tenantId, params.articleId);
    const list = this.claims.get(k) ?? [];
    const claim: VerificationClaimRecord = {
      id: `clm_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: params.tenantId,
      articleId: params.articleId,
      claimText: params.claimText.trim(),
      sourceUrl: params.sourceUrl.trim(),
      sourceTitle: params.sourceTitle.trim(),
      evidenceNote: params.evidenceNote.trim(),
      status: 'NEEDS_EVIDENCE',
      createdByUserId: params.actorUserId,
      reviewerUserId: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
    };
    list.push(claim);
    this.claims.set(k, list);

    article.verificationStatus = deriveOverallVerificationStatus(list);
    this.repo.upsertArticle(article);

    this.audit.append({
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: 'VERIFICATION_CLAIM_ADDED',
      resourceType: 'VerificationRecord',
      resourceId: claim.id,
      classification: 'INTERNAL',
      payload: { articleId: params.articleId, sourceTitle: claim.sourceTitle },
    });

    return { claim, verificationStatus: article.verificationStatus };
  }

  updateClaimStatus(params: {
    tenantId: string;
    articleId: string;
    claimId: string;
    status: VerificationStatus;
    evidenceNote?: string;
    reviewerUserId: string;
  }): { claim: VerificationClaimRecord; verificationStatus: VerificationStatus } {
    const article = this.repo.getArticleById(params.tenantId, params.articleId);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    const k = this.key(params.tenantId, params.articleId);
    const list = this.claims.get(k) ?? [];
    const claim = list.find((c) => c.id === params.claimId);
    if (!claim) throw new Error('CLAIM_NOT_FOUND');

    claim.status = params.status;
    if (params.evidenceNote !== undefined) claim.evidenceNote = params.evidenceNote.trim();
    claim.reviewerUserId = params.reviewerUserId;
    claim.reviewedAt = new Date().toISOString();

    article.verificationStatus = deriveOverallVerificationStatus(list);
    this.repo.upsertArticle(article);

    this.audit.append({
      tenantId: params.tenantId,
      actorUserId: params.reviewerUserId,
      action: 'VERIFICATION_CLAIM_UPDATED',
      resourceType: 'VerificationRecord',
      resourceId: claim.id,
      classification: 'INTERNAL',
      payload: { articleId: params.articleId, status: params.status },
    });

    return { claim: { ...claim }, verificationStatus: article.verificationStatus };
  }

  createMediaUploadSession(params: {
    tenantId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    hasGcsBucket: boolean;
  }): MediaUploadSessionRecord {
    const tenant = this.repo.getTenantById(params.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');
    if (!(ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(params.mimeType)) {
      throw new Error('UNSUPPORTED_MIME_TYPE');
    }
    if (params.sizeBytes <= 0 || params.sizeBytes > MAX_MEDIA_SIZE_BYTES) {
      throw new Error('INVALID_MEDIA_SIZE');
    }
    const cleanName = sanitizeFilename(params.filename);
    const sessionId = `upl_${crypto.randomBytes(6).toString('hex')}`;
    const objectKey = `tenants/${tenant.id}/media/${sessionId}-${cleanName}`;

    return {
      sessionId,
      tenantId: tenant.id,
      objectKey,
      filename: cleanName,
      mimeType: params.mimeType,
      maxSizeBytes: MAX_MEDIA_SIZE_BYTES,
      uploadMethod: 'PUT',
      uploadEndpointHint: `/api/v1/tenants/${tenant.id}/media`,
      expiresAt: new Date(Date.now() + 1000 * 60 * 15).toISOString(),
      storageMode: params.hasGcsBucket ? 'gcs-signed-url' : 'stage1-simulated-session',
    };
  }

  registerMediaAsset(params: {
    tenantId: string;
    objectKey?: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    previewUrl?: string | null;
    licenseType: MediaLicenseType;
    creditLine: string;
    sourceUrl?: string | null;
    expiresAt?: string | null;
    territoryScope?: string;
    usageApproved: boolean;
    altText: string;
    actorUserId: string;
  }): MediaAssetRecord {
    const tenant = this.repo.getTenantById(params.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');
    if (!(ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(params.mimeType)) {
      throw new Error('UNSUPPORTED_MIME_TYPE');
    }
    if (params.sizeBytes <= 0 || params.sizeBytes > MAX_MEDIA_SIZE_BYTES) {
      throw new Error('INVALID_MEDIA_SIZE');
    }
    const id = `med_${crypto.randomBytes(5).toString('hex')}`;
    const cleanName = sanitizeFilename(params.filename);
    const expectedPrefix = `tenants/${tenant.id}/media/`;
    const objectKey =
      params.objectKey && params.objectKey.startsWith(expectedPrefix)
        ? params.objectKey
        : `${expectedPrefix}${id}-${cleanName}`;
    const now = new Date().toISOString();

    const asset: MediaAssetRecord = {
      id,
      tenantId: tenant.id,
      objectKey,
      filename: cleanName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      previewUrl: params.previewUrl?.trim() || null,
      uploadedByUserId: params.actorUserId,
      createdAt: now,
      rights: {
        licenseType: params.licenseType,
        creditLine: params.creditLine.trim(),
        sourceUrl: params.sourceUrl?.trim() || null,
        expiresAt: params.expiresAt?.trim() || null,
        territoryScope: params.territoryScope?.trim() || 'GLOBAL',
        usageApproved: params.usageApproved,
        altText: params.altText.trim(),
        updatedByUserId: params.actorUserId,
        updatedAt: now,
      },
    };
    this.mediaAssets.set(id, asset);

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: params.actorUserId,
      action: 'MEDIA_ASSET_REGISTERED',
      resourceType: 'MediaAsset',
      resourceId: id,
      classification: 'INTERNAL',
      payload: { licenseType: params.licenseType, usageApproved: params.usageApproved },
    });

    return { ...asset, rights: { ...asset.rights } };
  }

  updateMediaRights(params: {
    tenantId: string;
    mediaId: string;
    licenseType?: MediaLicenseType;
    creditLine?: string;
    sourceUrl?: string | null;
    expiresAt?: string | null;
    territoryScope?: string;
    usageApproved?: boolean;
    altText?: string;
    actorUserId: string;
  }): MediaAssetRecord {
    const asset = this.mediaAssets.get(params.mediaId);
    if (!asset || asset.tenantId !== params.tenantId) {
      throw new Error('MEDIA_NOT_FOUND');
    }

    if (params.licenseType !== undefined) asset.rights.licenseType = params.licenseType;
    if (params.creditLine !== undefined) asset.rights.creditLine = params.creditLine.trim();
    if (params.sourceUrl !== undefined) asset.rights.sourceUrl = params.sourceUrl?.trim() || null;
    if (params.expiresAt !== undefined) asset.rights.expiresAt = params.expiresAt?.trim() || null;
    if (params.territoryScope !== undefined) {
      asset.rights.territoryScope = params.territoryScope.trim() || 'GLOBAL';
    }
    if (params.usageApproved !== undefined) asset.rights.usageApproved = params.usageApproved;
    if (params.altText !== undefined) asset.rights.altText = params.altText.trim();
    asset.rights.updatedByUserId = params.actorUserId;
    asset.rights.updatedAt = new Date().toISOString();

    this.audit.append({
      tenantId: asset.tenantId,
      actorUserId: params.actorUserId,
      action: 'MEDIA_RIGHTS_UPDATED',
      resourceType: 'MediaRights',
      resourceId: asset.id,
      classification: 'CONFIDENTIAL',
      payload: {
        licenseType: asset.rights.licenseType,
        usageApproved: asset.rights.usageApproved,
      },
    });

    return { ...asset, rights: { ...asset.rights } };
  }

  checkPublishGates(tenantId: string, article: ArticleSummary): { ok: boolean; blockers: string[] } {
    const blockers: string[] = [];
    const k = this.key(tenantId, article.id);
    const m = this.meta.get(k);
    const attached = (m?.attachedMediaIds ?? [])
      .map((id) => this.mediaAssets.get(id))
      .filter((a): a is MediaAssetRecord => Boolean(a && a.tenantId === tenantId));

    // 1. MediaRights enforcement gate
    for (const asset of attached) {
      const check = validateMediaAssetForPublish(asset);
      if (!check.allowed) {
        blockers.push(...check.issues);
      }
    }

    // 2. High-risk / Market-Moving verification gate (D2.0-3 & D2.0-5)
    const claimList = this.claims.get(k) ?? [];
    if (claimList.some((c) => c.status === 'FALSE' || c.status === 'DISPUTED')) {
      blockers.push('Article contains unresolved FALSE or DISPUTED claims.');
    }
    if (
      (article.riskLevel === 'HIGH' || article.riskLevel === 'MARKET_MOVING') &&
      !claimList.some((c) => c.status === 'VERIFIED')
    ) {
      blockers.push(
        `Risk level ${article.riskLevel} requires at least one VERIFIED claim with traceable source evidence before publication.`,
      );
    }

    // 3. Conflict disclosure safeguard for Business News Pilot (D2.0-5)
    const tenant = this.repo.getTenantById(tenantId);
    if (tenant?.settings.requireConflictDisclosure && !article.conflictDisclosure?.trim()) {
      blockers.push('Conflict-of-interest disclosure is required by tenant policy before publishing.');
    }

    return { ok: blockers.length === 0, blockers };
  }

  transitionStatus(params: {
    tenantId: string;
    articleId: string;
    toStatus: EditorialStatus;
    note?: string;
    actorUserId: string;
  }): ArticleSummary {
    const article = this.repo.getArticleById(params.tenantId, params.articleId);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    if (!canTransitionEditorialStatus(article.status, params.toStatus)) {
      throw new Error(`INVALID_TRANSITION:${article.status}->${params.toStatus}`);
    }

    if (params.toStatus === 'PUBLISHED') {
      const gate = this.checkPublishGates(params.tenantId, article);
      if (!gate.ok) {
        const err = new Error(`PUBLISH_GATE_BLOCKED:${gate.blockers.join(' | ')}`);
        throw err;
      }
      if (!article.publishedAt) {
        article.publishedAt = new Date().toISOString();
      }
    }

    const fromStatus = article.status;
    article.status = params.toStatus;
    this.repo.upsertArticle(article);

    this.audit.append({
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: 'ARTICLE_STATUS_TRANSITIONED',
      resourceType: 'Article',
      resourceId: article.id,
      classification: params.toStatus === 'RETRACTED' ? 'CONFIDENTIAL' : 'INTERNAL',
      payload: { fromStatus, toStatus: params.toStatus, note: params.note ?? null },
    });

    return { ...article };
  }

  issueCorrectionNotice(params: {
    tenantId: string;
    articleId: string;
    type: CorrectionNoticeType;
    reason: string;
    publicSummary: string;
    previousText?: string | null;
    correctedText?: string | null;
    actorUserId: string;
    actorName: string;
    actorRole: string;
  }): { notice: CorrectionNoticeRecord; article: ArticleSummary } {
    const article = this.repo.getArticleById(params.tenantId, params.articleId);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    const targetStatus: EditorialStatus | null =
      params.type === 'RETRACTION'
        ? 'RETRACTED'
        : params.type === 'CORRECTION'
          ? 'CORRECTED'
          : params.type === 'UPDATE'
            ? 'UPDATED'
            : null;

    if (targetStatus && article.status !== targetStatus) {
      if (!canTransitionEditorialStatus(article.status, targetStatus)) {
        throw new Error(`INVALID_TRANSITION:${article.status}->${targetStatus}`);
      }
      article.status = targetStatus;
      this.repo.upsertArticle(article);
    }

    const notice: CorrectionNoticeRecord = {
      id: `cor_${crypto.randomBytes(5).toString('hex')}`,
      tenantId: params.tenantId,
      articleId: article.id,
      articleTitle: article.title,
      articleSlug: article.slug,
      type: params.type,
      reason: params.reason.trim(),
      publicSummary: params.publicSummary.trim(),
      previousText: params.previousText?.trim() || null,
      correctedText: params.correctedText?.trim() || null,
      issuedByUserId: params.actorUserId,
      issuedByName: params.actorName,
      issuedByRole: params.actorRole,
      isPublic: true,
      issuedAt: new Date().toISOString(),
    };
    this.corrections.push(notice);

    this.audit.append({
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: `ARTICLE_${params.type}_ISSUED`,
      resourceType: 'CorrectionNotice',
      resourceId: notice.id,
      classification: params.type === 'RETRACTION' ? 'CONFIDENTIAL' : 'INTERNAL',
      payload: { articleId: article.id, reason: notice.reason },
    });

    return { notice, article: { ...article } };
  }
}

export const defaultCmsStore = new EditorialCmsStore();
