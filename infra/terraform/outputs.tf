output "cloud_run_url" {
  description = "Live HTTPS URL of the deployed Cloud Run service."
  value       = google_cloud_run_v2_service.app.uri
}

output "cloud_sql_connection_name" {
  description = "Cloud SQL PostgreSQL 16 connection name."
  value       = google_sql_database_instance.postgres.connection_name
}

output "media_bucket_name" {
  description = "Private GCS media bucket name (V4 signed URLs only)."
  value       = google_storage_bucket.media.name
}

output "artifact_registry_repo" {
  description = "Docker Artifact Registry repository URL."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}"
}

output "secret_ids" {
  description = "Secret Manager secret IDs to populate before first production traffic."
  value       = [for s in google_secret_manager_secret.app_secrets : s.secret_id]
}
