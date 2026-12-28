# Required GCP APIs (not enabled until founder approves terraform apply)
locals {
  required_apis = toset([
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "storage.googleapis.com",
    "secretmanager.googleapis.com",
    "artifactregistry.googleapis.com",
    "pubsub.googleapis.com",
    "cloudscheduler.googleapis.com",
    "monitoring.googleapis.com",
    "identitytoolkit.googleapis.com",
  ])
}

resource "google_project_service" "required_apis" {
  for_each           = local.required_apis
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

# 1. Artifact Registry for Cloud Run container images
resource "google_artifact_registry_repository" "app" {
  location      = var.region
  repository_id = "worldnews"
  description   = "Container images for WorldNews / VeritasEngine"
  format        = "DOCKER"
  labels        = local.common_labels
  depends_on    = [google_project_service.required_apis]
}

# 2. Private GCS Media Bucket (V4 Signed URLs only — zero public access)
resource "google_storage_bucket" "media" {
  name                        = "${var.project_id}-media-${var.environment}"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  labels                      = local.common_labels

  versioning {
    enabled = true
  }

  lifecycle_rule {
    action {
      type = "Delete"
    }
    condition {
      num_newer_versions = 3
    }
  }

  depends_on = [google_project_service.required_apis]
}

# 3. Cloud SQL PostgreSQL 16 (enforce ENABLE + FORCE RLS via prisma/migrations/0001_init)
resource "google_sql_database_instance" "postgres" {
  name             = "worldnews-pg16-${var.environment}"
  database_version = "POSTGRES_16"
  region           = var.region

  settings {
    tier              = var.db_tier
    availability_type = var.environment == "production" ? "REGIONAL" : "ZONAL"
    disk_type         = "PD_SSD"
    disk_size         = 10
    disk_autoresize   = true
    user_labels       = local.common_labels

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = var.environment == "production"
      start_time                     = "02:00"
    }

    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }
  }

  deletion_protection = var.environment == "production"
  depends_on          = [google_project_service.required_apis]
}

resource "google_sql_database" "veritas" {
  name     = "veritas_engine"
  instance = google_sql_database_instance.postgres.name
}

# 4. Pub/Sub Topics + Dead-Letter Queue (Ingestion & Newsletter Digest Workers)
resource "google_pubsub_topic" "dlq" {
  name       = "worldnews-dlq-${var.environment}"
  labels     = local.common_labels
  depends_on = [google_project_service.required_apis]
}

resource "google_pubsub_topic" "source_ingestion" {
  name       = "worldnews-source-ingestion-${var.environment}"
  labels     = local.common_labels
  depends_on = [google_project_service.required_apis]
}

resource "google_pubsub_topic" "newsletter_dispatch" {
  name       = "worldnews-newsletter-dispatch-${var.environment}"
  labels     = local.common_labels
  depends_on = [google_project_service.required_apis]
}

# 5. Cloud Scheduler (disabled by default until M8.6 live worker verification)
resource "google_cloud_scheduler_job" "ingestion_poll" {
  count       = var.enable_scheduler_jobs ? 1 : 0
  name        = "worldnews-ingestion-poll-${var.environment}"
  description = "Hourly allowlisted source feed polling trigger"
  schedule    = "0 * * * *"
  region      = var.region
  paused      = true

  pubsub_target {
    topic_name = google_pubsub_topic.source_ingestion.id
    data       = base64encode(jsonencode({ action = "POLL_ALLOWLISTED_FEEDS" }))
  }

  depends_on = [google_project_service.required_apis]
}

# 6. Cloud Run v2 Service (Vite + React 19 + Express + TypeScript Modular Monolith)
resource "google_cloud_run_v2_service" "app" {
  name     = "${var.service_name}-${var.environment}"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"
  labels   = local.common_labels

  template {
    service_account = google_service_account.cloud_run.email

    scaling {
      min_instance_count = var.cloud_run_min_instances
      max_instance_count = var.cloud_run_max_instances
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.postgres.connection_name]
      }
    }

    containers {
      image = var.container_image

      ports {
        container_port = 3000
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "NETWORK_BRAND_NAME"
        value = var.network_brand_name
      }
      env {
        name  = "NETWORK_PRIMARY_DOMAIN"
        value = var.network_primary_domain
      }
      env {
        name  = "LEGAL_ENTITY_NAME"
        value = var.legal_entity_name
      }
      env {
        name  = "PRIMARY_JURISDICTION"
        value = var.primary_jurisdiction
      }
      env {
        name  = "GCS_MEDIA_BUCKET"
        value = google_storage_bucket.media.name
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name  = "GOOGLE_CLOUD_LOCATION"
        value = var.region
      }
      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.app_secrets["worldnews-database-url"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "GEMINI_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.app_secrets["worldnews-gemini-api-key"].secret_id
            version = "latest"
          }
        }
      }

      startup_probe {
        http_get {
          path = "/api/v1/health"
          port = 3000
        }
        initial_delay_seconds = 5
        period_seconds        = 5
        failure_threshold     = 6
      }

      liveness_probe {
        http_get {
          path = "/api/v1/health"
          port = 3000
        }
        period_seconds = 30
      }
    }
  }

  depends_on = [google_project_service.required_apis]
}

# 7. Cloud Monitoring Health Uptime Check
resource "google_monitoring_uptime_check_config" "health" {
  display_name = "WorldNews ${var.environment} /api/v1/health"
  timeout      = "10s"
  period       = "300s"

  http_check {
    path         = "/api/v1/health"
    port         = 443
    use_ssl      = true
    validate_ssl = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = replace(google_cloud_run_v2_service.app.uri, "https://", "")
    }
  }
}
