# OpenBoard — Arquitectura del Proyecto

Clon de Jira organizado como **monorepo**: un solo repositorio con varias aplicaciones y paquetes que comparten código y herramientas.

## 1. Vista general

```mermaid
flowchart LR
  subgraph Browser["Navegador"]
    UI["Client Components (React)"]
  end
  subgraph Web["apps/web — Next.js 15 (:3000)"]
    RSC["Server Components"]
    SA["Server Actions ('use server')"]
  end
  subgraph Api["apps/api — NestJS 11 (:4000)"]
    REST["REST /api/v1"]
    AUTH["Auth simulada (cookie httpOnly)"]
    PRISMA["PrismaService"]
  end
  subgraph Docker["Docker Compose"]
    PG[("PostgreSQL 16")]
    RD[("Redis 7")]
    S3[("MinIO (S3)")]
    ML["Mailpit"]
  end
  SH["packages/shared (tipos, enums, reglas)"]

  UI --> SA
  UI --> RSC
  RSC -- "fetch + cookie" --> REST
  SA -- "fetch + cookie" --> REST
  REST --> AUTH
  REST --> PRISMA --> PG
  REST --> RD
  Web -. importa .-> SH
  Api -. importa .-> SH
```

**Idea clave:** el navegador **nunca habla directo con NestJS** (por ahora). Habla con Next.js, y Next.js (en el servidor) llama a la API de NestJS. Así la cookie de sesión y las URLs internas quedan del lado servidor.

## 2. Las piezas

| Pieza | Ruta | Rol |
|---|---|---|
| **Web** | `apps/web` | Interfaz. Server Components para leer datos, Server Actions para mutaciones |
| **API** | `apps/api` | Lógica de negocio, validación, acceso a BD, autenticación |
| **Shared** | `packages/shared` | Tipos, enums, reglas de jerarquía de issues, LexoRank y contratos (`HealthResponse`, `SessionUser`, `ActionResult<T>`) usados por **ambas** apps |
| **Config** | `packages/config` | `tsconfig.base.json` estricto (sin `any`) que extienden todos los proyectos |
| **Infra** | `docker-compose.yml` | PostgreSQL, Redis, MinIO y Mailpit locales |

## 3. Flujo de una petición

### Lectura (ej. cargar la home)
1. El navegador pide `/` a Next.js.
2. El Server Component `page.tsx` llama a `serverApiFetch('/health')`, `/auth/me`, etc.
3. `serverApiFetch` ([api.server.ts](../apps/web/src/lib/api.server.ts)) lee la cookie `ob_session` y la reenvía a NestJS.
4. NestJS responde JSON tipado con `@openboard/shared`; Next.js renderiza el HTML.

### Mutación (ej. login simulado)
```mermaid
sequenceDiagram
  participant B as Navegador
  participant S as Server Action (Next.js)
  participant A as NestJS API
  participant D as PostgreSQL
  B->>S: loginAsDevUserAction(email)
  S->>A: POST /api/v1/auth/dev/login
  A->>D: busca usuario por email
  A-->>S: SessionUser + Set-Cookie (token firmado HMAC)
  S->>S: cookies().set('ob_session', token, httpOnly)
  S-->>B: ActionResult<SessionUser> + revalidatePath('/')
```

## 4. Backend (NestJS)

Estructura modular actual en `apps/api/src`:

```
config/     validación de .env con Zod (falla al arrancar si falta algo)
prisma/     PrismaModule global + PrismaService
auth/       login simulado: GET dev/users, POST dev/login, POST logout, GET me
health/     GET /health → comprueba PostgreSQL y Redis
common/     AllExceptionsFilter (errores RFC 7807)
main.ts     helmet, cookie-parser, CORS, ValidationPipe, prefijo /api/v1, Swagger
```

- **Validación:** `ValidationPipe` con `whitelist` + `forbidNonWhitelisted` rechaza campos desconocidos.
- **Errores:** formato estándar `application/problem+json`.
- **Sesión:** token `base64url(payload).HMAC-SHA256`, comparado con `timingSafeEqual`, guardado en cookie `httpOnly`.
- **Swagger:** `http://localhost:4000/api/docs`.

## 5. Frontend (Next.js App Router)

```
src/app/         layout.tsx, page.tsx (Server Component)
src/actions/     auth.actions.ts  ← Server Actions ('use server')
src/components/  dev-auth-panel.tsx ('use client', usa las actions)
src/lib/         api.server.ts (cliente HTTP tipado), env.ts
```

- Los datos se leen en **Server Components**; las mutaciones usan **Server Actions** que devuelven `ActionResult<T>` (`{ ok: true, data } | { ok: false, error }`).
- Tras una mutación se llama `revalidatePath` para refrescar.

## 6. Modelo de datos

Definido en [schema.prisma](../apps/api/prisma/schema.prisma). Relaciones principales:

```mermaid
erDiagram
  Organization ||--o{ OrgMembership : tiene
  User ||--o{ OrgMembership : pertenece
  Organization ||--o{ Project : contiene
  Project ||--o{ WorkflowStatus : define
  Project ||--o{ Sprint : tiene
  Project ||--o{ Issue : contiene
  Issue ||--o{ Issue : "padre/hijo"
  Issue ||--o{ IssueHistory : "historial"
  Issue ||--o{ Comment : tiene
  Project ||--o{ Page : documentacion
```

Jerarquía de issues: `EPIC → FEATURE → STORY/TASK/BUG → SUBTASK` (reglas en `packages/shared/src/hierarchy.ts`).

## 7. Tipado estricto (sin `any`)

Tres capas de protección:
1. `tsconfig.base.json`: `strict`, `noImplicitAny`, `noUncheckedIndexedAccess`, `useUnknownInCatchVariables`.
2. ESLint: `@typescript-eslint/no-explicit-any: error` en cada proyecto.
3. Contratos compartidos en `@openboard/shared`: API y Web usan **los mismos tipos**, así un cambio de contrato rompe el `typecheck` en ambos lados.

## 8. Entorno y configuración

- Un único `.env` en la raíz (plantilla: `.env.example`).
- La API lo lee con `ConfigModule` (`envFilePath: ['../../.env']`) y lo valida con Zod.
- Los scripts de Prisma lo cargan con `dotenv -e ../../.env`.
- `AUTH_MODE=dev` activa la autenticación simulada. En el futuro `cognito` conectará Google/Microsoft sin cambiar los contratos.

## 9. Puertos locales

| Servicio | URL |
|---|---|
| Web | http://localhost:3000 |
| API | http://localhost:4000/api/v1 |
| Swagger | http://localhost:4000/api/docs |
| PostgreSQL | localhost:5432 |
| Redis | localhost:6379 |
| MinIO API / consola | localhost:9000 / localhost:9001 |
| Mailpit SMTP / UI | localhost:1025 / localhost:8025 |

## 10. Qué viene

Ver [plans/openboard-plan.md](../plans/openboard-plan.md): organizaciones y permisos (F2), proyectos e issues con historial (F3), Kanban/Scrum (F4), comentarios + S3 + documentación (F5), tiempo real/notificaciones/búsqueda/reportes (F6) y SSO con Cognito (F7).
