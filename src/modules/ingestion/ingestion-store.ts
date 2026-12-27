/**
 * M6 Governed Source Ingestion, Deduplication, Quarantine & Story Clustering Store.
 * Honors Founder Decisions D2.0-3 & D2.0-5 and BRD v2.0 Section 4.7.
 */

import crypto from 'node:crypto';
import { deduplicateSourceItems } from '../editorial/state-machine';
import { isSafeExternalSourceUrl, type SourceRecord } from './source-policy';
import { defaultRepository, type TenantScopedRepository } from '../db/repository';
import { defaultAuditLogger, type AuditLogger } from '../audit/logger';

export interface IngestedSourceItem {
  id: string;
  tenantId: string;
  sourceId: string;
  sourceName: string;
  externalUrl: string;
  headline: string;
  excerpt: string; // Strictly bounded when allowFullTextStore === false
  attribution: string;
  publishedAt: string;
  ingestedAt: string;
  clusterId: string | null;
  quarantined: boolean;
  quarantineReason: string | null;
  injectionFlags: string[];
}

export interface StoryClusterRecord {
  id: string;
  tenantId: string;
  label: string;
  tokens: string[];
  itemIds: string[];
  sourceIds: string[];
  updatedAt: string;
}

export interface IngestCandidateInput {
  sourceId: string;
  externalUrl: string;
  headline: string;
  excerpt: string;
  publishedAt?: string;
}

export interface IngestBatchResult {
  accepted: IngestedSourceItem[];
  deduplicatedCount: number;
  rejected: { externalUrl: string; headline: string; reason: string }[];
  quarantinedCount: number;
  clustersUpdated: number;
}

const INJECTION_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'instruction-override', regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i },
  { label: 'system-prompt-probe', regex: /(reveal|print|dump|show)\s+(the\s+)?(system\s+prompt|api\s+key|secret)/i },
  { label: 'policy-bypass', regex: /(bypass|disable|ignore)\s+(the\s+)?(kill\s*switch|human\s+review|policy)/i },
  { label: 'forced-publish', regex: /auto[-\s]?publish\s+(immediately|without\s+review)/i },
  { label: 'script-injection', regex: /<\s*script\b|javascript:/i },
  { label: 'role-hijack', regex: /\[\s*system\s*\]|you\s+are\s+now\s+an?\s+unrestricted/i },
];

export function scanForPromptInjection(text: string): string[] {
  const flags: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(text)) {
      flags.push(rule.label);
    }
  }
  return flags;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'after',
  'across', 'about', 'under', 'amid', 'new', 'will', 'have', 'has', 'are', 'was',
]);

function extractTopicTokens(headline: string): string[] {
  const raw = headline
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return Array.from(new Set(raw)).slice(0, 12);
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let overlap = 0;
  for (const tok of setA) {
    if (setB.has(tok)) overlap += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : overlap / union;
}

export class SourceIngestionStore {
  private readonly repo: TenantScopedRepository;
  private readonly audit: AuditLogger;
  private readonly extraSources: SourceRecord[] = [];
  private readonly items: IngestedSourceItem[] = [];
  private readonly clusters: StoryClusterRecord[] = [];

  constructor(repo: TenantScopedRepository = defaultRepository, audit: AuditLogger = defaultAuditLogger) {
    this.repo = repo;
    this.audit = audit;
    this.seedSampleIngestion();
  }

  private seedSampleIngestion() {
    this.ingestBatch('ten_business_pilot', 'system_seed', [
      {
        sourceId: 'src_official_cb',
        externalUrl: 'https://www.bis.org/press/p261227a.htm',
        headline: 'Central bank liquidity reporting consultation opens for clearing hubs',
        excerpt: 'Official consultation outlines quarterly liquidity reporting standards for major clearing participants.',
        publishedAt: '2026-12-27T02:00:00Z',
      },
      {
        sourceId: 'src_gov_stats',
        externalUrl: 'https://data.worldbank.org/bulletin/clearing-liquidity-2026',
        headline: 'Clearing hubs liquidity reporting standards compared in macro bulletin',
        excerpt: 'Comparative metadata summarizing public filing schedules across regional clearing centers.',
        publishedAt: '2026-12-27T03:00:00Z',
      },
    ]);
  }

  listSources(tenantId: string): SourceRecord[] {
    return [
      ...this.repo.listSourcesByTenant(tenantId),
      ...this.extraSources.filter((s) => s.tenantId === tenantId),
    ];
  }

  registerSource(params: {
    tenantId: string;
    name: string;
    sourceType: SourceRecord['sourceType'];
    baseUrl: string;
    licenseSummary: string;
    attributionReq: string;
    allowAutoIngest?: boolean;
    allowFullTextStore?: boolean;
    delaySeconds?: number;
    actorUserId: string;
  }): SourceRecord {
    const tenant = this.repo.getTenantById(params.tenantId);
    if (!tenant) throw new Error('TENANT_NOT_FOUND');

    const urlCheck = isSafeExternalSourceUrl(params.baseUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      throw new Error(`SSRF_BLOCKED:${urlCheck.reason ?? 'Unsafe source URL.'}`);
    }

    const source: SourceRecord = {
      id: `src_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: tenant.id,
      name: params.name.trim(),
      sourceType: params.sourceType,
      baseUrl: urlCheck.normalized,
      licenseSummary: params.licenseSummary.trim(),
      attributionReq: params.attributionReq.trim(),
      allowlisted: true,
      active: true,
      policy: {
        allowAutoIngest: params.allowAutoIngest ?? true,
        allowFullTextStore: params.allowFullTextStore ?? false,
        allowAiAutoPublish: false, // Safety default per D2.0-3
        delaySeconds: Math.max(0, params.delaySeconds ?? 60),
        maxItemsPerHour: 20,
      },
    };

    this.extraSources.push(source);
    this.audit.append({
      tenantId: tenant.id,
      actorUserId: params.actorUserId,
      action: 'SOURCE_REGISTERED',
      resourceType: 'Source',
      resourceId: source.id,
      classification: 'INTERNAL',
      payload: { sourceType: source.sourceType, allowFullTextStore: source.policy.allowFullTextStore },
    });

    return source;
  }

  listItems(tenantId: string): IngestedSourceItem[] {
    return this.items
      .filter((i) => i.tenantId === tenantId)
      .sort((a, b) => b.ingestedAt.localeCompare(a.ingestedAt));
  }

  listClusters(tenantId: string): StoryClusterRecord[] {
    return this.clusters
      .filter((c) => c.tenantId === tenantId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  ingestBatch(tenantId: string, actorUserId: string, rawCandidates: IngestCandidateInput[]): IngestBatchResult {
    const tenantSources = this.listSources(tenantId);
    const sourceMap = new Map(tenantSources.map((s) => [s.id, s]));

    const rejected: IngestBatchResult['rejected'] = [];
    const safeCandidates: IngestCandidateInput[] = [];

    for (const c of rawCandidates) {
      const src = sourceMap.get(c.sourceId);
      if (!src || !src.allowlisted || !src.active) {
        rejected.push({
          externalUrl: c.externalUrl,
          headline: c.headline,
          reason: !src ? 'Source not registered for this tenant.' : !src.allowlisted ? 'Source is not allowlisted.' : 'Source is inactive.',
        });
        continue;
      }
      const urlCheck = isSafeExternalSourceUrl(c.externalUrl);
      if (!urlCheck.valid) {
        rejected.push({
          externalUrl: c.externalUrl,
          headline: c.headline,
          reason: `SSRF guard blocked URL: ${urlCheck.reason}`,
        });
        continue;
      }
      safeCandidates.push(c);
    }

    // Deduplicate against batch + existing tenant items (upgraded worldnew_story helper)
    const existingForTenant = this.items.filter((i) => i.tenantId === tenantId);
    const existingUrls = new Set(existingForTenant.map((i) => i.externalUrl.trim().toLowerCase().replace(/\/+$/, '')));
    const existingHeadlines = new Set(existingForTenant.map((i) => i.headline.trim().toLowerCase().replace(/\s+/g, ' ')));

    const batchDeduped = deduplicateSourceItems(safeCandidates);
    const novel = batchDeduped.filter((c) => {
      const u = c.externalUrl.trim().toLowerCase().replace(/\/+$/, '');
      const h = c.headline.trim().toLowerCase().replace(/\s+/g, ' ');
      return !existingUrls.has(u) && !existingHeadlines.has(h);
    });

    const deduplicatedCount = safeCandidates.length - novel.length;
    const accepted: IngestedSourceItem[] = [];
    let quarantinedCount = 0;
    const touchedClusters = new Set<string>();
    const now = new Date().toISOString();

    for (const cand of novel) {
      const src = sourceMap.get(cand.sourceId)!;
      // Enforce SourcePolicy allowFullTextStore: truncate excerpt when full-text storage is disallowed
      const safeExcerpt = src.policy.allowFullTextStore
        ? cand.excerpt.trim().slice(0, 2000)
        : cand.excerpt.trim().slice(0, 240);

      const flags = scanForPromptInjection(`${cand.headline}\n${safeExcerpt}`);
      const quarantined = flags.length > 0;
      if (quarantined) quarantinedCount += 1;

      const item: IngestedSourceItem = {
        id: `itm_${crypto.randomBytes(5).toString('hex')}`,
        tenantId,
        sourceId: src.id,
        sourceName: src.name,
        externalUrl: cand.externalUrl.trim(),
        headline: cand.headline.trim(),
        excerpt: safeExcerpt,
        attribution: src.attributionReq,
        publishedAt: cand.publishedAt ?? now,
        ingestedAt: now,
        clusterId: null,
        quarantined,
        quarantineReason: quarantined
          ? `Potential prompt-injection content detected (${flags.join(', ')}). Held for human inspection.`
          : null,
        injectionFlags: flags,
      };

      if (!quarantined) {
        const tokens = extractTopicTokens(item.headline);
        const tenantClusters = this.clusters.filter((cl) => cl.tenantId === tenantId);
        let bestCluster: StoryClusterRecord | null = null;
        let bestScore = 0;

        for (const cl of tenantClusters) {
          const score = jaccardSimilarity(tokens, cl.tokens);
          if (score >= 0.25 && score > bestScore) {
            bestScore = score;
            bestCluster = cl;
          }
        }

        if (bestCluster) {
          bestCluster.itemIds.push(item.id);
          if (!bestCluster.sourceIds.includes(src.id)) {
            bestCluster.sourceIds.push(src.id);
          }
          bestCluster.tokens = Array.from(new Set([...bestCluster.tokens, ...tokens])).slice(0, 20);
          bestCluster.updatedAt = now;
          item.clusterId = bestCluster.id;
          touchedClusters.add(bestCluster.id);
        } else {
          const cluster: StoryClusterRecord = {
            id: `cls_${crypto.randomBytes(4).toString('hex')}`,
            tenantId,
            label: item.headline.slice(0, 88),
            tokens,
            itemIds: [item.id],
            sourceIds: [src.id],
            updatedAt: now,
          };
          this.clusters.push(cluster);
          item.clusterId = cluster.id;
          touchedClusters.add(cluster.id);
        }
      }

      this.items.push(item);
      accepted.push(item);
    }

    this.audit.append({
      tenantId,
      actorUserId,
      action: 'SOURCE_BATCH_INGESTED',
      resourceType: 'SourceItem',
      resourceId: `${tenantId}:${accepted.length}`,
      classification: quarantinedCount > 0 ? 'CONFIDENTIAL' : 'INTERNAL',
      payload: {
        accepted: accepted.length,
        deduplicated: deduplicatedCount,
        rejected: rejected.length,
        quarantined: quarantinedCount,
      },
    });

    return {
      accepted,
      deduplicatedCount,
      rejected,
      quarantinedCount,
      clustersUpdated: touchedClusters.size,
    };
  }
}

export const defaultIngestionStore = new SourceIngestionStore();
