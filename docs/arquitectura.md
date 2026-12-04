# OpenBoard — Arquitectura del proyecto

> Revisión: 3 de diciembre de 2026. Base: commit `bf18593` (`feat/model-imple`) y archivos del árbol de trabajo. Este documento describe la implementación observada; el [plan maestro](../plans/openboard-plan.md) incluye también capacidades futuras y referencias técnicas antiguas.

OpenBoard es un gestor de proyectos inspirado en Jira, organizado como monorepo con dos aplicaciones y dos paquetes internos. La funcionalidad actual cubre autenticación simulada, organizaciones, membresías, permisos e invitaciones (F1 y F2). El esquema de datos anticipa las fases siguientes, pero todavía no existen sus servicios REST ni sus pantallas.

## 1. Stack y responsabilidades

Las versiones resueltas proceden de [package-lock.json](../package-lock.json); los manifiestos admiten actualizaciones compatibles mediante `^` o `~`.

| Pieza                  | Versión resuelta                                    | Responsabilidad y fuente                                                             |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Node.js / npm          | Node 24 recomendado; mínimo `22.12.0`; npm `11.6.1` | [.nvmrc](../.nvmrc), [package.json](../package.json); CI usa Node 24                 |
| Turborepo / TypeScript | `2.11.13` / `6.0.3`                                 | Orquestación y compilación del monorepo                                              |
| API                    | NestJS `12.6.3`, plataforma Express                 | [apps/api](../apps/api/package.json): REST, sesión, autorización y persistencia      |
| Web                    | Next.js `16.5.0`, React `19.3.1`                    | [apps/web](../apps/web/package.json): App Router, Server Components y Server Actions |
| Estilos e iconos       | Tailwind CSS `4.3.5`, Lucide React                  | Componentes propios; Tailwind mediante PostCSS                                       |
| ORM                    | Prisma y cliente `7.10.1`                           | PostgreSQL mediante `@prisma/adapter-pg` y `pg`                                      |
| Código compartido      | `@openboard/shared` `0.1.0`                         | Contratos, enums, permisos, jerarquía y ranking                                      |
| Configuración          | `@openboard/config` `0.1.0`                         | Base estricta TypeScript; sin scripts ni compilación propia                          |
| Calidad                | ESLint `10.16.0`, Vitest `5.1.2`                    | Lint, tipos y tests unitarios                                                        |
| Infraestructura local  | PostgreSQL 16, Redis 7, RustFS, Mailpit             | [Docker Compose](../docker-compose.yml); RustFS y Mailpit usan `latest`              |

## 2. Vista del sistema actual

```mermaid
flowchart LR
  B["Navegador: componentes React"]
  subgraph Web["apps/web — Next.js 16 :3000"]
    RSC["Server Components: lecturas"]
    SA["Server Actions: mutaciones"]
    HTTP["serverApiFetch + cookie de sesión"]
  end
  subgraph Api["apps/api — NestJS 12 :4000"]
    REST["REST /api/v1"]
    GUARD["SessionGuard + OrgScopeGuard"]
    SVC["AuthService / OrganizationsService"]
    PRISMA["PrismaService + adaptador pg"]
    HEALTH["HealthController"]
  end
  subgraph Infra["Infraestructura local en Docker"]
    PG[("PostgreSQL 16")]
    RD[("Redis 7")]
    S3[("RustFS: S3 disponible para F5")]
    MAIL["Mailpit: disponible para email futuro"]
  end
  SH["@openboard/shared"]
  CFG["@openboard/config"]

  B --> RSC
  B --> SA
  RSC --> HTTP
  SA --> HTTP
  HTTP --> REST
  REST --> GUARD --> SVC --> PRISMA --> PG
  REST --> HEALTH
  HEALTH --> PRISMA
  HEALTH -- "PING por petición" --> RD
  Web -. "contratos y reglas" .-> SH
  Api -. "contratos y reglas" .-> SH
  Web -. "tsconfig" .-> CFG
  Api -. "tsconfig" .-> CFG
  SH -. "tsconfig" .-> CFG
```

Las llamadas de negocio de la interfaz pasan por Next.js antes de llegar a NestJS. No hay llamadas directas desde los Client Components a la API, ni WebSockets, colas o integración S3 en el código actual. La API sí es accesible por HTTP para Swagger u otros clientes; CORS permite el origen `WEB_URL` con credenciales.

El backend es un monolito modular: un proceso NestJS, una base PostgreSQL compartida y autorización por organización en la aplicación. Redis se usa únicamente en el health check. Compose levanta infraestructura; API y web se ejecutan como procesos Node fuera de esos contenedores.

## 3. Mapa del repositorio

```text
OpenBoard/
├── package.json / package-lock.json   # Workspaces, scripts y versiones resueltas
├── turbo.json                        # Grafo de tareas, entorno y caché
├── Makefile                          # Desarrollo, BD y calidad
├── .env.example / .nvmrc
├── docker-compose.yml
├── .github/workflows/ci.yml
├── docs/                             # Arquitectura y operación del monorepo
├── plans/openboard-plan.md           # Roadmap y decisiones históricas
├── packages/
│   ├── config/tsconfig.base.json
│   └── shared/src/                   # Enums, contratos, permisos, hierarchy, lexorank
└── apps/
    ├── api/
    │   ├── prisma.config.ts          # Configuración de Prisma CLI y carga de .env
    │   ├── prisma/                   # Schema, migración inicial, seed y test
    │   └── src/
    │       ├── main.ts / app.module.ts
    │       ├── config/               # Validación Zod del entorno
    │       ├── prisma/               # Módulo global y ciclo de conexión
    │       ├── auth/                 # Login dev, sesión, SessionGuard
    │       ├── organizations/        # Orgs, miembros, invitaciones, guard, DTOs
    │       ├── health/               # PostgreSQL + Redis
    │       ├── common/               # Decoradores, tipos de request y filtro de errores
    │       └── generated/prisma/     # Cliente generado; ignorado por Git
    └── web/
        ├── next.config.ts / vitest.config.ts
        └── src/
            ├── app/                 # Páginas y layouts de App Router
            ├── actions/             # auth.actions.ts, organizations.actions.ts
            ├── components/          # Formularios, shell, panel dev y aceptación
            └── lib/                 # api.server.ts y env.ts
```

API y web dependen de `shared`; los tres extienden `config`. `shared` expone su salida `dist` (JavaScript y declaraciones), que debe compilarse antes de consumirlo. El detalle de tareas y arranque está en [monorepo-turborepo.md](./monorepo-turborepo.md).

## 4. Backend: módulos y recorrido de una petición

[AppModule](../apps/api/src/app.module.ts) importa `ConfigModule`, `PrismaModule`, `HealthModule`, `AuthModule` y `OrganizationsModule`. Prisma y Auth son módulos globales; los guards se aplican mediante decoradores, sin un guard de sesión global para todas las rutas.

[main.ts](../apps/api/src/main.ts) configura Helmet, `cookie-parser`, CORS, el prefijo `/api/v1`, Swagger en `/api/docs`, validación y un filtro global de excepciones.

Para una mutación protegida de organización:

1. `SessionGuard` extrae la cookie y resuelve al usuario y sus membresías desde PostgreSQL.
2. `OrgScopeGuard` busca la organización por `orgSlug`, consulta la membresía y verifica el rol mínimo de `@RequireOrgRole()`.
3. Adjunta `orgContext`; `@CurrentUser()` y `@CurrentOrg()` exponen el contexto al controlador.
4. `ValidationPipe` transforma y valida el DTO, rechazando propiedades desconocidas (`whitelist` y `forbidNonWhitelisted`).
5. El controlador delega al servicio, que aplica las reglas del recurso y consulta Prisma.
6. [AllExceptionsFilter](../apps/api/src/common/filters/all-exceptions.filter.ts) convierte errores a `ProblemDetails` con tipo `application/problem+json`.

Los DTOs usan `class-validator` y `class-transformer`; la configuración del proceso usa Zod. La validación HTTP incluye recorte de nombres, normalización del slug, longitudes, formato de dominios, email y roles permitidos.

## 5. Autenticación y sesión

[AuthService](../apps/api/src/auth/auth.service.ts) implementa únicamente el modo simulado `dev`. Los endpoints de listado y login comprueban `AUTH_MODE`; seleccionar `cognito` los desactiva, pero no implementa SSO.

La sesión es un token propio, sin tabla de sesiones ni almacenamiento en Redis:

```text
base64url(JSON.stringify({ userId, issuedAt })).HMAC-SHA256(payload, secret)
```

Se valida la firma con `timingSafeEqual`, la forma del payload, su antigüedad y una tolerancia de 60 segundos para relojes futuros. La duración por defecto es de siete días (`AUTH_SESSION_TTL_SECONDS`). Cada petición protegida vuelve a consultar al usuario y las membresías; el rol no queda congelado en el token.

La cookie usa `AUTH_COOKIE_NAME` (`ob_session` por defecto), `httpOnly`, `sameSite=lax`, `path=/` y `secure` cuando `NODE_ENV=production`. El esquema actual exige una clave de al menos 16 caracteres.

```mermaid
sequenceDiagram
  participant B as Navegador
  participant W as Server Action de Next.js
  participant A as AuthController / AuthService
  participant P as PostgreSQL
  B->>W: loginAsDevUserAction(email)
  W->>A: POST /api/v1/auth/dev/login
  A->>P: Buscar usuario y membresías
  A-->>W: SessionUser + Set-Cookie con token firmado
  W->>W: Extraer nombre y Max-Age; guardar cookie httpOnly
  W->>W: revalidatePath('/')
  W-->>B: ActionResult de sesión
```

El `Set-Cookie` de una llamada entre servidores no llega automáticamente al navegador: [auth.actions.ts](../apps/web/src/actions/auth.actions.ts) lo interpreta y escribe la cookie de Next.js. Logout llama a la API y elimina la cookie en Next.js aunque la llamada remota falle. No hay revocación central de tokens ya emitidos.

## 6. Organizaciones, permisos e invitaciones

La lógica reside en [OrganizationsService](../apps/api/src/organizations/organizations.service.ts) y las funciones puras de [permissions.ts](../packages/shared/src/permissions.ts).

| Operación                            | OWNER                                 | ADMIN                        | MEMBER / GUEST |
| ------------------------------------ | ------------------------------------- | ---------------------------- | -------------- |
| Consultar su organización y miembros | Sí                                    | Sí                           | Sí             |
| Editar nombre y dominios             | Sí                                    | Sí                           | No             |
| Listar o revocar invitaciones        | Sí                                    | Sí                           | No             |
| Asignar roles o invitar              | Cualquier rol                         | Solo MEMBER y GUEST          | No             |
| Modificar o eliminar miembros        | Cualquier rol, sujeto al último OWNER | Solo miembros MEMBER y GUEST | No             |

Cualquier usuario autenticado puede crear una organización: organización y membresía `OWNER` se guardan en una transacción. El slug es único; se comprueba antes de crear y se traduce una colisión Prisma `P2002` a HTTP 409. Los dominios se convierten a minúsculas, se elimina `@` inicial y se deduplican. Su almacenamiento y edición están implementados; no hay incorporación automática ni restricción de invitaciones por dominio.

El cambio de rol y la eliminación comprueban dentro de una transacción que no desaparezca el último `OWNER`. El slug no se puede editar; no hay endpoint para eliminar la organización ni campo de logo.

Las invitaciones:

- Usan 24 bytes aleatorios codificados en base64url y vencen a los siete días.
- Rechazan miembros existentes y otra invitación activa para el mismo email en esa organización.
- Se comparten como enlace `/invite/{token}`; todavía no se envían por email.
- Permiten previsualización pública por token, incluso expiradas o aceptadas; la UI muestra ese estado.
- Exigen sesión, email coincidente y vigencia para aceptar. La aceptación reclama la invitación mediante `updateMany` condicionado a `acceptedAt: null` y hace `upsert` de la membresía en la misma transacción. Un segundo intento concurrente recibe conflicto.
- Se revocan eliminando una invitación aún no aceptada. El listado de pendientes filtra `acceptedAt: null`, pero puede incluir expiradas.

## 7. Inventario REST implementado

Todas estas rutas llevan el prefijo `/api/v1`; Swagger se sirve aparte en `/api/docs`.

| Método | Ruta                                       | Acceso / comportamiento                 |
| ------ | ------------------------------------------ | --------------------------------------- |
| GET    | `/health`                                  | Público; PostgreSQL y Redis             |
| GET    | `/auth/dev/users`                          | Público, solo `dev`; usuarios de la BD  |
| POST   | `/auth/dev/login`                          | Público, solo `dev`; email existente    |
| POST   | `/auth/logout`                             | Público; limpia cookie                  |
| GET    | `/auth/me`                                 | Sesión válida                           |
| GET    | `/orgs`                                    | Sesión; organizaciones de ese usuario   |
| POST   | `/orgs`                                    | Sesión; crea organización y propietario |
| GET    | `/orgs/:orgSlug`                           | Membresía en la organización            |
| PATCH  | `/orgs/:orgSlug`                           | ADMIN o OWNER                           |
| GET    | `/orgs/:orgSlug/members`                   | Membresía                               |
| PATCH  | `/orgs/:orgSlug/members/:userId`           | ADMIN o OWNER y políticas de rol        |
| DELETE | `/orgs/:orgSlug/members/:userId`           | ADMIN o OWNER y políticas de rol        |
| GET    | `/orgs/:orgSlug/invitations`               | ADMIN o OWNER                           |
| POST   | `/orgs/:orgSlug/invitations`               | ADMIN o OWNER y rol asignable           |
| DELETE | `/orgs/:orgSlug/invitations/:invitationId` | ADMIN o OWNER                           |
| GET    | `/invitations/:token`                      | Público; previsualización               |
| POST   | `/invitations/:token/accept`               | Sesión; email, vigencia y uso único     |

Fuentes: [AuthController](../apps/api/src/auth/auth.controller.ts), [OrganizationsController](../apps/api/src/organizations/organizations.controller.ts), [InvitationsController](../apps/api/src/organizations/invitations.controller.ts) y [HealthController](../apps/api/src/health/health.controller.ts). No están implementadas las rutas de proyectos, issues, sprints, comentarios, adjuntos, páginas o notificaciones del plan.

El health check ejecuta `SELECT 1` y `PING` de Redis en paralelo; crea y desconecta un cliente Redis por petición. Si alguno falla, devuelve un cuerpo `status: degraded` con detalles del servicio, manteniendo una respuesta HTTP exitosa. No verifica RustFS ni Mailpit.

## 8. Frontend: rutas, datos y mutaciones

| Ruta                          | Función                                                              |
| ----------------------------- | -------------------------------------------------------------------- |
| `/`                           | Estado del backend, login dev, listado y creación de organizaciones  |
| `/[orgSlug]`                  | Resumen, rol, dominios y contadores de miembros/proyectos            |
| `/[orgSlug]/settings`         | Edición del nombre y dominios para ADMIN/OWNER                       |
| `/[orgSlug]/settings/members` | Consulta de miembros; gestión de roles e invitaciones según permisos |
| `/invite/[token]`             | Previsualización, login y aceptación                                 |

El [layout de organización](../apps/web/src/app/[orgSlug]/layout.tsx) carga usuario, organización y organizaciones disponibles en paralelo. Redirige a `/` si no resuelve sesión u organización; renderiza selector, navegación lateral y logout. Las páginas reciben `params` como promesa y usan `await`.

[serverApiFetch](../apps/web/src/lib/api.server.ts) construye `${API_URL}/api/v1`, reenvía únicamente la cookie de sesión, agrega JSON cuando hay cuerpo y usa `cache: 'no-store'`. Devuelve `{ ok, status, data?, error?, setCookieHeaders }`. Los fallos HTTP extraen `ProblemDetails.detail`; errores de red o parseo se convierten a estado 503.

Las lecturas viven en Server Components y suelen agruparse con `Promise.all`. Formularios y controles usan Client Components con `useState` y `useTransition`; invocan Server Actions de [auth](../apps/web/src/actions/auth.actions.ts) y [organizaciones](../apps/web/src/actions/organizations.actions.ts). Estas devuelven `ActionResult<T>` y revalidan las rutas afectadas. La UI usa las mismas funciones de permisos que el backend, que vuelve a autorizar cada petición.

Se repiten consultas de sesión y organización entre layouts y páginas; el helper no implementa deduplicación propia. Algunas pantallas convierten fallos de listados en arreglos vacíos y el layout convierte errores de acceso o conexión en una redirección, sin distinguir todos esos casos para el usuario.

## 9. Persistencia y modelo de datos

[schema.prisma](../apps/api/prisma/schema.prisma) define **21 modelos y 10 enums**. La [migración inicial](../apps/api/prisma/migrations/20261203191857_init_openboard_schema/migration.sql) crea el dominio anticipado completo.

```mermaid
erDiagram
  Organization ||--o{ OrgMembership : tiene
  User ||--o{ OrgMembership : pertenece
  Organization ||--o{ Invitation : invita
  Organization ||--o{ Project : contiene
  Project ||--o{ ProjectMember : miembros
  User ||--o{ ProjectMember : participa
  Project ||--o{ WorkflowStatus : estados
  Project ||--o{ Sprint : sprints
  Project ||--o{ Issue : issues
  WorkflowStatus ||--o{ Issue : clasifica
  Sprint o|--o{ Issue : agrupa
  Issue o|--o{ Issue : jerarquia
  Issue ||--o{ IssueHistory : historial
  Issue ||--o{ Comment : comentarios
  Issue ||--o{ IssueLink : origen
  Issue ||--o{ IssueLink : destino
  Project ||--o{ Label : etiquetas
  Issue ||--o{ IssueLabel : etiquetas
  Label ||--o{ IssueLabel : asignaciones
  Issue ||--o{ Watcher : seguimiento
  User ||--o{ Watcher : sigue
  Project ||--o{ Page : documentacion
  Page o|--o{ Page : arbol
  Page ||--o{ PageVersion : versiones
  Issue ||--o{ IssuePage : vinculos
  Page ||--o{ IssuePage : vinculos
  Organization ||--o{ Attachment : adjuntos
  User ||--o{ Notification : avisos
  Organization ||--o{ SavedFilter : filtros
  User ||--o{ SavedFilter : propietario
```

El diagrama resume relaciones principales; las referencias de autor, reporter, asignado y uploader están en el esquema.

| Área                    | Modelos                                                                  | Uso actual                                                   |
| ----------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Identidad y tenancy     | `User`, `Organization`, `OrgMembership`, `Invitation`                    | Servicios y pantallas implementados                          |
| Proyectos y ejecución   | `Project`, `ProjectMember`, `WorkflowStatus`, `Sprint`, `Issue`          | Esquema; proyecto, estados e issues de ejemplo mediante seed |
| Actividad y relaciones  | `IssueHistory`, `Comment`, `IssueLink`, `Label`, `IssueLabel`, `Watcher` | Esquema para fases posteriores                               |
| Documentación           | `Page`, `PageVersion`, `IssuePage`                                       | Esquema para F5                                              |
| Archivos y comunicación | `Attachment`, `Notification`, `SavedFilter`                              | Esquema para F5/F6                                           |

Restricciones relevantes: email y slug únicos; membresía única por organización/usuario y proyecto/usuario; key de proyecto única **dentro de su organización**; número de issue único por proyecto. Una key visible como `OB-1` puede repetirse entre organizaciones, por lo que las futuras búsquedas deberán incluir su ámbito.

Los índices anticipan consultas de issues por `(projectId, statusId, rank)`, sprints por proyecto/estado, historial por issue/fecha y notificaciones por usuario/lectura/fecha. Existen campos de borrado lógico en issues, comentarios, páginas y adjuntos; aún no hay servicios que apliquen ese comportamiento.

`Attachment` referencia a la entidad mediante `entityType` + `entityId`, sin FK hacia Issue/Comment/Page. La coherencia de esos vínculos, la jerarquía y el proyecto de cada status/sprint/asignado deberá validarse al implementar servicios. Las FKs actuales no garantizan por sí solas todo ese aislamiento.

### Prisma 7 y seed

El generador `prisma-client` escribe en `apps/api/src/generated/prisma`, con formato CJS. [PrismaService](../apps/api/src/prisma/prisma.service.ts) importa ese cliente local, crea `PrismaPg` con `DATABASE_URL` y conecta/desconecta mediante el ciclo de vida de NestJS. La URL del datasource está en [prisma.config.ts](../apps/api/prisma.config.ts), fuera del esquema.

[seed.ts](../apps/api/prisma/seed.ts) usa una transacción y `upsert` para crear tres usuarios, la organización `openboard-demo`, el proyecto Scrum `OB`, cuatro estados y cuatro issues enlazados `EPIC → FEATURE → STORY → SUBTASK`. Alice es `OWNER`, Bob `MEMBER` y Carol `GUEST`. No crea membresías de proyecto ni un sprint. Asegura un contador mínimo de cuatro y vuelve a establecer los padres de los issues de ejemplo al repetirse.

El script raíz `db:seed` compila `shared` y ejecuta `tsx`; no genera Prisma por sí mismo. Prisma 7 requiere generación y seed explícitos; ver la [guía oficial de migración a v7](https://www.prisma.io/docs/orm/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7).

## 10. Código y contratos compartidos

[packages/shared/src/index.ts](../packages/shared/src/index.ts) exporta:

- `enums.ts`: issues, prioridades, metodología, categorías, sprint, roles, adjuntos, links y modos de auth.
- `contracts.ts`: salud, usuario y membresías, organizaciones, miembros, invitaciones, payloads, `ProblemDetails` y `ActionResult<T>`.
- `permissions.ts`: jerarquía `OWNER > ADMIN > MEMBER > GUEST` y políticas de administración.
- `hierarchy.ts`: reglas de parentesco puro, disponibles para el futuro CRUD de issues.
- `lexorank.ts`: ranking lexicográfico con alfabeto base 62, usado actualmente por el seed.

| Tipo de issue      | Padre permitido   | ¿Puede estar en la raíz? |
| ------------------ | ----------------- | ------------------------ |
| EPIC               | Ninguno           | Sí                       |
| FEATURE            | EPIC              | Sí                       |
| STORY / TASK / BUG | FEATURE o EPIC    | Sí                       |
| SUBTASK            | STORY, TASK o BUG | No                       |

La jerarquía expresa opciones válidas, sin obligar a pasar por todos los niveles. Aún no se valida mediante endpoints de issues.

TypeScript habilita `strict`, `noImplicitAny`, `noUncheckedIndexedAccess`, `noImplicitOverride` y `useUnknownInCatchVariables`, entre otras opciones. ESLint prohíbe `any` explícito en código mantenido; el cliente generado se excluye del lint. Los contratos se comprueban al compilar, pero `serverApiFetch<T>` convierte JSON mediante una aserción: no valida cada respuesta en runtime ni genera un cliente desde OpenAPI.

## 11. Entorno e infraestructura

La plantilla es [.env.example](../.env.example). El `.env` raíz está ignorado por Git y sirve como punto común; los cargadores también admiten archivos locales.

| Consumidor | Carga efectiva                                                                                                 |
| ---------- | -------------------------------------------------------------------------------------------------------------- |
| API        | `ConfigModule` busca `../../.env` y `.env`; Zod exige `DATABASE_URL` y `AUTH_COOKIE_SECRET`, y aplica defaults |
| Prisma CLI | `prisma.config.ts` busca `.env` en `apps/api` y raíz con `process.loadEnvFile`; incluye URL local de respaldo  |
| Seed       | Carga candidatos en `apps/api` y raíz; exige `DATABASE_URL` para conectarse                                    |
| Next.js    | `next.config.ts` carga el entorno raíz con `@next/env`                                                         |
| HTTP web   | `getServerEnv` prioriza `process.env`, después `.env` local sobre raíz; defaults para API y cookie             |
| Turbo      | `.env` participa en el hash global; `globalEnv` permite variables declaradas y las incluye en la caché         |
| Compose    | Interpola variables para puertos, credenciales, volúmenes y bucket                                             |

`NEXT_PUBLIC_API_URL` está declarado en plantilla/Turbo, pero las llamadas actuales usan `API_URL` desde el servidor. `WEB_PORT` no modifica los scripts web: `dev` y `start` fijan `--port 3000`. SMTP aparece en plantilla/Turbo, pero no hay módulo de envío. Las opciones S3 se validan en la API, aunque no existe un consumidor de almacenamiento.

| Servicio             | Dirección local por defecto                   | Uso                                    |
| -------------------- | --------------------------------------------- | -------------------------------------- |
| Web                  | http://localhost:3000                         | Interfaz                               |
| API                  | http://localhost:4000/api/v1                  | REST                                   |
| Swagger              | http://localhost:4000/api/docs                | Endpoints                              |
| PostgreSQL           | localhost:5432                                | Persistencia                           |
| Redis                | localhost:6379                                | Health check                           |
| RustFS API / consola | http://localhost:9000 / http://localhost:9001 | S3 compatible, preparado para adjuntos |
| Mailpit SMTP / UI    | localhost:1025 / http://localhost:8025        | Email futuro                           |

Compose mantiene volúmenes de PostgreSQL, Redis y RustFS. `s3-volume-init` ajusta permisos para UID/GID 10001; `s3-init` espera a RustFS y usa AWS CLI para consultar o crear `openboard-attachments`. Los nombres `MINIO_*` de puertos y algunas credenciales se conservan de la configuración previa; el almacenamiento es RustFS.

## 12. Calidad, CI y evidencia de verificación

[ci.yml](../.github/workflows/ci.yml) corre en pull requests y pushes a `main`: Node 24, `npm ci`, generación de Prisma, lint, tipos, tests y build. No levanta servicios Docker, aplica migraciones ni despliega aplicaciones.

| Workspace | Archivos de test | Casos | Cobertura funcional observada                                     |
| --------- | ---------------- | ----- | ----------------------------------------------------------------- |
| shared    | 3                | 13    | Jerarquía, permisos y casos de ranking                            |
| api       | 5                | 24    | Auth, health degradado, guard, organizaciones/invitaciones y seed |
| web       | 3                | 8     | Entorno y Server Actions de auth/organizaciones                   |
| Total     | 11               | 45    | Principalmente unitarios, con dependencias simuladas              |

No hay suites HTTP end-to-end, tests de componentes con navegador ni integración contra PostgreSQL/RustFS. El test de health usa un puerto Redis inválido para comprobar degradación y emite un aviso de conexión rechazada.

En esta revisión, `npm run test`, `npm run lint` y `npm run typecheck` finalizaron correctamente reutilizando caché de Turbo. `npm run build` restauró API/shared, pero la compilación web falló en Turbopack al procesar CSS: `binding to a port: Operation not permitted (os error 1)`. El reintento con permisos ampliados produjo el mismo error. Esto limita la verificación en este entorno; no demuestra un defecto funcional de la aplicación. No se ejecutaron migraciones, seed contra BD real ni verificaciones de servicios en ejecución.

## 13. Hallazgos y límites actuales

Estos puntos resultan de leer el código y, cuando se indica, de una reproducción puntual. Son trabajo pendiente; la actualización documental no los corrige.

| Prioridad  | Hallazgo y evidencia                                                                                           | Implicación / siguiente acción                                                                                                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Alta       | `assertDevMode()` solo comprueba `AUTH_MODE`, cuyo default es `dev`; no bloquea por `NODE_ENV`                 | Modo dev permite login por email sin contraseña. Definir autenticación apta para producción antes de desplegar                                                                             |
| Alta       | Último OWNER: `count` seguido de `update/delete` en una transacción sin aislamiento explícito ni bloqueo       | Operaciones simultáneas sobre propietarios distintos podrían superar la comprobación. Añadir coordinación y prueba con PostgreSQL                                                          |
| Alta       | `acceptInvitation()` hace `upsert` con `update: { role: invitation.role }`                                     | Si el usuario se vuelve miembro después de emitir el enlace, aceptarlo puede sobrescribir su rol sin comprobar cambio de rol/último OWNER. Definir y aplicar la política en la transacción |
| Media      | Invitación duplicada: `findFirst` y `create` separados; solo el token tiene restricción única                  | Solicitudes simultáneas podrían generar varios enlaces activos para email/org. Resolver unicidad de invitaciones activas                                                                   |
| Media      | `rankBetween(null, '0')` devuelve `'0U'`, mayor que `'0'`; reproducido contra el código fuente y `shared/dist` | No se cumple el contrato de insertar antes de ese límite. Definir normalización/rebalanceo y ampliar casos antes del board                                                                 |
| Media      | Filtro global y health devuelven mensajes internos de errores                                                  | Revisar detalle para clientes y logs de servidor                                                                                                                                           |
| Media      | Aislamiento multiempresa mediante guards y filtros; sin RLS ni validación completa de relaciones futuras       | Verificar ámbito al agregar proyectos/issues y evitar búsquedas solo por keys no globales                                                                                                  |
| Media      | Faltan integración, concurrencia y flujo completo; contratos HTTP mediante aserciones                          | Validar transacciones y el límite API/web con pruebas reales                                                                                                                               |
| Operativa  | `dev` no depende de `^build`; Prisma se genera fuera de Turbo                                                  | Preparar `shared` y Prisma antes del arranque; `make dev` lo facilita, sin crear esquema ni seed                                                                                           |
| Operativa  | RustFS, AWS CLI y Mailpit usan `latest`; `s3-init` imprime éxito sin una comprobación final                    | Fijar versiones y verificar bucket al integrar adjuntos; health de API no cubre S3                                                                                                         |
| Documental | README y plan conservan Next 15, Nest 11, Prisma 6, MinIO o capacidades futuras                                | Usar este documento y manifiestos para el estado implementado; esas fuentes necesitan actualización independiente                                                                          |

## 14. Evolución prevista

La siguiente fase es F3: servicios, permisos y UI de proyectos e issues; jerarquía validada en servidor, numeración atómica por proyecto e historial en la misma transacción de cada cambio. Las tablas y utilidades reducen scaffolding, pero esas garantías aún deben implementarse.

F4 añade Kanban y Scrum; F5, comentarios, adjuntos y documentación; F6, tiempo real, notificaciones, búsqueda y reportes; F7, Cognito y despliegue AWS. Socket.IO, BullMQ, CASL, Tiptap, dnd-kit, SES, Terraform y RLS son propuestas del plan y no están integrados actualmente.

Para arranque, tareas, migraciones y límites del Makefile, consultar [Monorepo, npm Workspaces y Turborepo](./monorepo-turborepo.md). Las convenciones de cookies se contrastaron con la [documentación oficial de Next.js](https://nextjs.org/docs/app/api-reference/functions/cookies); las versiones y el comportamiento específico de OpenBoard se verificaron en sus fuentes.
