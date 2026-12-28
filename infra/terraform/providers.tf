terraform {
  required_version = ">= 1.6.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }

  # Optional remote state backend — uncomment after creating a versioned GCS state bucket.
  # backend "gcs" {
  #   bucket = "worldnews-source-tfstate"
  #   prefix = "veritas-engine/staging"
  # }
}

provider "google" {
  project = var.project_id
  region  = var.region
}
