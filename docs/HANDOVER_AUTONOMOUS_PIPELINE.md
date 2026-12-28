# WorldNews / VeritasEngine — Compact Handover & Next-Phase Autonomous AI Pipeline Brief

**Repository:** `https://github.com/aie-founder/geonom` (`main` @ `562ef22`+)  
**Local Workspace:** `D:\12.worldnews\geonom`  
**Local Preview Server:** `http://localhost:4010` (`PORT=4010`, `DISABLE_HMR=true`, `npm run dev` — avoids user's other app on `3000`/`3005`/`24678`)  
**Local PostgreSQL 16 (Docker):** `worldnews-pg16-local` (`postgres:16-alpine`, port `5433`, `$0`)  
**Target GCP / Firebase Project:** `worldnews-source` (`world-news`, active account `sabbahus0@gmail.com`)  
**D14 Budget Cap:** **`$1/mo`** (zero paid cloud resources created; Cloud SQL stays unprovisioned until funded)

---

## 1. Verified Current State (Up to Sync Entry #016)

- **Quality Gates:** `npm run lint` (`0` errors) · `npm run build` (`vite build`, `1.19s`, `0` warnings) · `npm test` (**`40/40` PASS**) · Secret scan (`ZERO_SECRET_MATCHES`) · Forbidden-sink scan (`ZERO_FORBIDDEN_SINKS`).
- **Live PostgreSQL 16 RLS Proof:** `RLS_SMOKE_PASS` verified against `worldnews-pg16-local` via `scripts/verify-rls.sql` under non-superuser `rls_test_user` (`ENABLE + FORCE ROW LEVEL SECURITY` blocked cross-tenant `SELECT` and `INSERT`, unset `app.tenant_id` returned `0` rows).
- **HeptaGen-Grade Frontend & Generator (`de407d5`):**
  - Exposed dev docs (`Schema`, `Registry`, `D18`, `GCP Project`, `Risk: LOW`) completely removed from the public UI (backend APIs `/api/v1/schema`, `/api/v1/registry` remain intact).
  - Clean 5-mode navigation: **`Portal Viewer`** · **`Portal Generator`** · **`Editorial Studio`** · **`AI & Sources`** · **`Team & Settings`** + dynamic **Portal Switcher**.
  - 6 visual blueprints (`global-broadsheet`, `business-ledger`, `tech-journal`, `regional-dispatch`, `arabia-rtl`, `dark-investigative`), 3 real layout renderers (`broadsheet-3-tier`, `briefing-index`, `regional-grid`), 5 language/script editions (`en`, `bn`, `ar` RTL, `es`, `fr`), live Outlet Preview, **Clone** / **Edit** / **View Live** / **Stories**, starter welcome story seeding, and gitignored local persistence (`data/local-state.json`).
- **Infra Blueprints (`2420e9a`, `34f5cff`):** `infra/terraform/` targeting `worldnews-source` (apply gated), multi-stage Cloud Run `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `prisma/migrations/0002_rls_hardening/migration.sql`, `src/modules/db/prisma-rls.ts`.
- **Open Founder Decisions (On Hold):** `D1` (brand/domain), `D8` (commercial wire licences), `D11` (payment provider), `D14` (`$1/mo` cap), `D18` (legal entity/jurisdiction).

---

## 2. Existing AI & Ingestion Foundations to Extend (Do NOT Duplicate)

Already built and passing tests:
- `src/modules/ingestion/source-policy.ts` — SSRF-safe URL validator (`isSafeExternalSourceUrl`).
- `src/modules/ingestion/ingestion-store.ts` — Allowlist enforcement, `240`-char excerpt cap, `deduplicateSourceItems`, prompt-injection scanner/quarantine (`scanForPromptInjection`), Jaccard story clustering.
- `src/modules/ai/policy-engine.ts` — `GLOBAL > TENANT > AGENT` kill switches & `evaluateAiPublishPolicy` (`AUTO_PUBLISH`, `ESCALATE_TO_HUMAN`, `BLOCK_KILL_SWITCH`).
- `src/modules/ai/orchestrator.ts` — Server-side `@google/genai` Interactions API (`gemini-helium`, `store: false`, `<untrusted_source_data>` isolation, explicit `fallback-no-key` mode).
- `src/modules/editorial/cms-store.ts` — Block editor, immutable revisions, `MediaRights` gates, `VerificationRecord` claims, `Correction`/`Retraction` notices.
- `src/modules/db/repository.ts` — `upsertArticle` publishes straight into `Portal Viewer` & `data/local-state.json`.

---

## 3. Next Phase Goal: Autonomous Per-Outlet AI News Pipeline (`D2.0-3`)

Once a user customizes or creates a **channel / news outlet** (topics, keywords, mission, desks, languages, target region, source allowlist, autonomy policy):
1. **Per-Channel AI Brief & Instruction Profile:** Store topic queries, target audience, language/tone, cadence, approved RSS/search sources, and risk policy per `tenantId`.
2. **Automated Discovery & Sourcing Worker:** Fetch/search approved web & official RSS/Atom/JSON feeds (SSRF-guarded, deduplicated, provenance URL + timestamp stored; zero unlicensed full-text copying or fabricated URLs).
3. **Curation & Story Clustering:** Deduplicate & rank candidate stories against that outlet's specific mission & desks.
4. **Autonomous Drafting, Editing & Fact-Check Pass:** Run `@google/genai` (with `GEMINI_API_KEY` or explicit labeled fallback) to write structured `Article` blocks + SEO metadata + claim-to-evidence links + AI disclosure note.
5. **Policy-Bounded Auto-Publish vs. Escalation Gate:**
   - Check `GLOBAL > TENANT > AGENT` kill switches first.
   - Low-risk, well-evidenced, explicitly enabled classes (`allowAiAutoPublishLowRisk === true`) **auto-publish** directly into that outlet's **Portal Viewer** & `data/local-state.json` (audit-logged).
   - High-risk, disputed, unverified, or `MARKET_MOVING` content **MUST** route to the **Human Escalation Queue** before publication.
6. **Live UI Controls:** One-click **"Run Autonomous Desk Now"** trigger, per-outlet instruction editor, live pipeline log (Discovered → Filtered → Drafted → Verified → Published / Escalated), and instant Pause/Kill Switch inside **`AI & Sources`** and **`Portal Generator`**.
7. **Remaining Stage-2 Cloud Items (Later):** `M8.5` (Identity Platform MFA), `M8.6` (GCS V4 signed URLs, Secret Manager keys, Pub/Sub/Scheduler, SMTP), `M8.7` (Cloudflare WAF/DNS/Turnstile), `M8.8` (final smoke drill).
