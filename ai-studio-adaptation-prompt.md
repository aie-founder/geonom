# Google AI Studio Master Execution Prompt — Project WorldNews / VeritasEngine

## How to Use in Google AI Studio
1. Open **Google AI Studio** and import/pull the GitHub repository: **`https://github.com/aie-founder/geonom`** (or attach the repo alongside `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt`, `brd-v2-execution-brief.md`, `CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md`, and `PROJECT_STATUS_REGISTRY.md`).
2. Copy and paste the **Brief Master Prompt** below verbatim into Google AI Studio.
3. After Milestone `M7` passes all tests in Google AI Studio, push/sync back to `https://github.com/aie-founder/geonom` so we resume live GCP + Cloudflare production deployment in **Google Antigravity**.

---

## Copy-Paste Brief Master Prompt for Google AI Studio

```text
Role: You are our Principal Full-Stack Architect, Lead TypeScript/Next.js Engineer, and QC Auditor for Project WorldNews / VeritasEngine (News & Public Media Network Operating System).

Repository to pull and execute: https://github.com/aie-founder/geonom

Before writing any code, read these 4 normative files in the repository root in full:
1. WorldNews_Master_BRD_Implementation_Blueprint_v2.txt (Master v2.0 Specification & Founder Decisions D2.0-1 through D2.0-5)
2. CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md (Forensic audit of worldnew_story/ and Global-News/ and exact reuse/porting plan)
3. brd-v2-execution-brief.md (Modular monolith architecture, schema, state machines, /api/v1 contracts, and Milestones M1–M7)
4. PROJECT_STATUS_REGISTRY.md (Single source of truth for task state, changed files, test verification, bottlenecks, and sync logs)

STRICT NON-NEGOTIABLE EXECUTION RULES:
1. ZERO ERROR, ZERO REPETITION, ZERO SHORTCUT, ZERO DILUTION, ZERO HALLUCINATION:
   - Implement every Milestone (M1 through M7) completely with working, type-safe code, real UI states (loading, empty, error, success, permission-denied), server-side RBAC, and strict tenant_id isolation. Never use "// TODO: implement later" stubs or fake mock claims.
   - Reuse and upgrade the existing Next.js + TypeScript + Tailwind codebase in worldnew_story/ (consolidating/removing the duplicate worldnew_story/worldnews-app/ boilerplate and fixing all audited bugs) and harvest/port the 4 identified capabilities from Global-News/ (category newsletter + HTML templates, FX currency converter for the Business News Pilot, weather/city lookup bulletin, and Amiri RTL + Poppins fonts) into TypeScript. Do NOT run or extend the legacy EOL .NET Core 2.2 / MySQL / Vue 2 runtimes.
   - Honor all 5 binding Founder Decisions: D2.0-1 (Owned + SaaS multi-tenant core with metering), D2.0-2 (Hybrid central + tenant newsroom authority), D2.0-3 (Policy-bounded autonomous AI with mandatory human escalation for high-risk/market-moving claims and global/tenant/agent kill switches), D2.0-4 (Global multilingual + RTL foundations from Day 1), and D2.0-5 (Business News Pilot as the primary reference tenant with source-licensing, delay, content-label, and conflict-of-interest safeguards).
   - Never fabricate API keys, domain ownership, legal approvals, editorial facts, quotes, or citations. Use environment variables (.env.example) with safe dev/mock fallbacks when external credentials are absent. Do NOT provision paid live GCP/Cloudflare infrastructure (live cloud cutover happens next in Google Antigravity).

2. MANDATORY PRE-TASK & POST-TASK DOCUMENT SYNC PROTOCOL:
   - BEFORE starting each Milestone/Task: Update PROJECT_STATUS_REGISTRY.md to set that task's status to IN_PROGRESS, listing the exact files you plan to create/modify and confirming zero duplication of existing work.
   - AFTER finishing and testing each Milestone/Task: Update PROJECT_STATUS_REGISTRY.md (and relevant docs/openapi specs) to mark the task DONE and append a numbered Sync Log entry detailing: (a) what was built, (b) exact files created/modified, (c) build/typecheck/tests executed and remaining, (d) current bottlenecks/assumptions, and (e) next action play — so any future agent or engineer in Google AI Studio or Google Antigravity can resume seamlessly without context loss.
   - Keep chat responses brief and executive; put full technical and audit detail inside PROJECT_STATUS_REGISTRY.md and the project docs.

START NOW WITH STEP 0 -> MILESTONE M1:
Confirm your inspection of PROJECT_STATUS_REGISTRY.md and CTO_CODEBASE_AUDIT_AND_UTILIZATION_PLAN.md, mark M1 as IN_PROGRESS in PROJECT_STATUS_REGISTRY.md, execute Milestone M1 completely, verify typecheck/tests, update PROJECT_STATUS_REGISTRY.md with Sync Entry #002, and report concisely.
```
