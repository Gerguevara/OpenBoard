# OpenBoard

Clon de Jira construido como monorepo con **NestJS** (API REST + WebSockets), **Next.js App Router** (con Server Actions), **PostgreSQL + Prisma**, **Redis** y **S3 (MinIO local)**.

## Requisitos

- Node.js >= 22 (recomendado 24)
- Docker y Docker Compose

## Inicio rápido local

```bash
# 1. Instalar dependencias
npm install

# 2. Levantar infraestructura local (Postgres, Redis, MinIO, Mailpit)
npm run docker:up

# 3. Generar cliente Prisma, aplicar esquema y cargar datos seed
npm run db:generate
npm run db:push
npm run db:seed

# 4. Levantar API (4000) y Web (3000) en desarrollo
npm run dev
```

## Servicios locales

- **Web (Next.js):** http://localhost:3000
- **API (NestJS):** http://localhost:4000/api/v1/health
- **Swagger:** http://localhost:4000/api/docs
- **S3 Console (RustFS):** http://localhost:9001 (`openboard_minio` / `openboard_minio_secret`)
- **Mailpit UI:** http://localhost:8025

## Comandos principales

```bash
npm run typecheck   # Verificación estricta de TypeScript (sin any)
npm run lint        # ESLint con @typescript-eslint/no-explicit-any: error
npm run test        # Tests unitarios
npm run build       # Build completo de paquetes, API y Web
```
