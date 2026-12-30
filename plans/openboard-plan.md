# OpenBoard — Plan Maestro, Contexto y Estado del Proyecto

> Documento generado y mantenido en `plans/openboard-plan.md` con todo el contexto de decisiones, arquitectura, catálogo de features, modelo de datos, roadmap y estado actual de implementación.

---

## 0. Contexto y Decisiones Acordadas

### Requerimiento inicial
Construir **OpenBoard**, un clon de Jira con:
- Jerarquía de trabajo: **Epic → Feature → User Story / Task / Bug → Sub-task**
- Elección de metodología por proyecto: **Kanban** o **Scrum (Sprints)**
- **Vista detallada de tareas (issues)** con **historial completo de cambios**, comentarios con `@menciones`, documentación (**Pages**) y **attachments almacenados en S3**
- **Multi-tenancy**: Organizaciones → Proyectos con roles diferenciados
- **Extras del MVP seleccionados**:
  1. Tiempo real (WebSockets) en board y comentarios
  2. Comentarios con `@menciones`
  3. Notificaciones (in-app y email)
  4. Búsqueda avanzada / filtros tipo JQL (JQL-lite)
  5. Reportes (Burndown, Velocity, CFD)
- **Fuera del MVP inicial**: Custom fields y workflows totalmente configurables (se usan 4 estados base renombrables/reordenables con WIP limits, dejando la tabla `WorkflowStatus` lista para extender).

### Decisiones técnicas acordadas en la sesión
| Tema | Decisión |
|---|---|
| **Monorepo** | **npm workspaces + Turborepo** (`apps/api`, `apps/web`, `packages/shared`, `packages/config`) sobre Node 24 LTS (`npm@11.6.1`) |
| **Backend** | **NestJS 11** (API REST `/api/v1` + Swagger `/api/docs` + WebSockets en F6) |
| **Frontend** | **Next.js 15 App Router** con **Server Components** y **Server Actions (`'use server'`)** comunicándose con la API separada de NestJS (propagando cookie `httpOnly`) |
| **Base de datos y ORM** | **PostgreSQL 16 + Prisma 6** |
| **Infraestructura local** | **Docker Compose** (`postgres:16`, `redis:7`, `minio` + bucket `openboard-attachments`, `mailpit`) + `.env` y `.env.example` |
| **Autenticación** | **Fase inicial simulada (`AUTH_MODE=dev`)**: login por cookie `httpOnly` firmada con HMAC-SHA256 y usuarios seed (`alice`, `bob`, `carol`), omitiendo proveedores externos por ahora. En Fase 7 se conecta **AWS Cognito** con federación **Google + Microsoft Entra ID** sin romper contratos |
| **Calidad / Tipado** | **Cero `any` en todo el monorepo**: TypeScript `strict: true`, `noImplicitAny: true`, `noUncheckedIndexedAccess: true`, `useUnknownInCatchVariables: true` y regla ESLint `@typescript-eslint/no-explicit-any: "error"` |

### Estado actual del proyecto
- **Fase 1 (Scaffolding + Infra local + Auth simulada base): COMPLETADA y verificada**
- **Fase 2 (Auth Guards, Organizaciones, Membresías, Invitaciones y Workspace Shell): COMPLETADA y verificada**
- **Fase 3 (Proyectos Kanban/Scrum, Estados, CRUD de Issues con jerarquía, keys secuenciales, links, watchers e `IssueHistory`): COMPLETADA y verificada**
- **Fase 4 (Board Kanban/Scrum con drag & drop, WIP limits, swimlanes, Backlog LexoRank y ciclo de vida de Sprints): COMPLETADA y verificada**
- **Fase 5 (Comentarios con `@menciones`, Attachments S3/MinIO con presigned URLs AWS SigV4 y Documentación Pages con versionado y vínculos N:M a issues): COMPLETADA y verificada**
- **Fase 6 (Tiempo real SSE + Redis Pub/Sub, Notificaciones in-app + email SMTP/Mailpit, Búsqueda JQL-lite + Filtros guardados y Reportes Burndown/Velocity/CFD): COMPLETADA y verificada**
- **Fase 7 (SSO AWS Cognito OIDC Google + Microsoft Entra ID + JIT + auto-join, Observabilidad, RLS, Dockerfiles y Terraform AWS): COMPLETADA y verificada**

---

## 1. Catálogo de Features

### 1.1 Identidad, Organizaciones y Permisos
| Feature | Detalle |
|---|---|
| Auth simulada local (F1–F6) | `AUTH_MODE=dev` con usuarios seed y cookie `httpOnly` firmada HMAC-SHA256 |
| SSO Google / Microsoft (F7) | AWS Cognito con IdPs federados (Google OIDC, Microsoft Entra ID OIDC) + alta automática (JIT) |
| Organizaciones | Crear org, slug, logo; un usuario puede pertenecer a varias orgs y cambiar entre ellas |
| Invitaciones | Invitar por email con rol; aceptar enlace → unirse tras iniciar sesión |
| Dominios permitidos | Opcional: auto-unirse si el email coincide con `@empresa.com` |
| Roles de org | `OWNER`, `ADMIN`, `MEMBER`, `GUEST` |
| Roles de proyecto | `PROJECT_ADMIN`, `MEMBER`, `VIEWER` |
| Autorización | Guards de NestJS + políticas por recurso (CASL) |

### 1.2 Proyectos y Metodología
| Feature | Detalle |
|---|---|
| Crear proyecto | Nombre, **key** (p. ej. `OB`), descripción, lead |
| Metodología | `KANBAN` o `SCRUM`, se elige al crear y se puede cambiar después (con advertencia) |
| Columnas / estados | Estados base (`To Do`, `In Progress`, `In Review`, `Done`), renombrar, reordenar, **WIP limits** (Kanban), mapeo a categoría `TODO / IN_PROGRESS / DONE` |
| Miembros | Asignar usuarios de la org con un rol de proyecto |
| Archivar proyecto | Modo solo lectura |

### 1.3 Issues (núcleo)
| Feature | Detalle |
|---|---|
| Tipos | `EPIC`, `FEATURE`, `STORY`, `TASK`, `BUG`, `SUBTASK` |
| Jerarquía | Epic ⊃ Feature ⊃ Story/Task/Bug ⊃ Sub-task (reglas en `@openboard/shared`, validadas en servidor) |
| Key secuencial | `OB-123` (contador atómico por proyecto) |
| Campos | Título, descripción (rich text Tiptap/JSON), estado, prioridad, asignado, reporter, labels, story points, due date, sprint |
| Links entre issues | `BLOCKS`, `IS_BLOCKED_BY`, `RELATES_TO`, `DUPLICATES`, `CLONES` |
| Watchers | Seguir un issue para recibir notificaciones |
| Ranking | Orden con **LexoRank** (implementado en `@openboard/shared`) |
| Acciones masivas | Cambiar estado, asignado o sprint de varios issues |
| Borrado | Soft-delete + papelera |

### 1.4 Vista detallada del Issue
- Panel lateral (drawer) y página completa `/{org}/projects/{key}/issues/{OB-123}`
- Edición inline de cada campo (vía Server Actions)
- Breadcrumb de jerarquía (Epic › Feature › Story) y lista de hijos con progreso
- Pestañas de **Actividad**: `Comentarios` · `Historial` · `Todo`
- **Historial de cambios**: quién cambió qué campo, valor anterior → nuevo, cuándo (incluye cambios de descripción, adjuntos añadidos/quitados, links, sprint)
- **Attachments**: drag & drop, previsualización de imágenes y PDF, descarga, borrar
- **Páginas vinculadas** (documentación)

### 1.5 Kanban
- Board con columnas = estados, drag & drop (`dnd-kit`), WIP limits
- Swimlanes: ninguno / por asignado / por Epic / por prioridad
- Filtros rápidos (mis issues, labels, tipo) + búsqueda
- Backlog opcional en Kanban

### 1.6 Scrum / Sprints
- **Backlog** priorizado (LexoRank) + lista de sprints futuros
- Crear, editar e **iniciar sprint** (nombre, objetivo, fechas)
- **Completar sprint**: mover issues no terminados al backlog o al siguiente sprint
- Board del sprint activo, estimación en story points y capacidad

### 1.7 Comentarios y `@menciones`
- Rich text, editar y borrar (con marca de “editado”)
- `@usuario` con autocompletado → notificación al mencionado
- Adjuntar archivos dentro del comentario

### 1.8 Documentación (Pages)
- Páginas por proyecto en árbol (padre/hijo), editor Tiptap
- Versionado (`PageVersion`)
- Vincular páginas ↔ issues (`IssuePage`, N:M)
- Attachments propios de la página (mismo módulo S3)

### 1.9 Attachments (S3 / MinIO)
- Subida directa del navegador a S3 con **URL prefirmada (PUT)**; la API nunca recibe el binario
- Flujo: `POST /attachments/presign` → PUT a S3 → `POST /attachments/{id}/complete`
- Descarga con **URL prefirmada GET** de vida corta (5 min), tras verificar permisos
- Key S3: `org/{orgId}/project/{projectId}/{entity}/{entityId}/{uuid}-{filename}`
- Local: **MinIO** (bucket `openboard-attachments` creado automáticamente por `docker-compose.yml`)

### 1.10 Tiempo real
- Socket.IO gateway en NestJS + **Redis adapter**
- Rooms: `project:{id}`, `board:{id}`, `issue:{id}`, `user:{id}`
- Eventos: `issue.created/updated/moved/deleted`, `comment.created`, `sprint.started/completed`, `notification.new`

### 1.11 Notificaciones
- **In-app**: campana con contador y lista; marcar como leído
- **Email**: local vía **Mailpit** (SMTP 1025 / UI 8025), producción vía **AWS SES**
- Procesamiento asíncrono con **BullMQ** (Redis)

### 1.12 Búsqueda avanzada (JQL-lite)
- Búsqueda básica: texto completo en título + descripción
- Modo avanzado tipo JQL:
  `project = OB AND type in (Story, Bug) AND assignee = currentUser() AND status != Done ORDER BY priority DESC`
- Parser seguro (Chevrotain → AST → `Prisma.where`)
- **Filtros guardados** (`SavedFilter`), compartibles dentro de la org

### 1.13 Reportes
- **Burndown** del sprint (desde `IssueHistory`)
- **Velocity** (story points comprometidos vs completados por sprint)
- **Cumulative Flow Diagram (CFD)** para Kanban
- Progreso de Epic/Feature (% de hijos completados)

---

## 2. Arquitectura

```mermaid
flowchart LR
  subgraph Browser
    UI["Client Components (Board DnD, Tiptap, WebSocket, S3 PUT)"]
  end
  subgraph NextJS["Next.js 15 App Router (:3000)"]
    RSC["Server Components + Server Actions ('use server')"]
  end
  subgraph Backend["NestJS 11 (:4000)"]
    API["REST API /api/v1 + Socket.IO"]
    WRK["Worker BullMQ (F6)"]
  end
  subgraph LocalDocker["Docker Compose (Local) / AWS (Prod)"]
    PG[("PostgreSQL 16")]
    RD[("Redis 7")]
    S3[("MinIO / AWS S3")]
    MAIL["Mailpit / AWS SES"]
  end

  UI -- "Server Actions" --> RSC
  RSC -- "serverApiFetch (cookie httpOnly)" --> API
  UI -- "WebSocket (F6)" --> API
  UI -- "PUT/GET presigned (F5)" --> S3
  API --> PG
  API --> RD
  API -- "presign" --> S3
  WRK --> RD
  WRK --> PG
  WRK --> MAIL
```

### Reglas de jerarquía (`packages/shared/src/hierarchy.ts`)
| Hijo | Padre permitido | Obligatorio |
|---|---|---|
| `EPIC` | Ninguno | No |
| `FEATURE` | `EPIC` | No |
| `STORY` / `TASK` / `BUG` | `FEATURE`, `EPIC` o ninguno | No |
| `SUBTASK` | `STORY`, `TASK`, `BUG` | Sí |

### Patrón para el historial de cambios
- Cada mutación de issue corre dentro de `prisma.$transaction`.
- Se calcula el diff tipado (`before` vs `after`) y se persisten entradas en `IssueHistory` dentro de la misma transacción.
- Luego se emiten eventos de dominio (`@nestjs/event-emitter`) para tiempo real (Socket.IO) y notificaciones (BullMQ).

---

## 3. Estructura Actual del Monorepo (Fase 1 completada)

```text
OpenBoard/
├── .env                          # Variables locales (Docker Compose, AUTH_MODE=dev)
├── .env.example                  # Plantilla de variables
├── docker-compose.yml            # Postgres 16, Redis 7, MinIO + init bucket, Mailpit
├── package.json                  # npm workspaces + scripts raíz
├── turbo.json                    # Pipeline build / dev / lint / typecheck / test
├── plans/
│   └── openboard-plan.md         # Este documento
├── packages/
│   ├── config/                   # tsconfig.base.json (strict, noImplicitAny, noUncheckedIndexedAccess)
│   └── shared/                   # Enums, hierarchy rules, LexoRank, API contracts + Vitest
└── apps/
    ├── api/                      # NestJS 11 + Prisma 6 + Zod env + Swagger + RFC 7807
    │   ├── prisma/schema.prisma  # Modelo de datos completo
    │   ├── prisma/seed.ts        # 3 usuarios, org openboard-demo, proyecto OB, 4 issues
    │   └── src/
    │       ├── auth/             # Auth simulada local (dev/users, dev/login, logout, me)
    │       ├── common/filters/   # AllExceptionsFilter (RFC 7807)
    │       ├── config/           # env.schema.ts (Zod)
    │       ├── health/           # GET /api/v1/health (Postgres + Redis)
    │       └── prisma/           # PrismaModule + PrismaService
    └── web/                      # Next.js 15 App Router + Tailwind v4
        └── src/
            ├── actions/          # auth.actions.ts ('use server')
            ├── app/              # layout.tsx, page.tsx, globals.css
            ├── components/       # dev-auth-panel.tsx
            └── lib/              # api.server.ts, env.ts
```

---

## 4. API REST (diseño global)

Prefijo `/api/v1`, errores RFC 7807 (`application/problem+json`), Swagger en `/api/docs`.

```text
# Fase 1 (Implementado)
GET    /health
GET    /auth/dev/users
POST   /auth/dev/login
POST   /auth/logout
GET    /auth/me

# Fase 2 (Organizaciones & Permisos)
GET    /orgs                                       POST /orgs
GET    /orgs/:orgSlug/members                      POST /orgs/:orgSlug/invitations
POST   /invitations/:token/accept

# Fase 3 (Proyectos, Issues e Historial)
GET    /orgs/:orgSlug/projects                     POST /orgs/:orgSlug/projects
GET    /projects/:id        PATCH /projects/:id    GET/PUT /projects/:id/statuses
GET    /projects/:id/issues                        POST /projects/:id/issues
GET    /issues/:key         PATCH /issues/:key     DELETE /issues/:key
GET    /issues/:key/history                        GET /issues/:key/children
POST   /issues/:key/links                          POST/DELETE /issues/:key/watchers

# Fase 4 (Kanban & Scrum)
GET    /projects/:id/board                         GET /projects/:id/backlog
POST   /issues/:key/move
GET/POST /projects/:id/sprints                     POST /sprints/:id/start   POST /sprints/:id/complete

# Fase 5 (Comentarios, Attachments S3 & Pages)
GET/POST /issues/:key/comments                     PATCH/DELETE /comments/:id
GET/POST /projects/:id/pages                       GET/PATCH /pages/:id      GET /pages/:id/versions
POST   /attachments/presign                        POST /attachments/:id/complete
GET    /attachments/:id/download                   DELETE /attachments/:id

# Fase 6 (Notificaciones, Búsqueda JQL-lite & Reportes)
GET    /notifications                              POST /notifications/read
POST   /search                                     GET/POST /orgs/:orgSlug/filters
GET    /sprints/:id/reports/burndown               GET /projects/:id/reports/velocity|cfd
```

---

## 5. Roadmap por Fases

| Fase | Estado | Alcance |
|---|---|---|
| **F1** Scaffolding + Infra local | **Completada** | Monorepo, NestJS + Prisma + Seed, Next.js + Server Actions, Docker Compose, `.env`/`.env.example`, Health check, Auth simulada base, ESLint 0 `any`, CI |
| **F2** Auth Guards & Orgs | **Completada** | `SessionGuard`, `@CurrentUser()`, `OrgScopeGuard`, `@RequireOrgRole()`, políticas de permisos por rol, CRUD de organizaciones, miembros e invitaciones (`/invite/[token]`), selector de org en Next.js |
| **F3** Proyectos, Issues e Historial | **Completada** | CRUD de proyectos (Kanban/Scrum), estados, CRUD de issues con validación de jerarquía, keys secuenciales (`OB-123`), links, watchers, **historial transaccional (`IssueHistory`)** y vista detallada |
| **F4** Kanban & Scrum | **Completada** | Board Kanban/Scrum con drag & drop, WIP limits, swimlanes, backlog priorizado (LexoRank), sprints (crear, iniciar, completar) |
| **F5** Comentarios, S3 & Pages | **Completada** | Comentarios con `@menciones`, subida/descarga S3/MinIO con presigned URLs AWS SigV4, wiki de Pages con versionado y vínculo N:M a issues |
| **F6** Tiempo real, Notificaciones, JQL & Reportes | **Completada** | Stream SSE + Redis Pub/Sub, cola Redis + notificaciones in-app y email (Mailpit/SMTP), parser JQL-lite + filtros guardados, reportes Burndown/Velocity/CFD |
| **F7** SSO Cognito & Producción AWS | **Completada** | Integración AWS Cognito OIDC + PKCE (Google + Microsoft Entra ID + JIT + auto-join), Dockerfiles, Terraform (Cognito, S3, RDS, ElastiCache, ECS, SES), RLS y observabilidad |

---

## 6. Comandos de Trabajo Diario

```bash
npm run docker:up    # Levanta Postgres, Redis, MinIO y Mailpit
npm run db:generate  # Regenera Prisma Client
npm run db:push      # Aplica schema.prisma a Postgres
npm run db:seed      # Carga datos iniciales (usuarios, org, proyecto, 4 issues)
npm run dev          # Levanta API (:4000) y Web (:3000)
npm run lint         # ESLint estricto (prohíbe any)
npm run typecheck    # TypeScript estricto en todo el monorepo
npm run test         # Vitest en shared, api y web
npm run build        # Build completo de producción
```
