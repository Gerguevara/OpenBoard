# OpenBoard — Guía de Despliegue en Producción AWS (Fase 7)

## 1. Modo SSO con AWS Cognito (`AUTH_MODE=cognito`)

OpenBoard mantiene dos modos de autenticación con el mismo contrato de sesión (`ob_session` cookie `httpOnly` firmada con HMAC-SHA256):

- `AUTH_MODE=dev`: inicio de sesión simulado local con usuarios seed (`alice`, `bob`, `carol`).
- `AUTH_MODE=cognito`: flujo OAuth2 Authorization Code + PKCE contra AWS Cognito con federación **Google OIDC** y **Microsoft Entra ID OIDC**:
  - `GET /api/v1/auth/cognito/authorize?provider=Google|Microsoft`
  - `GET /api/v1/auth/cognito/callback` (verifica firma RS256 contra JWKS de Cognito, aprovisiona el usuario vía JIT y auto-une a organizaciones cuyos `allowedDomains` coincidan con el dominio del email verificado).

Variables requeridas en producción:

```env
AUTH_MODE=cognito
AUTH_COOKIE_SECRET=<secreto-aleatorio-min-32-chars>
COGNITO_REGION=us-east-1
COGNITO_USER_POOL_ID=us-east-1_xxxxx
COGNITO_CLIENT_ID=xxxxxxxxxxxx
COGNITO_CLIENT_SECRET=xxxxxxxxxxxx
COGNITO_DOMAIN=https://openboard-prod.auth.us-east-1.amazoncognito.com
COGNITO_REDIRECT_URI=https://openboard.example.com/api/v1/auth/cognito/callback
```

## 2. Row-Level Security (RLS) en PostgreSQL

Después de aplicar migraciones Prisma (`make db-migrate-deploy`), habilita las políticas de defensa en profundidad multi-tenant ejecutando:

```bash
psql "$DATABASE_URL" -f apps/api/prisma/rls/enable_org_rls.sql
```

## 3. Contenedores e Infraestructura Terraform

1. Construir imágenes de producción:
   ```bash
   docker build -f apps/api/Dockerfile -t openboard-api:latest .
   docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://openboard.example.com -t openboard-web:latest .
   ```
2. Desplegar infraestructura AWS (`infra/terraform`):
   ```bash
   cd infra/terraform
   terraform init
   terraform plan -out=tfplan
   terraform apply tfplan
   ```

## 4. Observabilidad y Health Checks

- `GET /api/v1/health`: verifica conectividad activa contra PostgreSQL y Redis (usado por Docker `HEALTHCHECK` y ALB Target Group).
- `GET /api/v1/health/metrics`: expone métricas de proceso (`uptimeSeconds`, `memoryRssBytes`, `memoryHeapUsedBytes`, `nodeVersion`, `authMode`).
- Todos los requests HTTP incluyen trazabilidad `x-request-id` y logs estructurados JSON hacia CloudWatch Logs.
