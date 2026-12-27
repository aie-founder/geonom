# CTO Codebase Audit, QC Assessment & BRD v2.0 Utilization Blueprint

**Prepared By:** CTO / Lead Architect / QC Auditor  
**Date:** 2026-12-27  
**Repository:** `https://github.com/aie-founder/geonom`  
**Audited Targets:** `D:\12.worldnews\geonom\worldnew_story` & `D:\12.worldnews\geonom\Global-News`  
**Normative Spec:** `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (Version 2.0)

---

## 1. Root-Cause Resolution: Why Git Upload Previously Failed (Task 1 QC Findings)

1. **Nested `.git` Sub-Repositories (Primary Blocker — RESOLVED):**
   - `Global-News/.git` (originally cloned from `https://github.com/anuitex/Global-News`, MIT License, 2019) and `worldnew_story/.git` (originally cloned from `https://github.com/HamzaZaidiX/News-4-U`) existed inside `geonom/`.
   - Because the parent `geonom/.git` repository will not recursively index tracked files inside subdirectories containing their own `.git` metadata without `.gitmodules`, Git/GitHub Desktop refused to push the internal source trees.
   - **Fix Applied:** Removed both nested `.git` directories after recording upstream provenance here, converting `Global-News/` and `worldnew_story/` into first-class tracked directories inside `aie-founder/geonom`.
2. **Hardcoded Third-Party Credentials & Secrets (Security Blocker — RESOLVED):**
   - QC scan identified hardcoded credentials in `Global-News`:
     - `Global-News/src/environment/environment.js`, `Global-News/src/main.js`, and `Global-News/NewsApp/global-logic-ui/src/environment/environment.js` contained hardcoded Google Maps (`AIzaSy...`), Mapbox (`pk.eyJ...`), NewsAPI, and OpenWeatherMap keys, plus HTTP (non-TLS) OpenWeather URLs.
     - `Global-News/Services/EmailSubscriptionService.cs` contained hardcoded Gmail SMTP credentials and a hardcoded NewsAPI key.
     - `Global-News/NewsApp/appsettings.json`, `Global-News/BackgroundServices/appsettings.json`, and `Global-News/BackgroundServices/Program.cs` contained hardcoded local MySQL root passwords.
   - **Fix Applied:** Replaced all hardcoded credentials with environment variable / `IConfiguration` lookups (`process.env.VUE_APP_*`, `Environment.GetEnvironmentVariable(...)`) and added `.env.example` templates across root, `worldnew_story/`, and `Global-News/`.
3. **Unignored Build & IDE Artifacts (Repo Bloat Blocker — RESOLVED):**
   - Found `Global-News/dist/` (containing compiled JS bundles with embedded old keys), `Global-News/NewsApp/global-logic-ui/.vs/slnx.sqlite`, `Global-News/NewsApp/NewsApp.csproj.user`, and `worldnew_story/worldnews-app/.next/`.
   - **Fix Applied:** Created root `.gitignore` excluding `**/node_modules/`, `**/.next/`, `**/dist/`, `**/.vs/`, `**/bin/`, `**/obj/`, `**/*.user`, and `.env*` secret files.
4. **Large Static Files Noted for AI Studio Context Management:**
   - `Global-News/Screens/Global-News.gif` (23.30 MB) and `Global-News/NewsApp/cities.json` (13.11 MB) are within GitHub's 100 MB file limit, so they push cleanly to GitHub. **Instruction for AI Studio:** Do not load `Global-News.gif` or full `cities.json` into LLM prompt context; inspect schema/samples only.

---

## 2. Forensic Technical Audit of Existing Codebases

### 2.1 `worldnew_story/` — Next.js + TypeScript + Tailwind CSS Portal
* **Stack:** Next.js `14.2.3` (App Router), React `18`, TypeScript `5`, Tailwind CSS `3.4.1`, `react-icons` `5.5.0`.
* **Existing Structure & Assets:**
  - `src/app/layout.tsx`: Global shell rendering `Header`, `Navbar`, `{children}`, and `RandomNews` sidebar.
  - `src/app/page.tsx`: Homepage rendering `TopHeadlines`.
  - Category Pages (Server Components): `src/app/business/page.tsx`, `world/page.tsx`, `science/page.tsx`, `health/page.tsx`, `entertainment/page.tsx`, `movies/page.tsx`, `Pakistan/page.tsx`.
  - Search Page (Client Component): `src/app/search/page.tsx` using `useSearchParams` + `AbortController`.
  - Reusable UI Components: `Header.tsx`, `Navbar.tsx`, `Article.tsx`, `TopHeadlines.tsx`, `RandomNews.tsx`, `RandomArticle.tsx`, `SearchInput.tsx`, `Tag.tsx`.
  - Data Layer: `src/api/index.ts` (`getNewsTopHeadlines`, `getNewsSearch`), `src/types.ts` (`news` type), `src/utils/index.ts` (`removeDuplicateData`).
* **Defects & Risks Identified by QC Audit (Must Fix in Milestone M1/M4):**
  1. **Duplicate Nested Next.js Scaffold:** `worldnew_story/worldnews-app/` is an untouched `create-next-app` boilerplate (Next.js `15.5.4`, React `19.1.0`, Tailwind `v4`) nested inside the Next.js 14 repo. Maintaining two nested Next.js apps creates dependency and routing collisions. **Decision:** Consolidate into one canonical monorepo structure (`apps/web` or clean root workspace) and remove/archive the unused `worldnew_story/worldnews-app` boilerplate.
  2. **Client-Side Secret Exposure & Malformed URL in `src/app/search/page.tsx` (Line 21):** Calls `https://newsapi.org/v2/everything?apiKey=${process.env.NEXT_TOKEN_NEWS}&q=${search}&pageSize=10)` directly from the browser (`'use client'`), where `process.env.NEXT_TOKEN_NEWS` resolves to `undefined` in client bundles AND has a stray trailing `)` after `pageSize=10`. All external news/search queries must go through server-side `/api/v1/...` routes backed by PostgreSQL full-text search and approved source ingestion.
  3. **Broken Navigation Links in `src/components/Navbar.tsx`:** Links to `/sports` (no `src/app/sports/page.tsx` exists -> 404) and points `Books`, `Lifestyle`, `Food`, `Travel`, `Bitcoin` to `/`. Also `/Pakistan` uses capitalized route casing instead of normalized slugs.
  4. **Non-Responsive Fixed Desktop Widths:** `TopHeadlines.tsx`, `business/page.tsx`, `search/page.tsx` hardcode `w-[700px]`, and `RandomNews.tsx` hardcodes `w-[450px]`, breaking mobile-first responsiveness (BRD Section 1.5 & 4.3).
  5. **Image Host Crash Risk & Deprecated Link Props:** `next.config.mjs` is empty (`{}`), which causes `next/image` in `Article.tsx` to throw runtime errors on external `urlToImage` hosts, and `Article.tsx` uses deprecated `<Link legacyBehavior>` and `<Image src="/news_logo.png">` (which does not exist in `public/`).
  6. **Single-Tenant Hardcoding:** `layout.tsx` hardcodes `"News 4 U"` metadata, `lang="en"`, and no `dir` attribute (`ltr`/`rtl`), lacking tenant resolution (`tenant_id`), structured data (`NewsMediaOrganization` / `NewsArticle`), and trust pages.

### 2.2 `Global-News/` — Legacy Vue 2.6 + .NET Core 2.2 + MySQL Portal
* **Stack:**
  - **Frontend A (`Global-News/src/`):** Vue `2.6.10`, Vue Router `3.1.3`, BootstrapVue, Leaflet, Google Maps, Axios. Pages: `home`, `main`, `current-news`, `exchange-rates`, `weather`, `weather-map`. Components: `news-card`, `news-slider`, `my-weather`, `more-weather`, `subscribe-popup`.
  - **Frontend B (`Global-News/NewsApp/global-logic-ui/src/`):** Duplicate/evolved Vue `2.6` SPA with Vuex store (`store/modules/news.js`), category page (`categories/category.vue`), article detail view (`news-info/news-info.vue`), FX `converter.vue`, `subscribe.vue`, `weather.vue`, and `Amiri` (Arabic/RTL-capable serif) + `Poppins` font assets.
  - **Backend (`NewsApp`, `BackgroundServices`, `Services`, `Repositories`, `Entities`, `Models`):** ASP.NET Core `2.2` + EF Core `MySql` (`NewsAppContext`) with only two tables: `Cities` (`CityController.cs` -> `GET /searchCity?name=...`) and `Subscriptions` (`SubscriptionController.cs` -> `POST /addSubscription`), plus `BackgroundEmailNewsSender.cs` polling NewsAPI and emailing HTML digests (`email-template/index.html`, `email-template/news.html`).
* **Architectural Verdict:**
  - **Do NOT deploy or extend the legacy .NET Core 2.2 / MySQL / Vue 2.6 runtimes.** Both .NET Core 2.2 (EOL Dec 2019) and Vue 2.6 (EOL Dec 2023) are end-of-life, MySQL conflicts with BRD v2.0's PostgreSQL / Cloud SQL requirement, and BRD Section 6.3 forbids mixing backend languages for MVP without a clear boundary (`TypeScript` + `Next.js` + `PostgreSQL` is our unified MVP stack).
  - **DO Harvest & Port High-Value Domain Capabilities from `Global-News/` into TypeScript/Next.js:**
    1. **Category-Scoped Newsletter & Digest Templates** (`Entities/Subscription.cs`, `EmailSubscriptionService.cs`, `email-template/*.html`, `subscribe-popup.vue`) -> Port into tenant-scoped `NewsletterSubscription` PostgreSQL table + consent workflow + idempotent background digest worker (fixing the 1-minute infinite unawaited loop bug in `BackgroundEmailNewsSender.cs`).
    2. **FX / Currency Converter & Exchange-Rate Module** (`exchange-rates.vue`, `converter.vue`, `rates.service.vue`) -> Port as a server-proxied **Business News Pilot (`D2.0-5`) Markets & FX Widget** with explicit data-source attribution and delay disclaimers (BRD Section 20A.3).
    3. **Weather & City Geolocation Bulletin Module** (`Entities/City.cs`, `weather.vue`, `weather.service.vue`) -> Port as a server-proxied regional utility and **D2.0-3 policy-bounded low-risk authoritative feed module**.
    4. **Typography & Editorial UI Patterns** (`Amiri-*` + `Poppins-*` fonts, breaking/hero slider UX, social share actions, paginated category grids) -> Reuse `Amiri` for Arabic/RTL localization waves (`D2.0-4`) and `Poppins`/editorial serif hierarchy in our shared `packages/ui` design system.

---

## 3. Master Requirement-to-Codebase Utilization Matrix (BRD v2.0)

| BRD v2.0 Module / Decision | Existing Code Asset(s) | Audit Status | Action Plan for Google AI Studio |
| :--- | :--- | :--- | :--- |
| **Stack & Monorepo Foundation** (Sec 6.3, 12.1) | `worldnew_story/` (Next.js App Router + TS + Tailwind) | `PARTIAL` | Upgrade into modular monorepo (`apps/`, `packages/`, `services/` or clean workspace packages); remove duplicate `worldnew_story/worldnews-app/` boilerplate. |
| **Multi-Tenant Core & Host Resolver** (`D2.0-1`, Sec 6.4) | None (single-tenant hardcoded) | `MISSING` | Build PostgreSQL schema (`Network`, `Tenant`, `TenantDomain`, `TenantBrand`, `TenantTheme`, `TenantSettings`, `TenantPlan`) + Next.js middleware/server host resolver + strict `tenant_id` isolation. |
| **Auth, Individual Accounts & RBAC** (`D2.0-2`, Sec 3) | None | `MISSING` | Build Firebase Auth / Identity Platform integration (with local dev mock adapter when credentials absent) + server-enforced RBAC (`User`, `UserTenantMembership`, `RoleAssignment`) covering Network & Tenant actors. |
| **Network Control Center & Setup Wizard** (Sec 4.1, 4.2) | None | `MISSING` | Build Control Center UI & 10-step idempotent, resumable Publication Setup Wizard (`DRAFT -> PENDING_VERIFICATION -> PROVISIONING -> STAGING -> ACTIVE -> SUSPENDED -> ARCHIVED`). |
| **Public Publication Website** (Sec 4.3, 9) | `worldnew_story/src/app/*`, `src/components/*` | `PARTIAL` | Refactor `Header`, `Navbar`, `Article`, `TopHeadlines`, `RandomNews`, `SearchInput` to be mobile-first, tenant-themed, DB-backed, SEO/Schema.org-compliant (`NewsMediaOrganization`, `NewsArticle`, `Person`), and add trust pages (`About`, `Contact`, `Editorial Policy`, `Corrections`, `Privacy`, `Terms`). |
| **First Launch: Business News Pilot** (`D2.0-5`, Sec 20A) | `worldnew_story/src/app/business/page.tsx` + `Global-News/.../converter.vue` & `exchange-rates.vue` | `PARTIAL` / `HARVEST-PORT` | Promote Business News to default pilot seed tenant; port FX/Currency module server-side; enforce content labels (`Original`, `Analysis`, `Opinion`, `Press Release`, `Sponsored`), source-licensing/delay metadata, conflict-of-interest fields, and mandatory human review on market-moving claims. |
| **Editorial CMS & Reporter/Editor Workspaces** (`D2.0-2`, Sec 4.4, 4.5, 4.9) | None | `MISSING` | Build Newsroom workspace with individual Reporter & Editor dashboards, block/rich draft editor, revision history, assignments, verification/fact-check panel (`Claim`, `Evidence`, `VerificationRecord`), and full editorial state machine including public `Correction` & `Retraction` workflows. |
| **Media Asset Management** (Sec 4.6) | Static `next/image` usage in `Article.tsx` | `PARTIAL` | Build `MediaAsset` & `MediaRights` models (credit, licence, rights holder, expiry, alt text) + signed upload session API (`/api/v1/media/upload-session`) with local storage fallback for AI Studio dev. |
| **Source Registry & Ingestion Pipeline** (Sec 4.7) | `worldnew_story/src/api/index.ts`, `removeDuplicateData` + `Global-News` NewsAPI services | `PARTIAL` | Replace direct uncached NewsAPI page fetches with governed `Source`, `SourcePolicy`, `SourceItem`, `StoryCluster` ingestion pipeline (approved RSS/API allowlist, licence flags, URL/timestamp provenance, deduplication, no unauthorized full-text scraping). |
| **Policy-Bounded Autonomous AI & Kill Switches** (`D2.0-3`, Sec 4.8) | None | `MISSING` | Build Gemini-powered `ai-orchestrator` with policy-as-code matrix, scoped agent identities, claim-to-evidence traceability, risk classifier, mandatory human escalation queue for high-risk/market-moving topics, and global/tenant/agent kill switches + full audit logs. |
| **Global Multilingual & RTL Foundations** (`D2.0-4`, Sec 4.11) | `Global-News` `Amiri` (Arabic/RTL) & `Poppins` fonts | `HARVEST-PORT` | Separate `language`, `locale`, `script`, `rtl`, `country`, `timezone`, `currency` attributes from Day 1; link `Article` + `ArticleTranslation` story groups with provenance & human review gates; render dynamic `<html lang=... dir=...>` and `hreflang`. |
| **Audience, Newsletter & Regional Bulletins** (Sec 4.12) | `Global-News` `Subscription` entity, `EmailSubscriptionService.cs`, `email-template/*.html`, `weather.vue`, `City.cs` | `HARVEST-PORT` | Port category-scoped newsletter signup (with consent) + digest template and server-proxied weather/city bulletin widget into TypeScript/PostgreSQL. |
| **SaaS Metering, Audit Logs & Compliance** (`D2.0-1`, Sec 7.4, 10, 11) | None | `MISSING` | Implement append-only `AuditEvent` (with `tenant_id` & actor/agent ID), `UsageRecord` metering per tenant/plan, and tenant `ComplianceTask` jurisdiction checklist (`"operator-marked complete"` with evidence — never claiming automatic legal approval). |

---

## 4. Stage Boundary: Google AI Studio vs. Google Antigravity

* **What Google AI Studio MUST Deliver (Code-Complete Application):**
  - Clean monorepo/application code compiling with `tsc --noEmit`, `eslint`, and automated unit/integration/tenant-isolation tests.
  - Complete Prisma/PostgreSQL schema, migrations, and deterministic seed script (including the **Business News Pilot** tenant, sample approved RSS/official feeds, RBAC roles, and policy matrix).
  - Working UI and `/api/v1/*` routes for **Public Publication Site**, **Network Control Center** (including 10-step Setup Wizard), **Newsroom CMS** (Reporter, Editor, Fact-Checker), and **Policy-Bounded Gemini AI Assistant** (using `GEMINI_API_KEY` and safe mock fallback when external keys are unset).
  - OpenAPI `/api/v1` specification and updated `PROJECT_STATUS_REGISTRY.md` after every single milestone.
* **What Google Antigravity Will Execute Later (Live Cloud & Production Cutover):**
  - Provisioning live GCP projects, Cloud Run services, Cloud SQL PostgreSQL instances, GCS buckets, Secret Manager secrets, Firebase/Identity Platform projects, Cloud Tasks/Pub/Sub queues, and Vertex AI IAM bindings via Terraform.
  - Connecting live Cloudflare zones, DNS TXT verification, SSL/TLS certificates, WAF rules, and production CI/CD pipelines.
  - Running live load, penetration, backup/restore drills, and founder-approved production go-live gates.
