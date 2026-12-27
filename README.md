# GeoNom — Project WorldNews / VeritasEngine

**Repository:** `https://github.com/aie-founder/geonom`  
**Product:** Cloud-Based, AI-Assisted, Multi-Tenant News & Public Media Network Operating System  
**Specification Baseline:** `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (Version 2.0 — Founder Decisions `D2.0-1` through `D2.0-5`)  
**Current Stage:** Stage 1 Complete (`M0`–`M7`) · Stage 2 Safe Staging & Local Verification (`M8.1`–`M8.2`) · Target GCP Project: `worldnews-source`  
**AI Studio Origin:** `https://ai.studio/apps/015b38c4-a566-420e-8ea3-4bc630c8e08f`

---

## Run Locally

**Prerequisites:** Node.js `>= 22` (verified on `v22.17.1`), `npm >= 10`.

1. Install dependencies (clean peer resolution, no flags needed):
   ```powershell
   npm install
   ```
2. Optional: copy `.env.example` to `.env.local` if attaching live credentials (local safe staging runs cleanly **without** `.env.local` using clearly labeled fallbacks).
3. Start the server (use `PORT=3005` if port `3000` is occupied by another local app):
   ```powershell
   $env:PORT="3005"; npm run dev
   ```
4. Verify quality gates:
   ```powershell
   npm run lint   # tsc --noEmit
   npm run build  # vite build
   npm test       # 34/34 Stage-1 & security/isolation tests
   ```

---

## How to Test Creating & Using a Media Portal / Channel

1. Open the **Access** tab → claim or sign in as `owner@worldnews.local` (individual first-run password; zero shared admin passwords).
2. Open **Governance → Control Center & Wizard**.
3. Fill in the **Create New Publication** form (name, slug, domain, LTR/RTL direction, mission) and submit.
4. Click **Verify DNS TXT** (using the displayed token), then **Provision → STAGING** or **ACTIVE**.
5. Click **Open Portal** on the new row in the **Publication Directory** (or choose it from the top-right **Portal Switcher**) to view the live publication in **Edition**.

---

## Key Project Documents

| Document | Purpose |
| :--- | :--- |
| [PROJECT_STATUS_REGISTRY.md](PROJECT_STATUS_REGISTRY.md) | Live single source of truth, milestone ledger & Sync Entries (`#001`–`#011+`) |
| [docs/ANTIGRAVITY_STAGE2_HANDOFF.md](docs/ANTIGRAVITY_STAGE2_HANDOFF.md) | Stage-1 QC Scorecard & Stage-2 (`M8.1`–`M8.8`) deployment plan |
| [docs/ARCHITECTURE_HANDOFF.md](docs/ARCHITECTURE_HANDOFF.md) | 4 Mermaid diagrams, Stage 1 → 2 replacement map & env var inventory |
| [docs/openapi-v1.yaml](docs/openapi-v1.yaml) | OpenAPI 3.1 contract for all `/api/v1/*` endpoints |
| [prisma/schema.prisma](prisma/schema.prisma) | 78-model PostgreSQL schema + [0001_init RLS migration](prisma/migrations/0001_init/migration.sql) |
| [CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md](CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md) | Audit of `worldnew_story/` & `Global-News/` reuse plan |
