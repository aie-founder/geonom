/**
 * Deterministic M1 seed dataset honoring Founder Decisions D2.0-1 through D2.0-5.
 * Contains zero fabricated API secrets, zero hardcoded passwords, and clearly
 * labels reference pilot data pending Stage-2 live PostgreSQL cutover.
 */

import type { TenantRecord } from '../tenant/types';
import type { ArticleSummary } from '../editorial/state-machine';
import type { SourceRecord } from '../ingestion/source-policy';
import type { AiAgentRecord, AiPolicyRule, KillSwitchRecord } from '../ai/policy-engine';
import { ROLE_DEFINITIONS } from '../auth/rbac';
import { SCHEMA_SUMMARY_COUNTS } from './schema-catalog';
import { getRuntimeConfig } from '../../lib/env';

export interface ComplianceTaskRecord {
  id: string;
  tenantId: string;
  jurisdiction: string;
  category: string;
  title: string;
  status: 'PENDING' | 'IN_REVIEW' | 'OPERATOR_MARKED_COMPLETE' | 'NOT_APPLICABLE';
  evidenceNote: string;
  updatedAt: string;
}

export interface TenantUsageSnapshot {
  tenantId: string;
  period: string;
  activeUsers: number;
  maxUsers: number;
  articlesPublished: number;
  maxArticlesPerMonth: number;
  aiTokensUsed: number;
  maxAiTokensPerMonth: number;
  storageGbUsed: number;
  maxStorageGb: number;
  estimatedCostUsd: number;
}

export interface SeedDatabase {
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
  articles: ArticleSummary[];
  sources: SourceRecord[];
  aiAgents: AiAgentRecord[];
  aiPolicies: AiPolicyRule[];
  killSwitches: KillSwitchRecord[];
  complianceTasks: ComplianceTaskRecord[];
  usageSnapshots: TenantUsageSnapshot[];
  rolesCount: number;
  schemaSummary: typeof SCHEMA_SUMMARY_COUNTS;
}

export function createSeedDatabase(): SeedDatabase {
  const cfg = getRuntimeConfig();
  const networkId = 'net_worldnews_01';

  const tenants: TenantRecord[] = [
    {
      id: 'ten_business_pilot',
      networkId,
      planCode: 'NETWORK_PILOT',
      slug: 'business-pilot',
      name: 'Global Business Ledger (Pilot)',
      kind: 'OWNED_MEDIA',
      status: 'STAGING',
      primaryCategory: 'Business & Markets',
      editorialMission:
        'Independent business, trade, corporate disclosures, and macro-economic journalism governed by explicit sourcing and conflict-of-interest safeguards.',
      localeProfile: {
        language: 'en',
        locale: 'en-US',
        script: 'Latn',
        direction: 'LTR',
        country: 'GLOBAL',
        timezone: 'UTC',
        currency: 'USD',
      },
      isReferencePilot: true,
      wizardStepCompleted: 7,
      domains: [
        {
          id: 'dom_biz_primary',
          tenantId: 'ten_business_pilot',
          hostname: `business.${cfg.networkPrimaryDomain}`,
          isPrimary: true,
          status: 'VERIFIED',
          verificationToken: 'wn-verify-pilot-pending-dns',
          verifiedAt: '2026-12-27T05:00:00Z',
        },
      ],
      brand: {
        wordmark: 'Business Ledger',
        tagline: 'Markets, Trade & Corporate Disclosures',
        publisherName: `${cfg.networkBrandName} — Business News Pilot`,
        contactEmail: `editorial@${cfg.networkPrimaryDomain}`,
        editorialPolicyUrl: '/trust/editorial-policy',
        correctionsUrl: '/trust/corrections',
        conflictPolicy:
          'All reporters and contributors disclose holdings, sponsorships, and potential conflicts prior to filing.',
      },
      theme: {
        primaryColor: '#0F172A',
        accentColor: '#1E3A5F',
        surfaceMode: 'archival-light',
        displayFont: 'Cormorant Garamond',
        bodyFont: 'Poppins',
        rtlFont: 'Amiri',
        homepageLayout: 'broadsheet-3-tier',
      },
      settings: {
        allowAiAutoPublishLowRisk: false,
        requireTwoStepHighRisk: true,
        requireConflictDisclosure: true,
        marketDataDelayNotice: 'Reference FX values delayed; not investment advice.',
        enabledLanguages: ['en', 'ar'],
        commentsEnabled: false,
        newsletterEnabled: true,
        fxWidgetEnabled: true,
        weatherWidgetEnabled: true,
      },
      categories: [
        { id: 'cat_biz_markets', tenantId: 'ten_business_pilot', slug: 'markets', name: 'Markets', sortOrder: 1 },
        { id: 'cat_biz_economy', tenantId: 'ten_business_pilot', slug: 'economy', name: 'Economy', sortOrder: 2 },
        { id: 'cat_biz_trade', tenantId: 'ten_business_pilot', slug: 'trade', name: 'Trade', sortOrder: 3 },
        { id: 'cat_biz_industry', tenantId: 'ten_business_pilot', slug: 'industry', name: 'Industry', sortOrder: 4 },
        { id: 'cat_biz_disclosures', tenantId: 'ten_business_pilot', slug: 'disclosures', name: 'Disclosures', sortOrder: 5 },
      ],
      createdAt: '2026-12-27T05:00:00Z',
      updatedAt: '2026-12-27T05:00:00Z',
    },
    {
      id: 'ten_arabia_desk',
      networkId,
      planCode: 'SAAS_GROWTH',
      slug: 'arabia-business-desk',
      name: 'مكتب الأعمال الإقليمي',
      kind: 'SAAS_CUSTOMER',
      status: 'STAGING',
      primaryCategory: 'Regional Business (RTL Wave)',
      editorialMission:
        'تغطية اقتصادية ومالية مستقلة باللغة العربية مع ضوابط التحقق والمصدر والشفافية المؤسسية.',
      localeProfile: {
        language: 'ar',
        locale: 'ar-AE',
        script: 'Arab',
        direction: 'RTL',
        country: 'AE',
        timezone: 'Asia/Dubai',
        currency: 'AED',
      },
      isReferencePilot: false,
      wizardStepCompleted: 5,
      domains: [
        {
          id: 'dom_ar_primary',
          tenantId: 'ten_arabia_desk',
          hostname: `ar-business.${cfg.networkPrimaryDomain}`,
          isPrimary: true,
          status: 'PENDING_DNS',
          verificationToken: 'wn-verify-ar-pending-dns',
          verifiedAt: null,
        },
      ],
      brand: {
        wordmark: 'دفتر الأعمال',
        tagline: 'الأسواق والتجارة والإفصاحات',
        publisherName: 'مكتب الأعمال الإقليمي (مسودة ترخيص SaaS)',
        contactEmail: `arabia@${cfg.networkPrimaryDomain}`,
        editorialPolicyUrl: '/trust/editorial-policy',
        correctionsUrl: '/trust/corrections',
        conflictPolicy: 'يجب الإفصاح عن أي تضارب محتمل في المصالح قبل النشر.',
      },
      theme: {
        primaryColor: '#0F172A',
        accentColor: '#14532D',
        surfaceMode: 'archival-light',
        displayFont: 'Amiri',
        bodyFont: 'Amiri',
        rtlFont: 'Amiri',
        homepageLayout: 'broadsheet-3-tier',
      },
      settings: {
        allowAiAutoPublishLowRisk: false,
        requireTwoStepHighRisk: true,
        requireConflictDisclosure: true,
        marketDataDelayNotice: 'بيانات مرجعية متأخرة — ليست نصيحة استثمارية.',
        enabledLanguages: ['ar', 'en'],
        commentsEnabled: false,
        newsletterEnabled: true,
        fxWidgetEnabled: true,
        weatherWidgetEnabled: true,
      },
      categories: [
        { id: 'cat_ar_markets', tenantId: 'ten_arabia_desk', slug: 'markets', name: 'الأسواق', sortOrder: 1 },
        { id: 'cat_ar_trade', tenantId: 'ten_arabia_desk', slug: 'trade', name: 'التجارة', sortOrder: 2 },
        { id: 'cat_ar_economy', tenantId: 'ten_arabia_desk', slug: 'economy', name: 'الاقتصاد', sortOrder: 3 },
      ],
      createdAt: '2026-12-27T05:00:00Z',
      updatedAt: '2026-12-27T05:00:00Z',
    },
  ];

  const articles: ArticleSummary[] = [
    {
      id: 'art_pilot_001',
      tenantId: 'ten_business_pilot',
      storyGroupId: 'sg_policy_rate_framework',
      slug: 'central-bank-liquidity-framework-pilot-brief',
      categorySlug: 'markets',
      categoryName: 'Markets',
      title: 'Central Bank Liquidity Rules Enter Consultation Across Major Clearing Hubs',
      deck: 'Sample seed story demonstrating Business News Pilot editorial disclosures, claim verification status, and human-review escalation tags for market-relevant coverage.',
      language: 'en',
      locale: 'en-US',
      direction: 'LTR',
      status: 'PUBLISHED',
      contentType: 'ORIGINAL',
      riskLevel: 'MARKET_MOVING',
      verificationStatus: 'VERIFIED',
      authorName: 'Business Desk (Seed Record)',
      authorRole: 'Accountable Editorial Lead',
      conflictDisclosure: 'No financial holdings reported by assigned desk.',
      dataDelayNotice: 'Reference seed record for Milestone M1 schema & UI validation.',
      aiAssisted: true,
      aiDisclosureNote: 'AI structured brief prepared from policy framework; human editor reviewed.',
      heroImageUrl: '/src/assets/images/pilot_hero_exchange_1798379094772.jpg',
      heroImageAlt: 'Neoclassical central bank plaza and glass financial towers at early morning light',
      readTimeMinutes: 5,
      publishedAt: '2026-12-27T04:15:00Z',
      sourceAttribution: 'Reference Seed — Replace with licensed official filings in M6',
    },
    {
      id: 'art_pilot_002',
      tenantId: 'ten_business_pilot',
      storyGroupId: 'sg_maritime_corridors',
      slug: 'automated-port-throughput-reporting-standards',
      categorySlug: 'trade',
      categoryName: 'Trade',
      title: 'Automated Port Operators Align Monthly Container Throughput Disclosures',
      deck: 'Standardized reporting calendars allow trade desks to compare customs turnaround and berth capacity without relying on unverified freight estimates.',
      language: 'en',
      locale: 'en-US',
      direction: 'LTR',
      status: 'PUBLISHED',
      contentType: 'ANALYSIS',
      riskLevel: 'LOW',
      verificationStatus: 'PARTIALLY_VERIFIED',
      authorName: 'Trade & Supply Desk (Seed Record)',
      authorRole: 'Section Editor',
      conflictDisclosure: 'None declared.',
      dataDelayNotice: 'Illustrative seed record for schema verification.',
      aiAssisted: false,
      aiDisclosureNote: null,
      heroImageUrl: '/src/assets/images/pilot_trade_port_1798379098459.jpg',
      heroImageAlt: 'Deep-water container port with gantry cranes at dusk',
      readTimeMinutes: 4,
      publishedAt: '2026-12-27T03:30:00Z',
      sourceAttribution: 'Reference Seed — Approved Port Authority RSS Queue',
    },
    {
      id: 'art_pilot_003',
      tenantId: 'ten_business_pilot',
      storyGroupId: 'sg_cleanroom_capex',
      slug: 'semiconductor-facility-disclosure-template',
      categorySlug: 'industry',
      categoryName: 'Industry',
      title: 'Precision Manufacturing Disclosures Prioritize Capital Discipline Over Forecasts',
      deck: 'Industrial filings increasingly separate committed equipment spend from multi-year capacity guidance to reduce market-moving ambiguity.',
      language: 'en',
      locale: 'en-US',
      direction: 'LTR',
      status: 'EDITOR_REVIEW',
      contentType: 'DATA_BULLETIN',
      riskLevel: 'MEDIUM',
      verificationStatus: 'NEEDS_EVIDENCE',
      authorName: 'Industry Filing Desk (Seed Record)',
      authorRole: 'Copy Editor / Fact Checker',
      conflictDisclosure: 'Pending final editor sign-off.',
      dataDelayNotice: 'Draft seed record awaiting secondary source attachment.',
      aiAssisted: true,
      aiDisclosureNote: 'AI extracted table structure from corporate filing template.',
      heroImageUrl: '/src/assets/images/pilot_industrial_lab_1798379094203.jpg',
      heroImageAlt: 'Engineer working inside a precision semiconductor cleanroom facility',
      readTimeMinutes: 3,
      publishedAt: null,
      sourceAttribution: 'Reference Seed — Corporate Filings Registry',
    },
    {
      id: 'art_ar_001',
      tenantId: 'ten_arabia_desk',
      storyGroupId: 'sg_policy_rate_framework',
      slug: 'regional-clearing-liquidity-framework-ar',
      categorySlug: 'markets',
      categoryName: 'الأسواق',
      title: 'قواعد السيولة لدى البنوك المركزية تدخل مرحلة التشاور في مراكز المقاصة',
      deck: 'سجل تجريبي مرتبط بمجموعة القصة العالمية لإثبات العزل الكامل للمستأجر ودعم اللغة العربية من اليمين إلى اليسار باستخدام خط Amiri.',
      language: 'ar',
      locale: 'ar-AE',
      direction: 'RTL',
      status: 'DRAFT',
      contentType: 'ANALYSIS',
      riskLevel: 'MARKET_MOVING',
      verificationStatus: 'UNASSESSED',
      authorName: 'فريق التحرير الإقليمي (سجل تجريبي)',
      authorRole: 'محرر الترجمة المالية',
      conflictDisclosure: 'يتطلب مراجعة لغوية وقانونية بشرية قبل النشر.',
      dataDelayNotice: 'سجل مرجعي لاختبار المرحلة الأولى.',
      aiAssisted: true,
      aiDisclosureNote: 'مسودة أولية تتطلب مراجعة محرر مختص قبل النشر (D2.0-4).',
      heroImageUrl: '/src/assets/images/pilot_hero_exchange_1798379094772.jpg',
      heroImageAlt: 'ساحة البنك المركزي والأبراج المالية الحديثة عند الصباح الباكر',
      readTimeMinutes: 5,
      publishedAt: null,
      sourceAttribution: 'مرجع تجريبي — بانتظار المراجعة البشرية',
    },
  ];

  const sources: SourceRecord[] = [
    {
      id: 'src_official_cb',
      tenantId: 'ten_business_pilot',
      name: 'Central Bank Official Press Feed (Registry Template)',
      sourceType: 'CENTRAL_BANK',
      baseUrl: 'https://www.bis.org/press/index.htm',
      licenseSummary: 'Public official release metadata — attribution required; no full-text scraping.',
      attributionReq: 'Cite issuing institution, release timestamp, and canonical URL.',
      allowlisted: true,
      active: true,
      policy: {
        allowAutoIngest: true,
        allowFullTextStore: false,
        allowAiAutoPublish: false,
        delaySeconds: 0,
        maxItemsPerHour: 15,
      },
    },
    {
      id: 'src_gov_stats',
      tenantId: 'ten_business_pilot',
      name: 'Macro Statistics Bulletin Registry (Template)',
      sourceType: 'GOV_STATS',
      baseUrl: 'https://data.worldbank.org/',
      licenseSummary: 'Open data metadata (check dataset terms before live sync in M8).',
      attributionReq: 'Link primary statistical release table and reporting period.',
      allowlisted: true,
      active: true,
      policy: {
        allowAutoIngest: true,
        allowFullTextStore: false,
        allowAiAutoPublish: false,
        delaySeconds: 60,
        maxItemsPerHour: 20,
      },
    },
    {
      id: 'src_weather_feed',
      tenantId: 'ten_business_pilot',
      name: 'Regional Weather Bulletin Adapter (Global-News Port)',
      sourceType: 'AUTHORITATIVE_FEED',
      baseUrl: 'https://api.openweathermap.org/data/2.5/weather',
      licenseSummary: 'Requires OPENWEATHER_API_KEY in server env for live polling.',
      attributionReq: 'Display station timestamp and data provider label.',
      allowlisted: true,
      active: false,
      policy: {
        allowAutoIngest: false,
        allowFullTextStore: false,
        allowAiAutoPublish: false,
        delaySeconds: 300,
        maxItemsPerHour: 12,
      },
    },
  ];

  const aiAgents: AiAgentRecord[] = [
    {
      id: 'agt_research_brief',
      tenantId: 'ten_business_pilot',
      code: 'research-brief-agent',
      displayName: 'Research Brief Assistant',
      capability: 'Source triage, deduplication summaries, claim extraction',
      allowedTools: ['source_items:read', 'brief:draft'],
      maxRiskAllowed: 'LOW',
      active: true,
    },
    {
      id: 'agt_bulletin_publisher',
      tenantId: 'ten_business_pilot',
      code: 'low-risk-bulletin-agent',
      displayName: 'Structured Bulletin Agent',
      capability: 'Prepares weather & routine schedule bulletins under policy gate',
      allowedTools: ['source_items:read', 'article:draft'],
      maxRiskAllowed: 'LOW',
      active: false,
    },
    {
      id: 'agt_translation_wave',
      tenantId: 'ten_arabia_desk',
      code: 'rtl-translation-agent',
      displayName: 'Arabic Translation Prep Agent',
      capability: 'Drafts linked ar-AE translations with original-quote preservation',
      allowedTools: ['article:read', 'translation:draft'],
      maxRiskAllowed: 'LOW',
      active: true,
    },
  ];

  const aiPolicies: AiPolicyRule[] = [
    {
      id: 'pol_biz_market_moving',
      tenantId: 'ten_business_pilot',
      contentClass: 'MARKET_MOVING_FILINGS',
      maxRiskLevel: 'MEDIUM',
      allowAutoPublish: false,
      requireHumanReview: true,
      minEvidenceSources: 2,
      rateLimitPerHour: 10,
    },
    {
      id: 'pol_biz_low_risk_bulletin',
      tenantId: 'ten_business_pilot',
      contentClass: 'WEATHER_AND_CALENDAR_BULLETIN',
      maxRiskLevel: 'LOW',
      allowAutoPublish: false,
      requireHumanReview: true,
      minEvidenceSources: 1,
      rateLimitPerHour: 6,
    },
    {
      id: 'pol_ar_translation',
      tenantId: 'ten_arabia_desk',
      contentClass: 'HIGH_IMPACT_TRANSLATION',
      maxRiskLevel: 'LOW',
      allowAutoPublish: false,
      requireHumanReview: true,
      minEvidenceSources: 1,
      rateLimitPerHour: 8,
    },
  ];

  const killSwitches: KillSwitchRecord[] = [
    {
      id: 'ks_global',
      networkId,
      tenantId: null,
      agentId: null,
      scope: 'GLOBAL',
      engaged: false,
      reason: null,
      changedBy: null,
      updatedAt: '2026-12-27T05:00:00Z',
    },
    {
      id: 'ks_ten_pilot',
      networkId,
      tenantId: 'ten_business_pilot',
      agentId: null,
      scope: 'TENANT',
      engaged: false,
      reason: null,
      changedBy: null,
      updatedAt: '2026-12-27T05:00:00Z',
    },
    {
      id: 'ks_ten_ar',
      networkId,
      tenantId: 'ten_arabia_desk',
      agentId: null,
      scope: 'TENANT',
      engaged: false,
      reason: null,
      changedBy: null,
      updatedAt: '2026-12-27T05:00:00Z',
    },
  ];

  const complianceTasks: ComplianceTaskRecord[] = [
    {
      id: 'cmp_pilot_01',
      tenantId: 'ten_business_pilot',
      jurisdiction: 'GLOBAL',
      category: 'Editorial Governance',
      title: 'Publish editorial policy, corrections log, and conflict-of-interest charter',
      status: 'OPERATOR_MARKED_COMPLETE',
      evidenceNote: 'Operator-marked template draft present; legal review required before public launch (D18).',
      updatedAt: '2026-12-27T05:00:00Z',
    },
    {
      id: 'cmp_pilot_02',
      tenantId: 'ten_business_pilot',
      jurisdiction: 'GLOBAL',
      category: 'Source Licensing (D8)',
      title: 'Verify commercial redistribution licences for market and wire feeds',
      status: 'PENDING',
      evidenceNote: 'Awaiting Founder Decision D8 commercial feed agreements.',
      updatedAt: '2026-12-27T05:00:00Z',
    },
    {
      id: 'cmp_pilot_03',
      tenantId: 'ten_business_pilot',
      jurisdiction: 'GLOBAL',
      category: 'Legal Entity (D18)',
      title: 'Confirm registered publisher entity and privacy notice contact',
      status: 'IN_REVIEW',
      evidenceNote: 'Placeholder configured via LEGAL_ENTITY_NAME env variable.',
      updatedAt: '2026-12-27T05:00:00Z',
    },
  ];

  const usageSnapshots: TenantUsageSnapshot[] = [
    {
      tenantId: 'ten_business_pilot',
      period: '2026-12',
      activeUsers: 6,
      maxUsers: 25,
      articlesPublished: 2,
      maxArticlesPerMonth: 500,
      aiTokensUsed: 18400,
      maxAiTokensPerMonth: 2000000,
      storageGbUsed: 0.4,
      maxStorageGb: 50,
      estimatedCostUsd: 0,
    },
    {
      tenantId: 'ten_arabia_desk',
      period: '2026-12',
      activeUsers: 3,
      maxUsers: 15,
      articlesPublished: 0,
      maxArticlesPerMonth: 250,
      aiTokensUsed: 4200,
      maxAiTokensPerMonth: 1000000,
      storageGbUsed: 0.1,
      maxStorageGb: 25,
      estimatedCostUsd: 0,
    },
  ];

  return {
    network: {
      id: networkId,
      brandName: cfg.networkBrandName,
      primaryDomain: cfg.networkPrimaryDomain,
      legalEntity: cfg.legalEntityName,
      defaultTenantSlug: cfg.defaultTenantSlug,
    },
    plans: [
      {
        code: 'NETWORK_PILOT',
        name: 'Internal Owned Pilot',
        maxUsers: 25,
        maxArticlesPerMonth: 500,
        maxAiTokensPerMonth: 2000000,
        maxStorageGb: 50,
        monthlyPriceCents: 0,
      },
      {
        code: 'SAAS_GROWTH',
        name: 'SaaS Newsroom Growth',
        maxUsers: 15,
        maxArticlesPerMonth: 250,
        maxAiTokensPerMonth: 1000000,
        maxStorageGb: 25,
        monthlyPriceCents: 49000,
      },
    ],
    tenants,
    articles,
    sources,
    aiAgents,
    aiPolicies,
    killSwitches,
    complianceTasks,
    usageSnapshots,
    rolesCount: ROLE_DEFINITIONS.length,
    schemaSummary: SCHEMA_SUMMARY_COUNTS,
  };
}
