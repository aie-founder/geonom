/**
 * Network & Tenant RBAC model covering all 5 Network actors and 12 Tenant actors
 * defined in BRD v2.0 Section 3.1 & 3.2 (D2.0-2 Hybrid Newsroom Authority).
 */

export type RoleScope = 'NETWORK' | 'TENANT';

export type NetworkRoleCode =
  | 'PLATFORM_OWNER'
  | 'NETWORK_OPS_ADMIN'
  | 'NETWORK_EDITORIAL_DIRECTOR'
  | 'NETWORK_LEGAL_OFFICER'
  | 'NETWORK_FINANCE_ADMIN';

export type TenantRoleCode =
  | 'PUBLISHER_OWNER'
  | 'TENANT_ADMIN'
  | 'EDITOR_IN_CHIEF'
  | 'MANAGING_EDITOR'
  | 'REPORTER'
  | 'COPY_EDITOR_FACT_CHECKER'
  | 'PHOTOJOURNALIST'
  | 'SOCIAL_AUDIENCE_EDITOR'
  | 'MODERATOR'
  | 'ADVERTISER_SALES'
  | 'SUBSCRIBER_READER'
  | 'FREELANCER';

export type RoleCode = NetworkRoleCode | TenantRoleCode;

export interface RoleDefinition {
  code: RoleCode;
  name: string;
  scope: RoleScope;
  description: string;
  permissions: string[];
}

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  // Network actors (5)
  {
    code: 'PLATFORM_OWNER',
    name: 'Platform Owner / Super Admin',
    scope: 'NETWORK',
    description: 'Owns global configuration, tenant lifecycle, security policies, and global kill switch.',
    permissions: ['network:*', 'tenant:create', 'tenant:suspend', 'killswitch:global', 'audit:read'],
  },
  {
    code: 'NETWORK_OPS_ADMIN',
    name: 'Network Operations Admin',
    scope: 'NETWORK',
    description: 'Provisions domains, environments, and monitors health. Cannot silently alter editorial copy.',
    permissions: ['tenant:provision', 'domain:verify', 'metering:read', 'audit:read'],
  },
  {
    code: 'NETWORK_EDITORIAL_DIRECTOR',
    name: 'Network Editorial Director',
    scope: 'NETWORK',
    description: 'Defines network editorial standards and approves cross-publication syndication grants.',
    permissions: ['policy:editorial', 'syndication:grant', 'killswitch:global', 'audit:read'],
  },
  {
    code: 'NETWORK_LEGAL_OFFICER',
    name: 'Network Legal / Compliance Officer',
    scope: 'NETWORK',
    description: 'Maintains compliance checklists, takedown workflows, retention rules, and incident logs.',
    permissions: ['compliance:manage', 'incident:manage', 'audit:read', 'article:retract_emergency'],
  },
  {
    code: 'NETWORK_FINANCE_ADMIN',
    name: 'Network Finance / Monetization Admin',
    scope: 'NETWORK',
    description: 'Manages plans, usage metering, billing, and cost ceilings. No publishing permission.',
    permissions: ['plan:manage', 'metering:read', 'cost:read'],
  },
  // Tenant actors (12)
  {
    code: 'PUBLISHER_OWNER',
    name: 'Publisher / Tenant Owner',
    scope: 'TENANT',
    description: 'Accountable publication owner controlling newsroom appointments, brand, and settings.',
    permissions: ['tenant:update', 'member:manage', 'killswitch:tenant', 'article:publish', 'audit:read'],
  },
  {
    code: 'TENANT_ADMIN',
    name: 'Tenant Administrator',
    scope: 'TENANT',
    description: 'Manages users, roles, categories, and routine operations for a single tenant.',
    permissions: ['tenant:update', 'member:manage', 'taxonomy:manage', 'source:manage'],
  },
  {
    code: 'EDITOR_IN_CHIEF',
    name: 'Editor-in-Chief',
    scope: 'TENANT',
    description: 'Accountable editorial lead; approves high-risk/market-moving stories and corrections.',
    permissions: ['article:approve', 'article:publish', 'article:correct', 'article:retract', 'killswitch:tenant', 'ai:policy_manage'],
  },
  {
    code: 'MANAGING_EDITOR',
    name: 'Managing Editor / Section Editor',
    scope: 'TENANT',
    description: 'Assigns stories, reviews drafts, approves within scope, and schedules publication.',
    permissions: ['assignment:create', 'article:review', 'article:approve', 'article:schedule'],
  },
  {
    code: 'REPORTER',
    name: 'Reporter / Journalist',
    scope: 'TENANT',
    description: 'Creates drafts, attaches claims/evidence and media, submits for review. Cannot self-publish.',
    permissions: ['article:create', 'article:edit_own', 'article:submit', 'media:upload'],
  },
  {
    code: 'COPY_EDITOR_FACT_CHECKER',
    name: 'Copy Editor / Fact Checker',
    scope: 'TENANT',
    description: 'Verifies claims, dates, figures, and records VerificationRecord evidence trails.',
    permissions: ['article:review', 'claim:verify', 'correction:propose'],
  },
  {
    code: 'PHOTOJOURNALIST',
    name: 'Photojournalist / Media Contributor',
    scope: 'TENANT',
    description: 'Uploads media assets, alt text, credits, and MediaRights metadata.',
    permissions: ['media:upload', 'media:rights_edit'],
  },
  {
    code: 'SOCIAL_AUDIENCE_EDITOR',
    name: 'Social / Audience Editor',
    scope: 'TENANT',
    description: 'Prepares newsletters, digests, and distribution packages without bypassing editorial gates.',
    permissions: ['newsletter:manage', 'audience:read'],
  },
  {
    code: 'MODERATOR',
    name: 'Community Moderator',
    scope: 'TENANT',
    description: 'Handles comment reports and moderation actions with audit logging.',
    permissions: ['comment:moderate'],
  },
  {
    code: 'ADVERTISER_SALES',
    name: 'Advertiser / Sales Manager',
    scope: 'TENANT',
    description: 'Manages sponsors and clearly separated ad placements. Zero editorial permission.',
    permissions: ['sponsor:manage', 'campaign:manage'],
  },
  {
    code: 'SUBSCRIBER_READER',
    name: 'Subscriber / Reader',
    scope: 'TENANT',
    description: 'Authenticated reader managing saved stories and newsletter consent preferences.',
    permissions: ['reader:profile_own', 'newsletter:subscribe_own'],
  },
  {
    code: 'FREELANCER',
    name: 'Freelancer / Guest Contributor',
    scope: 'TENANT',
    description: 'Submits assigned drafts only; strictly scoped to own pitches and disclosures.',
    permissions: ['article:create_pitch', 'article:edit_own', 'article:submit'],
  },
];

export interface AuthContext {
  userId: string;
  email: string;
  displayName: string;
  networkRoles: NetworkRoleCode[];
  tenantMemberships: { tenantId: string; roles: TenantRoleCode[] }[];
}

export function hasTenantPermission(
  ctx: AuthContext,
  tenantId: string,
  permission: string,
): boolean {
  // Deny-by-default: check explicit network governance grant first
  for (const netRole of ctx.networkRoles) {
    const def = ROLE_DEFINITIONS.find((r) => r.code === netRole);
    if (!def) continue;
    if (def.permissions.includes('network:*') || def.permissions.includes(permission)) {
      return true;
    }
  }

  // Strict tenant boundary: membership must explicitly match tenantId
  const membership = ctx.tenantMemberships.find((m) => m.tenantId === tenantId);
  if (!membership) return false;

  return membership.roles.some((roleCode) => {
    const def = ROLE_DEFINITIONS.find((r) => r.code === roleCode);
    return def ? def.permissions.includes(permission) : false;
  });
}
