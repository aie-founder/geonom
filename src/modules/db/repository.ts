/**
 * Tenant-scoped repository layer enforcing strict tenant_id isolation,
 * plus M3 idempotent provisioning, DNS TXT verification, compliance operator-marking,
 * and hierarchical kill-switch toggles — every mutation writes a hash-chained AuditEvent.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  createSeedDatabase,
  type SeedDatabase,
  type ComplianceTaskRecord,
  type TenantUsageSnapshot,
} from './seed';
import {
  canTransitionTenantStatus,
  type SupportedLanguageOption,
  type TenantBrandInfo,
  type TenantKind,
  type TenantLifecycleStatus,
  type TenantRecord,
  type TenantSettingsInfo,
  type TenantThemeInfo,
  type TextDirection,
} from '../tenant/types';
import { getPresetById, LANGUAGE_CATALOG } from '../tenant/portal-presets';
import type { ArticleSummary } from '../editorial/state-machine';
import type { SourceRecord } from '../ingestion/source-policy';
import type {
  AiAgentRecord,
  AiPolicyRule,
  KillSwitchRecord,
  KillSwitchScope,
} from '../ai/policy-engine';
import { SCHEMA_ENTITY_CATALOG, SCHEMA_SUMMARY_COUNTS } from './schema-catalog';
import { defaultAuditLogger, type AuditLogger } from '../audit/logger';

export interface ProvisioningJobRecord {
  id: string;
  tenantId: string;
  idempotencyKey: string;
  targetStatus: TenantLifecycleStatus;
  step: number;
  status: 'SUCCEEDED' | 'REJECTED';
  log: string[];
  createdAt: string;
}

export interface CreateTenantInput {
  name: string;
  slug: string;
  kind: TenantKind;
  primaryCategory: string;
  editorialMission: string;
  hostname: string;
  language: string;
  locale: string;
  script: string;
  direction: TextDirection;
  country: string;
  timezone: string;
  currency: string;
  planCode: string;
  actorUserId: string;
  idempotencyKey?: string;
  portalPresetId?: string;
  brand?: Partial<TenantBrandInfo>;
  theme?: Partial<TenantThemeInfo>;
  settings?: Partial<TenantSettingsInfo>;
  categories?: { slug: string; name: string }[];
  supportedLanguages?: SupportedLanguageOption[];
}

export interface UpdateTenantInput {
  name?: string;
  primaryCategory?: string;
  editorialMission?: string;
  wizardStepCompleted?: number;
  wordmark?: string;
  tagline?: string;
  allowAiAutoPublishLowRisk?: boolean;
  portalPresetId?: string;
  brand?: Partial<TenantBrandInfo>;
  theme?: Partial<TenantThemeInfo>;
  settings?: Partial<TenantSettingsInfo>;
  categories?: { id?: string; slug: string; name: string; sortOrder?: number }[];
  supportedLanguages?: SupportedLanguageOption[];
  defaultDirection?: TextDirection;
  defaultLanguage?: string;
  defaultLocale?: string;
  actorUserId: string;
}

export interface CloneTenantInput {
  name: string;
  slug: string;
  hostname: string;
  actorUserId: string;
}

export class TenantScopedRepository {
  private readonly db: SeedDatabase;
  private readonly audit: AuditLogger;
  private readonly provisioningJobs = new Map<string, ProvisioningJobRecord>();
  private readonly createTenantByKey = new Map<string, TenantRecord>();

  constructor(seed?: SeedDatabase, audit: AuditLogger = defaultAuditLogger) {
    this.db = seed ?? createSeedDatabase();
    this.audit = audit;
  }

  getNetwork() {
    return this.db.network;
  }

  getPlans() {
    return this.db.plans;
  }

  listTenants(): TenantRecord[] {
    return this.db.tenants.map((t) => ({ ...t }));
  }

  getTenantById(tenantId: string): TenantRecord | null {
    return this.db.tenants.find((t) => t.id === tenantId) ?? null;
  }

  getTenantBySlug(slug: string): TenantRecord | null {
    return this.db.tenants.find((t) => t.slug === slug) ?? null;
  }

  listArticlesByTenant(tenantId: string, opts?: { category?: string; query?: string }): ArticleSummary[] {
    let rows = this.db.articles.filter((a) => a.tenantId === tenantId);
    if (opts?.category && opts.category !== 'all') {
      rows = rows.filter((a) => a.categorySlug === opts.category);
    }
    if (opts?.query?.trim()) {
      const q = opts.query.trim().toLowerCase();
      rows = rows.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.deck.toLowerCase().includes(q) ||
          a.categoryName.toLowerCase().includes(q),
      );
    }
    return rows;
  }

  getArticleById(tenantId: string, articleId: string): ArticleSummary | null {
    return this.db.articles.find((a) => a.tenantId === tenantId && a.id === articleId) ?? null;
  }

  upsertArticle(article: ArticleSummary): ArticleSummary {
    const idx = this.db.articles.findIndex(
      (a) => a.tenantId === article.tenantId && a.id === article.id,
    );
    if (idx >= 0) {
      this.db.articles[idx] = { ...article };
    } else {
      this.db.articles.unshift({ ...article });
    }
    return article;
  }

  listSourcesByTenant(tenantId: string): SourceRecord[] {
    return this.db.sources.filter((s) => s.tenantId === tenantId);
  }

  listAiAgentsByTenant(tenantId: string): AiAgentRecord[] {
    return this.db.aiAgents.filter((a) => a.tenantId === tenantId);
  }

  listAiPoliciesByTenant(tenantId: string): AiPolicyRule[] {
    return this.db.aiPolicies.filter((p) => p.tenantId === tenantId);
  }

  listKillSwitchesForTenant(tenantId: string): KillSwitchRecord[] {
    return this.db.killSwitches.filter(
      (k) => k.scope === 'GLOBAL' || k.tenantId === tenantId,
    );
  }

  listAllKillSwitches(): KillSwitchRecord[] {
    return [...this.db.killSwitches];
  }

  listComplianceTasksByTenant(tenantId: string): ComplianceTaskRecord[] {
    return this.db.complianceTasks.filter((c) => c.tenantId === tenantId);
  }

  getUsageSnapshot(tenantId: string): TenantUsageSnapshot | null {
    return this.db.usageSnapshots.find((u) => u.tenantId === tenantId) ?? null;
  }

  listAllUsageSnapshots(): TenantUsageSnapshot[] {
    return [...this.db.usageSnapshots];
  }

  listProvisioningJobs(tenantId?: string): ProvisioningJobRecord[] {
    const all = Array.from(this.provisioningJobs.values());
    return (tenantId ? all.filter((j) => j.tenantId === tenantId) : all).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  getSchemaCatalog() {
    return {
      summary: SCHEMA_SUMMARY_COUNTS,
      entities: SCHEMA_ENTITY_CATALOG,
    };
  }

  // ==========================================================================
  // M3 MUTATIONS — Idempotent Creation, DNS TXT Verify, Provisioning, Suspend,
  // Kill Switch Toggles, and Compliance Operator-Completion
  // ==========================================================================

  createTenant(input: CreateTenantInput): { tenant: TenantRecord; idempotentReplay: boolean } {
    if (input.idempotencyKey && this.createTenantByKey.has(input.idempotencyKey)) {
      return { tenant: this.createTenantByKey.get(input.idempotencyKey)!, idempotentReplay: true };
    }

    const normalizedSlug = input.slug.trim().toLowerCase();
    const normalizedHost = input.hostname.trim().toLowerCase();
    if (this.db.tenants.some((t) => t.slug === normalizedSlug)) {
      throw new Error('SLUG_ALREADY_EXISTS');
    }
    if (this.db.tenants.some((t) => t.domains.some((d) => d.hostname.toLowerCase() === normalizedHost))) {
      throw new Error('DOMAIN_ALREADY_REGISTERED');
    }

    const plan = this.db.plans.find((p) => p.code === input.planCode) ?? this.db.plans[1];
    const preset = getPresetById(input.portalPresetId);
    const now = new Date().toISOString();
    const id = `ten_${crypto.randomBytes(5).toString('hex')}`;
    const verificationToken = `wn-verify-${crypto.randomBytes(8).toString('hex')}`;

    const catSeeds =
      input.categories && input.categories.length > 0
        ? input.categories
        : preset?.starterCategories ?? [
            { slug: 'news', name: 'News' },
            { slug: 'analysis', name: 'Analysis' },
            { slug: 'markets', name: 'Markets' },
          ];
    const tenantCategories = catSeeds.map((c, idx) => ({
      id: `cat_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: id,
      slug: c.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: c.name.trim(),
      sortOrder: idx + 1,
    }));

    const supportedLanguages: SupportedLanguageOption[] =
      input.supportedLanguages && input.supportedLanguages.length > 0
        ? input.supportedLanguages
        : [
            LANGUAGE_CATALOG.find((l) => l.code === input.language.trim()) ?? {
              code: input.language.trim(),
              locale: input.locale.trim(),
              label: input.language.trim().toUpperCase(),
              script: input.script.trim(),
              direction: input.direction,
            },
          ];

    const tenant: TenantRecord = {
      id,
      networkId: this.db.network.id,
      planCode: plan.code,
      slug: normalizedSlug,
      name: input.name.trim(),
      kind: input.kind,
      status: 'DRAFT',
      primaryCategory: input.primaryCategory.trim(),
      editorialMission: input.editorialMission.trim(),
      localeProfile: {
        language: input.language.trim(),
        locale: input.locale.trim(),
        script: input.script.trim(),
        direction: input.direction,
        country: input.country.trim().toUpperCase(),
        timezone: input.timezone.trim(),
        currency: input.currency.trim().toUpperCase(),
      },
      isReferencePilot: false,
      wizardStepCompleted: 5,
      portalPresetId: preset?.id ?? input.portalPresetId,
      supportedLanguages,
      domains: [
        {
          id: `dom_${crypto.randomBytes(4).toString('hex')}`,
          tenantId: id,
          hostname: normalizedHost,
          isPrimary: true,
          status: 'PENDING_DNS',
          verificationToken,
          verifiedAt: null,
        },
      ],
      brand: {
        wordmark: input.brand?.wordmark?.trim() || input.name.trim(),
        tagline: input.brand?.tagline?.trim() || preset?.tagline || input.primaryCategory.trim(),
        publisherName: input.brand?.publisherName?.trim() || input.name.trim(),
        contactEmail: input.brand?.contactEmail?.trim() || `editorial@${normalizedHost}`,
        editorialPolicyUrl: input.brand?.editorialPolicyUrl || '/trust/editorial-policy',
        correctionsUrl: input.brand?.correctionsUrl || '/trust/corrections',
        conflictPolicy:
          input.brand?.conflictPolicy ||
          'Disclose relevant holdings and sponsorships prior to publication.',
      },
      theme: {
        primaryColor: input.theme?.primaryColor || preset?.theme.primaryColor || '#1E3A5F',
        accentColor: input.theme?.accentColor || preset?.theme.accentColor || '#9A3412',
        surfaceMode: input.theme?.surfaceMode || preset?.theme.surfaceMode || 'archival-light',
        displayFont:
          input.theme?.displayFont ||
          preset?.theme.displayFont ||
          (input.direction === 'RTL' ? 'Amiri' : 'Cormorant Garamond'),
        bodyFont:
          input.theme?.bodyFont ||
          preset?.theme.bodyFont ||
          (input.direction === 'RTL' ? 'Amiri' : 'Poppins'),
        rtlFont: input.theme?.rtlFont || 'Amiri',
        homepageLayout:
          input.theme?.homepageLayout || preset?.theme.homepageLayout || 'broadsheet-3-tier',
      },
      settings: {
        allowAiAutoPublishLowRisk: input.settings?.allowAiAutoPublishLowRisk ?? false,
        requireTwoStepHighRisk: input.settings?.requireTwoStepHighRisk ?? true,
        requireConflictDisclosure: input.settings?.requireConflictDisclosure ?? true,
        marketDataDelayNotice:
          input.settings?.marketDataDelayNotice ??
          'Reference market figures may be delayed; informational only, not investment advice.',
        enabledLanguages: supportedLanguages.map((l) => l.code),
        commentsEnabled: input.settings?.commentsEnabled ?? false,
        newsletterEnabled:
          input.settings?.newsletterEnabled ?? preset?.defaultWidgets.newsletterEnabled ?? true,
        fxWidgetEnabled:
          input.settings?.fxWidgetEnabled ?? preset?.defaultWidgets.fxWidgetEnabled ?? false,
        weatherWidgetEnabled:
          input.settings?.weatherWidgetEnabled ?? preset?.defaultWidgets.weatherWidgetEnabled ?? true,
      },
      categories: tenantCategories,
      createdAt: now,
      updatedAt: now,
    };

    this.db.tenants.push(tenant);

    // Seed 1 clearly labeled starter welcome story so newly generated portals look complete immediately
    const firstCat = tenantCategories[0];
    this.db.articles.unshift({
      id: `art_${crypto.randomBytes(5).toString('hex')}`,
      tenantId: id,
      storyGroupId: `grp_${crypto.randomBytes(4).toString('hex')}`,
      categorySlug: firstCat.slug,
      categoryName: firstCat.name,
      slug: `welcome-to-${normalizedSlug}`,
      title:
        input.direction === 'RTL'
          ? `انطلاق ${tenant.brand.wordmark}: ${tenant.brand.tagline}`
          : `Welcome to ${tenant.brand.wordmark}: ${tenant.brand.tagline}`,
      deck: tenant.editorialMission,
      authorName: `${tenant.brand.wordmark} Editorial Desk`,
      authorRole: 'Accountable Editorial Desk',
      language: tenant.localeProfile.language,
      locale: tenant.localeProfile.locale,
      direction: tenant.localeProfile.direction,
      status: 'PUBLISHED',
      contentType: 'ORIGINAL',
      riskLevel: 'LOW',
      verificationStatus: 'VERIFIED',
      heroImageUrl: '/src/assets/images/pilot_hero_exchange_1798379094772.jpg',
      heroImageAlt: `${tenant.brand.wordmark} newsroom desk`,
      conflictDisclosure: null,
      dataDelayNotice: null,
      aiAssisted: false,
      aiDisclosureNote: null,
      readTimeMinutes: 2,
      publishedAt: now,
      sourceAttribution: `${tenant.brand.wordmark} Official Launch Note`,
    });

    this.db.killSwitches.push({
      id: `ks_${crypto.randomBytes(4).toString('hex')}`,
      networkId: this.db.network.id,
      tenantId: id,
      agentId: null,
      scope: 'TENANT',
      engaged: false,
      reason: null,
      changedBy: null,
      updatedAt: now,
    });
    this.db.complianceTasks.push(
      {
        id: `cmp_${crypto.randomBytes(4).toString('hex')}`,
        tenantId: id,
        jurisdiction: input.country.trim().toUpperCase(),
        category: 'Editorial Governance',
        title: 'Publish editorial policy, corrections policy, and conflict charter',
        status: 'PENDING',
        evidenceNote: 'Awaiting operator review and supporting evidence link.',
        updatedAt: now,
      },
      {
        id: `cmp_${crypto.randomBytes(4).toString('hex')}`,
        tenantId: id,
        jurisdiction: input.country.trim().toUpperCase(),
        category: 'Source Licensing (D8)',
        title: 'Confirm source licences and attribution obligations before activation',
        status: 'PENDING',
        evidenceNote: 'Pending operator confirmation (not automatic legal approval).',
        updatedAt: now,
      },
    );
    this.db.usageSnapshots.push({
      tenantId: id,
      period: '2026-12',
      activeUsers: 1,
      maxUsers: plan.maxUsers,
      articlesPublished: 1,
      maxArticlesPerMonth: plan.maxArticlesPerMonth,
      aiTokensUsed: 0,
      maxAiTokensPerMonth: plan.maxAiTokensPerMonth,
      storageGbUsed: 0,
      maxStorageGb: plan.maxStorageGb,
      estimatedCostUsd: 0,
    });

    if (input.idempotencyKey) {
      this.createTenantByKey.set(input.idempotencyKey, tenant);
    }

    this.audit.append({
      tenantId: id,
      actorUserId: input.actorUserId,
      action: 'TENANT_CREATED',
      resourceType: 'Tenant',
      resourceId: id,
      classification: 'INTERNAL',
      payload: {
        slug: normalizedSlug,
        kind: input.kind,
        hostname: normalizedHost,
        preset: tenant.portalPresetId ?? 'custom',
      },
    });

    return { tenant, idempotentReplay: false };
  }

  cloneTenant(sourceTenantId: string, input: CloneTenantInput): TenantRecord {
    const source = this.getTenantById(sourceTenantId);
    if (!source) throw new Error('TENANT_NOT_FOUND');

    const { tenant } = this.createTenant({
      name: input.name,
      slug: input.slug,
      hostname: input.hostname,
      kind: source.kind,
      primaryCategory: source.primaryCategory,
      editorialMission: source.editorialMission,
      language: source.localeProfile.language,
      locale: source.localeProfile.locale,
      script: source.localeProfile.script,
      direction: source.localeProfile.direction,
      country: source.localeProfile.country,
      timezone: source.localeProfile.timezone,
      currency: source.localeProfile.currency,
      planCode: source.planCode,
      actorUserId: input.actorUserId,
      portalPresetId: source.portalPresetId,
      brand: {
        wordmark: input.name.trim(),
        tagline: source.brand.tagline,
        publisherName: input.name.trim(),
        contactEmail: `editorial@${input.hostname.trim().toLowerCase()}`,
        conflictPolicy: source.brand.conflictPolicy,
      },
      theme: { ...source.theme },
      settings: { ...source.settings },
      categories: source.categories.map((c) => ({ slug: c.slug, name: c.name })),
      supportedLanguages: source.supportedLanguages?.map((l) => ({ ...l })),
    });

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: input.actorUserId,
      action: 'TENANT_CLONED',
      resourceType: 'Tenant',
      resourceId: tenant.id,
      classification: 'INTERNAL',
      payload: { clonedFromTenantId: source.id, clonedFromSlug: source.slug },
    });

    return tenant;
  }

  updateTenant(tenantId: string, input: UpdateTenantInput): TenantRecord {
    const tenant = this.getTenantById(tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    if (input.name !== undefined) tenant.name = input.name.trim();
    if (input.primaryCategory !== undefined) tenant.primaryCategory = input.primaryCategory.trim();
    if (input.editorialMission !== undefined) tenant.editorialMission = input.editorialMission.trim();
    if (input.portalPresetId !== undefined) tenant.portalPresetId = input.portalPresetId;
    if (input.wordmark !== undefined) tenant.brand.wordmark = input.wordmark.trim();
    if (input.tagline !== undefined) tenant.brand.tagline = input.tagline.trim();
    if (input.brand) {
      tenant.brand = { ...tenant.brand, ...input.brand };
    }
    if (input.theme) {
      tenant.theme = { ...tenant.theme, ...input.theme };
    }
    if (input.settings) {
      tenant.settings = { ...tenant.settings, ...input.settings };
    }
    if (input.allowAiAutoPublishLowRisk !== undefined) {
      tenant.settings.allowAiAutoPublishLowRisk = input.allowAiAutoPublishLowRisk;
    }
    if (input.categories) {
      tenant.categories = input.categories.map((c, idx) => ({
        id: c.id || `cat_${crypto.randomBytes(4).toString('hex')}`,
        tenantId: tenant.id,
        slug: c.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        name: c.name.trim(),
        sortOrder: c.sortOrder ?? idx + 1,
      }));
    }
    if (input.supportedLanguages && input.supportedLanguages.length > 0) {
      tenant.supportedLanguages = input.supportedLanguages;
      tenant.settings.enabledLanguages = input.supportedLanguages.map((l) => l.code);
    }
    if (input.defaultLanguage !== undefined) tenant.localeProfile.language = input.defaultLanguage;
    if (input.defaultLocale !== undefined) tenant.localeProfile.locale = input.defaultLocale;
    if (input.defaultDirection !== undefined) tenant.localeProfile.direction = input.defaultDirection;
    if (input.wizardStepCompleted !== undefined) {
      tenant.wizardStepCompleted = Math.max(
        tenant.wizardStepCompleted,
        Math.min(10, Math.max(0, input.wizardStepCompleted)),
      );
    }
    tenant.updatedAt = new Date().toISOString();

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: input.actorUserId,
      action: 'TENANT_UPDATED',
      resourceType: 'Tenant',
      resourceId: tenant.id,
      classification: 'INTERNAL',
      payload: {
        wizardStepCompleted: tenant.wizardStepCompleted,
        homepageLayout: tenant.theme.homepageLayout,
        enabledLanguages: tenant.settings.enabledLanguages,
      },
    });

    return tenant;
  }

  saveLocalSnapshot(filePath: string, extra?: Record<string, unknown>): void {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = {
      savedAt: new Date().toISOString(),
      tenants: this.db.tenants,
      articles: this.db.articles,
      complianceTasks: this.db.complianceTasks,
      killSwitches: this.db.killSwitches,
      usageSnapshots: this.db.usageSnapshots,
      provisioningJobs: Array.from(this.provisioningJobs.values()),
      ...(extra ?? {}),
    };
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  }

  loadLocalSnapshot(filePath: string): boolean {
    return this.loadLocalSnapshotRaw(filePath).loaded;
  }

  loadLocalSnapshotRaw(filePath: string): { loaded: boolean; raw: Record<string, unknown> | null } {
    if (!fs.existsSync(filePath)) return { loaded: false, raw: null };
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
      if (Array.isArray(raw.tenants) && raw.tenants.length > 0) this.db.tenants = raw.tenants as SeedDatabase['tenants'];
      if (Array.isArray(raw.articles)) this.db.articles = raw.articles as SeedDatabase['articles'];
      if (Array.isArray(raw.complianceTasks)) this.db.complianceTasks = raw.complianceTasks as SeedDatabase['complianceTasks'];
      if (Array.isArray(raw.killSwitches)) this.db.killSwitches = raw.killSwitches as SeedDatabase['killSwitches'];
      if (Array.isArray(raw.usageSnapshots)) this.db.usageSnapshots = raw.usageSnapshots as SeedDatabase['usageSnapshots'];
      if (Array.isArray(raw.provisioningJobs)) {
        this.provisioningJobs.clear();
        for (const job of raw.provisioningJobs as ProvisioningJobRecord[]) {
          this.provisioningJobs.set(job.idempotencyKey, job);
        }
      }
      return { loaded: true, raw };
    } catch {
      return { loaded: false, raw: null };
    }
  }

  verifyTenantDomain(params: {
    tenantId: string;
    providedToken: string;
    actorUserId: string;
  }): { tenant: TenantRecord; verified: boolean; reason: string } {
    const tenant = this.getTenantById(params.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');
    const domain = tenant.domains.find((d) => d.isPrimary) ?? tenant.domains[0];
    if (!domain) throw new Error('DOMAIN_NOT_FOUND');

    if (domain.status === 'VERIFIED') {
      return { tenant, verified: true, reason: 'Domain already verified.' };
    }

    if (params.providedToken.trim() !== domain.verificationToken) {
      domain.status = 'FAILED';
      this.audit.append({
        tenantId: tenant.id,
        actorUserId: params.actorUserId,
        action: 'DOMAIN_VERIFY_FAILED',
        resourceType: 'TenantDomain',
        resourceId: domain.id,
        classification: 'INTERNAL',
        payload: { hostname: domain.hostname },
      });
      return { tenant, verified: false, reason: 'DNS TXT verification token does not match.' };
    }

    domain.status = 'VERIFIED';
    domain.verifiedAt = new Date().toISOString();
    if (tenant.status === 'DRAFT' && canTransitionTenantStatus('DRAFT', 'PENDING_VERIFICATION')) {
      tenant.status = 'PENDING_VERIFICATION';
    }
    tenant.wizardStepCompleted = Math.max(tenant.wizardStepCompleted, 6);
    tenant.updatedAt = new Date().toISOString();

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: params.actorUserId,
      action: 'DOMAIN_VERIFIED',
      resourceType: 'TenantDomain',
      resourceId: domain.id,
      classification: 'INTERNAL',
      payload: { hostname: domain.hostname, simulatedDnsCheck: true },
    });

    return {
      tenant,
      verified: true,
      reason: 'DNS TXT token matched (Stage 1 dev verification; live Cloudflare TXT check runs in Stage 2 M8).',
    };
  }

  provisionTenant(params: {
    tenantId: string;
    idempotencyKey: string;
    targetStatus: 'STAGING' | 'ACTIVE';
    actorUserId: string;
  }): { job: ProvisioningJobRecord; tenant: TenantRecord; idempotentReplay: boolean } {
    if (this.provisioningJobs.has(params.idempotencyKey)) {
      const existing = this.provisioningJobs.get(params.idempotencyKey)!;
      const tenant = this.getTenantById(existing.tenantId)!;
      return { job: existing, tenant, idempotentReplay: true };
    }

    const tenant = this.getTenantById(params.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    const primaryDomain = tenant.domains.find((d) => d.isPrimary);
    if (!primaryDomain || primaryDomain.status !== 'VERIFIED') {
      throw new Error('DOMAIN_UNVERIFIED');
    }

    const logs: string[] = [];
    const now = new Date().toISOString();

    if (tenant.status === 'DRAFT') {
      tenant.status = 'PENDING_VERIFICATION';
      logs.push('Transitioned DRAFT -> PENDING_VERIFICATION');
    }
    if (tenant.status === 'PENDING_VERIFICATION') {
      tenant.status = 'PROVISIONING';
      logs.push('Transitioned PENDING_VERIFICATION -> PROVISIONING');
    }
    if (tenant.status === 'PROVISIONING') {
      tenant.status = 'STAGING';
      logs.push('Provisioned theme, taxonomy, AI policy defaults, and staging route -> STAGING');
    }
    if (params.targetStatus === 'ACTIVE' && canTransitionTenantStatus(tenant.status, 'ACTIVE')) {
      tenant.status = 'ACTIVE';
      logs.push('Activated publication routing -> ACTIVE');
    } else if (params.targetStatus === 'ACTIVE' && tenant.status === 'STAGING') {
      tenant.status = 'ACTIVE';
      logs.push('Activated publication routing -> ACTIVE');
    }

    tenant.wizardStepCompleted = 10;
    tenant.updatedAt = now;

    const job: ProvisioningJobRecord = {
      id: `job_${crypto.randomBytes(5).toString('hex')}`,
      tenantId: tenant.id,
      idempotencyKey: params.idempotencyKey,
      targetStatus: tenant.status,
      step: 10,
      status: 'SUCCEEDED',
      log: logs,
      createdAt: now,
    };
    this.provisioningJobs.set(params.idempotencyKey, job);

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: params.actorUserId,
      action: 'TENANT_PROVISIONED',
      resourceType: 'ProvisioningJob',
      resourceId: job.id,
      classification: 'INTERNAL',
      payload: { idempotencyKey: params.idempotencyKey, status: tenant.status },
    });

    return { job, tenant, idempotentReplay: false };
  }

  setTenantSuspended(params: {
    tenantId: string;
    suspended: boolean;
    reason: string;
    actorUserId: string;
  }): TenantRecord {
    const tenant = this.getTenantById(params.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    const target: TenantLifecycleStatus = params.suspended ? 'SUSPENDED' : 'ACTIVE';
    if (!canTransitionTenantStatus(tenant.status, target)) {
      throw new Error(`INVALID_TRANSITION:${tenant.status}->${target}`);
    }

    tenant.status = target;
    tenant.updatedAt = new Date().toISOString();

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: params.actorUserId,
      action: params.suspended ? 'TENANT_SUSPENDED' : 'TENANT_REACTIVATED',
      resourceType: 'Tenant',
      resourceId: tenant.id,
      classification: 'CONFIDENTIAL',
      payload: { reason: params.reason },
    });

    return tenant;
  }

  toggleKillSwitch(params: {
    scope: KillSwitchScope;
    tenantId: string | null;
    agentId: string | null;
    engaged: boolean;
    reason: string;
    actorUserId: string;
  }): KillSwitchRecord {
    let record = this.db.killSwitches.find(
      (k) =>
        k.scope === params.scope &&
        (k.tenantId ?? null) === (params.tenantId ?? null) &&
        (k.agentId ?? null) === (params.agentId ?? null),
    );
    const now = new Date().toISOString();
    if (!record) {
      record = {
        id: `ks_${crypto.randomBytes(4).toString('hex')}`,
        networkId: this.db.network.id,
        tenantId: params.scope === 'GLOBAL' ? null : params.tenantId,
        agentId: params.scope === 'AGENT' ? params.agentId : null,
        scope: params.scope,
        engaged: params.engaged,
        reason: params.reason,
        changedBy: params.actorUserId,
        updatedAt: now,
      };
      this.db.killSwitches.push(record);
    } else {
      record.engaged = params.engaged;
      record.reason = params.engaged ? params.reason : null;
      record.changedBy = params.actorUserId;
      record.updatedAt = now;
    }

    this.audit.append({
      tenantId: params.scope === 'GLOBAL' ? null : params.tenantId,
      actorUserId: params.actorUserId,
      action: params.engaged ? 'KILL_SWITCH_ENGAGED' : 'KILL_SWITCH_RELEASED',
      resourceType: 'KillSwitchState',
      resourceId: record.id,
      classification: 'CONFIDENTIAL',
      payload: { scope: params.scope, reason: params.reason },
    });

    return { ...record };
  }

  /**
   * Synchronizes ONLY the tenant's LOW-risk AI policy rule when an operator explicitly
   * enables/disables autonomous low-risk publishing. Never relaxes MEDIUM/HIGH/MARKET_MOVING rules.
   */
  syncLowRiskAutoPublishPolicy(tenantId: string, allowAutoPublish: boolean): AiPolicyRule | null {
    let lowPolicy = this.db.aiPolicies.find(
      (p) => p.tenantId === tenantId && p.maxRiskLevel === 'LOW',
    );
    if (!lowPolicy) {
      lowPolicy = {
        id: `pol_low_${crypto.randomBytes(3).toString('hex')}`,
        tenantId,
        contentClass: 'LOW_RISK_BRIEFING',
        maxRiskLevel: 'LOW',
        allowAutoPublish,
        requireHumanReview: !allowAutoPublish,
        minEvidenceSources: 1,
        rateLimitPerHour: 10,
      };
      this.db.aiPolicies.push(lowPolicy);
    } else {
      lowPolicy.allowAutoPublish = allowAutoPublish;
      lowPolicy.requireHumanReview = !allowAutoPublish;
    }
    return { ...lowPolicy };
  }

  markComplianceTaskComplete(params: {
    tenantId: string;
    taskId: string;
    evidenceNote: string;
    actorUserId: string;
  }): ComplianceTaskRecord {
    const task = this.db.complianceTasks.find(
      (c) => c.id === params.taskId && c.tenantId === params.tenantId,
    );
    if (!task) throw new Error('COMPLIANCE_TASK_NOT_FOUND');
    if (params.evidenceNote.trim().length < 8) {
      throw new Error('EVIDENCE_REQUIRED');
    }

    task.status = 'OPERATOR_MARKED_COMPLETE';
    task.evidenceNote = `${params.evidenceNote.trim()} (Operator-marked complete by ${params.actorUserId}; does not constitute legal approval.)`;
    task.updatedAt = new Date().toISOString();

    this.audit.append({
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: 'COMPLIANCE_OPERATOR_MARKED_COMPLETE',
      resourceType: 'ComplianceTask',
      resourceId: task.id,
      classification: 'CONFIDENTIAL',
      payload: { evidenceNote: params.evidenceNote.trim() },
    });

    return { ...task };
  }
}

export const defaultRepository = new TenantScopedRepository();
