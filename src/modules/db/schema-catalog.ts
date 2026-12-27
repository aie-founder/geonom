/**
 * Schema metadata catalog mirroring prisma/schema.prisma (BRD v2.0 Section 6.5).
 * Every entity declares domain group, ownership scope, data classification, retention, and deletion behavior.
 */

export type EntityDomainGroup =
  | 'Core & IAM'
  | 'Editorial & Sourcing'
  | 'AI Governance'
  | 'Media'
  | 'Audience'
  | 'Business & Metering'
  | 'Operations & Compliance';

export type DataClassificationLevel =
  | 'PUBLIC'
  | 'INTERNAL'
  | 'CONFIDENTIAL'
  | 'RESTRICTED_PII';

export interface SchemaEntityMeta {
  name: string;
  tableName: string;
  domain: EntityDomainGroup;
  tenantScoped: boolean;
  classification: DataClassificationLevel;
  retentionDays: number;
  deletionBehavior: 'CASCADE' | 'RESTRICT' | 'ARCHIVE_ONLY' | 'SOFT_DELETE';
  note: string;
}

export const SCHEMA_ENTITY_CATALOG: SchemaEntityMeta[] = [
  // Core & IAM
  { name: 'Network', tableName: 'networks', domain: 'Core & IAM', tenantScoped: false, classification: 'INTERNAL', retentionDays: 3650, deletionBehavior: 'RESTRICT', note: 'Root network operator (brand/domain configurable per D1).' },
  { name: 'TenantPlan', tableName: 'tenant_plans', domain: 'Core & IAM', tenantScoped: false, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'RESTRICT', note: 'SaaS plan quotas for D2.0-1.' },
  { name: 'Tenant', tableName: 'tenants', domain: 'Core & IAM', tenantScoped: false, classification: 'INTERNAL', retentionDays: 3650, deletionBehavior: 'ARCHIVE_ONLY', note: 'Owned media or SaaS customer publication.' },
  { name: 'TenantDomain', tableName: 'tenant_domains', domain: 'Core & IAM', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1825, deletionBehavior: 'CASCADE', note: 'Verified host routing with DNS TXT tokens.' },
  { name: 'TenantBrand', tableName: 'tenant_brands', domain: 'Core & IAM', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Wordmark, policy URLs, conflict policy.' },
  { name: 'TenantTheme', tableName: 'tenant_themes', domain: 'Core & IAM', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Display, body, and Amiri RTL typography config.' },
  { name: 'TenantSettings', tableName: 'tenant_settings', domain: 'Core & IAM', tenantScoped: true, classification: 'INTERNAL', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'AI auto-publish, conflict disclosure, widget flags.' },
  { name: 'TenantFeature', tableName: 'tenant_features', domain: 'Core & IAM', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1825, deletionBehavior: 'CASCADE', note: 'Per-tenant feature flags.' },
  { name: 'User', tableName: 'users', domain: 'Core & IAM', tenantScoped: false, classification: 'RESTRICTED_PII', retentionDays: 2555, deletionBehavior: 'SOFT_DELETE', note: 'Individual user accounts (no shared admin password).' },
  { name: 'UserIdentity', tableName: 'user_identities', domain: 'Core & IAM', tenantScoped: false, classification: 'RESTRICTED_PII', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Firebase Auth / Identity Platform bindings.' },
  { name: 'Role', tableName: 'roles', domain: 'Core & IAM', tenantScoped: false, classification: 'INTERNAL', retentionDays: 3650, deletionBehavior: 'RESTRICT', note: '5 Network + 12 Tenant actor roles (Sec 3).' },
  { name: 'Permission', tableName: 'permissions', domain: 'Core & IAM', tenantScoped: false, classification: 'INTERNAL', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Action/resource RBAC tuples.' },
  { name: 'UserTenantMembership', tableName: 'user_tenant_memberships', domain: 'Core & IAM', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Explicit user-to-tenant boundary.' },
  { name: 'RoleAssignment', tableName: 'role_assignments', domain: 'Core & IAM', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Network or tenant scoped role grants.' },
  { name: 'SessionTokenRef', tableName: 'session_token_refs', domain: 'Core & IAM', tenantScoped: false, classification: 'CONFIDENTIAL', retentionDays: 90, deletionBehavior: 'CASCADE', note: 'Hashed session token references only.' },
  { name: 'Invitation', tableName: 'invitations', domain: 'Core & IAM', tenantScoped: true, classification: 'RESTRICTED_PII', retentionDays: 30, deletionBehavior: 'CASCADE', note: 'Hashed newsroom invite tokens.' },
  { name: 'AuditEvent', tableName: 'audit_events', domain: 'Core & IAM', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Append-only hash-chained audit trail.' },

  // Editorial & Sourcing
  { name: 'Category', tableName: 'categories', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Tenant-scoped taxonomy replacing hardcoded Navbar.' },
  { name: 'Tag', tableName: 'tags', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Editorial tagging.' },
  { name: 'Topic', tableName: 'topics', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Curated coverage topics.' },
  { name: 'AuthorProfile', tableName: 'author_profiles', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'SOFT_DELETE', note: 'Byline identity with conflict disclosures.' },
  { name: 'Article', tableName: 'articles', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'ARCHIVE_ONLY', note: 'Core story with locale, RTL, content label, risk.' },
  { name: 'ArticleRevision', tableName: 'article_revisions', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Immutable revision history.' },
  { name: 'ArticleTranslation', tableName: 'article_translations', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Linked story translation with provenance (D2.0-4).' },
  { name: 'ArticleBlock', tableName: 'article_blocks', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Structured editorial content blocks.' },
  { name: 'ArticleAuthor', tableName: 'article_authors', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Article-author attribution join.' },
  { name: 'Assignment', tableName: 'assignments', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1095, deletionBehavior: 'CASCADE', note: 'Editor-to-reporter story assignments.' },
  { name: 'EditorialComment', tableName: 'editorial_comments', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1095, deletionBehavior: 'CASCADE', note: 'Internal desk feedback.' },
  { name: 'Approval', tableName: 'approvals', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Sign-off record for publication gates.' },
  { name: 'EntityMention', tableName: 'entity_mentions', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 1825, deletionBehavior: 'CASCADE', note: 'Companies, tickers, regulators, people.' },
  { name: 'Correction', tableName: 'corrections', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'ARCHIVE_ONLY', note: 'Public post-publication correction log.' },
  { name: 'Retraction', tableName: 'retractions', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'ARCHIVE_ONLY', note: 'Public retraction notice record.' },
  { name: 'Embargo', tableName: 'embargoes', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 730, deletionBehavior: 'ARCHIVE_ONLY', note: 'Timed publication embargo controls.' },
  { name: 'Source', tableName: 'sources', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'RESTRICT', note: 'Approved RSS/official filings/licensed wires.' },
  { name: 'SourcePolicy', tableName: 'source_policies', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Licensing, delay, full-text & AI rights flags.' },
  { name: 'StoryCluster', tableName: 'story_clusters', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 365, deletionBehavior: 'CASCADE', note: 'Deduplicated event grouping.' },
  { name: 'SourceItem', tableName: 'source_items', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 365, deletionBehavior: 'CASCADE', note: 'URL/timestamp/hash provenance record.' },
  { name: 'Claim', tableName: 'claims', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Individual verifiable factual claim.' },
  { name: 'Evidence', tableName: 'evidence', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Linked primary source evidence.' },
  { name: 'VerificationRecord', tableName: 'verification_records', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Audit trail of fact-check transitions.' },
  { name: 'SyndicationGrant', tableName: 'syndication_grants', domain: 'Editorial & Sourcing', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1825, deletionBehavior: 'RESTRICT', note: 'Explicit cross-tenant sharing grant (D2.0-2).' },

  // AI Governance
  { name: 'AiAgent', tableName: 'ai_agents', domain: 'AI Governance', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'RESTRICT', note: 'Scoped autonomous agent identity (D2.0-3).' },
  { name: 'AiPolicy', tableName: 'ai_policies', domain: 'AI Governance', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Policy-as-code matrix per content class.' },
  { name: 'AiExecutionLog', tableName: 'ai_execution_logs', domain: 'AI Governance', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Immutable log of AI runs, tokens, and outcomes.' },
  { name: 'KillSwitchState', tableName: 'kill_switch_states', domain: 'AI Governance', tenantScoped: false, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Global / Tenant / Agent pause switches.' },

  // Media
  { name: 'MediaAsset', tableName: 'media_assets', domain: 'Media', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'RESTRICT', note: 'Tenant-isolated object storage reference.' },
  { name: 'MediaVariant', tableName: 'media_variants', domain: 'Media', tenantScoped: true, classification: 'PUBLIC', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Responsive image crops.' },
  { name: 'MediaRights', tableName: 'media_rights', domain: 'Media', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 3650, deletionBehavior: 'RESTRICT', note: 'Licence, rights holder, expiry enforcement.' },
  { name: 'MediaCredit', tableName: 'media_credits', domain: 'Media', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'CASCADE', note: 'Required photo credit attribution.' },
  { name: 'UploadSession', tableName: 'upload_sessions', domain: 'Media', tenantScoped: true, classification: 'INTERNAL', retentionDays: 7, deletionBehavior: 'CASCADE', note: 'Short-lived signed upload sessions.' },
  { name: 'MediaUsage', tableName: 'media_usages', domain: 'Media', tenantScoped: true, classification: 'INTERNAL', retentionDays: 2555, deletionBehavior: 'CASCADE', note: 'Tracks where licensed media appears.' },

  // Audience
  { name: 'ReaderProfile', tableName: 'reader_profiles', domain: 'Audience', tenantScoped: true, classification: 'RESTRICTED_PII', retentionDays: 1095, deletionBehavior: 'SOFT_DELETE', note: 'Reader account record.' },
  { name: 'ReaderPreference', tableName: 'reader_preferences', domain: 'Audience', tenantScoped: true, classification: 'RESTRICTED_PII', retentionDays: 1095, deletionBehavior: 'CASCADE', note: 'Category and digest cadence prefs.' },
  { name: 'SavedStory', tableName: 'saved_stories', domain: 'Audience', tenantScoped: true, classification: 'INTERNAL', retentionDays: 730, deletionBehavior: 'CASCADE', note: 'Bookmarks scoped per reader.' },
  { name: 'Newsletter', tableName: 'newsletters', domain: 'Audience', tenantScoped: true, classification: 'PUBLIC', retentionDays: 1825, deletionBehavior: 'CASCADE', note: 'Publication digest channel.' },
  { name: 'NewsletterSubscription', tableName: 'newsletter_subscriptions', domain: 'Audience', tenantScoped: true, classification: 'RESTRICTED_PII', retentionDays: 1095, deletionBehavior: 'SOFT_DELETE', note: 'Harvested from Global-News Subscription.cs + consent.' },
  { name: 'Notification', tableName: 'notifications', domain: 'Audience', tenantScoped: true, classification: 'INTERNAL', retentionDays: 90, deletionBehavior: 'CASCADE', note: 'In-app/email alerts.' },
  { name: 'Comment', tableName: 'comments', domain: 'Audience', tenantScoped: true, classification: 'PUBLIC', retentionDays: 1095, deletionBehavior: 'SOFT_DELETE', note: 'Reader comment stream.' },
  { name: 'CommentReport', tableName: 'comment_reports', domain: 'Audience', tenantScoped: true, classification: 'INTERNAL', retentionDays: 730, deletionBehavior: 'CASCADE', note: 'Abuse reports.' },
  { name: 'ModerationAction', tableName: 'moderation_actions', domain: 'Audience', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 1825, deletionBehavior: 'ARCHIVE_ONLY', note: 'Moderator audit trail.' },

  // Business & Metering
  { name: 'SubscriptionPlan', tableName: 'subscription_plans', domain: 'Business & Metering', tenantScoped: true, classification: 'PUBLIC', retentionDays: 3650, deletionBehavior: 'RESTRICT', note: 'Reader subscription tiers.' },
  { name: 'Subscription', tableName: 'subscriptions', domain: 'Business & Metering', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Active reader subscriptions.' },
  { name: 'PaymentCustomer', tableName: 'payment_customers', domain: 'Business & Metering', tenantScoped: true, classification: 'RESTRICTED_PII', retentionDays: 2555, deletionBehavior: 'RESTRICT', note: 'Payment provider ref (D11 pending).' },
  { name: 'PaymentEvent', tableName: 'payment_events', domain: 'Business & Metering', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Idempotent payment webhooks.' },
  { name: 'AdPlacement', tableName: 'ad_placements', domain: 'Business & Metering', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1095, deletionBehavior: 'CASCADE', note: 'Separated ad slot config.' },
  { name: 'Sponsor', tableName: 'sponsors', domain: 'Business & Metering', tenantScoped: true, classification: 'PUBLIC', retentionDays: 2555, deletionBehavior: 'RESTRICT', note: 'Explicit sponsorship disclosure entity.' },
  { name: 'Campaign', tableName: 'campaigns', domain: 'Business & Metering', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1825, deletionBehavior: 'ARCHIVE_ONLY', note: 'Sponsor campaign windows.' },
  { name: 'Invoice', tableName: 'invoices', domain: 'Business & Metering', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 3650, deletionBehavior: 'ARCHIVE_ONLY', note: 'Billing ledger.' },

  // Operations & Compliance
  { name: 'ProvisioningJob', tableName: 'provisioning_jobs', domain: 'Operations & Compliance', tenantScoped: true, classification: 'INTERNAL', retentionDays: 365, deletionBehavior: 'ARCHIVE_ONLY', note: 'Idempotent 10-step Setup Wizard runs.' },
  { name: 'Deployment', tableName: 'deployments', domain: 'Operations & Compliance', tenantScoped: false, classification: 'INTERNAL', retentionDays: 365, deletionBehavior: 'ARCHIVE_ONLY', note: 'Release history.' },
  { name: 'Integration', tableName: 'integrations', domain: 'Operations & Compliance', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1095, deletionBehavior: 'CASCADE', note: 'External API connectors.' },
  { name: 'Webhook', tableName: 'webhooks', domain: 'Operations & Compliance', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 365, deletionBehavior: 'CASCADE', note: 'Outbound webhook targets.' },
  { name: 'BackgroundJob', tableName: 'background_jobs', domain: 'Operations & Compliance', tenantScoped: false, classification: 'INTERNAL', retentionDays: 90, deletionBehavior: 'CASCADE', note: 'Idempotent background queue.' },
  { name: 'UsageRecord', tableName: 'usage_records', domain: 'Operations & Compliance', tenantScoped: true, classification: 'INTERNAL', retentionDays: 1095, deletionBehavior: 'ARCHIVE_ONLY', note: 'SaaS tenant metering (D2.0-1).' },
  { name: 'CostRecord', tableName: 'cost_records', domain: 'Operations & Compliance', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 1825, deletionBehavior: 'ARCHIVE_ONLY', note: 'Cost allocation per tenant.' },
  { name: 'Incident', tableName: 'incidents', domain: 'Operations & Compliance', tenantScoped: false, classification: 'CONFIDENTIAL', retentionDays: 2555, deletionBehavior: 'ARCHIVE_ONLY', note: 'Security & editorial incident tracker.' },
  { name: 'ComplianceTask', tableName: 'compliance_tasks', domain: 'Operations & Compliance', tenantScoped: true, classification: 'CONFIDENTIAL', retentionDays: 3650, deletionBehavior: 'ARCHIVE_ONLY', note: 'Operator-marked complete with evidence (D18).' },
  { name: 'RetentionPolicy', tableName: 'retention_policies', domain: 'Operations & Compliance', tenantScoped: false, classification: 'INTERNAL', retentionDays: 3650, deletionBehavior: 'RESTRICT', note: 'Automated retention & deletion rules.' },
];

export const SCHEMA_SUMMARY_COUNTS = (() => {
  const byDomain = new Map<EntityDomainGroup, number>();
  let tenantScopedCount = 0;
  for (const entity of SCHEMA_ENTITY_CATALOG) {
    byDomain.set(entity.domain, (byDomain.get(entity.domain) ?? 0) + 1);
    if (entity.tenantScoped) tenantScopedCount += 1;
  }
  return {
    totalEntities: SCHEMA_ENTITY_CATALOG.length,
    tenantScopedEntities: tenantScopedCount,
    networkEntities: SCHEMA_ENTITY_CATALOG.length - tenantScopedCount,
    byDomain: Array.from(byDomain.entries()).map(([domain, count]) => ({ domain, count })),
  };
})();
