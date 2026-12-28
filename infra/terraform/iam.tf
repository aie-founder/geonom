locals {
  common_labels = {
    project     = "worldnews-veritas-engine"
    environment = var.environment
    managed_by  = "terraform"
  }
}

# 1. Service Accounts (Least-Privilege — BRD v2.0 Sec 7.1)
resource "google_service_account" "cloud_run" {
  account_id   = "worldnews-run-${var.environment}"
  display_name = "WorldNews Cloud Run Runtime (${var.environment})"
}

resource "google_service_account" "worker" {
  account_id   = "worldnews-worker-${var.environment}"
  display_name = "WorldNews Async Ingestion & Digest Worker (${var.environment})"
}

# Grant Cloud Run access to Cloud SQL Client
resource "google_project_iam_member" "run_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.cloud_run.email}"
}

# Grant Cloud Run object admin strictly on the dedicated private media bucket (defined in main.tf)
resource "google_storage_bucket_iam_member" "run_media_rw" {
  bucket = google_storage_bucket.media.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.cloud_run.email}"
}

# Grant Cloud Run Secret Manager accessor on required secret slots
resource "google_secret_manager_secret_iam_member" "run_secrets" {
  for_each  = google_secret_manager_secret.app_secrets
  secret_id = each.value.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.cloud_run.email}"
}

# Grant Worker ability to publish/consume Pub/Sub ingestion & digest topics
resource "google_pubsub_topic_iam_member" "run_publish_ingestion" {
  topic  = google_pubsub_topic.source_ingestion.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.cloud_run.email}"
}

resource "google_pubsub_topic_iam_member" "run_publish_newsletter" {
  topic  = google_pubsub_topic.newsletter_dispatch.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.cloud_run.email}"
}
