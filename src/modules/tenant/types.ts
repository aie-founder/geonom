/**
 * Multi-tenant domain contracts, lifecycle state machine, and verified host resolver foundation.
 * BRD v2.0 D2.0-1, D2.0-4, Section 6.4.
 */

export type TenantKind = 'OWNED_MEDIA' | 'SAAS_CUSTOMER';

export type TenantLifecycleStatus =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'PROVISIONING'
  | 'STAGING'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'ARCHIVED';

export type DomainStatus = 'PENDING_DNS' | 'VERIFYING' | 'VERIFIED' | 'FAILED' | 'REVOKED';

export type TextDirection = 'LTR' | 'RTL';

export const ALLOWED_TENANT_TRANSITIONS: Record<TenantLifecycleStatus, TenantLifecycleStatus[]> = {
  DRAFT: ['PENDING_VERIFICATION', 'ARCHIVED'],
  PENDING_VERIFICATION: ['PROVISIONING', 'DRAFT', 'ARCHIVED'],
  PROVISIONING: ['STAGING', 'PENDING_VERIFICATION', 'SUSPENDED'],
  STAGING: ['ACTIVE', 'PROVISIONING', 'SUSPENDED'],
  ACTIVE: ['SUSPENDED', 'ARCHIVED'],
  SUSPENDED: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: [],
};

export function canTransitionTenantStatus(
  from: TenantLifecycleStatus,
  to: TenantLifecycleStatus,
): boolean {
  return ALLOWED_TENANT_TRANSITIONS[from].includes(to);
}

export interface SupportedLanguageOption {
  code: string;
  locale: string;
  label: string;
  script: string;
  direction: TextDirection;
}

export interface TenantLocaleProfile {
  language: string;
  locale: string;
  script: string;
  direction: TextDirection;
  country: string;
  timezone: string;
  currency: string;
}

export interface TenantBrandInfo {
  wordmark: string;
  tagline: string;
  publisherName: string;
  contactEmail: string;
  editorialPolicyUrl: string;
  correctionsUrl: string;
  conflictPolicy: string;
}

export interface TenantThemeInfo {
  primaryColor: string;
  accentColor: string;
  surfaceMode: 'archival-light' | 'gallery-stark' | 'slate-dark';
  displayFont: string;
  bodyFont: string;
  rtlFont: string;
  homepageLayout: 'broadsheet-3-tier' | 'briefing-index' | 'regional-grid';
}

export interface TenantSettingsInfo {
  allowAiAutoPublishLowRisk: boolean;
  requireTwoStepHighRisk: boolean;
  requireConflictDisclosure: boolean;
  marketDataDelayNotice: string;
  enabledLanguages: string[];
  commentsEnabled: boolean;
  newsletterEnabled: boolean;
  fxWidgetEnabled: boolean;
  weatherWidgetEnabled: boolean;
}

export interface TenantDomainRecord {
  id: string;
  tenantId: string;
  hostname: string;
  isPrimary: boolean;
  status: DomainStatus;
  verificationToken: string;
  verifiedAt: string | null;
}

export interface TenantRecord {
  id: string;
  networkId: string;
  planCode: string;
  slug: string;
  name: string;
  kind: TenantKind;
  status: TenantLifecycleStatus;
  primaryCategory: string;
  editorialMission: string;
  localeProfile: TenantLocaleProfile;
  isReferencePilot: boolean;
  wizardStepCompleted: number;
  portalPresetId?: string;
  supportedLanguages?: SupportedLanguageOption[];
  domains: TenantDomainRecord[];
  brand: TenantBrandInfo;
  theme: TenantThemeInfo;
  settings: TenantSettingsInfo;
  categories: { id: string; tenantId: string; slug: string; name: string; sortOrder: number }[];
  createdAt: string;
  updatedAt: string;
}

export interface HostResolutionResult {
  resolved: boolean;
  tenant: TenantRecord | null;
  reason: 'VERIFIED_HOST' | 'VERIFIED_SLUG' | 'REJECTED_UNKNOWN_HOST' | 'REJECTED_SUSPENDED_OR_INACTIVE';
}

export function resolveTenantByHostOrSlug(
  tenants: TenantRecord[],
  hostHeader: string | undefined,
  slugHint: string | undefined,
): HostResolutionResult {
  const normalizedHost = (hostHeader ?? '').split(':')[0].trim().toLowerCase();

  if (normalizedHost && normalizedHost !== 'localhost' && normalizedHost !== '127.0.0.1') {
    const matched = tenants.find((t) =>
      t.domains.some(
        (d) => d.hostname.toLowerCase() === normalizedHost && d.status === 'VERIFIED',
      ),
    );
    if (!matched) {
      return { resolved: false, tenant: null, reason: 'REJECTED_UNKNOWN_HOST' };
    }
    if (matched.status === 'SUSPENDED' || matched.status === 'ARCHIVED') {
      return { resolved: false, tenant: null, reason: 'REJECTED_SUSPENDED_OR_INACTIVE' };
    }
    return { resolved: true, tenant: matched, reason: 'VERIFIED_HOST' };
  }

  if (slugHint) {
    const normalizedSlug = slugHint.trim().toLowerCase();
    const matched = tenants.find((t) => t.slug.toLowerCase() === normalizedSlug);
    if (!matched) {
      return { resolved: false, tenant: null, reason: 'REJECTED_UNKNOWN_HOST' };
    }
    if (matched.status === 'SUSPENDED' || matched.status === 'ARCHIVED') {
      return { resolved: false, tenant: null, reason: 'REJECTED_SUSPENDED_OR_INACTIVE' };
    }
    return { resolved: true, tenant: matched, reason: 'VERIFIED_SLUG' };
  }

  return { resolved: false, tenant: null, reason: 'REJECTED_UNKNOWN_HOST' };
}
