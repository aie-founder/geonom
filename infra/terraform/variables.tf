variable "project_id" {
  description = "Existing GCP / Firebase project ID (confirmed under sabbahus0@gmail.com)."
  type        = string
  default     = "worldnews-source"
}

variable "region" {
  description = "Primary GCP region for Cloud Run, Cloud SQL, GCS, and Pub/Sub."
  type        = string
  default     = "asia-southeast1"
}

variable "environment" {
  description = "Deployment environment label (staging | production)."
  type        = string
  default     = "staging"
}

variable "service_name" {
  description = "Cloud Run service name for the WorldNews / VeritasEngine modular monolith."
  type        = string
  default     = "worldnews-veritas-engine"
}

variable "container_image" {
  description = "Artifact Registry image URI built from the root Dockerfile."
  type        = string
  default     = "asia-southeast1-docker.pkg.dev/worldnews-source/worldnews/veritas-engine:latest"
}

# --- Open Founder Decisions (D1, D8, D11, D14, D18) — Keep Configurable ---
variable "network_brand_name" {
  description = "Founder Decision D1: master network brand name."
  type        = string
  default     = "WorldNews Network"
}

variable "network_primary_domain" {
  description = "Founder Decision D1: primary root domain (leave staging placeholder until cleared)."
  type        = string
  default     = "staging.worldnews.local"
}

variable "legal_entity_name" {
  description = "Founder Decision D18: registered legal publisher entity."
  type        = string
  default     = "Pending Founder Decision D18"
}

variable "primary_jurisdiction" {
  description = "Founder Decision D18: primary governing jurisdiction."
  type        = string
  default     = "GLOBAL"
}

variable "monthly_budget_usd" {
  description = "Founder Decision D14: monthly cloud budget ceiling for monitoring alerts ($1 minimum safe staging cap)."
  type        = number
  default     = 1
}

variable "db_tier" {
  description = "Cloud SQL PostgreSQL 16 machine tier (smallest staging tier by default)."
  type        = string
  default     = "db-f1-micro"
}

variable "cloud_run_min_instances" {
  description = "Scale-to-zero (0) keeps staging cost minimal."
  type        = number
  default     = 0
}

variable "cloud_run_max_instances" {
  description = "Upper autoscaling ceiling to protect budget (D14)."
  type        = number
  default     = 2
}

variable "enable_scheduler_jobs" {
  description = "Keep false until M8.6 live ingestion & SMTP digest workers are verified."
  type        = bool
  default     = false
}
