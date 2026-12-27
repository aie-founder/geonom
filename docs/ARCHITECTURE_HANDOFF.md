# WorldNews / VeritasEngine — Architecture & Antigravity Stage-2 Handoff

**Stage 1 Gate:** Milestones **M0–M7** Complete (`DONE`)  
**Next Stage:** Milestone **M8** — Live GCP + Cloudflare Provisioning & Pilot Cutover (Google Antigravity)  
**Normative Spec:** `WorldNews_Master_BRD_Implementation_Blueprint_v2.txt` (v2.0)  
**API Contract:** `docs/openapi-v1.yaml` (OpenAPI 3.1)  
**Database Schema:** `prisma/schema.prisma` (78 models) + `prisma/migrations/0001_init/migration.sql` (PostgreSQL RLS)

---

## 1. Multi-Tenant Request, Host Resolution & RBAC Architecture

```mermaid
flowchart TD
    Reader[Public Reader / Browser] --> CF[Cloudflare WAF / DNS / TLS]
    Staff[Reporter / Editor / Owner] --> CF
    CF --> App[Express + Vite Server / Cloud Run]
    App --> HostRes[Verified Host Resolver]
    HostRes -->|Unknown / Unverified / Suspended| Reject404[404 Rejected]
    HostRes -->|Active or Staging Tenant| Route{Route Type}
    Route -->|Public Read / SEO / Widgets| PubAPI[Tenant-Scoped Read API]
    Route -->|Mutations / CMS / AI / Admin| Auth[Bearer Token Auth + scrypt / Identity Platform]
    Auth --> RBAC[Deny-by-Default RBAC\n5 Network + 12 Tenant Roles]
    RBAC -->|Denied| AuditDeny[SHA-256 AuditEvent + 403]
    RBAC -->|Allowed| Domain[Tenant-Scoped Domain Services]
    Domain --> AuditOK[SHA-256 Hash-Chained AuditEvent]
    Domain --> DB[(PostgreSQL 78 Models + RLS\nStage 1: In-Memory Mirror)]
```

---

## 2. Editorial Lifecycle & Publish Gate State Machine (`D2.0-2`, `D2.0-5`)

```mermaid
stateDiagram-v2
    [*] --> IDEA
    IDEA --> ASSIGNED
    IDEA --> ARCHIVED
    ASSIGNED --> RESEARCHING
    ASSIGNED --> DRAFT
    RESEARCHING --> DRAFT
    DRAFT --> SUBMITTED: Reporter submits
    SUBMITTED --> FACT_CHECK: Fact-checker review
    SUBMITTED --> EDITOR_REVIEW
    FACT_CHECK --> EDITOR_REVIEW
    FACT_CHECK --> DRAFT
    EDITOR_REVIEW --> APPROVED: Accountable editor
    EDITOR_REVIEW --> DRAFT
    APPROVED --> SCHEDULED
    APPROVED --> PUBLISHED: Publish Gates Checked
    SCHEDULED --> PUBLISHED: Publish Gates Checked
    PUBLISHED --> UPDATED: Public Notice
    PUBLISHED --> CORRECTED: Public Notice
    PUBLISHED --> RETRACTED: Public Notice / Legal
    UPDATED --> CORRECTED
    UPDATED --> RETRACTED
    CORRECTED --> RETRACTED
    RETRACTED --> ARCHIVED
```

**Mandatory Server-Side Publish Gates:**
1. Actor must hold `article:publish` (reporters & freelancers cannot self-publish).
2. Attached `MediaAsset` records must pass `MediaRights` validation (`usageApproved === true`, not `RESTRICTED` or `FAIR_USE_PENDING`, unexpired license, non-empty `creditLine` and `altText`).
3. `HIGH` / `MARKET_MOVING` articles require at least one `VERIFIED` claim and zero unresolved `FALSE` / `DISPUTED` claims.
4. Tenant policy `requireConflictDisclosure === true` requires a populated conflict-of-interest disclosure.

---

## 3. Governed Source Ingestion & Policy-Bounded Gemini AI Flow (`D2.0-3`)

```mermaid
sequenceDiagram
    participant Feed as Allowlisted RSS / API
    participant Ingest as SourceIngestionStore
    participant Guard as SSRF + Injection Scanner
    participant KS as Kill Switch Check (GLOBAL > TENANT > AGENT)
    participant AI as @google/genai (gemini-helium)
    participant Queue as Human Escalation Queue
    participant Audit as SHA-256 AuditLogger

    Feed->>Ingest: Submit candidate items
    Ingest->>Guard: Validate allowlist, SSRF URL, 240-char cap, dedup
    Guard-->>Ingest: Quarantine suspicious items
    Ingest->>Ingest: Cluster clean items (Jaccard similarity)
    Ingest->>Audit: SOURCE_BATCH_INGESTED

    Note over KS,AI: Editorial AI Execution Request
    KS->>KS: Evaluate GLOBAL -> TENANT -> AGENT
    alt Switch Engaged
        KS->>Audit: AI_RUN_BLOCKED_KILL_SWITCH
        KS-->>Queue: Return 409 BLOCK_KILL_SWITCH
    else Switches Disengaged
        KS->>AI: Call Interactions API (store: false, untrusted-data wrapper)
        AI-->>Queue: Escalate if HIGH, MARKET_MOVING, or injection flag
        Queue->>Audit: AI_RUN_ESCALATED_TO_HUMAN / AI_RUN_COMPLETED
    end
```

---

## 4. Tenant Lifecycle & 10-Step Idempotent Provisioning

```mermaid
stateDiagram-v2
    [*] --> DRAFT: POST /api/v1/tenants (Idempotency-Key)
    DRAFT --> PENDING_VERIFICATION: DNS TXT Token Verified
    PENDING_VERIFICATION --> PROVISIONING: POST /tenants/:id/provision
    PROVISIONING --> STAGING: Theme, Taxonomy, Policies & Routes Seeded
    STAGING --> ACTIVE: Pilot Go-Live Approval
    ACTIVE --> SUSPENDED: POST /tenants/:id/suspend
    SUSPENDED --> ACTIVE: Reactivate
```

---

## 5. Stage 1 -> Stage 2 (`M8` Antigravity) Replacement Map

| Stage 1 Implementation | Stage 2 Production Target (`M8` GCP + Cloudflare) |
| :--- | :--- |
| `TenantScopedRepository` (in-memory mirror) | Cloud SQL PostgreSQL 16 + `prisma/schema.prisma` + `0001_init` RLS |
| `AuthService` (individual salted `scrypt` + hashed Bearer tokens) | Google Cloud Identity Platform / Firebase Auth + DB `UserTenantMembership` |
| `AuditLogger` (in-memory SHA-256 chain) | PostgreSQL append-only `AuditEvent` table + BigQuery archival sink |
| `EditorialCmsStore` upload session (`stage1-simulated-session`) | Google Cloud Storage private bucket (`GCS_MEDIA_BUCKET`) with V4 signed URLs |
| `SourceIngestionStore` batch endpoint | Cloud Scheduler + Pub/Sub workers with egress firewall |
| `AiOrchestratorService` (`fallback-no-key` when key absent) | Live `@google/genai` (`GEMINI_API_KEY` from Secret Manager) or Vertex AI |
| `NewsletterStore` + sandboxed preview | Cloud Run worker + transactional SMTP/SES provider (`SMTP_*`) |
| `verifyTenantDomain` simulated token match | Live Cloudflare DNS API / TXT lookup verification |

---

## 6. Environment Variables Inventory (Values Stored Externally — Never Committed)

| Variable | Required In | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `M8` | Cloud SQL PostgreSQL connection string |
| `GEMINI_API_KEY` | Optional `M6` / Required `M8` | Server-side `@google/genai` Interactions API key |
| `GCS_MEDIA_BUCKET` | `M8` | Private GCS bucket for media uploads |
| `FIREBASE_PROJECT_ID` | `M8` | Identity Platform / Firebase Auth project |
| `NEWS_API_KEY` | Optional `M6+` | Licensed news feed key |
| `FX_RATES_API_URL` | Optional `M4+` | Live FX rates provider URL |
| `OPENWEATHER_API_KEY` | Optional `M4+` | Live weather station polling key |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | `M8` | Outbound consent-gated newsletter dispatch |
| `NETWORK_BRAND_NAME`, `NETWORK_PRIMARY_DOMAIN` | `M8` (`D1`) | Master brand & root domain |
| `LEGAL_ENTITY_NAME` | `M8` (`D18`) | Registered legal publisher entity |

---

## 7. Open Founder Decisions Required Before Public Cutover (`M8`)
- `D1` — Master network brand name & primary public domain
- `D8` — Commercial / wire news source licences
- `D11` — Monetization & payment provider selection
- `D14` — Monthly cloud & AI budget ceiling
- `D18` — Legal entity & jurisdiction registration
