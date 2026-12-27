/**
 * Tenant-scoped repository layer enforcing strict tenant_id isolation,
 * plus M3 idempotent provisioning, DNS TXT verification, compliance operator-marking,
 * and hierarchical kill-switch toggles — every mutation writes a hash-chained AuditEvent.
 */

import crypto from 'node:crypto';
import {
  createSeedDatabase,
  type SeedDatabase,
  type ComplianceTaskRecord,
  type TenantUsageSnapshot,
} from './seed';
import {
  canTransitionTenantStatus,
  type TenantKind,
  type TenantLifecycleStatus,
  type TenantRecord,
  type TextDirection,
} from '../tenant/types';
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
}

export interface UpdateTenantInput {
  name?: string;
  primaryCategory?: string;
  editorialMission?: string;
  wizardStepCompleted?: number;
  wordmark?: string;
  tagline?: string;
  allowAiAutoPublishLowRisk?: boolean;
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
    const now = new Date().toISOString();
    const id = `ten_${crypto.randomBytes(5).toString('hex')}`;
    const verificationToken = `wn-verify-${crypto.randomBytes(8).toString('hex')}`;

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
        wordmark: input.name.trim(),
        tagline: input.primaryCategory.trim(),
        publisherName: input.name.trim(),
        contactEmail: `editorial@${normalizedHost}`,
        editorialPolicyUrl: '/trust/editorial-policy',
        correctionsUrl: '/trust/corrections',
        conflictPolicy: 'Disclose relevant holdings and sponsorships prior to publication.',
      },
      theme: {
        primaryColor: '#0F172A',
        accentColor: '#1E3A5F',
        surfaceMode: 'archival-light',
        displayFont: input.direction === 'RTL' ? 'Amiri' : 'Cormorant Garamond',
        bodyFont: input.direction === 'RTL' ? 'Amiri' : 'Poppins',
        rtlFont: 'Amiri',
        homepageLayout: 'broadsheet-3-tier',
      },
      settings: {
        allowAiAutoPublishLowRisk: false,
        requireTwoStepHighRisk: true,
        requireConflictDisclosure: true,
        marketDataDelayNotice: 'Reference data delayed; not investment advice.',
        enabledLanguages: [input.language.trim()],
        commentsEnabled: false,
        newsletterEnabled: true,
        fxWidgetEnabled: true,
        weatherWidgetEnabled: true,
      },
      categories: [
        { id: `cat_${crypto.randomBytes(4).toString('hex')}`, tenantId: id, slug: 'news', name: 'News', sortOrder: 1 },
        { id: `cat_${crypto.randomBytes(4).toString('hex')}`, tenantId: id, slug: 'markets', name: 'Markets', sortOrder: 2 },
      ],
      createdAt: now,
      updatedAt: now,
    };

    this.db.tenants.push(tenant);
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
      articlesPublished: 0,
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
      payload: { slug: normalizedSlug, kind: input.kind, hostname: normalizedHost },
    });

    return { tenant, idempotentReplay: false };
  }

  updateTenant(tenantId: string, input: UpdateTenantInput): TenantRecord {
    const tenant = this.getTenantById(tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    if (input.name !== undefined) tenant.name = input.name.trim();
    if (input.primaryCategory !== undefined) tenant.primaryCategory = input.primaryCategory.trim();
    if (input.editorialMission !== undefined) tenant.editorialMission = input.editorialMission.trim();
    if (input.wordmark !== undefined) tenant.brand.wordmark = input.wordmark.trim();
    if (input.tagline !== undefined) tenant.brand.tagline = input.tagline.trim();
    if (input.allowAiAutoPublishLowRisk !== undefined) {
      tenant.settings.allowAiAutoPublishLowRisk = input.allowAiAutoPublishLowRisk;
    }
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
      payload: { wizardStepCompleted: tenant.wizardStepCompleted },
    });

    return tenant;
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
