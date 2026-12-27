# GeoNom — Project WorldNews / VeritasEngine

**Repository:** `https://github.com/aie-founder/geonom`  
**Product:** Cloud-Based, AI-Assisted, Multi-Tenant News & Public Media Network Operating System  
**Specification Baseline:** `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (Version 2.0 — Approved Founder Decisions Incorporated)

---

## 1. Two-Stage Engineering & Deployment Workflow

1. **Stage 1 — Initial Application Coding (Google AI Studio):**
   - Pull/import `https://github.com/aie-founder/geonom` into **Google AI Studio**.
   - Execute the prompt in `ai-studio-adaptation-prompt.md` against `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt`, `brd-v2-execution-brief.md`, `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md`, and `PROJECT_STATUS_REGISTRY.md`.
   - Build and test the full modular-monolith multi-tenant application, UI workspaces, Prisma/PostgreSQL schema & migrations, RBAC, CMS workflow, Business News Pilot (`D2.0-5`), multilingual/RTL foundation (`D2.0-4`), and policy-bounded AI orchestrator (`D2.0-3`) with safe mock/env-driven adapters.
2. **Stage 2 — Live Cloud Infrastructure & Production Deployment (Google Antigravity):**
   - Sync the completed AI Studio branch/commits back into the `D:\12.worldnews\geonom` Google Antigravity workspace.
   - Provision and verify live GCP (Cloud Run, Cloud SQL PostgreSQL, Cloud Storage, Secret Manager, Identity Platform/Firebase Auth, Vertex AI Gemini, Cloud Tasks/Pub/Sub), Cloudflare (DNS/CDN/WAF/TLS), Terraform IaC, CI/CD, security/isolation test gates, and launch the Business News Pilot tenant.

---

## 2. Repository Directory & Document Map

| Path | Role & Purpose |
| :--- | :--- |
| `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` | **Master Normative Spec (v2.0):** Full product, architecture, governance, legal, editorial, AI safety, and MVP specification. |
| `PROJECT_STATUS_REGISTRY.md` | **Live Single Source of Truth & Task Registry:** Mandatory pre-task & post-task sync log, milestone tracker, test ledger, bottleneck register, and next-action play. |
| `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md` | **Forensic Codebase Audit & Reuse Plan:** Complete technical & QC inspection of `worldnew_story/` and `Global-News/` mapped to BRD v2.0 modules. |
| `brd-v2-execution-brief.md` | **AI Studio Execution Blueprint:** Structured architecture, codebase utilization rules, state machines, schema entities, API `/api/v1` contracts, and acceptance gates. |
| `ai-studio-adaptation-prompt.md` | **Ready-to-Paste Google AI Studio Prompt:** Brief, high-precision execution prompt referencing `https://github.com/aie-founder/geonom` with strict zero-shortcut, zero-hallucination, and mandatory doc-sync enforcement. |
| `worldnew_story/` | **Primary Next.js + TypeScript + Tailwind Seed Codebase:** Existing App Router news portal adapted as the primary web foundation (see audit report). |
| `Global-News/` | **Feature & Domain Harvest Reference Codebase:** Legacy Vue 2 + .NET Core 2.2 news portal retained as reference to port Newsletter subscriptions/email templates, FX Currency Converter (Business News Pilot), Weather/City lookup bulletins, and `Amiri` (RTL) / `Poppins` font assets into TypeScript. |
| `.env.example` | Root environment variable template (placeholders only; zero secrets in Git). |

---

## 3. Mandatory Agent Protocol (Zero Drift / Zero Hallucination)

Every coding agent (Google AI Studio, Google Antigravity, or human contributor) **MUST**:
1. Read `PROJECT_STATUS_REGISTRY.md` **before** touching any code and mark the active milestone/task `IN_PROGRESS`.
2. Never duplicate existing working components, never invent fake credentials/facts/sources, and never dilute BRD v2.0 requirements (`D2.0-1` through `D2.0-5`).
3. Update `PROJECT_STATUS_REGISTRY.md` **immediately after** verifying each task with exact files changed, tests run, remaining items, bottlenecks, and the next action step.
