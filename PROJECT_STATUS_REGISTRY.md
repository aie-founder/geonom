# Project WorldNews / VeritasEngine — Master Status, Audit & Sync Registry

**Repository:** `https://github.com/aie-founder/geonom`  
**Workspace:** `D:\12.worldnews\geonom`  
**Current Stage:** Stage 1 Ready (Repository Audited, Sanitized & Prepared for Google AI Studio Initial Production Coding -> Stage 2 Live Cloud Deployment in Google Antigravity)  
**Normative Baseline:** `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (Version 2.0)

---

## 1. Mandatory Agent Sync Protocol (Read Before Every Action)

Every AI agent (in **Google AI Studio** and **Google Antigravity**) and human engineer **MUST** follow this two-step synchronization rule on **every** task:

1. **PRE-TASK LOCK (Before writing or editing code):**
   - Inspect this registry and `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md`.
   - Update the target Milestone row in Section 2 to `IN_PROGRESS` with timestamp and agent identifier.
   - Verify no existing component or module is being duplicated or overwritten destructively.
2. **POST-TASK COMMIT & REGISTRY UPDATE (Immediately after testing code):**
   - Update the Milestone row in Section 2 to `DONE` (only after build, typecheck, and milestone tests pass) or `BLOCKED` (with exact blocker).
   - Append a new sequential entry in **Section 4 (Execution & Sync Ledger)** recording:
     - **What Was Done**
     - **Files Created / Modified / Deleted**
     - **Tests Executed & Remaining**
     - **Bottlenecks / Open Risks**
     - **Next Action Play & Immediate Next Step**

---

## 2. Master Milestone & Module Registry (BRD v2.0 Complete Scope)

| ID | Milestone / BRD v2.0 Scope | Target Stage | Owner | Status | Verification Gate |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **M0** | **Repo Fix, Forensic Audit, Secret Sanitization & AI Studio Blueprint Pack** | Stage 0 (Antigravity Prep) | Antigravity CTO Agent | `DONE` | Nested `.git` removed; secrets sanitized; root `.gitignore` + `.env.example` + Audit + Brief + Prompt + Registry committed & pushed to `aie-founder/geonom`. |
| **M1** | **Monorepo Consolidation, TypeScript Tooling & PostgreSQL/Prisma Core Schema** (`worldnew_story` cleanup + full BRD Sec 6.5 schema + Business News Pilot seed) | Stage 1 (Google AI Studio) | AI Studio Coding Agent | `PENDING` | Duplicate `worldnews-app/` removed; `tsc --noEmit` & schema validation pass; seed creates Business News Pilot tenant + default roles & policies. |
| **M2** | **Tenant Host Resolver, Individual Auth & Server-Side RBAC + Audit Logger** (`D2.0-1`, `D2.0-2`, Sec 3, 6.4, 7.4) | Stage 1 (Google AI Studio) | AI Studio Coding Agent | `PENDING` | Unknown/unverified hosts rejected; individual accounts (no shared admin password); server RBAC & cross-tenant deny-by-default unit tests pass. |
| **M3** | **Network Control Center & 10-Step Idempotent Publication Setup Wizard** (Sec 4.1, 4.2, 10.3, 11.2) | Stage 1 (Google AI Studio) | AI Studio Coding Agent | `PENDING` | Resumable wizard drives `DRAFT -> ... -> ACTIVE`; DNS TXT verification token flow; compliance items show `"operator-marked complete"`; usage/plan metering active. |
| **M4** | **Multi-Tenant Public Site, Multilingual/RTL Foundation & Business News Pilot** (`D2.0-4`, `D2.0-5`, Sec 4.3, 4.11, 9, 20A + `Global-News` FX/Weather/Newsletter ports) | Stage 1 (Google AI Studio) | AI Studio Coding Agent | `PENDING` | Responsive `ltr`/`rtl` UI; fixed `worldnew_story` search/navbar/image bugs; Schema.org JSON-LD, trust pages, business disclosures, FX widget, weather & newsletter live. |
| **M5** | **Editorial CMS, Reporter/Editor Workspaces, Media Rights & Verification/Corrections** (`D2.0-2`, Sec 4.4, 4.5, 4.6, 4.9, 8.3) | Stage 1 (Google AI Studio) | AI Studio Coding Agent | `PENDING` | Full `IDEA -> ... -> PUBLISHED -> CORRECTED/RETRACTED` flow; revision history; `MediaRights` validation; claim/evidence verification checklist; public correction history. |
| **M6** | **Governed Source Ingestion & Policy-Bounded Autonomous Gemini AI + Kill Switches** (`D2.0-3`, Sec 4.7, 4.8) | Stage 1 (Google AI Studio) | AI Studio Coding Agent | `PENDING` | Approved RSS/API allowlist + deduplication/clustering; Gemini briefs/drafts/translations with claim provenance; high-risk & market-moving human escalation; global/tenant/agent kill switches tested. |
| **M7** | **Must-Pass Security/Isolation Test Suite, OpenAPI `/api/v1` Spec & Antigravity Stage-2 Handoff** (Sec 6.6, 14, 17.4) | Stage 1 -> 2 Gate (AI Studio) | AI Studio Coding Agent | `PENDING` | All Sec 14.2 security & cross-tenant isolation tests pass; OpenAPI spec & Mermaid diagrams generated; ready for Antigravity live cloud deployment. |
| **M8** | **Live GCP + Cloudflare Infrastructure, Terraform, CI/CD & Production Pilot Cutover** (Sec 6, 7, 13, 15, 20A.4) | Stage 2 (Google Antigravity) | Antigravity CTO Agent | `PENDING` | Founder budget/brand gates confirmed; Cloud Run + Cloud SQL + GCS + Secret Manager + Identity Platform + Vertex AI + Cloudflare WAF/DNS provisioned & smoke-tested. |

---

## 3. Open Founder Decisions Register (Keep Configurable — Do Not Hardcode)

| BRD Ref | Decision Area | Current Safe Default in Codebase | Required Before |
| :--- | :--- | :--- | :--- |
| `D1` | Master brand & primary public domain | Configurable via `NETWORK_BRAND_NAME` & `NETWORK_PRIMARY_DOMAIN` env/DB settings | Public production domain cutover (`M8`) |
| `D8` | Commercial/wire news source licences | Approved public/official RSS & licensed APIs via `SourcePolicy` registry only | Production source activation (`M8`) |
| `D11` | Monetization & payment provider | Extension interfaces + sponsored/partner disclosure badges; no live card charging in MVP | Paid subscriptions/ads launch |
| `D14` | Monthly cloud & AI budget ceiling | Zero paid cloud resources provisioned until founder approves ceiling | Antigravity GCP/Cloudflare provisioning (`M8`) |
| `D18` | Legal entity & jurisdiction registration | Configurable publisher identity & `ComplianceTask` evidence register | Public Pilot launch (`M8`) |

---

## 4. Execution & Sync Ledger (Chronological Audit Trail)

### Sync Entry #001 — 2026-12-27 (Antigravity CTO / Lead Engineer / QC Auditor)
* **Milestone:** `M0` (`DONE`)
* **What Was Done:**
  1. Diagnosed and fixed the Git upload failure blocking `Global-News/` and `worldnew_story/`: removed nested `Global-News/.git` (`anuitex/Global-News`, MIT 2019) and `worldnew_story/.git` (`HamzaZaidiX/News-4-U`) sub-repository metadata folders so the root `geonom` repository tracks every source file cleanly.
  2. Conducted a full line-by-line security and technical audit of `Global-News/` and `worldnew_story/` against `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt`.
  3. Sanitized all hardcoded third-party API keys, Mapbox tokens, Google Maps keys, MySQL root passwords, and Gmail SMTP credentials found in `Global-News/` (`environment.js` x2, `main.js`, `EmailSubscriptionService.cs`, `appsettings.json` x2, `BackgroundServices/Program.cs`), replacing them with environment variable / configuration lookups.
  4. Added root `.gitignore` (excluding `node_modules/`, `.next/`, `dist/`, `.vs/`, `bin/`, `obj/`, `.user`, and `.env*` secrets) and `.env.example` templates across root, `worldnew_story/`, and `Global-News/`.
  5. Authored `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md`, updated `README.md`, `brd-v2-execution-brief.md`, and `ai-studio-adaptation-prompt.md` (with the `https://github.com/aie-founder/geonom` repo link and zero-shortcut/zero-hallucination/mandatory-sync rules), and initialized this `PROJECT_STATUS_REGISTRY.md`.
* **Files Created / Modified / Cleaned:**
  - Removed metadata folders: `Global-News/.git/`, `worldnew_story/.git/`
  - Created: `.gitignore`, `.env.example`, `worldnew_story/.env.example`, `Global-News/.env.example`, `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md`, `PROJECT_STATUS_REGISTRY.md`
  - Updated: `README.md`, `brd-v2-execution-brief.md`, `ai-studio-adaptation-prompt.md`, `.gitattributes` (Git LFS tracking for `Global-News/Screens/*.gif`)
  - Sanitized: `Global-News/src/environment/environment.js`, `Global-News/src/main.js`, `Global-News/NewsApp/global-logic-ui/src/environment/environment.js`, `Global-News/Services/EmailSubscriptionService.cs`, `Global-News/NewsApp/appsettings.json`, `Global-News/BackgroundServices/appsettings.json`, `Global-News/BackgroundServices/Program.cs`
* **Tests & Verification Executed:**
  - Automated credential/secret pattern scan across all tracked source files (`AIza`, `pk.ey`, `sk.ey`, SMTP passwords, DB passwords) -> **PASS (0 leaked credentials in tracked source)**.
  - Git staging & tracking verification across `Global-News/` and `worldnew_story/` (verifying `.vs/`, `.next/`, `dist/` are excluded and all 244 source/asset files are tracked) -> **PASS**.
  - Remote Git push verification to `https://github.com/aie-founder/geonom.git` (`main` branch) -> **PASS** (resolved 251 KB/s uplink HTTP 401/408 pack timeout via `http.postBuffer=524288000`, `http.version=HTTP/1.1`, chunked commits `b492a99` & `72408b5`, and Git LFS commit `ad101b6` for the 23.3 MB GIF).
* **Remaining Work:**
  - Application coding Milestones `M1` through `M7` in Google AI Studio, followed by Milestone `M8` live GCP + Cloudflare production deployment in Google Antigravity.
* **Current Bottlenecks & Technical Watchpoints:**
  1. `worldnew_story/` currently contains a nested duplicate Next.js 15 boilerplate (`worldnew_story/worldnews-app/`), a client-side env var bug + typo in `src/app/search/page.tsx`, fixed non-responsive widths (`w-[700px]`), and broken links in `Navbar.tsx` — all cataloged for immediate fix in `M1`/`M4`.
  2. `Global-News/` contains `Screens/Global-News.gif` (23.30 MB) and `NewsApp/cities.json` (13.11 MB); AI Studio agents must not load those two large static files into prompt context.
  3. Founder open decisions (`D1` master brand/domain, `D8` commercial source licences, `D14` cloud budget ceiling) remain gated prior to `M8` live production cutover.
* **Next Action Play & Immediate Next Step:**
  1. **Play:** Import/pull `https://github.com/aie-founder/geonom` into **Google AI Studio**.
  2. **Immediate Next Step:** Copy-paste the prompt from `ai-studio-adaptation-prompt.md` into Google AI Studio to execute **Milestone `M1`** (Monorepo consolidation, Prisma/PostgreSQL v2.0 schema + migrations + Business News Pilot seed, and Sync Entry `#002`).
