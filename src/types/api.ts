/**
 * Client-side API response contracts mirroring server.ts /api/v1 responses.
 */

import type { TenantRecord } from '../modules/tenant/types';
import type { ArticleSummary } from '../modules/editorial/state-machine';
import type { SourceRecord } from '../modules/ingestion/source-policy';
import type { AiAgentRecord, AiPolicyRule, KillSwitchRecord } from '../modules/ai/policy-engine';
import type { RoleDefinition } from '../modules/auth/rbac';
import type { ComplianceTaskRecord, TenantUsageSnapshot } from '../modules/db/seed';
import type { SchemaEntityMeta } from '../modules/db/schema-catalog';
import type { CorrectionNoticeRecord } from '../modules/editorial/cms-store';

export interface SchemaSummary {
  totalEntities: number;
  tenantScopedEntities: number;
  networkEntities: number;
  byDomain: { domain: string; count: number }[];
}

export interface BootstrapPayload {
  network: {
    id: string;
    brandName: string;
    primaryDomain: string;
    legalEntity: string;
    defaultTenantSlug: string;
  };
  plans: {
    code: string;
    name: string;
    maxUsers: number;
    maxArticlesPerMonth: number;
    maxAiTokensPerMonth: number;
    maxStorageGb: number;
    monthlyPriceCents: number;
  }[];
  tenants: TenantRecord[];
  activeTenant: TenantRecord;
  articles: ArticleSummary[];
  sources: SourceRecord[];
  aiAgents: AiAgentRecord[];
  aiPolicies: AiPolicyRule[];
  killSwitches: KillSwitchRecord[];
  complianceTasks: ComplianceTaskRecord[];
  usage: TenantUsageSnapshot | null;
  roles: RoleDefinition[];
  schemaSummary: SchemaSummary;
  jsonLd: Record<string, unknown>;
  corrections: CorrectionNoticeRecord[];
}

export interface SchemaCatalogPayload {
  summary: SchemaSummary;
  entities: SchemaEntityMeta[];
}

export interface FxWidgetPayload {
  base: string;
  asOf: string;
  sourceLabel: string;
  delayNotice: string;
  isReferenceSeed: boolean;
  rates: Record<string, number>;
  conversion: {
    amount: number;
    from: string;
    to: string;
    result: number;
  };
}

export interface WeatherBulletinPayload {
  items: {
    city: string;
    country: string;
    timezone: string;
    temperatureC: number;
    condition: string;
    sourceLabel: string;
    isReferenceSeed: boolean;
    updatedAt: string;
  }[];
  total: number;
}

export interface ArticleDetailApiPayload {
  article: ArticleSummary;
  blocks: {
    id: string;
    type: 'paragraph' | 'heading' | 'quote' | 'callout' | 'bullet_list';
    content: string;
    attribution?: string;
  }[];
  currentVersion: number;
  attachedMedia: {
    id: string;
    filename: string;
    previewUrl: string | null;
    rights: {
      licenseType: string;
      creditLine: string;
      altText: string;
      usageApproved: boolean;
    };
  }[];
  claims: {
    id: string;
    claimText: string;
    sourceUrl: string;
    sourceTitle: string;
    evidenceNote: string;
    status: string;
  }[];
  corrections: CorrectionNoticeRecord[];
  revisionCount: number;
  jsonLd?: Record<string, unknown>;
}

