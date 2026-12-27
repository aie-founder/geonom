# WorldNews / VeritasEngine — BRD v2.0 Execution Brief

Compact, token-efficient reference derived from `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (Version 2.0, 27 December 2026) for uploading alongside your repo in **Google AI Studio**.

---

## 1. Product Definition

A cloud-based, AI-assisted, multi-tenant **News & Public Media Network Operating System** allowing an operator to provision, configure, and govern many independent online publications (both owned media and external SaaS customers) from one codebase without forking.

**Core promise:** One platform. Many publications. One governed operating system.

---

## 2. Priority Order (Version 2.0)

1. Build the **multi-tenant core** for both owned media and SaaS customers.
2. Implement the **hybrid central / tenant newsroom** authority model.
3. Implement **autonomous AI agents** with policy-bounded publishing and mandatory human escalation for high-risk content.
4. Build **global multilingual foundations** immediately; activate languages in operationally supported waves.
5. Launch the first **business-news publication** as the pilot and reference tenant.

---

## 3. Binding Founder Decisions

* **D2.0-1 Commercial Model — BOTH:** Owned publications + external SaaS/managed publishing on one shared multi-tenant core. Include tenant classes (operator-owned, affiliate/managed, customer-owned), configurable plans, usage metering, and billing extension points. Release automated self-service billing in later milestones.
* **D2.0-2 Newsroom Model — HYBRID:** Central network desk (shared standards, monitoring, research, syndication) + publication-level editorial leads and reporters. Explicit authority boundaries; shared stories must be adapted per publication (no automatic blind cross-posting).
* **D2.0-3 AI Autonomy — POLICY-BOUNDED:** Autonomous execution for explicitly enabled, well-evidenced, low-risk classes only (e.g., licensed market data summaries, scheduled corporate disclosures, authoritative weather/transport bulletins, structured calendar updates). Mandatory human escalation for high-risk/sensitive content:
  * Elections/politics, armed conflict, public safety emergencies, health
  * Allegations, crime suspects, minors, identity-sensitive claims
  * Financial recommendations, market-moving claims, legal disputes, unverified breaking news
  * Required controls: policy-as-code, scoped agent identities, least-privilege tools, source allowlists, evidence thresholds, content risk classification, rate limits, global/tenant/agent kill switches, full audit logs, rollback/correction workflows.
* **D2.0-4 Language Strategy — GLOBAL MULTILINGUAL:** Keep `language`, `locale`, `script`, `rtl` direction, `country/region`, `timezone`, and `currency` as separate attributes. Support linked story groups (original + translations), translation provenance, glossary, localized SEO (`hreflang`), and language-aware search. Activate languages in waves; never auto-publish sensitive machine translations without qualified human review.
* **D2.0-5 First Launch — BUSINESS NEWS:** Configurable coverage (companies, economy, trade, industry, startups/VC, tech business, markets/financial institutions, relevant regulation). Require source licensing metadata, data delay/redistribution flags, conflict-of-interest disclosures, strict separation of reporting/opinion/sponsored/promotion, and human review for market-moving or investment-relevant claims.

---

## 4. Target Architecture & Repo Blueprint

Adapt incrementally from the existing repo — do not force an unnecessary rewrite.

* **Delivery style:** Modular monolith first (defer microservices/GKE until measured demand justifies them).
* **Preferred ecosystem (from BRD):** GCP + Cloud Run + Cloud SQL (PostgreSQL) + Cloud Storage + Firebase Auth/Identity Platform + Cloud Tasks/Pub/Sub + Vertex AI/Gemini + Cloudflare (DNS/CDN/WAF) + Next.js/React + Terraform.
* **Suggested target monorepo layout:**
  * `apps/` — `public-web`, `control-center`, `newsroom`
  * `services/` — `api`, `worker`, `ai-orchestrator`
  * `packages/` — `ui`, `config`, `auth`, `editorial`, `tenant`, `seo`, `validation`
  * `infrastructure/` — `terraform`, `cloudflare`, `scripts`
  * `docs/` & `tests/` — `e2e`, `integration`, `security`
* **Tenant isolation rule:** Every tenant-owned record carries `tenant_id`. Enforce isolation in API/service layer, database queries/RLS, storage paths, search indexes, cache keys (include tenant + locale), background jobs, and analytics.

---

## 5. Core State Machines

* **Tenant Lifecycle:** `DRAFT -> PENDING_VERIFICATION -> PROVISIONING -> STAGING -> ACTIVE -> SUSPENDED -> ARCHIVED / DELETED`
* **Editorial Lifecycle:** `IDEA -> ASSIGNED -> RESEARCHING -> DRAFT -> SUBMITTED -> FACT_CHECK / COPY_EDIT -> EDITOR_REVIEW -> APPROVED -> SCHEDULED -> PUBLISHED -> UPDATED / CORRECTED / RETRACTED / ARCHIVED`
* **Verification Statuses (internal):** `UNASSESSED`, `NEEDS_EVIDENCE`, `PARTIALLY_VERIFIED`, `VERIFIED`, `DISPUTED`, `UNVERIFIABLE`, `FALSE`, `MISLEADING`, `OUTDATED`

---

## 6. MVP Acceptance Scope (What Must Work First)

* **Network Admin:** Secure login; create/edit/suspend tenant; configure brand, theme, type, locale, categories, domain; invite users & roles; provisioning status, health, audit logs.
* **Tenant Admin:** Publication settings, categories/navigation, team & roles, editorial workflow rules, source registry.
* **Reporter:** Individual login (no shared admin password), assignments, draft editor, media upload with rights/credits, source URLs & notes, submit for review, editor feedback.
* **Editor:** Review drafts, verification checklist, request changes, approve/schedule/publish, correct/unpublish with audit history.
* **Public Site:** Tenant-resolved host, responsive homepage, category/article/author/search pages, About/Contact/Editorial & Corrections policy pages, SEO metadata, structured data (`NewsMediaOrganization`, `NewsArticle`, `Person`), sitemap & `robots.txt`.
* **AI & Sourcing:** Approved RSS/API ingestion with source provenance, internal briefs/drafts, policy-gated low-risk auto-publish only after tests pass, mandatory high-risk escalation queue, full action logs, pause/override/rollback.

---

## 7. Security & Must-Pass Tests

* Tenant A cannot read/modify Tenant B drafts, media, search results, cache entries, or jobs.
* Reporters cannot self-promote or publish without explicit permission.
* Unknown/unverified domains cannot resolve to a tenant.
* Prompt injection inside ingested news sources cannot alter system instructions, tool permissions, or policies.
* AI cannot bypass risk classification, evidence gates, source-rights checks, or human escalation.
* Never claim "legally approved" automatically — mark compliance items as "operator-marked complete" with evidence.

---

## 8. Configurable Open Decisions (Do NOT Hardcode)

* Master brand & primary domain (`network_brand_name`, `network_primary_domain` — trademark/domain review pending)
* Approved/licensed news source list (`D8`)
* Final frontend/backend language split (`D10`)
* Monetization & payment provider (`D11`)
* Reader accounts & comments (`D12` — default: public reading + newsletter; defer comments)
* Initial monthly cloud budget ceiling (`D14`)
* Legal entity/ownership metadata (`D18`)