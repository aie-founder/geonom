/**
 * WorldNews / VeritasEngine — Full-Stack Express + Vite Server Entry Point (Port 3000)
 * Provides versioned /api/v1 endpoints with Zod validation, strict tenant_id scoping,
 * zero secret leakage, and safe reference fallbacks when external keys are unset.
 */

import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { getRuntimeConfig } from './src/lib/env';
import { defaultRepository } from './src/modules/db/repository';
import { ROLE_DEFINITIONS, hasTenantPermission, type AuthContext, type TenantRoleCode } from './src/modules/auth/rbac';
import { defaultAuthService } from './src/modules/auth/session';
import { defaultAuditLogger } from './src/modules/audit/logger';
import { resolveTenantByHostOrSlug } from './src/modules/tenant/types';
import { PUBLICATION_SETUP_STEPS } from './src/modules/tenant/wizard';
import { LANGUAGE_CATALOG, PORTAL_BLUEPRINT_PRESETS } from './src/modules/tenant/portal-presets';
import { buildTenantTrustPages } from './src/modules/tenant/trust-pages';
import { getEnvReadinessReport } from './src/modules/config/env-status';
import { defaultNewsletterStore } from './src/modules/widgets/newsletter-store';
import {
  REFERENCE_FX_RATES,
  REFERENCE_WEATHER_BULLETINS,
  convertCurrency,
  renderNewsletterDigestHtml,
} from './src/modules/widgets/ports';
import {
  buildNewsArticleJsonLd,
  buildNewsMediaOrganizationJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
} from './src/modules/seo/json-ld';
import {
  defaultCmsStore,
  ALLOWED_MEDIA_MIME_TYPES,
  MAX_MEDIA_SIZE_BYTES,
} from './src/modules/editorial/cms-store';
import type { EditorialStatus } from './src/modules/editorial/state-machine';
import { defaultIngestionStore, scanForPromptInjection } from './src/modules/ingestion/ingestion-store';
import { evaluateAiPublishPolicy } from './src/modules/ai/policy-engine';
import { defaultAiOrchestrator } from './src/modules/ai/orchestrator';
import {
  defaultAutonomousPipeline,
  type AutonomousSnapshotState,
} from './src/modules/ai/autonomous-pipeline';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Local dev JSON snapshot persistence (gitignored; skipped when live DATABASE_URL is configured)
const LOCAL_SNAPSHOT_PATH = path.resolve(process.cwd(), 'data', 'local-state.json');
const USE_LOCAL_SNAPSHOT = !getRuntimeConfig().hasDatabaseUrl && process.env.NODE_ENV !== 'test';
if (USE_LOCAL_SNAPSHOT) {
  const loaded = defaultRepository.loadLocalSnapshotRaw(LOCAL_SNAPSHOT_PATH);
  if (loaded.raw?.autonomous) {
    defaultAutonomousPipeline.loadSnapshot(loaded.raw.autonomous as Partial<AutonomousSnapshotState>);
  }
}
function persistLocalState() {
  if (USE_LOCAL_SNAPSHOT) {
    defaultRepository.saveLocalSnapshot(LOCAL_SNAPSHOT_PATH, {
      autonomous: defaultAutonomousPipeline.getSnapshot(),
    });
  }
}

// Baseline security headers (avoid X-Frame-Options so AI Studio iframe preview works cleanly)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const tenantQuerySchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  slug: z.string().min(1).max(120).optional(),
  category: z.string().min(1).max(60).optional(),
  q: z.string().max(120).optional(),
});

const fxQuerySchema = z.object({
  amount: z.coerce.number().finite().positive().max(1_000_000_000).default(1000),
  from: z.string().length(3).default('USD'),
  to: z.string().length(3).default('EUR'),
});

const weatherQuerySchema = z.object({
  city: z.string().max(80).optional(),
});

const claimOrLoginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
});

const inviteCreateSchema = z.object({
  tenantId: z.string().min(1).max(120),
  email: z.string().email().max(180),
  roleCode: z.enum([
    'PUBLISHER_OWNER',
    'TENANT_ADMIN',
    'EDITOR_IN_CHIEF',
    'MANAGING_EDITOR',
    'REPORTER',
    'COPY_EDITOR_FACT_CHECKER',
    'PHOTOJOURNALIST',
    'SOCIAL_AUDIENCE_EDITOR',
    'MODERATOR',
    'ADVERTISER_SALES',
    'SUBSCRIBER_READER',
    'FREELANCER',
  ]),
});

const inviteAcceptSchema = z.object({
  inviteToken: z.string().min(16).max(128),
  displayName: z.string().min(2).max(120),
  password: z.string().min(8).max(128),
});

interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const ctx = defaultAuthService.verifyBearerToken(req.headers.authorization);
  if (!ctx) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Valid Bearer session token required.' } });
    return;
  }
  req.auth = ctx;
  next();
}

function enforceTenantPermission(permission: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const auth = req.auth;
    const tenantId = String(req.params.tenantId ?? '');
    if (!auth) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
      return;
    }
    const tenant = defaultRepository.getTenantById(tenantId);
    if (!tenant) {
      res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
      return;
    }
    if (!hasTenantPermission(auth, tenant.id, permission)) {
      defaultAuditLogger.append({
        tenantId: tenant.id,
        actorUserId: auth.userId,
        action: 'RBAC_ACCESS_DENIED',
        resourceType: 'TenantRoute',
        resourceId: `${req.method} ${req.path}`,
        classification: 'CONFIDENTIAL',
        payload: { requiredPermission: permission },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Missing required permission "${permission}" for tenant "${tenant.slug}".`,
        },
      });
      return;
    }
    next();
  };
}

const apiV1 = express.Router();

apiV1.get('/health', (_req: Request, res: Response) => {
  const cfg = getRuntimeConfig();
  res.json({
    ok: true,
    service: 'worldnews-veritas-engine',
    milestone: 'M7',
    mode: cfg.hasDatabaseUrl ? 'postgresql-configured' : 'seeded-local-repository',
    integrations: {
      geminiConfigured: cfg.hasGeminiApiKey,
      newsApiConfigured: cfg.hasNewsApiKey,
      fxApiConfigured: cfg.hasFxApiUrl,
      weatherApiConfigured: cfg.hasWeatherApiKey,
      firebaseConfigured: cfg.hasFirebaseConfig,
    },
    timestamp: new Date().toISOString(),
  });
});

apiV1.get('/bootstrap', (req: Request, res: Response) => {
  const parsed = tenantQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid query parameters.' } });
    return;
  }

  const tenants = defaultRepository.listTenants();
  const activeTenant =
    (parsed.data.tenantId && defaultRepository.getTenantById(parsed.data.tenantId)) ||
    (parsed.data.slug && defaultRepository.getTenantBySlug(parsed.data.slug)) ||
    defaultRepository.getTenantBySlug(getRuntimeConfig().defaultTenantSlug) ||
    tenants[0];

  if (!activeTenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'No tenant configured.' } });
    return;
  }

  res.json({
    network: defaultRepository.getNetwork(),
    plans: defaultRepository.getPlans(),
    tenants,
    activeTenant,
    articles: defaultRepository.listArticlesByTenant(activeTenant.id, {
      category: parsed.data.category,
      query: parsed.data.q,
    }),
    sources: defaultRepository.listSourcesByTenant(activeTenant.id),
    aiAgents: defaultRepository.listAiAgentsByTenant(activeTenant.id),
    aiPolicies: defaultRepository.listAiPoliciesByTenant(activeTenant.id),
    killSwitches: defaultRepository.listKillSwitchesForTenant(activeTenant.id),
    complianceTasks: defaultRepository.listComplianceTasksByTenant(activeTenant.id),
    usage: defaultRepository.getUsageSnapshot(activeTenant.id),
    roles: ROLE_DEFINITIONS,
    schemaSummary: defaultRepository.getSchemaCatalog().summary,
    jsonLd: buildNewsMediaOrganizationJsonLd(activeTenant),
    corrections: defaultCmsStore.listCorrections(activeTenant.id),
  });
});

apiV1.get('/tenants', (_req: Request, res: Response) => {
  res.json({
    items: defaultRepository.listTenants(),
    total: defaultRepository.listTenants().length,
  });
});

apiV1.get('/tenants/:tenantId', (req: Request, res: Response) => {
  const tenantId = String(req.params.tenantId);
  const tenant = defaultRepository.getTenantById(tenantId);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  const allArticles = defaultRepository.listArticlesByTenant(tenant.id);
  const publishedArticleCount = allArticles.filter((a) =>
    ['PUBLISHED', 'UPDATED', 'CORRECTED', 'RETRACTED'].includes(a.status),
  ).length;
  res.json({
    tenant,
    usage: defaultRepository.getUsageSnapshot(tenant.id),
    publishedArticleCount,
    publicCorrectionCount: defaultCmsStore.listCorrections(tenant.id).length,
  });
});

apiV1.get('/tenants/:tenantId/articles', (req: Request, res: Response) => {
  const tenantId = String(req.params.tenantId);
  const tenant = defaultRepository.getTenantById(tenantId);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  const parsed = tenantQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid search filters.' } });
    return;
  }
  const items = defaultRepository.listArticlesByTenant(tenant.id, {
    category: parsed.data.category,
    query: parsed.data.q,
  });
  res.json({ tenantId: tenant.id, items, total: items.length });
});

apiV1.get('/schema', (_req: Request, res: Response) => {
  res.json(defaultRepository.getSchemaCatalog());
});

apiV1.get('/widgets/fx-rates', (req: Request, res: Response) => {
  const parsed = fxQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid FX parameters.' } });
    return;
  }
  try {
    const converted = convertCurrency(parsed.data.amount, parsed.data.from, parsed.data.to);
    res.json({
      ...REFERENCE_FX_RATES,
      conversion: {
        amount: parsed.data.amount,
        from: parsed.data.from.toUpperCase(),
        to: parsed.data.to.toUpperCase(),
        result: converted,
      },
    });
  } catch {
    res.status(400).json({ error: { code: 'UNSUPPORTED_PAIR', message: 'Unsupported currency pair.' } });
  }
});

apiV1.get('/widgets/weather', (req: Request, res: Response) => {
  const parsed = weatherQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid city query.' } });
    return;
  }
  const q = parsed.data.city?.trim().toLowerCase();
  const items = q
    ? REFERENCE_WEATHER_BULLETINS.filter(
        (b) => b.city.toLowerCase().includes(q) || b.country.toLowerCase() === q,
      )
    : REFERENCE_WEATHER_BULLETINS;
  res.json({ items, total: items.length });
});

apiV1.get('/registry', (_req: Request, res: Response) => {
  const rootDir = path.resolve(process.cwd());
  const registryPath = path.resolve(rootDir, 'PROJECT_STATUS_REGISTRY.md');
  if (!registryPath.startsWith(rootDir + path.sep) || !fs.existsSync(registryPath)) {
    res.status(404).json({ error: { code: 'REGISTRY_NOT_FOUND', message: 'Registry file not found.' } });
    return;
  }
  const markdown = fs.readFileSync(registryPath, 'utf8');
  res.json({ file: 'PROJECT_STATUS_REGISTRY.md', markdown });
});

// ============================================================================
// M2 — Verified Host Resolver, Individual Auth, RBAC, Audit & Env Readiness
// ============================================================================

apiV1.get('/tenant/resolve', (req: Request, res: Response) => {
  const hostParam = typeof req.query.host === 'string' ? req.query.host : req.headers.host;
  const slugParam = typeof req.query.slug === 'string' ? req.query.slug : undefined;
  const result = resolveTenantByHostOrSlug(defaultRepository.listTenants(), hostParam, slugParam);
  if (!result.resolved || !result.tenant) {
    res.status(404).json({
      resolved: false,
      reason: result.reason,
      testedHost: hostParam ?? null,
    });
    return;
  }
  res.json({
    resolved: true,
    reason: result.reason,
    tenantId: result.tenant.id,
    slug: result.tenant.slug,
    name: result.tenant.name,
    status: result.tenant.status,
    direction: result.tenant.localeProfile.direction,
    locale: result.tenant.localeProfile.locale,
  });
});

apiV1.get('/config/env-status', (_req: Request, res: Response) => {
  res.json({
    note: 'Read-only status. Secret values are never stored or submitted through frontend forms.',
    items: getEnvReadinessReport(),
  });
});

apiV1.get('/auth/profiles', (_req: Request, res: Response) => {
  res.json({
    mode: getRuntimeConfig().hasFirebaseConfig ? 'firebase-auth' : 'local-individual-scrypt',
    items: defaultAuthService.listPublicProfiles(),
  });
});

apiV1.post('/auth/claim', (req: Request, res: Response) => {
  const parsed = claimOrLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid email and password (8+ chars) required.' } });
    return;
  }
  try {
    const result = defaultAuthService.claimAccount(parsed.data.email, parsed.data.password);
    res.status(201).json(result);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'CLAIM_FAILED';
    const status = code === 'ACCOUNT_ALREADY_CLAIMED' ? 409 : code === 'ACCOUNT_NOT_FOUND' ? 404 : 400;
    res.status(status).json({ error: { code, message: 'Unable to claim account.' } });
  }
});

apiV1.post('/auth/login', (req: Request, res: Response) => {
  const parsed = claimOrLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid email and password required.' } });
    return;
  }
  try {
    const result = defaultAuthService.login(parsed.data.email, parsed.data.password);
    res.json(result);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INVALID_CREDENTIALS';
    res.status(code === 'ACCOUNT_UNCLAIMED' ? 403 : 401).json({
      error: {
        code,
        message:
          code === 'ACCOUNT_UNCLAIMED'
            ? 'This individual account has not been claimed yet. Claim it first to set your password.'
            : 'Invalid email or password.',
      },
    });
  }
});

apiV1.post('/auth/logout', (req: Request, res: Response) => {
  const revoked = defaultAuthService.revokeBearerToken(req.headers.authorization);
  res.json({ revoked });
});

apiV1.get('/users/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.auth });
});

apiV1.post('/auth/invitations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = inviteCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid invitation payload.' } });
    return;
  }
  const auth = req.auth!;
  if (!hasTenantPermission(auth, parsed.data.tenantId, 'member:manage')) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Permission member:manage required.' } });
    return;
  }
  const invite = defaultAuthService.createInvitation({
    tenantId: parsed.data.tenantId,
    email: parsed.data.email,
    roleCode: parsed.data.roleCode as TenantRoleCode,
    invitedBy: auth.userId,
  });
  res.status(201).json(invite);
});

apiV1.post('/auth/invitations/accept', (req: Request, res: Response) => {
  const parsed = inviteAcceptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid invitation acceptance payload.' } });
    return;
  }
  try {
    const result = defaultAuthService.acceptInvitation(parsed.data);
    res.status(201).json(result);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INVALID_INVITATION';
    res.status(400).json({ error: { code, message: 'Invitation token is invalid or expired.' } });
  }
});

apiV1.get(
  '/tenants/:tenantId/members',
  requireAuth,
  enforceTenantPermission('member:manage'),
  (req: AuthenticatedRequest, res: Response) => {
    const tenantId = String(req.params.tenantId);
    const items = defaultAuthService.listTenantMembers(tenantId);
    res.json({ tenantId, items, total: items.length });
  },
);

apiV1.get(
  '/tenants/:tenantId/audit-events',
  requireAuth,
  enforceTenantPermission('audit:read'),
  (req: AuthenticatedRequest, res: Response) => {
    const tenantId = String(req.params.tenantId);
    const items = defaultAuditLogger.listForTenant(tenantId);
    res.json({ tenantId, items, total: items.length });
  },
);

apiV1.get('/audit-events/verify', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const isNetworkAuditor = auth.networkRoles.some((r) =>
    ['PLATFORM_OWNER', 'NETWORK_OPS_ADMIN', 'NETWORK_LEGAL_OFFICER', 'NETWORK_EDITORIAL_DIRECTOR'].includes(r),
  );
  if (!isNetworkAuditor) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Network audit:read role required.' } });
    return;
  }
  res.json({
    verification: defaultAuditLogger.verifyChain(),
    recentEvents: defaultAuditLogger.listAll(20),
  });
});

// ============================================================================
// M3 — Network Control Center, 10-Step Setup Wizard, Kill Switches, Compliance
// ============================================================================

const themeSchema = z.object({
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  surfaceMode: z.enum(['archival-light', 'gallery-stark', 'slate-dark']).optional(),
  displayFont: z.string().min(2).max(60).optional(),
  bodyFont: z.string().min(2).max(60).optional(),
  rtlFont: z.string().min(2).max(60).optional(),
  homepageLayout: z.enum(['broadsheet-3-tier', 'briefing-index', 'regional-grid']).optional(),
});

const brandSchema = z.object({
  wordmark: z.string().min(2).max(80).optional(),
  tagline: z.string().max(160).optional(),
  publisherName: z.string().min(2).max(120).optional(),
  contactEmail: z.string().email().optional(),
  conflictPolicy: z.string().max(300).optional(),
});

const settingsSchema = z.object({
  allowAiAutoPublishLowRisk: z.boolean().optional(),
  requireTwoStepHighRisk: z.boolean().optional(),
  requireConflictDisclosure: z.boolean().optional(),
  marketDataDelayNotice: z.string().max(240).optional(),
  commentsEnabled: z.boolean().optional(),
  newsletterEnabled: z.boolean().optional(),
  fxWidgetEnabled: z.boolean().optional(),
  weatherWidgetEnabled: z.boolean().optional(),
});

const categoryItemSchema = z.object({
  id: z.string().optional(),
  slug: z.string().min(1).max(60),
  name: z.string().min(1).max(80),
  sortOrder: z.number().int().min(0).optional(),
});

const supportedLanguageSchema = z.object({
  code: z.string().min(2).max(10),
  locale: z.string().min(2).max(20),
  label: z.string().min(1).max(60),
  script: z.string().min(2).max(10),
  direction: z.enum(['LTR', 'RTL']),
});

const createTenantSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
  kind: z.enum(['OWNED_MEDIA', 'SAAS_CUSTOMER']).default('SAAS_CUSTOMER'),
  primaryCategory: z.string().min(2).max(80),
  editorialMission: z.string().min(10).max(500),
  hostname: z.string().min(4).max(180).regex(/^[a-z0-9.-]+$/i),
  language: z.string().min(2).max(10).default('en'),
  locale: z.string().min(2).max(20).default('en-US'),
  script: z.string().min(2).max(10).default('Latn'),
  direction: z.enum(['LTR', 'RTL']).default('LTR'),
  country: z.string().min(2).max(10).default('GLOBAL'),
  timezone: z.string().min(2).max(60).default('UTC'),
  currency: z.string().length(3).default('USD'),
  planCode: z.string().min(2).max(40).default('SAAS_GROWTH'),
  portalPresetId: z.string().max(60).optional(),
  brand: brandSchema.optional(),
  theme: themeSchema.optional(),
  settings: settingsSchema.optional(),
  categories: z.array(categoryItemSchema).max(20).optional(),
  supportedLanguages: z.array(supportedLanguageSchema).min(1).max(10).optional(),
});

const cloneTenantSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
  hostname: z.string().min(4).max(180).regex(/^[a-z0-9.-]+$/i),
});

const patchTenantSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  primaryCategory: z.string().min(2).max(80).optional(),
  editorialMission: z.string().min(10).max(500).optional(),
  wizardStepCompleted: z.number().int().min(0).max(10).optional(),
  wordmark: z.string().min(2).max(80).optional(),
  tagline: z.string().max(160).optional(),
  allowAiAutoPublishLowRisk: z.boolean().optional(),
  portalPresetId: z.string().max(60).optional(),
  brand: brandSchema.optional(),
  theme: themeSchema.optional(),
  settings: settingsSchema.optional(),
  categories: z.array(categoryItemSchema).max(20).optional(),
  supportedLanguages: z.array(supportedLanguageSchema).min(1).max(10).optional(),
  defaultLanguage: z.string().min(2).max(10).optional(),
  defaultLocale: z.string().min(2).max(20).optional(),
  defaultDirection: z.enum(['LTR', 'RTL']).optional(),
});

const verifyDomainSchema = z.object({
  verificationToken: z.string().min(4).max(120),
});

const provisionSchema = z.object({
  targetStatus: z.enum(['STAGING', 'ACTIVE']).default('ACTIVE'),
  idempotencyKey: z.string().min(4).max(120).optional(),
});

const suspendSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().min(4).max(240),
});

const killSwitchSchema = z.object({
  scope: z.enum(['GLOBAL', 'TENANT', 'AGENT']),
  tenantId: z.string().nullable().optional(),
  agentId: z.string().nullable().optional(),
  engaged: z.boolean(),
  reason: z.string().min(4).max(240),
});

const complianceCompleteSchema = z.object({
  evidenceNote: z.string().min(8).max(400),
});

apiV1.get('/portal-presets', (_req: Request, res: Response) => {
  res.json({
    presets: PORTAL_BLUEPRINT_PRESETS,
    languages: LANGUAGE_CATALOG,
  });
});

apiV1.get('/control-center/overview', (_req: Request, res: Response) => {
  const tenants = defaultRepository.listTenants();
  const usageSnapshots = defaultRepository.listAllUsageSnapshots();
  res.json({
    network: defaultRepository.getNetwork(),
    plans: defaultRepository.getPlans(),
    wizardSteps: PUBLICATION_SETUP_STEPS,
    presets: PORTAL_BLUEPRINT_PRESETS,
    languages: LANGUAGE_CATALOG,
    tenants,
    usageSnapshots,
    killSwitches: defaultRepository.listAllKillSwitches(),
    provisioningJobs: defaultRepository.listProvisioningJobs(),
    complianceByTenant: tenants.map((t) => ({
      tenantId: t.id,
      tasks: defaultRepository.listComplianceTasksByTenant(t.id),
    })),
  });
});

apiV1.post('/tenants', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  if (!auth.networkRoles.includes('PLATFORM_OWNER') && !auth.networkRoles.includes('NETWORK_OPS_ADMIN')) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Network owner/ops role required to create tenants.' } });
    return;
  }
  const parsed = createTenantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid publication payload.' } });
    return;
  }
  const idempotencyKey = typeof req.headers['idempotency-key'] === 'string'
    ? req.headers['idempotency-key'].trim()
    : undefined;

  try {
    const { tenant, idempotentReplay } = defaultRepository.createTenant({
      ...parsed.data,
      actorUserId: auth.userId,
      idempotencyKey,
    });
    if (!idempotentReplay) persistLocalState();
    res.status(idempotentReplay ? 200 : 201).json({ tenant, idempotentReplay });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'CREATE_FAILED';
    res.status(409).json({ error: { code, message: 'Unable to create publication with duplicate slug or domain.' } });
  }
});

apiV1.post('/tenants/:tenantId/clone', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  if (!auth.networkRoles.includes('PLATFORM_OWNER') && !auth.networkRoles.includes('NETWORK_OPS_ADMIN')) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Network owner/ops role required to clone tenants.' } });
    return;
  }
  const parsed = cloneTenantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid name, slug, and hostname required to clone.' } });
    return;
  }
  try {
    const tenant = defaultRepository.cloneTenant(String(req.params.tenantId), {
      ...parsed.data,
      actorUserId: auth.userId,
    });
    persistLocalState();
    res.status(201).json({ tenant });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'CLONE_FAILED';
    res.status(code === 'TENANT_NOT_FOUND' ? 404 : 409).json({
      error: { code, message: 'Unable to clone publication.' },
    });
  }
});

apiV1.patch(
  '/tenants/:tenantId',
  requireAuth,
  enforceTenantPermission('tenant:update'),
  (req: AuthenticatedRequest, res: Response) => {
    const parsed = patchTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid tenant update fields.' } });
      return;
    }
    const tenant = defaultRepository.updateTenant(String(req.params.tenantId), {
      ...parsed.data,
      actorUserId: req.auth!.userId,
    });
    persistLocalState();
    res.json({ tenant });
  },
);

apiV1.post(
  '/tenants/:tenantId/domains/verify',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    if (
      !hasTenantPermission(auth, tenantId, 'domain:verify') &&
      !hasTenantPermission(auth, tenantId, 'tenant:update')
    ) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'domain:verify or tenant:update required.' } });
      return;
    }
    const parsed = verifyDomainSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'DNS TXT verification token required.' } });
      return;
    }
    try {
      const result = defaultRepository.verifyTenantDomain({
        tenantId,
        providedToken: parsed.data.verificationToken,
        actorUserId: auth.userId,
      });
      res.status(result.verified ? 200 : 422).json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'VERIFY_FAILED';
      res.status(404).json({ error: { code, message: 'Tenant or domain not found.' } });
    }
  },
);

apiV1.post(
  '/tenants/:tenantId/provision',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    if (!hasTenantPermission(auth, tenantId, 'tenant:provision')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Network tenant:provision role required.' } });
      return;
    }
    const parsed = provisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid provisioning request.' } });
      return;
    }
    const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
    const key = headerKey || parsed.data.idempotencyKey || '';
    if (!key) {
      res.status(400).json({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Provide Idempotency-Key header.' } });
      return;
    }
    try {
      const result = defaultRepository.provisionTenant({
        tenantId,
        idempotencyKey: key,
        targetStatus: parsed.data.targetStatus,
        actorUserId: auth.userId,
      });
      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'PROVISION_FAILED';
      res.status(code === 'DOMAIN_UNVERIFIED' ? 409 : 404).json({
        error: {
          code,
          message: code === 'DOMAIN_UNVERIFIED'
            ? 'Verify primary domain DNS TXT token before provisioning.'
            : 'Unable to provision tenant.',
        },
      });
    }
  },
);

apiV1.post(
  '/tenants/:tenantId/suspend',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    if (!hasTenantPermission(auth, tenantId, 'tenant:suspend')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Network tenant:suspend role required.' } });
      return;
    }
    const parsed = suspendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide suspended flag and reason.' } });
      return;
    }
    try {
      const tenant = defaultRepository.setTenantSuspended({
        tenantId,
        suspended: parsed.data.suspended,
        reason: parsed.data.reason,
        actorUserId: auth.userId,
      });
      res.json({ tenant });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'SUSPEND_FAILED';
      res.status(409).json({ error: { code, message: 'Lifecycle transition rejected.' } });
    }
  },
);

apiV1.post('/ai/kill-switch', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = killSwitchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid kill-switch request.' } });
    return;
  }
  const auth = req.auth!;
  const isGlobal = parsed.data.scope === 'GLOBAL';
  if (isGlobal) {
    const allowedGlobal = auth.networkRoles.some((r) =>
      ['PLATFORM_OWNER', 'NETWORK_EDITORIAL_DIRECTOR'].includes(r),
    );
    if (!allowedGlobal) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Global kill switch requires network authority.' } });
      return;
    }
  } else {
    if (!parsed.data.tenantId || !hasTenantPermission(auth, parsed.data.tenantId, 'killswitch:tenant')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'killswitch:tenant required for this publication.' } });
      return;
    }
  }

  const record = defaultRepository.toggleKillSwitch({
    scope: parsed.data.scope,
    tenantId: isGlobal ? null : (parsed.data.tenantId ?? null),
    agentId: parsed.data.scope === 'AGENT' ? (parsed.data.agentId ?? null) : null,
    engaged: parsed.data.engaged,
    reason: parsed.data.reason,
    actorUserId: auth.userId,
  });
  res.json({ killSwitch: record });
});

apiV1.post(
  '/tenants/:tenantId/compliance/:taskId/complete',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    if (
      !hasTenantPermission(auth, tenantId, 'compliance:manage') &&
      !hasTenantPermission(auth, tenantId, 'tenant:update')
    ) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'compliance:manage or tenant:update required.' } });
      return;
    }
    const parsed = complianceCompleteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide evidence note (8+ chars).' } });
      return;
    }
    try {
      const task = defaultRepository.markComplianceTaskComplete({
        tenantId,
        taskId: String(req.params.taskId),
        evidenceNote: parsed.data.evidenceNote,
        actorUserId: auth.userId,
      });
      res.json({ task });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'TASK_UPDATE_FAILED';
      res.status(404).json({ error: { code, message: 'Compliance task not found for this tenant.' } });
    }
  },
);

// ============================================================================
// M4 — Trust Pages, Category Newsletter (Global-News Port), SEO Sitemap/Robots
// ============================================================================

const newsletterSubscribeSchema = z.object({
  tenantId: z.string().min(1).max(120),
  email: z.string().email().max(180),
  categories: z.array(z.string().min(1).max(60)).max(20).default([]),
  subscribeAll: z.boolean().default(false),
  consentGranted: z.boolean(),
});

const newsletterUnsubscribeSchema = z.object({
  tenantId: z.string().min(1).max(120),
  email: z.string().email().max(180),
});

apiV1.get('/tenants/:tenantId/trust-pages', (req: Request, res: Response) => {
  const tenant = defaultRepository.getTenantById(String(req.params.tenantId));
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  const pages = buildTenantTrustPages(tenant, getRuntimeConfig().legalEntityName);
  res.json({ tenantId: tenant.id, items: pages, total: pages.length });
});

apiV1.post('/newsletters/subscribe', (req: Request, res: Response) => {
  const parsed = newsletterSubscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide a valid email and tenant.' } });
    return;
  }
  const tenant = defaultRepository.getTenantById(parsed.data.tenantId);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  try {
    const subscription = defaultNewsletterStore.subscribe(parsed.data);
    res.status(201).json({
      subscription,
      subscriberCount: defaultNewsletterStore.listByTenant(tenant.id).length,
      message: 'Subscription saved with recorded consent (SMTP dispatch activates in Stage 2 M8).',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'SUBSCRIBE_FAILED';
    res.status(400).json({
      error: {
        code,
        message: 'Explicit opt-in consent is required before subscribing.',
      },
    });
  }
});

apiV1.post('/newsletters/unsubscribe', (req: Request, res: Response) => {
  const parsed = newsletterUnsubscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid tenantId and email required.' } });
    return;
  }
  const removed = defaultNewsletterStore.unsubscribe(parsed.data.tenantId, parsed.data.email);
  res.json({ unsubscribed: removed });
});

apiV1.get('/newsletters/digest-preview', (req: Request, res: Response) => {
  const tenantId = typeof req.query.tenantId === 'string' ? req.query.tenantId : '';
  const tenant =
    defaultRepository.getTenantById(tenantId) ||
    defaultRepository.getTenantBySlug(getRuntimeConfig().defaultTenantSlug);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  const articles = defaultRepository.listArticlesByTenant(tenant.id);
  const primaryHost = tenant.domains[0]?.hostname ?? 'worldnews.local';
  const html = renderNewsletterDigestHtml({
    publicationName: tenant.brand.publisherName,
    editionTitle:
      tenant.localeProfile.direction === 'RTL'
        ? `نشرة ${tenant.brand.wordmark}`
        : `${tenant.brand.wordmark} — Daily Briefing`,
    direction: tenant.localeProfile.direction,
    items: articles.slice(0, 4).map((a) => ({
      title: a.title,
      url: `https://${primaryHost}/articles/${encodeURIComponent(a.slug)}`,
      summary: a.deck,
      category: a.categoryName,
      publishedAt: (a.publishedAt ?? 'Draft preview').slice(0, 10),
    })),
  });
  res.json({
    tenantId: tenant.id,
    direction: tenant.localeProfile.direction,
    html,
  });
});

// ============================================================================
// M5 — Editorial CMS, Revisions, Media Rights, Verification & Corrections
// ============================================================================

const articleBlockSchema = z.object({
  id: z.string().max(80).optional(),
  type: z.enum(['paragraph', 'heading', 'quote', 'callout', 'bullet_list']),
  content: z.string().min(1).max(4000),
  attribution: z.string().max(240).optional(),
});

const createArticleSchema = z.object({
  title: z.string().min(4).max(200),
  deck: z.string().min(8).max(600),
  categorySlug: z.string().min(1).max(60),
  contentType: z.enum(['ORIGINAL', 'ANALYSIS', 'OPINION', 'PRESS_RELEASE', 'SPONSORED', 'SYNDICATED', 'DATA_BULLETIN']).default('ORIGINAL'),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'MARKET_MOVING']).default('LOW'),
  initialStatus: z.enum(['IDEA', 'DRAFT']).default('DRAFT'),
  blocks: z.array(articleBlockSchema).min(1).max(40),
  conflictDisclosure: z.string().max(400).nullable().optional(),
  dataDelayNotice: z.string().max(400).nullable().optional(),
  attachedMediaIds: z.array(z.string().min(1).max(80)).max(10).optional(),
});

const patchArticleSchema = z.object({
  title: z.string().min(4).max(200).optional(),
  deck: z.string().min(8).max(600).optional(),
  categorySlug: z.string().min(1).max(60).optional(),
  contentType: z.enum(['ORIGINAL', 'ANALYSIS', 'OPINION', 'PRESS_RELEASE', 'SPONSORED', 'SYNDICATED', 'DATA_BULLETIN']).optional(),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'MARKET_MOVING']).optional(),
  conflictDisclosure: z.string().max(400).nullable().optional(),
  dataDelayNotice: z.string().max(400).nullable().optional(),
  blocks: z.array(articleBlockSchema).min(1).max(40).optional(),
  attachedMediaIds: z.array(z.string().min(1).max(80)).max(10).optional(),
  summary: z.string().min(3).max(200).default('Saved editorial revision'),
});

const transitionArticleSchema = z.object({
  toStatus: z.enum([
    'IDEA',
    'ASSIGNED',
    'RESEARCHING',
    'DRAFT',
    'SUBMITTED',
    'FACT_CHECK',
    'EDITOR_REVIEW',
    'APPROVED',
    'SCHEDULED',
    'PUBLISHED',
    'UPDATED',
    'CORRECTED',
    'RETRACTED',
    'ARCHIVED',
  ]),
  note: z.string().max(300).optional(),
});

const addClaimSchema = z.object({
  claimText: z.string().min(6).max(500),
  sourceUrl: z.string().url().max(400),
  sourceTitle: z.string().min(2).max(160),
  evidenceNote: z.string().max(400).default(''),
});

const updateClaimSchema = z.object({
  status: z.enum([
    'UNASSESSED',
    'NEEDS_EVIDENCE',
    'PARTIALLY_VERIFIED',
    'VERIFIED',
    'DISPUTED',
    'UNVERIFIABLE',
    'FALSE',
    'MISLEADING',
    'OUTDATED',
  ]),
  evidenceNote: z.string().max(400).optional(),
});

const issueCorrectionSchema = z.object({
  type: z.enum(['UPDATE', 'CORRECTION', 'RETRACTION', 'CLARIFICATION']),
  reason: z.string().min(6).max(400),
  publicSummary: z.string().min(6).max(500),
  previousText: z.string().max(600).nullable().optional(),
  correctedText: z.string().max(600).nullable().optional(),
});

const uploadSessionSchema = z.object({
  tenantId: z.string().min(1).max(120),
  filename: z.string().min(1).max(120),
  mimeType: z.enum(ALLOWED_MEDIA_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_MEDIA_SIZE_BYTES),
});

const registerMediaSchema = z.object({
  objectKey: z.string().max(240).optional(),
  filename: z.string().min(1).max(120),
  mimeType: z.enum(ALLOWED_MEDIA_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_MEDIA_SIZE_BYTES),
  previewUrl: z.string().max(400).nullable().optional(),
  licenseType: z.enum(['OWNED', 'LICENSED', 'CREATIVE_COMMONS', 'PRESS_KIT', 'FAIR_USE_PENDING', 'RESTRICTED']),
  creditLine: z.string().max(200),
  sourceUrl: z.string().url().max(400).nullable().optional(),
  expiresAt: z.string().max(40).nullable().optional(),
  territoryScope: z.string().max(80).default('GLOBAL'),
  usageApproved: z.boolean().default(false),
  altText: z.string().max(300),
});

const updateMediaRightsSchema = z.object({
  licenseType: z.enum(['OWNED', 'LICENSED', 'CREATIVE_COMMONS', 'PRESS_KIT', 'FAIR_USE_PENDING', 'RESTRICTED']).optional(),
  creditLine: z.string().max(200).optional(),
  sourceUrl: z.string().url().max(400).nullable().optional(),
  expiresAt: z.string().max(40).nullable().optional(),
  territoryScope: z.string().max(80).optional(),
  usageApproved: z.boolean().optional(),
  altText: z.string().max(300).optional(),
});

function hasEditorialAccess(auth: AuthContext, tenantId: string): boolean {
  const perms = [
    'article:create',
    'article:create_pitch',
    'article:edit_own',
    'article:review',
    'article:approve',
    'article:publish',
    'claim:verify',
    'media:upload',
    'media:rights_edit',
    'article:retract_emergency',
  ];
  return perms.some((p) => hasTenantPermission(auth, tenantId, p));
}

function requiredPermissionForTransition(toStatus: EditorialStatus): string[] {
  switch (toStatus) {
    case 'SUBMITTED':
    case 'RESEARCHING':
    case 'DRAFT':
      return ['article:submit', 'article:edit_own', 'article:review', 'article:approve'];
    case 'ASSIGNED':
      return ['assignment:create', 'article:approve'];
    case 'FACT_CHECK':
    case 'EDITOR_REVIEW':
      return ['article:review', 'claim:verify', 'article:approve'];
    case 'APPROVED':
    case 'SCHEDULED':
      return ['article:approve', 'article:schedule'];
    case 'PUBLISHED':
    case 'UPDATED':
      return ['article:publish'];
    case 'CORRECTED':
      return ['article:correct', 'article:publish'];
    case 'RETRACTED':
      return ['article:retract', 'article:retract_emergency'];
    case 'ARCHIVED':
      return ['article:approve', 'article:retract'];
    default:
      return ['article:approve'];
  }
}

function primaryDisplayRole(auth: AuthContext, tenantId: string): string {
  const mem = auth.tenantMemberships.find((m) => m.tenantId === tenantId);
  if (mem && mem.roles.length > 0) return mem.roles[0];
  if (auth.networkRoles.length > 0) return auth.networkRoles[0];
  return 'MEMBER';
}

// Public corrections & retractions ledger per tenant
apiV1.get('/tenants/:tenantId/corrections', (req: Request, res: Response) => {
  const tenantId = String(req.params.tenantId);
  const tenant = defaultRepository.getTenantById(tenantId);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  const articleId = typeof req.query.articleId === 'string' ? req.query.articleId : undefined;
  const items = defaultCmsStore.listCorrections(tenant.id, articleId);
  res.json({ tenantId: tenant.id, items, total: items.length });
});

// Public / authenticated article detail (hides unpublished drafts from unauthenticated callers)
apiV1.get('/tenants/:tenantId/articles/:articleId', (req: Request, res: Response) => {
  const tenantId = String(req.params.tenantId);
  const articleId = String(req.params.articleId);
  const detail = defaultCmsStore.getArticleDetail(tenantId, articleId);
  if (!detail) {
    res.status(404).json({ error: { code: 'ARTICLE_NOT_FOUND', message: 'Article not found for this tenant.' } });
    return;
  }
  const isPublicStatus = ['PUBLISHED', 'UPDATED', 'CORRECTED', 'RETRACTED'].includes(detail.article.status);
  if (!isPublicStatus) {
    const auth = defaultAuthService.verifyBearerToken(req.headers.authorization);
    if (!auth || !hasEditorialAccess(auth, tenantId)) {
      res.status(404).json({ error: { code: 'ARTICLE_NOT_FOUND', message: 'Article not published.' } });
      return;
    }
  }
  const tenant = defaultRepository.getTenantById(tenantId);
  res.json({
    ...detail,
    ...(tenant
      ? { jsonLd: buildNewsArticleJsonLd(tenant, detail.article, detail.corrections) }
      : {}),
  });
});

// Authenticated Newsroom CMS Workspace snapshot
apiV1.get('/tenants/:tenantId/cms/workspace', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  const tenant = defaultRepository.getTenantById(tenantId);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  if (!hasEditorialAccess(auth, tenant.id)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial role required for this publication.' } });
    return;
  }
  res.json({
    tenantId: tenant.id,
    actorRole: primaryDisplayRole(auth, tenant.id),
    ...defaultCmsStore.listWorkspaceSummary(tenant.id),
  });
});

// Create new draft or idea
apiV1.post('/tenants/:tenantId/articles', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (
    !hasTenantPermission(auth, tenantId, 'article:create') &&
    !hasTenantPermission(auth, tenantId, 'article:create_pitch') &&
    !hasTenantPermission(auth, tenantId, 'article:approve')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Permission article:create required.' } });
    return;
  }
  const parsed = createArticleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid article payload.' } });
    return;
  }
  try {
    const detail = defaultCmsStore.createArticle({
      tenantId,
      ...parsed.data,
      blocks: parsed.data.blocks.map((b, i) => ({
        id: b.id ?? `blk_${i + 1}`,
        type: b.type,
        content: b.content,
        attribution: b.attribution,
      })),
      authorUserId: auth.userId,
      authorName: auth.displayName,
      authorRole: primaryDisplayRole(auth, tenantId),
    });
    res.status(201).json(detail);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'CREATE_FAILED';
    res.status(404).json({ error: { code, message: 'Unable to create article.' } });
  }
});

// Save a new revision on an article
apiV1.patch('/tenants/:tenantId/articles/:articleId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  const articleId = String(req.params.articleId);
  const ownerId = defaultCmsStore.getArticleOwnerId(tenantId, articleId);
  const canEditAny =
    hasTenantPermission(auth, tenantId, 'article:review') ||
    hasTenantPermission(auth, tenantId, 'article:approve') ||
    hasTenantPermission(auth, tenantId, 'article:publish');
  const canEditOwn =
    hasTenantPermission(auth, tenantId, 'article:edit_own') && ownerId === auth.userId;

  if (!canEditAny && !canEditOwn) {
    res.status(403).json({
      error: { code: 'FORBIDDEN', message: 'Reporters can only edit their own drafts; editors may edit across the desk.' },
    });
    return;
  }
  const parsed = patchArticleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid revision payload.' } });
    return;
  }
  try {
    const detail = defaultCmsStore.saveRevision({
      tenantId,
      articleId,
      ...parsed.data,
      blocks: parsed.data.blocks?.map((b, i) => ({
        id: b.id ?? `blk_${i + 1}`,
        type: b.type,
        content: b.content,
        attribution: b.attribution,
      })),
      actorUserId: auth.userId,
      actorName: auth.displayName,
    });
    res.json(detail);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UPDATE_FAILED';
    res.status(404).json({ error: { code, message: 'Article not found.' } });
  }
});

// Revision history read + restore
apiV1.get('/tenants/:tenantId/articles/:articleId/revisions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial role required.' } });
    return;
  }
  const items = defaultCmsStore.listRevisions(tenantId, String(req.params.articleId));
  res.json({ items, total: items.length });
});

apiV1.post(
  '/tenants/:tenantId/articles/:articleId/revisions/:version/restore',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    const articleId = String(req.params.articleId);
    const ownerId = defaultCmsStore.getArticleOwnerId(tenantId, articleId);
    const allowed =
      hasTenantPermission(auth, tenantId, 'article:approve') ||
      hasTenantPermission(auth, tenantId, 'article:review') ||
      (hasTenantPermission(auth, tenantId, 'article:edit_own') && ownerId === auth.userId);
    if (!allowed) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Permission required to restore revisions.' } });
      return;
    }
    const version = Number(req.params.version);
    if (!Number.isInteger(version) || version < 1) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid revision version.' } });
      return;
    }
    try {
      const detail = defaultCmsStore.restoreRevision({
        tenantId,
        articleId,
        targetVersion: version,
        actorUserId: auth.userId,
        actorName: auth.displayName,
      });
      res.json(detail);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'RESTORE_FAILED';
      res.status(404).json({ error: { code, message: 'Revision version not found.' } });
    }
  },
);

// Role-gated editorial lifecycle transition with MediaRights & High-Risk Verification publish gates
apiV1.post(
  '/tenants/:tenantId/articles/:articleId/transition',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    const articleId = String(req.params.articleId);
    const parsed = transitionArticleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid target editorial status.' } });
      return;
    }
    const allowedPerms = requiredPermissionForTransition(parsed.data.toStatus);
    if (!allowedPerms.some((p) => hasTenantPermission(auth, tenantId, p))) {
      defaultAuditLogger.append({
        tenantId,
        actorUserId: auth.userId,
        action: 'EDITORIAL_TRANSITION_DENIED',
        resourceType: 'Article',
        resourceId: articleId,
        classification: 'CONFIDENTIAL',
        payload: { toStatus: parsed.data.toStatus },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Your role cannot transition articles to ${parsed.data.toStatus}.`,
        },
      });
      return;
    }
    try {
      const article = defaultCmsStore.transitionStatus({
        tenantId,
        articleId,
        toStatus: parsed.data.toStatus,
        note: parsed.data.note,
        actorUserId: auth.userId,
      });
      res.json({ article });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'TRANSITION_FAILED';
      if (msg.startsWith('PUBLISH_GATE_BLOCKED:')) {
        res.status(409).json({
          error: {
            code: 'PUBLISH_GATE_BLOCKED',
            message: msg.replace('PUBLISH_GATE_BLOCKED:', '').trim(),
          },
        });
        return;
      }
      if (msg.startsWith('INVALID_TRANSITION:')) {
        res.status(409).json({ error: { code: 'INVALID_TRANSITION', message: msg } });
        return;
      }
      res.status(404).json({ error: { code: msg, message: 'Article not found.' } });
    }
  },
);

// Claim / Evidence VerificationRecord checklist
apiV1.get('/tenants/:tenantId/articles/:articleId/claims', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial role required.' } });
    return;
  }
  const items = defaultCmsStore.listClaims(tenantId, String(req.params.articleId));
  res.json({ items, total: items.length });
});

apiV1.post('/tenants/:tenantId/articles/:articleId/claims', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial role required to attach claims.' } });
    return;
  }
  const parsed = addClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide claim text and valid source URL.' } });
    return;
  }
  try {
    const result = defaultCmsStore.addClaim({
      tenantId,
      articleId: String(req.params.articleId),
      ...parsed.data,
      actorUserId: auth.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(404).json({ error: { code: err instanceof Error ? err.message : 'NOT_FOUND', message: 'Article not found.' } });
  }
});

apiV1.patch(
  '/tenants/:tenantId/articles/:articleId/claims/:claimId',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    if (
      !hasTenantPermission(auth, tenantId, 'claim:verify') &&
      !hasTenantPermission(auth, tenantId, 'article:review') &&
      !hasTenantPermission(auth, tenantId, 'article:approve')
    ) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Fact-checker or editor role required to verify claims.' } });
      return;
    }
    const parsed = updateClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid verification status.' } });
      return;
    }
    try {
      const result = defaultCmsStore.updateClaimStatus({
        tenantId,
        articleId: String(req.params.articleId),
        claimId: String(req.params.claimId),
        status: parsed.data.status,
        evidenceNote: parsed.data.evidenceNote,
        reviewerUserId: auth.userId,
      });
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: { code: err instanceof Error ? err.message : 'NOT_FOUND', message: 'Claim not found.' } });
    }
  },
);

// Public correction / update / clarification / retraction notice issuance
apiV1.post(
  '/tenants/:tenantId/articles/:articleId/corrections',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    const parsed = issueCorrectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide notice type, reason, and public summary.' } });
      return;
    }
    const needed =
      parsed.data.type === 'RETRACTION'
        ? ['article:retract', 'article:retract_emergency']
        : parsed.data.type === 'CORRECTION'
          ? ['article:correct', 'article:publish']
          : ['article:correct', 'article:publish', 'correction:propose'];
    if (!needed.some((p) => hasTenantPermission(auth, tenantId, p))) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: `Permission required to issue ${parsed.data.type}.` } });
      return;
    }
    try {
      const result = defaultCmsStore.issueCorrectionNotice({
        tenantId,
        articleId: String(req.params.articleId),
        ...parsed.data,
        actorUserId: auth.userId,
        actorName: auth.displayName,
        actorRole: primaryDisplayRole(auth, tenantId),
      });
      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'CORRECTION_FAILED';
      res.status(msg.startsWith('INVALID_TRANSITION:') ? 409 : 404).json({
        error: { code: msg, message: 'Unable to issue notice for current article status.' },
      });
    }
  },
);

// Media upload session & MediaRights enforcement endpoints
apiV1.post('/media/upload-session', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const parsed = uploadSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Allowed MIME types: JPEG, PNG, WebP, AVIF (max 10 MB).' },
    });
    return;
  }
  if (
    !hasTenantPermission(auth, parsed.data.tenantId, 'media:upload') &&
    !hasTenantPermission(auth, parsed.data.tenantId, 'article:approve')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Permission media:upload required.' } });
    return;
  }
  try {
    const session = defaultCmsStore.createMediaUploadSession({
      ...parsed.data,
      hasGcsBucket: Boolean(process.env.GCS_MEDIA_BUCKET?.trim()),
    });
    res.status(201).json({ session });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'SESSION_FAILED';
    res.status(code === 'TENANT_NOT_FOUND' ? 404 : 400).json({ error: { code, message: 'Unable to create upload session.' } });
  }
});

apiV1.get('/tenants/:tenantId/media', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial or media role required.' } });
    return;
  }
  const items = defaultCmsStore.listMedia(tenantId);
  res.json({ tenantId, items, total: items.length });
});

apiV1.post('/tenants/:tenantId/media', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (
    !hasTenantPermission(auth, tenantId, 'media:upload') &&
    !hasTenantPermission(auth, tenantId, 'media:rights_edit') &&
    !hasTenantPermission(auth, tenantId, 'article:approve')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Permission media:upload required.' } });
    return;
  }
  const parsed = registerMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid media asset payload.' } });
    return;
  }
  try {
    const asset = defaultCmsStore.registerMediaAsset({
      tenantId,
      ...parsed.data,
      actorUserId: auth.userId,
    });
    res.status(201).json({ asset });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'MEDIA_CREATE_FAILED';
    res.status(code === 'TENANT_NOT_FOUND' ? 404 : 400).json({ error: { code, message: 'Unable to register media asset.' } });
  }
});

apiV1.patch(
  '/tenants/:tenantId/media/:mediaId/rights',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    if (
      !hasTenantPermission(auth, tenantId, 'media:rights_edit') &&
      !hasTenantPermission(auth, tenantId, 'article:approve')
    ) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Permission media:rights_edit or article:approve required.' } });
      return;
    }
    const parsed = updateMediaRightsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid rights update.' } });
      return;
    }
    try {
      const asset = defaultCmsStore.updateMediaRights({
        tenantId,
        mediaId: String(req.params.mediaId),
        ...parsed.data,
        actorUserId: auth.userId,
      });
      res.json({ asset });
    } catch (err) {
      res.status(404).json({ error: { code: err instanceof Error ? err.message : 'NOT_FOUND', message: 'Media asset not found.' } });
    }
  },
);

// ============================================================================
// M6 — Governed Source Ingestion, Clustering, Gemini AI Orchestrator & Escalations
// ============================================================================

const registerSourceSchema = z.object({
  name: z.string().min(3).max(160),
  sourceType: z.enum(['OFFICIAL_FILING', 'CENTRAL_BANK', 'GOV_STATS', 'LICENSED_API', 'APPROVED_RSS', 'AUTHORITATIVE_FEED']),
  baseUrl: z.string().url().max(400),
  licenseSummary: z.string().min(6).max(300),
  attributionReq: z.string().min(4).max(300),
  allowAutoIngest: z.boolean().default(true),
  allowFullTextStore: z.boolean().default(false),
  delaySeconds: z.number().int().min(0).max(86400).default(60),
});

const ingestBatchSchema = z.object({
  items: z
    .array(
      z.object({
        sourceId: z.string().min(1).max(80),
        externalUrl: z.string().min(4).max(400),
        headline: z.string().min(4).max(240),
        excerpt: z.string().min(4).max(4000),
        publishedAt: z.string().max(40).optional(),
      }),
    )
    .min(1)
    .max(25),
});

const aiRunSchema = z.object({
  agentId: z.string().min(1).max(80),
  taskType: z.enum(['RESEARCH_BRIEF', 'SUMMARY', 'TRANSLATION', 'HEADLINE_SUGGESTIONS', 'POLICY_CHECK']),
  targetLanguage: z.string().min(2).max(20).optional(),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'MARKET_MOVING']),
  isMarketMoving: z.boolean().default(false),
  evidenceSourceCount: z.number().int().min(0).max(50).default(1),
  provenanceSourceIds: z.array(z.string().min(1).max(80)).max(20).optional(),
  sourceTitle: z.string().min(3).max(240),
  sourceText: z.string().min(10).max(8000),
});

const resolveEscalationSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().min(6).max(400),
});

apiV1.get('/tenants/:tenantId/ingestion/overview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId) && !hasTenantPermission(auth, tenantId, 'source:manage')) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial or source:manage access required.' } });
    return;
  }
  res.json({
    tenantId,
    sources: defaultIngestionStore.listSources(tenantId),
    items: defaultIngestionStore.listItems(tenantId),
    clusters: defaultIngestionStore.listClusters(tenantId),
  });
});

apiV1.post('/tenants/:tenantId/ingestion/sources', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (
    !hasTenantPermission(auth, tenantId, 'source:manage') &&
    !hasTenantPermission(auth, tenantId, 'tenant:update')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'source:manage or tenant:update required.' } });
    return;
  }
  const parsed = registerSourceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid source registration payload.' } });
    return;
  }
  try {
    const source = defaultIngestionStore.registerSource({
      tenantId,
      ...parsed.data,
      actorUserId: auth.userId,
    });
    res.status(201).json({ source });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SOURCE_CREATE_FAILED';
    res.status(msg.startsWith('SSRF_BLOCKED:') ? 422 : 404).json({
      error: { code: msg.startsWith('SSRF_BLOCKED:') ? 'SSRF_BLOCKED' : msg, message: msg },
    });
  }
});

apiV1.post('/tenants/:tenantId/ingestion/ingest', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (
    !hasTenantPermission(auth, tenantId, 'source:manage') &&
    !hasTenantPermission(auth, tenantId, 'article:create') &&
    !hasTenantPermission(auth, tenantId, 'article:approve')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Permission required to run source ingestion.' } });
    return;
  }
  const parsed = ingestBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide 1-25 valid candidate items.' } });
    return;
  }
  const result = defaultIngestionStore.ingestBatch(tenantId, auth.userId, parsed.data.items);
  res.status(201).json(result);
});

apiV1.get('/tenants/:tenantId/ai/overview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId) && !hasTenantPermission(auth, tenantId, 'killswitch:tenant')) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial or governance role required.' } });
    return;
  }
  res.json({
    tenantId,
    liveGeminiConfigured: getRuntimeConfig().hasGeminiApiKey,
    agents: defaultRepository.listAiAgentsByTenant(tenantId),
    policies: defaultRepository.listAiPoliciesByTenant(tenantId),
    killSwitches: defaultRepository.listKillSwitchesForTenant(tenantId),
    runs: defaultAiOrchestrator.listRuns(tenantId),
    escalations: defaultAiOrchestrator.listEscalations(tenantId),
  });
});

apiV1.post('/tenants/:tenantId/ai/runs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial role required to run AI workflows.' } });
    return;
  }
  const parsed = aiRunSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid AI run request.' } });
    return;
  }
  try {
    const run = await defaultAiOrchestrator.executeRun({
      tenantId,
      ...parsed.data,
      actorUserId: auth.userId,
    });
    const statusCode = run.mode === 'blocked' ? 409 : 201;
    res.status(statusCode).json({ run });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
    res.status(502).json({ error: { code: 'GEMINI_UPSTREAM_ERROR', message } });
  }
});

apiV1.post(
  '/tenants/:tenantId/ai/escalations/:escalationId/resolve',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const tenantId = String(req.params.tenantId);
    if (
      !hasTenantPermission(auth, tenantId, 'article:approve') &&
      !hasTenantPermission(auth, tenantId, 'article:publish')
    ) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Accountable editor role required to resolve escalations.' } });
      return;
    }
    const parsed = resolveEscalationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide decision and rationale (6+ chars).' } });
      return;
    }
    try {
      const escalation = defaultAiOrchestrator.resolveEscalation({
        tenantId,
        escalationId: String(req.params.escalationId),
        decision: parsed.data.decision,
        note: parsed.data.note,
        actorUserId: auth.userId,
      });
      res.json({ escalation });
    } catch (err) {
      res.status(404).json({ error: { code: err instanceof Error ? err.message : 'NOT_FOUND', message: 'Escalation item not found.' } });
    }
  },
);

const evaluatePolicySchema = z.object({
  tenantId: z.string().min(1).max(120),
  agentId: z.string().min(1).max(80),
  contentClass: z.string().min(1).max(80).optional(),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'MARKET_MOVING']),
  evidenceSourceCount: z.number().int().min(0).max(50).default(1),
  isMarketMoving: z.boolean().default(false),
  sampleText: z.string().max(4000).optional(),
});

apiV1.post('/ai/evaluate-policy', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const parsed = evaluatePolicySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid policy evaluation payload.' } });
    return;
  }
  const { tenantId, agentId, riskLevel, evidenceSourceCount, isMarketMoving, sampleText } = parsed.data;
  const tenant = defaultRepository.getTenantById(tenantId);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found.' } });
    return;
  }
  if (!hasEditorialAccess(auth, tenant.id) && !hasTenantPermission(auth, tenant.id, 'killswitch:tenant')) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial or governance access required.' } });
    return;
  }
  const policies = defaultRepository.listAiPoliciesByTenant(tenant.id);
  const policy =
    (parsed.data.contentClass
      ? policies.find((p) => p.contentClass === parsed.data.contentClass)
      : policies[0]) ?? null;
  const killSwitches = defaultRepository.listKillSwitchesForTenant(tenant.id);
  const evaluation = evaluateAiPublishPolicy({
    tenantId: tenant.id,
    agentId,
    contentClass: parsed.data.contentClass ?? policy?.contentClass ?? 'GENERAL_NEWS',
    riskLevel,
    evidenceSourceCount,
    isMarketMoving,
    policy,
    killSwitches,
  });
  const injectionFlags = sampleText ? scanForPromptInjection(sampleText) : [];
  const finalDecision =
    injectionFlags.length > 0 && evaluation.decision === 'ALLOW_AUTO_PUBLISH'
      ? {
          decision: 'ESCALATE_TO_HUMAN' as const,
          reason: `Sample text triggered prompt-injection guard (${injectionFlags.join(', ')}). Mandatory human review required.`,
        }
      : evaluation;

  defaultAuditLogger.append({
    tenantId: tenant.id,
    actorUserId: auth.userId,
    action: 'AI_POLICY_DRY_RUN_EVALUATED',
    resourceType: 'AiPolicy',
    resourceId: policy?.id ?? 'none',
    classification: 'INTERNAL',
    payload: { agentId, riskLevel, decision: finalDecision.decision, injectionFlags },
  });

  res.json({
    tenantId: tenant.id,
    agentId,
    policyResult: finalDecision,
    injectionFlags,
    llmCalled: false,
  });
});

// ============================================================================
// M9 AUTONOMOUS PER-OUTLET AI NEWS PIPELINE (BRD v2.0 D2.0-3, D2.0-5)
// ============================================================================

const approvedFeedSchema = z.object({
  id: z.string().max(80).optional(),
  name: z.string().min(2).max(120),
  type: z.enum(['RSS', 'ATOM', 'JSON_FEED', 'OFFICIAL_API']).default('RSS'),
  url: z.string().url().max(400),
  licenseSummary: z.string().max(300).default('Official public feed metadata; attribution required.'),
  attributionReq: z.string().max(200).default('Cite issuing publisher and canonical URL.'),
  active: z.boolean().default(true),
});

const autonomousProfileSchema = z.object({
  enabled: z.boolean().optional(),
  mission: z.string().min(5).max(800).optional(),
  topics: z.array(z.string().min(1).max(60)).max(20).optional(),
  keywords: z.array(z.string().min(1).max(60)).max(30).optional(),
  desks: z.array(z.string().min(1).max(60)).max(12).optional(),
  region: z.string().min(2).max(60).optional(),
  languages: z.array(z.string().min(2).max(12)).max(8).optional(),
  cadence: z.enum(['MANUAL', 'HOURLY', 'EVERY_6H', 'DAILY']).optional(),
  maxStoriesPerRun: z.number().int().min(1).max(10).optional(),
  autoPublishLowRisk: z.boolean().optional(),
  approvedFeeds: z.array(approvedFeedSchema).max(15).optional(),
});

const autonomousRunSchema = z.object({
  minRelevanceScore: z.number().min(0).max(1).optional(),
  candidatesOverride: z
    .array(
      z.object({
        feedId: z.string().min(1).max(80),
        feedName: z.string().min(1).max(120),
        externalUrl: z.string().url().max(500),
        headline: z.string().min(5).max(240),
        excerpt: z.string().min(5).max(240),
        publishedAt: z.string().optional(),
        attribution: z.string().min(1).max(200),
      }),
    )
    .max(20)
    .optional(),
});

const autonomousPauseSchema = z.object({
  paused: z.boolean(),
  reason: z.string().max(240).optional(),
});

apiV1.get('/tenants/:tenantId/autonomous/overview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (
    !hasEditorialAccess(auth, tenantId) &&
    !hasTenantPermission(auth, tenantId, 'source:manage') &&
    !hasTenantPermission(auth, tenantId, 'killswitch:tenant')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial or governance role required.' } });
    return;
  }
  const tenant = defaultRepository.getTenantById(tenantId);
  if (!tenant) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: 'Publication not found.' } });
    return;
  }
  res.json({
    tenantId,
    liveGeminiConfigured: getRuntimeConfig().hasGeminiApiKey,
    profile: defaultAutonomousPipeline.getProfile(tenantId),
    runs: defaultAutonomousPipeline.listRuns(tenantId),
    killSwitches: defaultRepository.listKillSwitchesForTenant(tenantId),
  });
});

apiV1.put('/tenants/:tenantId/autonomous/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (
    !hasTenantPermission(auth, tenantId, 'tenant:update') &&
    !hasTenantPermission(auth, tenantId, 'source:manage') &&
    !hasTenantPermission(auth, tenantId, 'article:approve')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editor or tenant admin permission required.' } });
    return;
  }
  const parsed = autonomousProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid autonomous AI profile payload.' } });
    return;
  }
  try {
    const profile = defaultAutonomousPipeline.upsertProfile(tenantId, auth.userId, {
      ...parsed.data,
      approvedFeeds: parsed.data.approvedFeeds?.map((f) => ({
        ...f,
        id: f.id ?? '',
      })),
    });
    persistLocalState();
    res.json({ profile });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'PROFILE_UPDATE_FAILED';
    res.status(msg.startsWith('SSRF_BLOCKED:') ? 422 : 404).json({
      error: { code: msg.startsWith('SSRF_BLOCKED:') ? 'SSRF_BLOCKED' : msg, message: msg },
    });
  }
});

apiV1.post('/tenants/:tenantId/autonomous/run', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (!hasEditorialAccess(auth, tenantId) && !hasTenantPermission(auth, tenantId, 'source:manage')) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Editorial or source:manage role required.' } });
    return;
  }
  const parsed = autonomousRunSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid autonomous run parameters.' } });
    return;
  }
  try {
    const run = await defaultAutonomousPipeline.runPipeline({
      tenantId,
      actorUserId: auth.userId,
      minRelevanceScore: parsed.data.minRelevanceScore,
      candidatesOverride: parsed.data.candidatesOverride?.map((c) => ({
        ...c,
        publishedAt: c.publishedAt ?? new Date().toISOString(),
      })),
    });
    persistLocalState();
    const statusCode = run.status === 'HALTED_KILL_SWITCH' || run.status === 'HALTED_PAUSED' ? 409 : 201;
    res.status(statusCode).json({ run });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'PIPELINE_RUN_FAILED';
    res.status(502).json({ error: { code: 'PIPELINE_RUN_FAILED', message: msg } });
  }
});

apiV1.post('/tenants/:tenantId/autonomous/pause', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  const tenantId = String(req.params.tenantId);
  if (
    !hasTenantPermission(auth, tenantId, 'killswitch:tenant') &&
    !hasTenantPermission(auth, tenantId, 'tenant:update') &&
    !hasTenantPermission(auth, tenantId, 'article:approve')
  ) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Governance or editor permission required to pause.' } });
    return;
  }
  const parsed = autonomousPauseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide paused boolean.' } });
    return;
  }
  try {
    const profile = defaultAutonomousPipeline.setPaused(
      tenantId,
      parsed.data.paused,
      parsed.data.reason ?? '',
      auth.userId,
    );
    persistLocalState();
    res.json({ profile });
  } catch (err) {
    res.status(404).json({ error: { code: 'TENANT_NOT_FOUND', message: err instanceof Error ? err.message : 'Not found.' } });
  }
});

app.use('/api/v1', apiV1);

// Per-tenant technical SEO endpoints (BRD v2.0 Section 9.1)
app.get('/sitemap.xml', (req: Request, res: Response) => {
  const slug = typeof req.query.slug === 'string' ? req.query.slug : getRuntimeConfig().defaultTenantSlug;
  const tenant = defaultRepository.getTenantBySlug(slug) ?? defaultRepository.listTenants()[0];
  const articles = defaultRepository.listArticlesByTenant(tenant.id);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(buildSitemapXml(tenant, articles));
});

app.get('/robots.txt', (req: Request, res: Response) => {
  const slug = typeof req.query.slug === 'string' ? req.query.slug : getRuntimeConfig().defaultTenantSlug;
  const tenant = defaultRepository.getTenantBySlug(slug) ?? defaultRepository.listTenants()[0];
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(buildRobotsTxt(tenant));
});

// Consistent API 404 handler
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
});

async function startServer() {
  const cfg = getRuntimeConfig();
  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(cfg.port, '0.0.0.0', () => {
    console.log(`[WorldNews / VeritasEngine] listening on http://localhost:${cfg.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
