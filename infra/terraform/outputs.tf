output "cognito_user_pool_id" {
  value = aws_cognito_user_pool.openboard.id
}

output "cognito_client_id" {
  value = aws_cognito_user_pool_client.web.id
}

output "cognito_hosted_domain" {
  value = "https://${aws_cognito_user_pool_domain.openboard.domain}.auth.${var.aws_region}.amazoncognito.com"
}

output "s3_attachments_bucket" {
  value = aws_s3_bucket.attachments.bucket
}

output "rds_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "redis_primary_endpoint" {
  value = aws_elasticache_replication_group.redis.primary_endpoint_address
}
