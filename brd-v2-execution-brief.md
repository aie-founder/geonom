# WorldNews / VeritasEngine — BRD v2.0 Execution Brief (AI Studio Master Build Spec)

Derived directly from `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (Version 2.0, 27 December 2026) and `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md` for zero-loss, zero-hallucination execution in **Google AI Studio** on repository `https://github.com/aie-founder/geonom`.

---

## 1. Product Definition & Core Promise

Build a cloud-based, AI-assisted, multi-tenant **News & Public Media Network Operating System** (**Project WorldNews / VeritasEngine**) enabling an operator to provision, configure, govern, and run both **WorldNews-owned publications** and **external SaaS customer publications** from a single codebase without forking.

**Core Promise:** `ONE PLATFORM. MANY PUBLICATIONS. ONE GOVERNED OPERATING SYSTEM.`

---

## 2. Five Binding Founder Decisions (Non-Negotiable Architecture Rules)

1. **`D2.0-1` Commercial Model — BOTH (Owned Media + SaaS):**
   - Shared multi-tenant core supporting `OPERATOR_OWNED`, `AFFILIATE_MANAGED`, and `CUSTOMER_SAAS` tenant classes with strict `tenant_id` data isolation, configurable plans (`TenantPlan`), entitlements, usage metering (`UsageRecord`), and billing webhook extension points. Do not block the Business News Pilot on automated payment processing.
2. **`D2.0-2` Newsroom Model — HYBRID:**
   - Central Network Desk (shared editorial standards, source monitoring, research briefs, investigations, opt-in syndication grants) + Publication-level accountable Publisher, Editor-in-Chief, Section Editors, Fact-Checkers, and Reporters.
   - Explicit authority boundary: network policy never silently rewrites tenant editorial content; tenant staff cannot disable network-wide legal, security, or kill-switch controls. Shared stories require deliberate per-tenant adaptation (no blind automatic cross-posting).
3. **`D2.0-3` AI Autonomy — AUTONOMOUS WITH POLICY-BOUNDED CONTROL:**
   - AI agents execute source monitoring, triage, deduplication/clustering, research briefs, drafting, translation drafts, SEO/social metadata, scheduling, and **policy-authorized low-risk auto-publishing** (e.g., licensed market data summaries, scheduled corporate disclosures, authoritative weather/transport bulletins, structured calendar updates) ONLY when enabled by an active, versioned network + tenant policy and after passing evidence, source-rights, risk, and quality gates.
   - **Mandatory Human Escalation** before publication for high-impact/sensitive classes: elections/politics, armed conflict, public safety emergencies, health/medical claims, crime/allegations, minors/vulnerable persons, identity-sensitive claims, legal disputes/court restrictions, unverified breaking news, financial recommendations, and market-moving or price-sensitive business claims.
   - Required controls: scoped agent identities, source allowlists, claim-to-evidence links (zero invented facts/quotes/citations/URLs), prompt-injection isolation (treat all feeds/web content as untrusted data), global + per-tenant + per-agent kill switches, rollback/retraction controls, and immutable audit logs recording model, prompt/policy version, inputs, tool calls, and decision.
4. **`D2.0-4` Language Strategy — GLOBAL MULTILINGUAL:**
   - Model `language`, `locale`, `script`, `direction` (`LTR` | `RTL`), `countryCode`, `timezone`, and `currency` as distinct attributes from Day 1.
   - Group original stories and translations via `storyGroupId` / `ArticleTranslation` with translation lineage, glossary/terminology rules, `hreflang` & localized SEO metadata, RTL UI layout support, and wave-based language activation. Never auto-publish machine translations of sensitive/high-impact content without qualified human language review.
5. **`D2.0-5` First Launch — BUSINESS NEWS PILOT:**
   - First reference tenant is a **Business News Publication** covering companies, corporate disclosures, economy, trade, industry, startups/VC, technology business, markets/financial institutions, and business regulation.
   - Enforce business-news safeguards (BRD Section 20A.3): source licensing/redistribution/delay metadata for market data, strict separation and visible badges for `ORIGINAL_REPORTING` vs `ANALYSIS` vs `OPINION` vs `PRESS_RELEASE` vs `SPONSORED` vs `SYNDICATED`, contributor conflict-of-interest disclosures, prohibition of investment advice/guaranteed-return claims, and mandatory human editor review for market-moving or disputed financial stories.

---

## 3. Existing Codebase Utilization Rules (`worldnew_story` + `Global-News`)

Do **NOT** ignore or blindly delete existing repo assets, and do **NOT** keep broken dual runtimes:

1. **Adopt & Upgrade `worldnew_story/` (Next.js App Router + TypeScript + Tailwind CSS):**
   - Use TypeScript end-to-end (modular monolith first; no premature microservices/GKE).
   - Remove/consolidate the duplicate nested boilerplate `worldnew_story/worldnews-app/` so there is only ONE canonical Next.js + TypeScript application/monorepo structure.
   - Refactor existing components (`Header.tsx`, `Navbar.tsx`, `Article.tsx`, `TopHeadlines.tsx`, `RandomNews.tsx`, `RandomArticle.tsx`, `SearchInput.tsx`, `Tag.tsx`) and category routes (`/business`, `/world`, `/science`, `/health`, `/entertainment`, `/movies`, `/search`) to fix all audited defects:
     - Eliminate client-side API token leak & URL typo in `src/app/search/page.tsx`; route all search & feeds through server-side `/api/v1/*`.
     - Replace fixed `w-[700px]` / `w-[450px]` widths with accessible, mobile-first responsive layouts (`ltr` & `rtl` ready).
     - Replace hardcoded `Navbar` links (including broken `/sports` and placeholder `/` links) and hardcoded `"News 4 U"` metadata with dynamic tenant-driven navigation, branding, theme tokens, and Schema.org structured data.
2. **Harvest & Port Features from `Global-News/` into TypeScript (Retire Legacy Vue 2 / .NET Core 2.2 / MySQL Runtime):**
   - Keep `Global-News/` untouched as an archived reference folder (`Global-News/`), while porting its four proven capabilities into the TypeScript/Next.js + PostgreSQL platform:
     - **Category-Scoped Newsletter Subscription & HTML Digest Templates** (`Entities/Subscription.cs`, `EmailSubscriptionService.cs`, `email-template/index.html` & `news.html`) -> tenant-scoped `NewsletterSubscription` with explicit reader consent and scheduled idempotent worker.
     - **FX / Currency Exchange Converter Widget** (`exchange-rates.vue`, `converter.vue`, `rates.service.vue`) -> server-proxied **Business News Pilot** Markets & FX tool with source attribution and delay metadata.
     - **Weather & City Lookup Bulletin Widget** (`City.cs`, `weather.vue`, `weather.service.vue`) -> server-proxied regional utility and policy-bounded low-risk authoritative bulletin class.
     - **Multilingual Font Assets** (`Amiri-*` for Arabic/RTL and `Poppins-*` for Latin UI from `Global-News/NewsApp/global-logic-ui/src/assets/fonts/`).

---

## 4. Target Modular Monolith Structure & Core Data Model

Recommended repository layout (adapt cleanly without breaking Git tracking):
- `apps/web/` (or unified Next.js App Router workspace with route groups: `(public)` tenant-resolved publication sites, `(newsroom)` Reporter/Editor/Fact-Checker CMS, `(control-center)` Network Control Center & 10-Step Setup Wizard, and `app/api/v1/*` OpenAPI-documented REST handlers)
- `packages/` (or `src/modules/`): `db` (Prisma/PostgreSQL schema, migrations, RLS helpers, seed), `tenant` (host resolver, provisioning state machine), `auth` (Firebase/Identity Platform + dev mock adapter, server RBAC), `editorial` (CMS workflow, revisions, verification, corrections), `ingestion` (RSS/API allowlist, deduplication, clustering), `ai` (Gemini policy engine, risk classifier, kill switches, provenance logger), `seo` (Schema.org, sitemaps, `hreflang`), `ui` (accessible RTL-aware design system).
- `Global-News/` (read-only legacy reference; do not run `.NET Core 2.2` or `MySQL`).

### Required Database Entities (PostgreSQL — Every Tenant Record Carries `tenant_id`)
- **Core & IAM:** `Network`, `Tenant`, `TenantDomain`, `TenantBrand`, `TenantTheme`, `TenantSettings`, `TenantFeature`, `TenantPlan`, `User`, `UserTenantMembership`, `Role`, `Permission`, `RoleAssignment`, `Invitation`, `AuditEvent`.
- **Editorial & Sourcing:** `Article`, `ArticleRevision`, `ArticleTranslation`, `ArticleBlock`, `ArticleAuthor`, `AuthorProfile`, `Assignment`, `EditorialComment`, `Approval`, `Category`, `Tag`, `Topic`, `EntityMention`, `Correction`, `Retraction`, `Embargo`, `StoryCluster`, `Source`, `SourcePolicy`, `SourceItem`, `Claim`, `Evidence`, `VerificationRecord`, `SyndicationGrant`.
- **AI Governance:** `AiAgent`, `AiPolicy`, `AiExecutionLog`, `KillSwitchState`.
- **Media, Audience, Business & Ops:** `MediaAsset`, `MediaVariant`, `MediaRights`, `Newsletter`, `NewsletterSubscription`, `ProvisioningJob`, `UsageRecord`, `CostRecord`, `Incident`, `ComplianceTask`.

---

## 5. Mandatory State Machines & `/api/v1` Contract Baseline

* **Tenant Lifecycle:** `DRAFT -> PENDING_VERIFICATION -> PROVISIONING -> STAGING -> ACTIVE -> SUSPENDED -> ARCHIVED`
* **Editorial Lifecycle:** `IDEA -> ASSIGNED -> RESEARCHING -> DRAFT -> SUBMITTED -> FACT_CHECK -> EDITOR_REVIEW -> APPROVED -> SCHEDULED -> PUBLISHED -> UPDATED | CORRECTED | RETRACTED | ARCHIVED`
* **Verification Statuses (Internal):** `UNASSESSED`, `NEEDS_EVIDENCE`, `PARTIALLY_VERIFIED`, `VERIFIED`, `DISPUTED`, `UNVERIFIABLE`, `FALSE`, `MISLEADING`, `OUTDATED`
* **Core `/api/v1` Endpoints (Server-Validated, Paginated, Idempotent Mutations, OpenAPI Spec Required):**
  - `GET/POST /api/v1/tenants`, `GET/PATCH /api/v1/tenants/{tenantId}`, `POST /api/v1/tenants/{tenantId}/domains/verify`, `POST /api/v1/tenants/{tenantId}/provision`, `POST /api/v1/tenants/{tenantId}/suspend`
  - `POST /api/v1/auth/invitations`, `GET /api/v1/users/me`, `GET/POST /api/v1/tenants/{tenantId}/members`
  - `GET/POST /api/v1/articles`, `GET/PATCH /api/v1/articles/{articleId}`, `POST /api/v1/articles/{articleId}/submit`, `approve`, `publish`, `correct`, `retract`
  - `POST /api/v1/media/upload-session`, `GET/POST /api/v1/sources`, `GET /api/v1/source-items`
  - `POST /api/v1/ai/research-brief`, `summarize`, `translation`, `headline-suggestions`, `evaluate-policy`, `POST /api/v1/ai/kill-switch`
  - `POST /api/v1/newsletters/subscribe`, `GET /api/v1/widgets/fx-rates`, `GET /api/v1/widgets/weather`

---

## 6. Phased Milestones (Execute Sequentially Without Shortcuts or Dilution)

- **M1 — Foundation, Monorepo Cleanup & PostgreSQL Schema:** Consolidate `worldnew_story` into clean TypeScript modular monolith, configure Prisma/PostgreSQL schema + migrations + deterministic seed (including **Business News Pilot** tenant), `.env.example`, and strict lint/typecheck/test harness.
- **M2 — Tenant Resolver, Individual Auth & Server RBAC:** Verified host/slug tenant resolution (reject unknown/suspended hosts), individual login (Firebase Auth adapter + local dev mock; zero shared admin passwords), Network & Tenant RBAC matrix, and tamper-evident `AuditEvent` logger.
- **M3 — Network Control Center & 10-Step Publication Setup Wizard:** Tenant directory, health/usage/cost overview, global policy & kill-switch console, compliance checklist (`"operator-marked complete"` with evidence), and idempotent 10-step Setup Wizard with DNS TXT verification flow.
- **M4 — Multi-Tenant Public Website & Business News Pilot (`D2.0-5` & `D2.0-4`):** Refactor `worldnew_story` public pages into responsive, RTL-capable (`dir="ltr"|"rtl"`), localized tenant sites with trust pages, content-type & conflict-of-interest disclosures, ported `Global-News` FX Converter, Weather bulletin, and category Newsletter signup, plus Schema.org JSON-LD, sitemap, `robots.txt`, and `hreflang`.
- **M5 — Editorial CMS, Reporter/Editor Workspaces & Verification/Corrections:** Reporter & Editor dashboards, block editor with autosave & revision diff/restore, media library with `MediaRights` enforcement, claim/evidence verification panel, approval/scheduling workflow, and public correction/retraction notices.
- **M6 — Governed Source Ingestion & Policy-Bounded Gemini AI (`D2.0-3`):** Approved RSS/API source registry with licensing metadata, deduplication & story clustering, Gemini AI orchestrator (`GEMINI_API_KEY` + safe mock fallback), claim-to-evidence validator, high-risk & market-moving human escalation queue, low-risk policy-gated auto-publish flow, prompt-injection defenses, and global/tenant/agent kill switches.
- **M7 — Must-Pass Security, Tenant-Isolation, OpenAPI & Antigravity Handoff Pack:** Automated cross-tenant isolation tests (API, DB, search, cache keys, media paths, background jobs, prompt injection, AI policy gate), OpenAPI `/api/v1` spec, Mermaid architecture diagrams, and Antigravity Stage-2 cloud deployment handoff verification.

---

## 7. Open Founder Decisions (Keep Configurable — Never Hardcode)

- `NETWORK_BRAND_NAME` & `NETWORK_PRIMARY_DOMAIN` (`D1` — trademark/domain review pending)
- Licensed commercial news wire keys (`D8`), payment provider (`D11`), monthly cloud budget ceiling (`D14`), and legal entity ownership metadata (`D18`).
