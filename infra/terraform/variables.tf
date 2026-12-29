variable "aws_region" {
  description = "AWS deployment region"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment name"
  type        = string
  default     = "prod"
}

variable "vpc_id" {
  description = "Target VPC ID"
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnets for RDS, ElastiCache, and ECS tasks"
  type        = list(string)
}

variable "public_subnet_ids" {
  description = "Public subnets for Application Load Balancer"
  type        = list(string)
}

variable "app_domain" {
  description = "Root domain for OpenBoard (e.g. openboard.example.com)"
  type        = string
}

variable "api_image" {
  description = "ECR image URI for @openboard/api"
  type        = string
}

variable "web_image" {
  description = "ECR image URI for @openboard/web"
  type        = string
}

variable "db_password" {
  description = "Master password for RDS PostgreSQL 16"
  type        = string
  sensitive   = true
}

variable "auth_cookie_secret" {
  description = "HMAC-SHA256 secret (>= 32 chars) for signing session cookies"
  type        = string
  sensitive   = true
}

variable "google_client_id" {
  description = "Google OAuth2 Client ID for Cognito federation"
  type        = string
}

variable "google_client_secret" {
  description = "Google OAuth2 Client Secret for Cognito federation"
  type        = string
  sensitive   = true
}

variable "microsoft_tenant_id" {
  description = "Microsoft Entra ID Tenant ID (or common)"
  type        = string
}

variable "microsoft_client_id" {
  description = "Microsoft Entra ID Application Client ID"
  type        = string
}

variable "microsoft_client_secret" {
  description = "Microsoft Entra ID Client Secret"
  type        = string
  sensitive   = true
}
