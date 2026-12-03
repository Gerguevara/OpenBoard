# Monorepo, npm Workspaces y Turborepo — cómo se levanta OpenBoard

> **Aclaración de nombres:** el proyecto usa **Turborepo** (`turbo`), no *Turbopack*. Se parecen en nombre (ambos son de Vercel) pero son cosas distintas:
> - **Turborepo** → orquestador de tareas para monorepos. **Es el que usamos.**
> - **Turbopack** → bundler de JavaScript (reemplazo de webpack) que está dentro de Next.js. No lo configuramos nosotros.

## 1. Por qué hay tantos `package.json`

Cada carpeta que es un "proyecto" tiene su propio `package.json`, igual que un proyecto Node normal:

```
OpenBoard/
├── package.json              ← RAÍZ: define los workspaces y los scripts globales
├── turbo.json                ← reglas de Turborepo
├── apps/
│   ├── api/package.json      ← @openboard/api   (NestJS)
│   └── web/package.json      ← @openboard/web   (Next.js)
└── packages/
    ├── shared/package.json   ← @openboard/shared (tipos y reglas compartidas)
    └── config/package.json   ← @openboard/config (tsconfig base)
```

Cada uno declara **sus propias dependencias y scripts**. Así `api` no carga React y `web` no carga NestJS.

## 2. Quién hace qué: dos herramientas distintas

| Herramienta | Responsabilidad |
|---|---|
| **npm workspaces** | **Instalar** y **enlazar** dependencias |
| **Turborepo** | **Ejecutar** scripts en el orden correcto, en paralelo y con caché |

### 2.1 npm workspaces (instalación)
En el `package.json` raíz:
```json
"workspaces": ["apps/*", "packages/*"]
```
Con esto, un solo `npm install` en la raíz:
1. Lee **todos** los `package.json` de los workspaces.
2. Instala todas las dependencias en **un único `node_modules` en la raíz** (se llama *hoisting*). Si `api` y `web` usan `typescript`, se instala una sola vez.
3. Crea **symlinks** para que los workspaces se vean entre sí:

```
node_modules/@openboard/api    -> ../../apps/api
node_modules/@openboard/web    -> ../../apps/web
node_modules/@openboard/shared -> ../../packages/shared
node_modules/@openboard/config -> ../../packages/config
```

Por eso `apps/api` puede hacer `import { ... } from '@openboard/shared'` sin publicarlo en npm: Node lo resuelve al symlink. En `apps/api/package.json` se declara como `"@openboard/shared": "*"`.

Solo hay **un** `package-lock.json` (en la raíz).

### 2.2 Turborepo (ejecución)
Turborepo **no instala nada**. Cuando corres `npm run build`, el script raíz ejecuta `turbo run build`, y Turbo:

1. Descubre los workspaces (los mismos que define npm).
2. Lee el `package.json` de **cada uno** buscando un script llamado `build`.
3. Construye el **grafo de dependencias** a partir de lo que cada `package.json` declara. Como `api` y `web` dependen de `@openboard/shared`, Turbo sabe que `shared` va primero.
4. Ejecuta los scripts en orden, **en paralelo** cuando no dependen entre sí.
5. Guarda el resultado en **caché** (`.turbo/`). Si nada cambió, repite los logs al instante (`cache hit`).

Así que **sí**: Turbo llama a los `package.json` de los demás proyectos; en realidad ejecuta *sus scripts*.

## 3. `turbo.json` explicado

```json
{
  "tasks": {
    "build":     { "dependsOn": ["^build"], "outputs": ["dist/**", ".next/**", "!.next/cache/**"] },
    "dev":       { "cache": false, "persistent": true },
    "lint":      { "dependsOn": ["^build"] },
    "typecheck": { "dependsOn": ["^build"] },
    "test":      { "dependsOn": ["^build"] }
  }
}
```

- **`"dependsOn": ["^build"]`** — el `^` significa *"primero haz `build` en mis dependencias"*. Para `api`, eso es construir `shared` antes. Es el corazón del orden.
- **`outputs`** — qué carpetas se guardan en caché.
- **`"cache": false`** — `dev` nunca se cachea (es un proceso vivo).
- **`"persistent": true`** — la tarea no termina (servidor en modo watch).

### ¿Por qué `shared` debe compilarse primero?
`@openboard/shared` apunta a su salida compilada:
```json
"main": "./dist/index.js",
"types": "./dist/index.d.ts"
```
Si `packages/shared/dist` no existe, `api` y `web` no encuentran los tipos. Por eso `lint`, `typecheck` y `test` dependen de `^build`.

## 4. Scripts: raíz vs. por workspace

| Comando (desde la raíz) | Qué hace |
|---|---|
| `npm install` | Instala TODO y crea los symlinks |
| `npm run dev` | `turbo run dev` → levanta `api`, `web` y `shared` (watch) a la vez |
| `npm run build` | `turbo run build` → construye todo en orden con caché |
| `npm run lint` / `typecheck` / `test` | Igual, sobre todos los workspaces |
| `npm run docker:up` | `docker compose up -d` (Postgres, Redis, MinIO, Mailpit) |
| `npm run db:*` | Delegan a `@openboard/api` (`--workspace`) |

Los scripts `db:*` no usan Turbo: usan `npm --workspace=@openboard/api run ...` para ejecutar un script de un workspace concreto.

## 5. ¿Se puede levantar solo uno? Sí

No tienes que levantar ambos a la vez. Tres formas:

### a) Con Turbo y `--filter`
```bash
npx turbo run dev --filter=@openboard/api    # solo la API (y lo que necesite)
npx turbo run dev --filter=@openboard/web    # solo la web
```

### b) Con npm workspaces directamente
```bash
npm run dev --workspace=@openboard/api
npm run dev --workspace=@openboard/web
```

### c) Desde la carpeta del proyecto
```bash
cd apps/api && npm run dev
cd apps/web && npm run dev
```

### Requisitos y dependencias reales entre ellos

| Situación | ¿Funciona? |
|---|---|
| Levantar **solo la API** | ✅ Sí. Necesita Docker (`npm run docker:up`) y la BD con esquema/seed. Se puede probar con Swagger o `curl` |
| Levantar **solo la web** | ⚠️ Arranca, pero la home muestra "No se pudo conectar con la API" porque `serverApiFetch` no llega a `:4000`. No se rompe: lo maneja con un mensaje |
| Levantar **ambos** | ✅ Experiencia completa |

### Detalle importante: construir `shared` primero
El script `dev` de `api` y `web` **no** tiene `dependsOn: ["^build"]` en `turbo.json`. Entonces, si nunca has construido `shared` (o borraste `dist`), antes de levantar solo uno haz:
```bash
npm run build --workspace=@openboard/shared
```
Una vez existe `packages/shared/dist`, ya puedes levantar la API o la web por separado. Si además cambias código en `shared` mientras desarrollas, corre en otra terminal `npm run dev --workspace=@openboard/shared` (usa `tsc --watch` y recompila solo).

> Con `npm run dev` en la raíz, Turbo ya arranca `shared` en modo watch junto a `api` y `web`, así que es lo más cómodo si trabajas en varios a la vez.

## 6. Receta completa desde cero

```bash
npm install              # 1. instala y enlaza workspaces
npm run docker:up        # 2. infraestructura local
npm run db:generate      # 3. cliente Prisma
npm run db:push          # 4. crea tablas
npm run db:seed          # 5. datos iniciales
npm run build --workspace=@openboard/shared   # 6. (opcional) por si levantas solo uno
npm run dev              # 7. api + web + shared en watch
```

## 7. Resumen mental

- **Muchos `package.json`** = cada proyecto describe sus propias dependencias y scripts.
- **npm workspaces** = un solo `npm install`, un solo `node_modules`, symlinks entre proyectos.
- **Turborepo** = ejecuta los scripts de cada `package.json` en el orden correcto, en paralelo y con caché.
- **Dependencias compartidas**: se instalan una vez en la raíz (hoisting); cada proyecto solo declara las que usa.
- **Puedes levantar uno solo** con `--filter` o `--workspace`; solo recuerda que `shared` debe estar compilado.
