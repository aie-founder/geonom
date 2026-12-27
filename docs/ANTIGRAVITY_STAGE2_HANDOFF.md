# WorldNews / VeritasEngine — Stage 1 QC Audit & Google Antigravity Stage-2 Handoff

**Audit Date:** 2026-12-27  
**Auditor Role:** Principal Full-Stack Architect, Lead TypeScript Engineer & QC Auditor  
**Source Repository:** `https://github.com/aie-founder/geonom`  
**Stage 1 Gate:** **PASS (`M0`–`M7` Complete + QC Gaps Closed — Sync Entry `#009`)**  
**Next Stage:** **Milestone `M8` — Live GCP + Cloudflare Provisioning & Pilot Cutover (Google Antigravity)**

Companion normative & architecture references:
- `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (Master v2.0 Spec & `D2.0-1`–`D2.0-5`)
- `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md` (Forensic reuse/porting plan)
- `brd-v2-execution-brief.md` (Modular monolith, API contracts, `M1`–`M7` scope)
- `docs/ARCHITECTURE_HANDOFF.md` (4 Mermaid diagrams + Stage 1 -> 2 replacement table)
- `docs/openapi-v1.yaml` (OpenAPI 3.1 contract for every `/api/v1/*` endpoint)
- `prisma/schema.prisma` (78 models) + `prisma/migrations/0001_init/migration.sql` (PostgreSQL RLS)
- `PROJECT_STATUS_REGISTRY.md` (Single source of truth — Sync Entries `#001` through `#009`)

---

## 1. Forensic QC Audit Scorecard

### 1.1 Binding Founder Decisions (`D2.0-1` through `D2.0-5`)

| Decision | Requirement Summary | Stage 1 Status | Implementation Evidence |
|---|---|---|---|
| **D2.0-1** | Owned + SaaS multi-tenant core with metering & isolated domains | **PASS** | `TenantKind` (`OWNED_MEDIA`/`SAAS_CUSTOMER`), `Plan`, `TenantUsageSnapshot`, verified host resolver (`resolveTenantByHostOrSlug`), 78-model Prisma schema + RLS SQL migration (`0001_init`). |
| **D2.0-2** | Hybrid central + tenant newsroom authority | **PASS** | 5 network roles + 12 tenant roles (`src/modules/auth/rbac.ts`), deny-by-default RBAC middleware, global vs tenant kill switches, cross-tenant denial tests (`tests/m7-security.test.ts`). |
| **D2.0-3** | Policy-bounded autonomous AI with mandatory human escalation & kill switches | **PASS** | `evaluateAiPublishPolicy` (`GLOBAL > TENANT > AGENT`), server-side `@google/genai` `ai.interactions.create` (`gemini-helium`, `store: false`), `<untrusted_source_data>` isolation, prompt-injection scanner/quarantine, `PENDING_HUMAN_REVIEW` escalation queue, explicit `fallback-no-key` mode when `GEMINI_API_KEY` is unset, plus dry-run `POST /api/v1/ai/evaluate-policy`. |
| **D2.0-4** | Global multilingual + RTL foundations from Day 1 | **PASS** | `ten_business_pilot` (`en-US` LTR) + `ten_arabia_desk` (`ar-AE` RTL), harvested `Amiri` + `Poppins` fonts (`/public/fonts/*`), dynamic `<html lang dir>`, localized trust pages, RTL newsletter digest preview, dynamic `hreflang` `<link>` injection. |
| **D2.0-5** | Business News Pilot safeguards (licensing, delays, labels, conflict disclosure) | **PASS** | All story labels (`ORIGINAL`, `ANALYSIS`, `OPINION`, `PRESS_RELEASE`, `SPONSORED`, `SYNDICATED`, `DATA_BULLETIN`), `riskLevel`, `verificationStatus`, `conflictDisclosure`, `dataDelayNotice`, `aiDisclosureNote` displayed on lead, secondary, **and** full Article Reader drawer; `MediaRights` + high-risk publish gates; public corrections/retractions ledger. |

### 1.2 Milestone Matrix (`M0`–`M7`) & Registry Audit

| Milestone | Scope | Status in Registry | Sync Entry | QC Result |
|---|---|---|---|---|
| **M0** | Bootstrap, audit docs & workspace verification | `DONE` | `#001` | **PASS** |
| **M1** | Consolidated TS monolith, 78-model Prisma schema + RLS SQL, `Global-News` ports (FX/Weather/Newsletter/Fonts), editorial photography, LTR/RTL seed | `DONE` | `#002` | **PASS** |
| **M2** | Individual account auth (`scrypt` + opaque SHA-256 Bearer tokens), single-use invites, RBAC, SHA-256 hash-chained `AuditLogger`, verified host resolver, read-only env readiness | `DONE` | `#003` | **PASS** |
| **M3** | Control Center, resumable 10-step Setup Wizard, idempotent provisioning (`Idempotency-Key`), DNS TXT verify flow, suspend/reactivate, `GLOBAL`/`TENANT`/`AGENT` kill switches, compliance tracking | `DONE` | `#004` | **PASS** |
| **M4** | 6 BRD Sec 9.3 trust pages (LTR/RTL), category newsletter with explicit consent + sandboxed HTML preview, `sitemap.xml`, `robots.txt`, `hreflang`, `NewsMediaOrganization` JSON-LD | `DONE` | `#005` | **PASS** |
| **M5** | Editorial CMS block editor, immutable revisions + non-destructive restore, `MediaAsset`/`MediaRights` publish gates, `/api/v1/media/upload-session`, claim verification trail, public corrections ledger | `DONE` | `#006` | **PASS** |
| **M6** | Governed source ingestion (SSRF guard, allowlist, 240-char truncation, dedup, prompt-injection quarantine, Jaccard clustering), policy-bounded Gemini orchestrator, escalation queue | `DONE` | `#007` | **PASS** |
| **M7** | BRD Sec 14.2 security & cross-tenant isolation test suite, OpenAPI 3.1 spec, Mermaid architecture handoff, secret & forbidden-sink scans | `DONE` | `#008` | **PASS** |
| **QC Pass** | Audit inspection + closure of genuine gaps + Stage-2 handoff doc | `DONE` | `#009` | **PASS** |

**`PROJECT_STATUS_REGISTRY.md` Audit:** **PASS.** Every milestone (`M0`–`M7`) was logged sequentially with Sync Entries `#001`–`#008` detailing work completed, exact files created/modified, tests executed, bottlenecks/assumptions, and next action plays. Sync Entry `#009` appends this full QC pass.

### 1.3 Legacy Reuse & Retirement Verification (`CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md`)
- **Retired (not executed or extended):** EOL `.NET Core 2.2`, `MySQL`, and `Vue 2.6` runtimes from `Global-News/` and duplicate boilerplate sub-app `worldnew_story/worldnews-app/`.
- **Harvested & Ported cleanly into TypeScript:**
  1. Category-scoped newsletter + XSS-escaped HTML digest templates (`src/modules/widgets/ports.ts`, `newsletter-store.ts`, `/docs/legacy-email-templates/*`).
  2. FX currency converter (`GET /api/v1/widgets/fx-rates`) with `D2.0-5` delay notice.
  3. Weather/city bureau bulletins (`GET /api/v1/widgets/weather`).
  4. `Amiri` RTL + `Poppins` fonts (`/public/fonts/*`).
  5. Deduplication fix replacing `worldnew_story/src/utils/index.ts#removeDuplicateData` (`src/modules/editorial/state-machine.ts#deduplicateSourceItems`).

---

## 2. Gaps Found During QC Inspection — Closed Immediately

1. **Missing `GET /api/v1/tenants/:tenantId`:** `brd-v2-execution-brief.md` Sec 5 specified `GET/PATCH /api/v1/tenants/{tenantId}`, while `server.ts` only exposed `PATCH`. **Fixed** — added `GET /api/v1/tenants/:tenantId` returning tenant metadata, usage snapshot, published article count, and public correction count, plus updated `docs/openapi-v1.yaml`.
2. **Missing reader-facing Article Detail Reader + `NewsArticle` JSON-LD injection:** `EditionView.tsx` displayed story cards but had no click-to-open full article reader showing structured blocks, media credits/alt text, claim verification trail, conflict/AI/data notices, public corrections, and `NewsArticle` Schema.org JSON-LD. **Fixed** — enhanced `buildNewsArticleJsonLd` (`CorrectionComment` linkage + `articleSection` + `isAccessibleForFree`), wired `jsonLd` into `GET /api/v1/tenants/:tenantId/articles/:articleId`, and added an accessible slide-over **Article Reader** drawer in `EditionView.tsx` (injecting `#wn-article-jsonld` via `.textContent` and removing it on close).
3. **Missing `D2.0-5` notices on secondary story cards:** Only the lead story rendered `conflictDisclosure`, `aiDisclosureNote`, and `riskLevel`. **Fixed** — secondary story cards now consistently surface `riskLevel`, `dataDelayNotice`, `conflictDisclosure`, and `aiDisclosureNote`.
4. **Missing `POST /api/v1/ai/evaluate-policy` dry-run endpoint:** Brief Sec 5 listed `/api/v1/ai/evaluate-policy`. **Fixed** — added RBAC-protected, audit-logged dry-run endpoint reusing `evaluateAiPublishPolicy` and `scanForPromptInjection` with `llmCalled: false` and documented in `docs/openapi-v1.yaml`.
5. **Missing `SYNDICATED` content type label:** Added `'SYNDICATED'` to `ContentTypeLabel` (`src/modules/editorial/state-machine.ts`) and Zod enums in `server.ts` so all 6 brief labels plus `DATA_BULLETIN` are supported.
6. **Route-mapping documentation:** Action-specific Brief Sec 5 aliases (`/submit`, `/approve`, `/publish`, `/correct`, `/retract`, `/research-brief`, `/summarize`) are intentionally consolidated behind uniform tenant-scoped REST endpoints (`/tenants/{tenantId}/articles/{articleId}/transition`, `/corrections`, `/ingestion/*`, `/ai/runs`) to enforce identical RBAC & RLS checks. This is now explicitly documented in `docs/openapi-v1.yaml`.

---

## 3. Honest Stage 1 vs Stage 2 Boundary Notes (No Hidden Shortcuts)

The following items are **intentionally deferred to Stage 2 (`M8` in Google Antigravity)** per founder instruction and environment rules — they are **not** missing bugs:

1. **Runtime Shell Divergence (`Vite + React 19 + Express` vs `Next.js App Router`):** Inside Google AI Studio's managed container runtime, the application was implemented as a **Vite + React 19 + Express + TypeScript modular monolith** (`server.ts`, port `3000`, `"start": "tsx server.ts"`). All domain modules (`src/modules/*`), Prisma schema, RLS SQL, OpenAPI contracts, RBAC, and security controls are framework-agnostic TypeScript. Deploy `server.ts` directly on **Cloud Run** in Stage 2 (optionally compile with `esbuild`/`tsc` for faster cold starts, or wrap/migrate public pages to Next.js SSR only if full server-side HTML crawling beyond JSON-LD/sitemap is prioritized).
2. **Database Persistence Swap:** Stage 1 uses the seeded, strictly tenant-scoped in-memory repository mirroring `prisma/schema.prisma`. Stage 2 connects **Cloud SQL for PostgreSQL 16**, runs `prisma migrate deploy` (including `0001_init` RLS policies), and sets `app.tenant_id` / `app.user_id` session variables per transaction.
3. **Authentication Adapter Swap:** Stage 1 uses salted `scrypt` + SHA-256-hashed opaque Bearer tokens with unclaimed first-run profiles. Stage 2 swaps in **Google Cloud Identity Platform / Firebase Auth** (email/password + MFA for privileged network/editor roles) while keeping identical RBAC claim mapping.
4. **Live External Providers & Secrets:** All credentials remain unset in Stage 1 (`GEMINI_API_KEY`, `NEWS_API_KEY`, `FX_RATES_API_URL`, `OPENWEATHER_API_KEY`, `DATABASE_URL`, `GCS_MEDIA_BUCKET`, `SMTP_*`, `CLOUDFLARE_*`). Stage 2 loads them from **GCP Secret Manager** — never commit `.env` files or expose keys to client bundles.
5. **Async Workers & Edge Security:** Cloud Scheduler + Pub/Sub feed polling workers, V4 GCS signed upload URLs, SMTP newsletter dispatch, Cloudflare DNS TXT verification API + WAF/CDN/Turnstile, and Terraform/CI-CD pipelines belong to Stage 2 (`M8`).

---

## 4. Open Founder Decision Gates (Must Confirm Before Production Cutover)

Keep all 5 configurable via environment variables / database settings until Founder sign-off:
- **D1** — Final network brand name & primary production domain (`NETWORK_BRAND_NAME`, `NETWORK_PRIMARY_DOMAIN`)
- **D8** — Commercial news wire / market data API licences & delay windows (`NEWS_API_KEY`, `FX_RATES_API_URL`)
- **D11** — SaaS billing / payment processor selection
- **D14** — Monthly GCP + Cloudflare + Gemini AI token budget ceiling & alerting thresholds
- **D18** — Legal entity registration & governing jurisdiction (`LEGAL_ENTITY_NAME`, `PRIMARY_JURISDICTION`)

---

## 5. Exact Stage-2 (`M8`) Execution Plan for Google Antigravity

Execute in strict order, updating `PROJECT_STATUS_REGISTRY.md` BEFORE (`IN_PROGRESS`) and AFTER (`DONE` + numbered Sync Entry `#010+`) each sub-task:

1. **M8.1 — Repository & Baseline Verification:** Clone/sync repo, inspect `PROJECT_STATUS_REGISTRY.md`, `docs/ANTIGRAVITY_STAGE2_HANDOFF.md`, `docs/ARCHITECTURE_HANDOFF.md`, and `docs/openapi-v1.yaml`. Confirm `npm ci && npm run lint && npm run build && npm test` passes cleanly on the imported commit.
2. **M8.2 — Open Founder Decisions & Environment Blueprint:** Collect Founder values for `D1`, `D8`, `D11`, `D14`, `D18` and configure GCP project/billing alerts + `.env.example` mapping to **GCP Secret Manager** (zero secrets in git).
3. **M8.3 — Terraform Infrastructure as Code (`infra/terraform/`):** Provision Cloud Run service, Cloud SQL PostgreSQL 16 (private VPC / Cloud SQL Proxy), GCS media bucket (private, signed URLs only), Secret Manager slots, Pub/Sub + Cloud Scheduler topics/jobs, Cloud Monitoring alerts (incl. `D14` budget alert), and least-privilege IAM service accounts.
4. **M8.4 — PostgreSQL + Prisma Live Adapter & RLS Enforcement:** Generate Prisma client from `prisma/schema.prisma`, execute `prisma migrate deploy` applying `0001_init/migration.sql` (verifying `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on tenant-scoped tables), and replace in-memory repository/stores with transaction-scoped Prisma adapters setting `app.tenant_id`. Verify cross-tenant RLS isolation tests against live PostgreSQL.
5. **M8.5 — Identity Platform / Firebase Auth + MFA:** Replace local `scrypt` adapter with Identity Platform JWT verification, enforcing MFA on `PLATFORM_OWNER`, `NETWORK_OPS_ADMIN`, `NETWORK_EDITORIAL_DIRECTOR`, and tenant `EDITOR_IN_CHIEF` / `TENANT_ADMIN` roles.
6. **M8.6 — Live GCS Signed URLs, Gemini AI, Feeds & SMTP Workers:** Wire GCS V4 signed PUT URLs into `/api/v1/media/upload-session`, attach `GEMINI_API_KEY` from Secret Manager to `AiOrchestratorService`, stand up Pub/Sub + Cloud Scheduler ingestion workers enforcing SSRF & allowlists, and wire SMTP newsletter dispatch with bounce/unsubscribe handling.
7. **M8.7 — Cloudflare Edge, DNS TXT Automation & Cloud Run Cutover:** Configure Cloudflare WAF, TLS Full (Strict), Turnstile on public newsletter/auth endpoints, live DNS TXT lookup in `/api/v1/tenants/:tenantId/domains/verify`, and staging -> Business News Pilot (`ten_business_pilot`) production cutover.
8. **M8.8 — Production Verification, Load/Security Smoke & Final Sign-Off:** Run OWASP/tenant-isolation/RLS integration tests, verify `GET /api/v1/health`, `/sitemap.xml`, `/robots.txt`, LTR (`business-pilot`) + RTL (`arabia-business-desk`), live `NewsArticle` JSON-LD, kill-switch emergency halt drill, and record final Sync Entry in `PROJECT_STATUS_REGISTRY.md`.

---

## 6. Verification Baseline (Stage 1 Close)

Commands to confirm before starting `M8`:
- `npm run lint` (`tsc --noEmit`) — TypeScript typecheck
- `npm run build` (`vite build`) — Production frontend bundle
- `npm test` — All Stage 1 unit, workflow, ingestion, AI orchestrator, security, isolation, and QC tests (`tests/m1.test.ts`–`tests/m7-security.test.ts`)
- Secret scan across `src/`, `server.ts`, `tests/`, `prisma/`, `docs/` — must report zero hardcoded keys
- Forbidden browser sink scan (`dangerouslySetInnerHTML`, `.innerHTML`, `localStorage.setItem`) — must report 0 matches
