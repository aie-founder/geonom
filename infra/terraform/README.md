# WorldNews / VeritasEngine — Stage 2 (`M8.3`) Terraform Blueprints

These Infrastructure-as-Code (IaC) files target your existing GCP / Firebase project **`worldnews-source`** under `sabbahus0@gmail.com`.

> **Safety Gate:** Zero paid cloud resources have been created. Do **not** run `terraform apply` until you confirm Founder Decisions `D1`, `D8`, `D11`, `D14` (monthly budget ceiling), and `D18`, and populate the required secrets in GCP Secret Manager.

## What These Blueprints Provision (When Approved)
- **Cloud Run v2** (`worldnews-veritas-engine-staging`, scale-to-zero `min=0`, `max=2`, `512Mi`, health probe on `/api/v1/health`)
- **Cloud SQL PostgreSQL 16** (`veritas_engine`, smallest `db-f1-micro` staging tier, SSL-only, daily backups; pair with `prisma/migrations/0001_init/migration.sql` which enforces `ENABLE + FORCE ROW LEVEL SECURITY`)
- **Private GCS Media Bucket** (`uniform_bucket_level_access`, `public_access_prevention = "enforced"`, versioning)
- **Secret Manager Slots** (empty slots — zero secrets in Git/Terraform)
- **Pub/Sub Topics + DLQ** (`source_ingestion`, `newsletter_dispatch`, `dlq`) + paused **Cloud Scheduler** cron
- **Least-Privilege IAM** service accounts + **Cloud Monitoring** uptime check

## Commands (Once Terraform CLI Is Installed & Founder Approves `M8.3`)
```powershell
cd infra/terraform
terraform init
terraform plan -var-file="terraform.tfvars.example"
# STOP and inspect the plan before ever running:
# terraform apply -var-file="terraform.tfvars"
```
