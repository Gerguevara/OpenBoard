# Monorepo, npm Workspaces y Turborepo — cómo se levanta OpenBoard

> Actualizado el 3 de diciembre de 2026 contra `package.json`, `package-lock.json`, `turbo.json`, los scripts de cada workspace y el Makefile del árbol de trabajo. Para módulos, flujos, permisos y modelo de datos, consultar [arquitectura.md](./arquitectura.md).

OpenBoard usa **npm Workspaces para instalar y enlazar paquetes**, y **Turborepo para ejecutar sus tareas**. Turbopack es otra herramienta: el bundler que usa el Next.js 16 instalado al ejecutar `next dev` y `next build`; no sustituye a Turbo como orquestador del monorepo.

## 1. Requisitos y workspaces

El proyecto declara Node.js **>= 22.12.0**, recomienda **Node 24** mediante `.nvmrc` y fija **npm 11.6.1** en `packageManager`. CI usa Node 24. Se necesita Docker Compose para la infraestructura y GNU Make si se quieren los atajos del Makefile.

Versiones resueltas relevantes: Turbo `2.11.13`, TypeScript `6.0.3`, NestJS `12.6.3`, Next.js `16.5.0`, React `19.3.1`, Prisma `7.10.1`. La fuente exacta es el lockfile; los rangos de los manifiestos pueden admitir versiones posteriores compatibles.

```text
OpenBoard/
├── package.json              # Scripts raíz; workspaces: apps/*, packages/*
├── package-lock.json         # Lockfile común
├── turbo.json                # Orden, entorno y caché de tareas
├── Makefile                  # Atajos de desarrollo e infraestructura
├── apps/
│   ├── api/package.json      # @openboard/api: NestJS + Prisma
│   └── web/package.json      # @openboard/web: Next.js + React
└── packages/
    ├── shared/package.json   # @openboard/shared: contratos y reglas
    └── config/package.json   # @openboard/config: tsconfig base, sin scripts
```

Cada workspace declara sus dependencias y scripts. API y web dependen de `@openboard/shared: "*"`; ambos y `shared` declaran `@openboard/config` como dependencia de desarrollo.

## 2. Qué hace npm Workspaces

La raíz declara:

```json
"workspaces": ["apps/*", "packages/*"]
```

Una instalación desde la raíz resuelve el conjunto de dependencias y enlaza los paquetes internos, por ejemplo:

```text
node_modules/@openboard/api    -> ../../apps/api
node_modules/@openboard/web    -> ../../apps/web
node_modules/@openboard/shared -> ../../packages/shared
node_modules/@openboard/config -> ../../packages/config
```

Así se importa `@openboard/shared` sin publicarlo en npm. npm eleva dependencias a `node_modules` raíz cuando puede (_hoisting_), pero **también puede crear `node_modules` dentro de los workspaces**, por ejemplo para resolver versiones incompatibles. Tener un lockfile común no implica que toda dependencia tenga una única copia física.

Usar `npm install` para desarrollar o modificar dependencias; usar `npm ci` para reproducir el lockfile, como hace CI. Los paquetes deben declarar lo que consumen aunque alguna dependencia ya sea accesible por hoisting.

## 3. Qué hace Turborepo

`npm run build` en la raíz ejecuta `turbo run build`. Turbo descubre los workspaces y scripts, construye su grafo a partir de los manifiestos, ordena tareas y permite ejecutar ramas independientes en paralelo. También reutiliza logs y salidas de tareas exitosas cuando su hash no cambió. No instala dependencias ni arranca Docker.

```mermaid
flowchart LR
  C["@openboard/config: tsconfig, sin build"] -. "configuración" .-> S["@openboard/shared:build"]
  S --> A["@openboard/api:build"]
  S --> W["@openboard/web:build"]
```

`config` participa como dependencia aunque no tenga una tarea ejecutable. API y web pueden compilarse en paralelo después de `shared`.

### Tareas configuradas

Fragmento de [turbo.json](../turbo.json); las variables globales se explican en la sección siguiente:

```json
{
  "globalDependencies": [".env"],
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**", "!.next/cache/**"]
    },
    "dev": { "cache": false, "persistent": true },
    "lint": { "dependsOn": ["^build"] },
    "typecheck": { "dependsOn": ["^build"] },
    "test": { "dependsOn": ["^build"] }
  }
}
```

`^build` significa «ejecutar primero el build de mis dependencias internas». Para API y web prepara `shared`; no significa compilar primero el propio workspace. `lint`, `typecheck` y `test` también requieren ese build porque consumen sus declaraciones y/o JavaScript.

`outputs` incluye artefactos de producción (`dist` y `.next`, excluyendo `.next/cache`). Las tareas de calidad también pueden reutilizar caché, pero no declaran artefactos propios como reportes de cobertura. `dev` queda sin caché y es persistente: sus procesos siguen observando archivos.

Estas relaciones se contrastaron con la [documentación oficial del grafo de tareas](https://turborepo.dev/docs/core-concepts/package-and-task-graph).

### Entorno y caché

`globalDependencies: [".env"]` hace que el contenido del `.env` raíz participe en el hash global. `globalEnv` declara `NODE_ENV`, URLs/puertos de aplicaciones, auth, PostgreSQL, Redis, S3 y SMTP; sus valores también pueden invalidar la caché y se permiten en el entorno de las tareas.

**Turbo no carga el archivo `.env` por declararlo en `globalDependencies`.** Lo cargan NestJS, Next.js, Prisma y el helper web mediante mecanismos propios. Si se introduce una variable necesaria para procesos ejecutados por Turbo, hay que revisar también `globalEnv`, no solo `.env.example`. Ver la [documentación oficial de caché](https://turborepo.dev/docs/crafting-your-repository/caching).

La caché local se conserva en `.turbo`; también hay logs por workspace. No se observa configuración de caché remota en el repositorio y las ejecuciones de esta revisión reportaron `Remote caching disabled`. Un resultado `cache hit` puede restaurar artefactos y mostrar logs anteriores sin ejecutar de nuevo el compilador o test.

## 4. Scripts de cada workspace

| Tarea                   | shared                          | API                            | Web                               |
| ----------------------- | ------------------------------- | ------------------------------ | --------------------------------- |
| `build`                 | `tsc -p tsconfig.json`          | `nest build`                   | `next build`                      |
| `dev`                   | `tsc -p tsconfig.json --watch`  | `nest start --watch`           | `next dev --port 3000`            |
| `typecheck`             | `tsc -p tsconfig.json --noEmit` | `tsc --noEmit`                 | `tsc --noEmit`                    |
| `lint`                  | `eslint src`                    | `eslint src prisma`            | `eslint src`                      |
| `test`                  | `vitest run`                    | `vitest run`                   | `vitest run`                      |
| Ejecución de producción | Paquete consumido por las apps  | `start:prod`: `node dist/main` | `start`: `next start --port 3000` |

`@openboard/config` no tiene scripts. La raíz ofrece `dev`, `build`, `lint`, `typecheck` y `test` mediante Turbo; `db:*` delegan directamente a API y `docker:*` ejecutan Compose. No hay un `start` raíz ni tareas de Turbo para migraciones, generación de Prisma o seed.

## 5. Dos preparaciones necesarias: shared y Prisma

`@openboard/shared` expone `main`, `types` y `exports` desde `dist`. `transpilePackages` de Next.js no cambia esa ruta pública ni elimina la necesidad de generarla.

```bash
# Desde la raíz: preparar el paquete compartido
npm run build --workspace=@openboard/shared

# Preparar el cliente Prisma local, ignorado por Git
npm run db:generate
```

Prisma genera en `apps/api/src/generated/prisma`, usado por el backend. No forma parte de las salidas declaradas de `build` en Turbo; una restauración de caché no reemplaza `db:generate` en un checkout limpio.

La tarea `dev` **no tiene `dependsOn: ["^build"]`**. `npm run dev` inicia los watchers en paralelo, incluido el de `shared`, pero no espera su primera compilación antes de iniciar las apps. Preparar `shared` una vez evita esa carrera. Las comprobaciones de existencia de carpetas del Makefile no garantizan que sus contenidos estén actualizados después de modificar el schema o el código compartido.

## 6. Receta desde un checkout limpio

Ejecutar en la raíz, con Node/npm y Docker disponibles. Crear `.env` a partir de la plantilla si todavía no existe y revisar sus valores; no sobrescribir un entorno local ya configurado.

```bash
cp .env.example .env
npm ci

# Levantar infraestructura y esperar a PostgreSQL
make infra

# Generación, migraciones versionadas y datos de ejemplo
npm run db:generate
make db-migrate-deploy
npm run db:seed

# Preparar shared explícitamente antes de arrancar watchers
npm run build --workspace=@openboard/shared
npm run dev
```

El seed ya compila `shared`; el build explícito deja visible el requisito y es útil si se omite el seed. `make infra` ejecuta Compose y espera `pg_isready`; sin Make se puede usar `npm run docker:up` y esperar a que PostgreSQL esté listo antes de aplicar migraciones.

La migración inicial ya está versionada, por lo que `migrate deploy` permite reproducirla sin crear otra. Para modificar el esquema durante desarrollo, usar `make db-migrate NAME=nombre_del_cambio`. Para prototipos desechables existe `npm run db:push`, que sincroniza el schema sin crear ni registrar una migración; no debe mezclarse con el flujo de migraciones sin revisar el estado de la BD.

El atajo `make bootstrap` hace instalación, infraestructura, generación, **db push** y seed; no aplica las migraciones versionadas. Necesita `.env` previamente y conviene ejecutarlo sin `-j`, ya que sus prerrequisitos no expresan un orden seguro para ejecución paralela.

## 7. Trabajo diario y arranque por aplicación

| Comando desde la raíz            | Comportamiento actual                                                                                                                  |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `make dev`                       | Instala si falta `node_modules`, inicia infraestructura, genera Prisma si falta su carpeta, compila shared e inicia todos los watchers |
| `make front`                     | Compila shared si falta `dist` e inicia Next.js                                                                                        |
| `make back`                      | Genera Prisma y compila shared si faltan sus carpetas; inicia NestJS                                                                   |
| `make infra` / `make infra-down` | Inicia infraestructura y espera PostgreSQL / detiene contenedores                                                                      |
| `make infra-ps`                  | Estado de contenedores                                                                                                                 |
| `make infra-logs` / `make logs`  | Logs de infraestructura; `logs` es el alias presente en el árbol de trabajo revisado                                                   |
| `make check`                     | Lint, tipos, tests y build; ejecutar sin `-j` si se desea esa secuencia                                                                |

`make dev` no crea `.env`, aplica el schema ni carga seed. `make back` tampoco levanta Docker. API requiere PostgreSQL disponible porque conecta al arrancar; Redis es necesario para que el health sea `ok`, mientras RustFS/Mailpit aún no participan en los flujos funcionales. La web puede arrancar sola: la home muestra que no conecta con la API y las rutas de organización redirigen si no resuelven acceso.

### Selección con Turbo

```bash
# Seleccionar un workspace
npx turbo run dev --filter=@openboard/api
npx turbo run dev --filter=@openboard/web

# Incluir los workspaces de los que depende la web: shared y config
npx turbo run dev --filter='@openboard/web...'

# Construir API: su ^build prepara shared
npx turbo run build --filter=@openboard/api
```

El filtro simple selecciona ese paquete; **no inicia el watcher de shared**. El sufijo `...` incluye dependencias en la selección, pero no establece un orden inicial entre watchers, ni agrega la API como dependencia de la web. La dependencia HTTP entre web/API no está en el grafo npm. Ver [selección de tareas en Turbo](https://turborepo.dev/docs/crafting-your-repository/running-tasks).

### Ejecución directa con npm

```bash
npm run dev --workspace=@openboard/api
npm run dev --workspace=@openboard/web

# En otra terminal si se modifica shared
npm run dev --workspace=@openboard/shared
```

También se puede ejecutar `npm run dev` desde cada carpeta. Al omitir Turbo se omiten sus dependencias de tarea y caché; preparar shared y Prisma sigue siendo responsabilidad del flujo local. Un `npm run build --workspace=@openboard/api` directo tampoco compila shared automáticamente.

## 8. Base de datos y migraciones

| Comando                                    | Función                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `npm run db:generate` / `make db-generate` | Genera el cliente tipado; no cambia la BD                                         |
| `npm run db:migrate`                       | Ejecuta `prisma migrate dev` directamente; no encadena generación                 |
| `make db-migrate NAME=add_feature`         | Genera cliente y ejecuta `migrate dev --name add_feature`                         |
| `make db-migrate-deploy`                   | Aplica migraciones existentes; no genera cliente ni seed                          |
| `make db-migrate-status`                   | Consulta estado de migraciones                                                    |
| `npm run db:push`                          | Sincroniza schema sin migraciones; no encadena generación                         |
| `make db-push`                             | Genera cliente y luego sincroniza schema                                          |
| `npm run db:seed`                          | Compila shared y ejecuta `tsx prisma/seed.ts`                                     |
| `make db-seed`                             | Genera cliente y luego ejecuta seed                                               |
| `make db-studio`                           | Abre Prisma Studio                                                                |
| `make db-migrate-reset`                    | Reinicia la BD y reaplica migraciones; operación destructiva, sin seed automático |

Prisma 7 eliminó la generación/seed automáticos de esos flujos. Tras cambiar el schema, volver a generar el cliente; tras resetear, ejecutar seed explícitamente si se necesitan datos de ejemplo. La descripción de `db-migrate-reset` en el Makefile todavía dice «+ seed», pero su receta no ejecuta ese paso. `shared-build` está declarado en `.PHONY`, aunque no tiene receta: para compilar shared usar el comando npm de la sección 5.

[prisma.config.ts](../apps/api/prisma.config.ts) define schema, directorio de migraciones, seed y URL del datasource. Carga `.env` con `process.loadEnvFile`; ya no se usan los antiguos comandos `dotenv -e ../../.env`. El comando raíz de seed compila shared; invocar directamente `prisma db seed` usa el seed configurado y requiere shared preparado.

Referencia: [cambios oficiales de Prisma ORM 7](https://www.prisma.io/docs/orm/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7).

## 9. Infraestructura, entorno y puertos

Compose inicia PostgreSQL 16, Redis 7, **RustFS compatible con S3**, Mailpit y dos tareas auxiliares para permisos/bucket S3. Los nombres `MINIO_API_PORT` y `MINIO_CONSOLE_PORT` se conservan en `.env`, pero el proveedor actual es RustFS. Los volúmenes mantienen datos entre reinicios; `docker compose down` no los borra por defecto.

| Servicio             | Puerto por defecto            |
| -------------------- | ----------------------------- |
| Web                  | 3000                          |
| API / Swagger        | 4000 (`/api/v1`, `/api/docs`) |
| PostgreSQL / Redis   | 5432 / 6379                   |
| RustFS API / consola | 9000 / 9001                   |
| Mailpit SMTP / UI    | 1025 / 8025                   |

`API_PORT` configura NestJS. Los scripts Next.js fijan 3000, por lo que cambiar `WEB_PORT` en `.env` no basta: se debe ajustar la invocación y mantener `WEB_URL` coherente con el origen permitido. El tráfico servidor web → API usa `API_URL`; `NEXT_PUBLIC_API_URL` no se consume actualmente.

Si se cambia el puerto publicado de PostgreSQL, Redis o S3, actualizar también `DATABASE_URL`, `REDIS_URL` o `S3_ENDPOINT` según corresponda. Las URLs con `localhost` son apropiadas para apps ejecutadas en el host; no constituyen una configuración para contenerizar las aplicaciones.

## 10. Calidad y CI

```bash
npm run lint
npm run typecheck
npm run test
npm run build

# Ver qué tareas ejecutaría Turbo sin lanzarlas
npx turbo run build --dry=json
```

La [CI](../.github/workflows/ci.yml) instala con `npm ci`, genera Prisma y ejecuta esas cuatro verificaciones en orden. No provisiona BD/Redis, ejecuta migraciones ni publica aplicaciones. Los tests actuales son 45 casos en 11 archivos, principalmente unitarios.

En la revisión documental, lint, tipos y tests finalizaron correctamente mediante caché. El build de API/shared se restauró de caché; el build web encontró una restricción del entorno al abrir un puerto local desde Turbopack (`Operation not permitted`), también al reintentar con permisos ampliados. No se validó un arranque completo contra servicios reales.

## 11. Diagnóstico rápido

| Síntoma                                | Qué comprobar                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| No se resuelve `@openboard/shared`     | Instalación raíz y `npm run build --workspace=@openboard/shared`                           |
| Falta `generated/prisma/client`        | `npm run db:generate`; regenerar también después de modificar schema                       |
| Falla el arranque de NestJS            | `.env`, secreto mínimo de 16 caracteres, URL de BD y PostgreSQL disponible                 |
| API responde `degraded`                | Cuerpo `/api/v1/health`; PostgreSQL y Redis se comprueban por separado                     |
| Web no llega a la API                  | API iniciada y `API_URL` correcto, sin agregar `/api/v1` porque el helper lo añade         |
| Cambio en shared no se refleja         | Mantener su watcher o reconstruir; `make front/back` solo miran si existe `dist`           |
| Cambiar `WEB_PORT` no cambia Next.js   | Scripts web usan `--port 3000`                                                             |
| Build de Next falla al abrir un puerto | Permisos de procesos/red del entorno; no atribuir ese error automáticamente al código      |
| Seed falla tras clonar o resetear      | Generación de Prisma, migraciones aplicadas y seed explícito; no es automático en Prisma 7 |

Al cambiar dependencias internas, tareas, variables, schema o servicios, mantener alineados manifiestos, lockfile, `turbo.json`, `.env.example`, Makefile y estos documentos.
