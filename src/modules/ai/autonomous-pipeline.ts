/**
 * M9 Autonomous Per-Outlet AI News Pipeline (BRD v2.0 D2.0-3, D2.0-5).
 *
 * Extends existing modules WITHOUT duplicating them:
 * - Feed discovery & SSRF checks: `feed-discovery.ts` + `source-policy.ts`
 * - Deduplication, prompt-injection quarantine, clustering: `SourceIngestionStore`
 * - LLM drafting & escalation queue: `AiOrchestratorService` (`@google/genai` or `fallback-no-key`)
 * - Kill-switch & publish gates: `evaluateAiPublishPolicy`
 * - Persistence & Portal Viewer live feed: `TenantScopedRepository` (`upsertArticle`)
 * - Audit trail: SHA-256 hash-chained `AuditLogger`
 */

import crypto from 'node:crypto';
import type { ArticleSummary, RiskClassification } from '../editorial/state-machine';
import { defaultRepository, type TenantScopedRepository } from '../db/repository';
import { defaultAuditLogger, type AuditLogger } from '../audit/logger';
import { defaultIngestionStore, type SourceIngestionStore } from '../ingestion/ingestion-store';
import { defaultAiOrchestrator, type AiOrchestratorService } from './orchestrator';
import { evaluateAiPublishPolicy } from './policy-engine';
import { isSafeExternalSourceUrl } from '../ingestion/source-policy';
import {
  discoverItemsFromFeed,
  type ApprovedFeedConfig,
  type DiscoveredFeedItem,
  type FeedFetchResult,
  type SafeFetcher,
} from './feed-discovery';

export type AutonomousCadence = 'MANUAL' | 'HOURLY' | 'EVERY_6H' | 'DAILY';

export interface OutletAiProfile {
  tenantId: string;
  enabled: boolean;
  mission: string;
  topics: string[];
  keywords: string[];
  desks: string[];
  region: string;
  languages: string[];
  cadence: AutonomousCadence;
  maxStoriesPerRun: number;
  autoPublishLowRisk: boolean;
  requireMarketMovingReview: boolean; // Always forced true for D2.0-3 & D2.0-5
  approvedFeeds: ApprovedFeedConfig[];
  updatedAt: string;
  updatedByUserId: string;
}

export type PipelineStageName =
  | 'POLICY_CHECK'
  | 'DISCOVERED'
  | 'FILTERED'
  | 'DRAFTED'
  | 'VERIFIED'
  | 'PUBLISHED'
  | 'ESCALATED'
  | 'HALTED';

export interface PipelineStageLog {
  stage: PipelineStageName;
  timestamp: string;
  detail: string;
  count?: number;
}

export interface PipelineStoryOutcome {
  headline: string;
  externalUrl: string;
  feedName: string;
  publishedAt: string;
  relevanceScore: number;
  riskLevel: RiskClassification;
  isMarketMoving: boolean;
  aiMode: 'live-gemini' | 'fallback-no-key' | 'blocked';
  decision: 'PUBLISHED' | 'ESCALATED_TO_HUMAN' | 'SKIPPED_LOW_RELEVANCE' | 'QUARANTINED' | 'BLOCKED_KILL_SWITCH';
  reason: string;
  articleId: string | null;
  escalationId: string | null;
  aiRunId: string | null;
  injectionFlags: string[];
  evidenceLinks: { title: string; url: string; capturedAt: string }[];
}

export interface PipelineRunRecord {
  id: string;
  tenantId: string;
  triggeredByUserId: string;
  status: 'COMPLETED' | 'HALTED_KILL_SWITCH' | 'HALTED_PAUSED' | 'COMPLETED_WITH_ERRORS';
  startedAt: string;
  finishedAt: string;
  discoveredCount: number;
  deduplicatedCount: number;
  quarantinedCount: number;
  filteredOutCount: number;
  publishedCount: number;
  escalatedCount: number;
  feedResults: Omit<FeedFetchResult, 'items'>[];
  stages: PipelineStageLog[];
  outcomes: PipelineStoryOutcome[];
}

export interface AutonomousSnapshotState {
  profiles: OutletAiProfile[];
  runs: PipelineRunRecord[];
}

const MARKET_MOVING_PATTERNS = [
  /\b(central bank|interest rate|rate cut|rate hike|federal reserve|ecb|boj|imf|bond yield|sovereign debt|inflation|gdp|earnings|merger|acquisition|ipo|bankruptcy|market crash|stock plunge|tariff)\b/i,
];

const HIGH_RISK_PATTERNS = [
  /\b(sanction|war|airstrike|military|coup|election fraud|lawsuit|indictment|criminal|emergency|outbreak|pandemic|cyberattack|terror|scandal|fraud)\b/i,
];

export function classifyStoryRisk(
  headline: string,
  excerpt: string,
): { riskLevel: RiskClassification; isMarketMoving: boolean } {
  const combined = `${headline} ${excerpt}`;
  if (MARKET_MOVING_PATTERNS.some((re) => re.test(combined))) {
    return { riskLevel: 'MARKET_MOVING', isMarketMoving: true };
  }
  if (HIGH_RISK_PATTERNS.some((re) => re.test(combined))) {
    return { riskLevel: 'HIGH', isMarketMoving: false };
  }
  return { riskLevel: 'LOW', isMarketMoving: false };
}

export function scoreMissionRelevance(
  headline: string,
  excerpt: string,
  profile: Pick<OutletAiProfile, 'topics' | 'keywords' | 'desks' | 'mission'>,
): number {
  const text = `${headline} ${excerpt}`.toLowerCase();
  const terms = Array.from(
    new Set(
      [...profile.keywords, ...profile.topics, ...profile.desks]
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 2),
    ),
  );
  if (terms.length === 0) return 1;

  let hits = 0;
  for (const term of terms) {
    if (text.includes(term)) hits += 1;
  }

  // Also check meaningful tokens from mission statement
  if (hits === 0 && profile.mission.trim()) {
    const missionTokens = profile.mission
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 5);
    for (const tok of new Set(missionTokens)) {
      if (text.includes(tok)) {
        hits += 0.5;
      }
    }
  }

  return Math.min(1, Number((hits / Math.min(4, terms.length)).toFixed(2)));
}

function slugifyHeadline(headline: string): string {
  const base = headline
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${base || 'dispatch'}-${crypto.randomBytes(3).toString('hex')}`;
}

export class AutonomousPipelineService {
  private readonly repo: TenantScopedRepository;
  private readonly ingestion: SourceIngestionStore;
  private readonly orchestrator: AiOrchestratorService;
  private readonly audit: AuditLogger;
  private readonly profiles = new Map<string, OutletAiProfile>();
  private readonly runs: PipelineRunRecord[] = [];

  constructor(deps?: {
    repo?: TenantScopedRepository;
    ingestion?: SourceIngestionStore;
    orchestrator?: AiOrchestratorService;
    audit?: AuditLogger;
  }) {
    this.repo = deps?.repo ?? defaultRepository;
    this.ingestion = deps?.ingestion ?? defaultIngestionStore;
    this.orchestrator = deps?.orchestrator ?? defaultAiOrchestrator;
    this.audit = deps?.audit ?? defaultAuditLogger;
  }

  private buildDefaultProfile(tenantId: string): OutletAiProfile {
    const tenant = this.repo.getTenantById(tenantId);
    const tenantSources = this.ingestion.listSources(tenantId);
    const approvedFeeds: ApprovedFeedConfig[] = tenantSources
      .filter((s) => s.allowlisted && s.active)
      .slice(0, 5)
      .map((s) => ({
        id: s.id,
        name: s.name,
        type: s.sourceType === 'LICENSED_API' ? 'OFFICIAL_API' : 'RSS',
        url: s.baseUrl,
        licenseSummary: s.licenseSummary,
        attributionReq: s.attributionReq,
        active: true,
      }));

    const desks = tenant?.categories.map((c) => c.name) ?? ['News', 'Analysis'];
    const topics = tenant
      ? [tenant.primaryCategory, ...desks.slice(0, 3)]
      : ['Global Affairs', 'Economy'];

    return {
      tenantId,
      enabled: true,
      mission:
        tenant?.editorialMission ??
        'Deliver concise, source-attributed journalism verified against primary public records.',
      topics: Array.from(new Set(topics)),
      keywords: desks.map((d) => d.toLowerCase()),
      desks,
      region: tenant?.localeProfile.country ?? 'GLOBAL',
      languages: tenant?.settings.enabledLanguages ?? [tenant?.localeProfile.language ?? 'en'],
      cadence: 'MANUAL',
      maxStoriesPerRun: 5,
      autoPublishLowRisk: Boolean(tenant?.settings.allowAiAutoPublishLowRisk),
      requireMarketMovingReview: true,
      approvedFeeds,
      updatedAt: new Date().toISOString(),
      updatedByUserId: 'system_default',
    };
  }

  getProfile(tenantId: string): OutletAiProfile {
    const existing = this.profiles.get(tenantId);
    if (existing) {
      return {
        ...existing,
        topics: [...existing.topics],
        keywords: [...existing.keywords],
        desks: [...existing.desks],
        languages: [...existing.languages],
        approvedFeeds: existing.approvedFeeds.map((f) => ({ ...f })),
      };
    }
    const def = this.buildDefaultProfile(tenantId);
    this.profiles.set(tenantId, def);
    return {
      ...def,
      approvedFeeds: def.approvedFeeds.map((f) => ({ ...f })),
    };
  }

  upsertProfile(
    tenantId: string,
    actorUserId: string,
    patch: Partial<
      Pick<
        OutletAiProfile,
        | 'enabled'
        | 'mission'
        | 'topics'
        | 'keywords'
        | 'desks'
        | 'region'
        | 'languages'
        | 'cadence'
        | 'maxStoriesPerRun'
        | 'autoPublishLowRisk'
        | 'approvedFeeds'
      >
    >,
  ): OutletAiProfile {
    const tenant = this.repo.getTenantById(tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    // Validate every approved feed URL against SSRF guard
    if (patch.approvedFeeds) {
      for (const feed of patch.approvedFeeds) {
        const check = isSafeExternalSourceUrl(feed.url);
        if (!check.valid) {
          throw new Error(`SSRF_BLOCKED:${feed.name}:${check.reason ?? 'Unsafe feed URL.'}`);
        }
      }
    }

    const current = this.getProfile(tenantId);
    const updated: OutletAiProfile = {
      ...current,
      enabled: patch.enabled ?? current.enabled,
      mission: patch.mission !== undefined ? patch.mission.trim() : current.mission,
      topics: patch.topics ? patch.topics.map((t) => t.trim()).filter(Boolean).slice(0, 20) : current.topics,
      keywords: patch.keywords ? patch.keywords.map((k) => k.trim()).filter(Boolean).slice(0, 30) : current.keywords,
      desks: patch.desks ? patch.desks.map((d) => d.trim()).filter(Boolean).slice(0, 12) : current.desks,
      region: patch.region !== undefined ? patch.region.trim() : current.region,
      languages: patch.languages ? patch.languages.map((l) => l.trim()).filter(Boolean).slice(0, 8) : current.languages,
      cadence: patch.cadence ?? current.cadence,
      maxStoriesPerRun: Math.max(1, Math.min(10, patch.maxStoriesPerRun ?? current.maxStoriesPerRun)),
      autoPublishLowRisk: patch.autoPublishLowRisk ?? current.autoPublishLowRisk,
      requireMarketMovingReview: true, // Non-negotiable per D2.0-3 & D2.0-5
      approvedFeeds: patch.approvedFeeds
        ? patch.approvedFeeds.map((f) => ({
            id: f.id || `feed_${crypto.randomBytes(4).toString('hex')}`,
            name: f.name.trim(),
            type: f.type,
            url: f.url.trim(),
            licenseSummary: f.licenseSummary.trim() || 'Official public feed metadata; attribution required.',
            attributionReq: f.attributionReq.trim() || f.name.trim(),
            active: f.active,
          }))
        : current.approvedFeeds,
      updatedAt: new Date().toISOString(),
      updatedByUserId: actorUserId,
    };

    this.profiles.set(tenantId, updated);

    // Keep tenant's low-risk auto-publish flag & LOW-risk policy rule synchronized
    if (patch.autoPublishLowRisk !== undefined) {
      if (tenant.settings.allowAiAutoPublishLowRisk !== patch.autoPublishLowRisk) {
        this.repo.updateTenant(tenantId, {
          allowAiAutoPublishLowRisk: patch.autoPublishLowRisk,
          actorUserId,
        });
      }
      this.repo.syncLowRiskAutoPublishPolicy(tenantId, patch.autoPublishLowRisk);
    }

    this.audit.append({
      tenantId,
      actorUserId,
      action: 'AUTONOMOUS_PROFILE_UPDATED',
      resourceType: 'OutletAiProfile',
      resourceId: tenantId,
      classification: 'INTERNAL',
      payload: {
        enabled: updated.enabled,
        cadence: updated.cadence,
        autoPublishLowRisk: updated.autoPublishLowRisk,
        feedCount: updated.approvedFeeds.length,
        topics: updated.topics,
      },
    });

    return this.getProfile(tenantId);
  }

  setPaused(tenantId: string, paused: boolean, reason: string, actorUserId: string): OutletAiProfile {
    const updated = this.upsertProfile(tenantId, actorUserId, { enabled: !paused });
    this.audit.append({
      tenantId,
      actorUserId,
      action: paused ? 'AUTONOMOUS_DESK_PAUSED' : 'AUTONOMOUS_DESK_RESUMED',
      resourceType: 'OutletAiProfile',
      resourceId: tenantId,
      classification: 'CONFIDENTIAL',
      payload: { reason: reason.trim() || (paused ? 'Paused by operator' : 'Resumed by operator') },
    });
    return updated;
  }

  listRuns(tenantId: string): PipelineRunRecord[] {
    return this.runs
      .filter((r) => r.tenantId === tenantId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 25);
  }

  getSnapshot(): AutonomousSnapshotState {
    return {
      profiles: Array.from(this.profiles.values()),
      runs: this.runs.slice(-50),
    };
  }

  loadSnapshot(state: Partial<AutonomousSnapshotState> | null | undefined): void {
    if (!state) return;
    if (Array.isArray(state.profiles)) {
      this.profiles.clear();
      for (const p of state.profiles) {
        if (p?.tenantId) this.profiles.set(p.tenantId, p);
      }
    }
    if (Array.isArray(state.runs)) {
      this.runs.splice(0, this.runs.length, ...state.runs);
    }
  }

  private ensureRegisteredSourceForFeed(
    tenantId: string,
    feed: ApprovedFeedConfig,
    actorUserId: string,
  ): string {
    const existing = this.ingestion
      .listSources(tenantId)
      .find((s) => s.id === feed.id || s.baseUrl.toLowerCase() === feed.url.toLowerCase());
    if (existing) return existing.id;

    const registered = this.ingestion.registerSource({
      tenantId,
      name: feed.name,
      sourceType: feed.type === 'OFFICIAL_API' ? 'OFFICIAL_FILING' : 'APPROVED_RSS',
      baseUrl: feed.url,
      licenseSummary: feed.licenseSummary,
      attributionReq: feed.attributionReq,
      allowAutoIngest: true,
      allowFullTextStore: false, // Never scrape/store full text
      actorUserId,
    });
    return registered.id;
  }

  async runPipeline(params: {
    tenantId: string;
    actorUserId: string;
    fetcher?: SafeFetcher;
    candidatesOverride?: DiscoveredFeedItem[];
    minRelevanceScore?: number;
  }): Promise<PipelineRunRecord> {
    const tenant = this.repo.getTenantById(params.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    const profile = this.getProfile(tenant.id);
    const runId = `apr_${crypto.randomBytes(5).toString('hex')}`;
    const startedAt = new Date().toISOString();
    const stages: PipelineStageLog[] = [];
    const outcomes: PipelineStoryOutcome[] = [];
    const feedResults: Omit<FeedFetchResult, 'items'>[] = [];
    const nowLog = () => new Date().toISOString();

    // Stage 0: Channel enabled check
    if (!profile.enabled) {
      stages.push({
        stage: 'HALTED',
        timestamp: nowLog(),
        detail: 'Autonomous desk is paused for this channel. Resume to run discovery.',
      });
      const halted: PipelineRunRecord = {
        id: runId,
        tenantId: tenant.id,
        triggeredByUserId: params.actorUserId,
        status: 'HALTED_PAUSED',
        startedAt,
        finishedAt: nowLog(),
        discoveredCount: 0,
        deduplicatedCount: 0,
        quarantinedCount: 0,
        filteredOutCount: 0,
        publishedCount: 0,
        escalatedCount: 0,
        feedResults: [],
        stages,
        outcomes: [],
      };
      this.runs.push(halted);
      return halted;
    }

    // Stage 1: GLOBAL > TENANT > AGENT kill-switch check BEFORE any discovery or model call
    const agents = this.repo.listAiAgentsByTenant(tenant.id);
    const defaultAgentId = agents[0]?.id ?? 'agt_research_brief';
    const switches = this.repo.listKillSwitchesForTenant(tenant.id);
    const policies = this.repo.listAiPoliciesByTenant(tenant.id);
    const activePolicy =
      policies.find((p) => p.maxRiskLevel === 'LOW') ?? policies[0] ?? null;

    const preCheck = evaluateAiPublishPolicy({
      tenantId: tenant.id,
      agentId: defaultAgentId,
      contentClass: activePolicy?.contentClass ?? 'GENERAL_NEWS',
      riskLevel: 'LOW',
      evidenceSourceCount: 2,
      isMarketMoving: false,
      policy: activePolicy,
      killSwitches: switches,
    });

    if (preCheck.decision === 'BLOCK_KILL_SWITCH') {
      stages.push({
        stage: 'HALTED',
        timestamp: nowLog(),
        detail: `Kill switch halted autonomous run (${preCheck.blockingSwitchScope}): ${preCheck.reason}`,
      });
      const halted: PipelineRunRecord = {
        id: runId,
        tenantId: tenant.id,
        triggeredByUserId: params.actorUserId,
        status: 'HALTED_KILL_SWITCH',
        startedAt,
        finishedAt: nowLog(),
        discoveredCount: 0,
        deduplicatedCount: 0,
        quarantinedCount: 0,
        filteredOutCount: 0,
        publishedCount: 0,
        escalatedCount: 0,
        feedResults: [],
        stages,
        outcomes: [],
      };
      this.runs.push(halted);
      this.audit.append({
        tenantId: tenant.id,
        actorUserId: params.actorUserId,
        action: 'AUTONOMOUS_RUN_HALTED_KILL_SWITCH',
        resourceType: 'PipelineRun',
        resourceId: runId,
        classification: 'CONFIDENTIAL',
        payload: { scope: preCheck.blockingSwitchScope ?? null, reason: preCheck.reason },
      });
      return halted;
    }

    stages.push({
      stage: 'POLICY_CHECK',
      timestamp: nowLog(),
      detail: `Kill switches clear. Auto-publish low-risk: ${
        profile.autoPublishLowRisk && tenant.settings.allowAiAutoPublishLowRisk ? 'ENABLED' : 'HUMAN_REVIEW_ONLY'
      }.`,
    });

    // Stage 2: Discovery from approved SSRF-safe feeds (or explicit test override)
    let discovered: DiscoveredFeedItem[] = [];
    let hadFeedError = false;
    const feedToSourceId = new Map<string, string>();

    if (params.candidatesOverride) {
      discovered = params.candidatesOverride.slice(0, profile.maxStoriesPerRun * 2);
      for (const item of discovered) {
        if (!feedToSourceId.has(item.feedId)) {
          const matchingFeed = profile.approvedFeeds.find((f) => f.id === item.feedId);
          if (matchingFeed) {
            feedToSourceId.set(
              item.feedId,
              this.ensureRegisteredSourceForFeed(tenant.id, matchingFeed, params.actorUserId),
            );
          } else {
            const firstSource = this.ingestion.listSources(tenant.id)[0];
            if (firstSource) feedToSourceId.set(item.feedId, firstSource.id);
          }
        }
      }
      stages.push({
        stage: 'DISCOVERED',
        timestamp: nowLog(),
        detail: `Evaluated ${discovered.length} supplied candidate item(s).`,
        count: discovered.length,
      });
    } else {
      const activeFeeds = profile.approvedFeeds.filter((f) => f.active);
      for (const feed of activeFeeds) {
        const res = await discoverItemsFromFeed(feed, {
          maxItems: profile.maxStoriesPerRun,
          fetcher: params.fetcher,
        });
        feedResults.push({
          feedId: res.feedId,
          feedName: res.feedName,
          feedUrl: res.feedUrl,
          ok: res.ok,
          error: res.error,
        });
        if (!res.ok) {
          hadFeedError = true;
          continue;
        }
        const sourceId = this.ensureRegisteredSourceForFeed(tenant.id, feed, params.actorUserId);
        feedToSourceId.set(feed.id, sourceId);
        discovered.push(...res.items);
      }
      stages.push({
        stage: 'DISCOVERED',
        timestamp: nowLog(),
        detail: `Polled ${activeFeeds.length} approved feed(s): ${discovered.length} item(s) discovered${
          hadFeedError ? ' (some feeds unreachable/blocked)' : ''
        }.`,
        count: discovered.length,
      });
    }

    // Stage 3: Deduplication, prompt-injection quarantine & Jaccard clustering (reuse SourceIngestionStore)
    const ingestInputs = discovered
      .map((item) => {
        const sourceId = feedToSourceId.get(item.feedId);
        if (!sourceId) return null;
        return {
          sourceId,
          externalUrl: item.externalUrl,
          headline: item.headline,
          excerpt: item.excerpt,
          publishedAt: item.publishedAt,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const ingestResult =
      ingestInputs.length > 0
        ? this.ingestion.ingestBatch(tenant.id, params.actorUserId, ingestInputs)
        : { accepted: [], deduplicatedCount: 0, rejected: [], quarantinedCount: 0, clustersUpdated: 0 };

    const minScore = params.minRelevanceScore ?? 0.25;
    let filteredOutCount = 0;

    const toProcess = [];
    for (const item of ingestResult.accepted) {
      if (item.quarantined) {
        outcomes.push({
          headline: item.headline,
          externalUrl: item.externalUrl,
          feedName: item.sourceName,
          publishedAt: item.publishedAt,
          relevanceScore: 0,
          riskLevel: 'HIGH',
          isMarketMoving: false,
          aiMode: 'blocked',
          decision: 'QUARANTINED',
          reason: item.quarantineReason ?? 'Prompt-injection quarantine.',
          articleId: null,
          escalationId: null,
          aiRunId: null,
          injectionFlags: item.injectionFlags,
          evidenceLinks: [{ title: item.sourceName, url: item.externalUrl, capturedAt: item.ingestedAt }],
        });
        continue;
      }

      const relevance = scoreMissionRelevance(item.headline, item.excerpt, profile);
      if (relevance < minScore) {
        filteredOutCount += 1;
        outcomes.push({
          headline: item.headline,
          externalUrl: item.externalUrl,
          feedName: item.sourceName,
          publishedAt: item.publishedAt,
          relevanceScore: relevance,
          riskLevel: 'LOW',
          isMarketMoving: false,
          aiMode: 'blocked',
          decision: 'SKIPPED_LOW_RELEVANCE',
          reason: `Relevance score (${relevance}) below threshold (${minScore}) for outlet mission/keywords.`,
          articleId: null,
          escalationId: null,
          aiRunId: null,
          injectionFlags: [],
          evidenceLinks: [{ title: item.sourceName, url: item.externalUrl, capturedAt: item.ingestedAt }],
        });
        continue;
      }

      toProcess.push({ item, relevance });
    }

    toProcess.sort((a, b) => b.relevance - a.relevance);
    const shortlisted = toProcess.slice(0, profile.maxStoriesPerRun);

    stages.push({
      stage: 'FILTERED',
      timestamp: nowLog(),
      detail: `${shortlisted.length} relevant story/stories shortlisted · ${ingestResult.deduplicatedCount} deduplicated · ${ingestResult.quarantinedCount} quarantined · ${filteredOutCount} off-topic.`,
      count: shortlisted.length,
    });

    // Stage 4 & 5: Draft via AiOrchestratorService, verify, then Auto-Publish OR Escalate
    let publishedCount = 0;
    let escalatedCount = 0;
    const canAutoPublishByToggle =
      profile.autoPublishLowRisk && tenant.settings.allowAiAutoPublishLowRisk;

    for (const { item, relevance } of shortlisted) {
      const { riskLevel, isMarketMoving } = classifyStoryRisk(item.headline, item.excerpt);
      const evidenceLinks = [
        { title: item.sourceName, url: item.externalUrl, capturedAt: item.ingestedAt },
      ];

      const aiRun = await this.orchestrator.executeRun({
        tenantId: tenant.id,
        agentId: defaultAgentId,
        taskType: 'RESEARCH_BRIEF',
        targetLanguage: profile.languages[0] ?? tenant.localeProfile.language,
        riskLevel,
        isMarketMoving,
        evidenceSourceCount: Math.max(1, evidenceLinks.length),
        provenanceSourceIds: [item.sourceId],
        sourceTitle: item.headline,
        sourceText: item.excerpt,
        actorUserId: params.actorUserId,
      });

      const mayAutoPublish =
        canAutoPublishByToggle &&
        aiRun.mode !== 'blocked' &&
        !isMarketMoving &&
        riskLevel === 'LOW' &&
        aiRun.injectionFlags.length === 0 &&
        !aiRun.escalationId &&
        aiRun.policyResult.decision === 'ALLOW_AUTO_PUBLISH';

      if (mayAutoPublish) {
        const category = tenant.categories[0] ?? { slug: 'news', name: 'News' };
        const articleId = `art_ai_${crypto.randomBytes(4).toString('hex')}`;
        const publishedAt = new Date().toISOString();
        const article: ArticleSummary = {
          id: articleId,
          tenantId: tenant.id,
          storyGroupId: item.clusterId ?? `grp_${crypto.randomBytes(4).toString('hex')}`,
          slug: slugifyHeadline(item.headline),
          categorySlug: category.slug,
          categoryName: category.name,
          title: aiRun.output?.headlineSuggestions[0] ?? item.headline,
          deck: aiRun.output?.summary ?? item.excerpt,
          language: tenant.localeProfile.language,
          locale: tenant.localeProfile.locale,
          direction: tenant.localeProfile.direction,
          status: 'PUBLISHED',
          contentType: 'DATA_BULLETIN',
          riskLevel: 'LOW',
          verificationStatus: 'VERIFIED',
          authorName: `${tenant.brand.wordmark} Autonomous Desk`,
          authorRole: 'AI-Assisted Briefing (Policy-Bounded)',
          conflictDisclosure: null,
          dataDelayNotice: tenant.settings.marketDataDelayNotice || null,
          aiAssisted: true,
          aiDisclosureNote: `Prepared autonomously via ${aiRun.model} (${aiRun.mode}) from verified source metadata: ${item.externalUrl}.`,
          heroImageUrl: null,
          heroImageAlt: null,
          readTimeMinutes: 2,
          publishedAt,
          sourceAttribution: `${item.sourceName} — ${item.externalUrl}`,
        };

        this.repo.upsertArticle(article);
        publishedCount += 1;

        this.audit.append({
          tenantId: tenant.id,
          actorUserId: params.actorUserId,
          action: 'AUTONOMOUS_ARTICLE_PUBLISHED',
          resourceType: 'Article',
          resourceId: articleId,
          classification: 'INTERNAL',
          payload: {
            aiRunId: aiRun.id,
            aiMode: aiRun.mode,
            sourceUrl: item.externalUrl,
            relevanceScore: relevance,
          },
        });

        outcomes.push({
          headline: article.title,
          externalUrl: item.externalUrl,
          feedName: item.sourceName,
          publishedAt: item.publishedAt,
          relevanceScore: relevance,
          riskLevel,
          isMarketMoving,
          aiMode: aiRun.mode,
          decision: 'PUBLISHED',
          reason: 'Low-risk, source-attributed item auto-published under enabled outlet policy.',
          articleId,
          escalationId: null,
          aiRunId: aiRun.id,
          injectionFlags: aiRun.injectionFlags,
          evidenceLinks,
        });
      } else {
        escalatedCount += 1;
        const escReason = isMarketMoving
          ? 'Market-moving story escalated for mandatory human editor review (D2.0-3 & D2.0-5).'
          : riskLevel === 'HIGH'
            ? 'High-risk topic escalated for mandatory human editor review.'
            : !canAutoPublishByToggle
              ? 'Auto-publish is off for this channel; draft held for human editorial sign-off.'
              : aiRun.policyResult.reason;

        outcomes.push({
          headline: item.headline,
          externalUrl: item.externalUrl,
          feedName: item.sourceName,
          publishedAt: item.publishedAt,
          relevanceScore: relevance,
          riskLevel,
          isMarketMoving,
          aiMode: aiRun.mode,
          decision: aiRun.mode === 'blocked' ? 'BLOCKED_KILL_SWITCH' : 'ESCALATED_TO_HUMAN',
          reason: escReason,
          articleId: null,
          escalationId: aiRun.escalationId,
          aiRunId: aiRun.id,
          injectionFlags: aiRun.injectionFlags,
          evidenceLinks,
        });
      }
    }

    if (shortlisted.length > 0) {
      stages.push({
        stage: 'DRAFTED',
        timestamp: nowLog(),
        detail: `Drafted ${shortlisted.length} structured briefing(s) with canonical URL provenance.`,
        count: shortlisted.length,
      });
      stages.push({
        stage: 'VERIFIED',
        timestamp: nowLog(),
        detail: `Applied risk classification, injection screening, and policy gates.`,
        count: shortlisted.length,
      });
    }
    if (publishedCount > 0) {
      stages.push({
        stage: 'PUBLISHED',
        timestamp: nowLog(),
        detail: `Auto-published ${publishedCount} low-risk story/stories to Portal Viewer.`,
        count: publishedCount,
      });
    }
    if (escalatedCount > 0) {
      stages.push({
        stage: 'ESCALATED',
        timestamp: nowLog(),
        detail: `Routed ${escalatedCount} story/stories to Human Escalation Queue.`,
        count: escalatedCount,
      });
    }

    const record: PipelineRunRecord = {
      id: runId,
      tenantId: tenant.id,
      triggeredByUserId: params.actorUserId,
      status: hadFeedError ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED',
      startedAt,
      finishedAt: nowLog(),
      discoveredCount: discovered.length,
      deduplicatedCount: ingestResult.deduplicatedCount,
      quarantinedCount: ingestResult.quarantinedCount,
      filteredOutCount,
      publishedCount,
      escalatedCount,
      feedResults,
      stages,
      outcomes,
    };
    this.runs.push(record);

    this.audit.append({
      tenantId: tenant.id,
      actorUserId: params.actorUserId,
      action: 'AUTONOMOUS_PIPELINE_RUN_COMPLETED',
      resourceType: 'PipelineRun',
      resourceId: runId,
      classification: 'INTERNAL',
      payload: {
        status: record.status,
        discovered: record.discoveredCount,
        published: record.publishedCount,
        escalated: record.escalatedCount,
        quarantined: record.quarantinedCount,
      },
    });

    return record;
  }
}

export const defaultAutonomousPipeline = new AutonomousPipelineService();
