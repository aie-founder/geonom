# Empty Secret Manager slots ONLY — NEVER commit live values to Terraform or Git.
# Populate versions manually via:
#   gcloud secrets versions add <SECRET_ID> --data-file=- --project=worldnews-source

locals {
  secret_ids = toset([
    "worldnews-database-url",
    "worldnews-gemini-api-key",
    "worldnews-news-api-key",
    "worldnews-openweather-api-key",
    "worldnews-smtp-password",
    "worldnews-cloudflare-api-token",
    "worldnews-cloudflare-turnstile-secret",
  ])
}

resource "google_secret_manager_secret" "app_secrets" {
  for_each  = local.secret_ids
  secret_id = "${each.value}-${var.environment}"
  labels    = local.common_labels

  replication {
    auto {}
  }

  depends_on = [google_project_service.required_apis]
}
