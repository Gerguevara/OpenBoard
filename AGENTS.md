# Repository Guidelines

## Project Structure & Module Organization

OpenBoard is a TypeScript monorepo using npm workspaces and Turborepo.

- `apps/api/src/`: NestJS feature modules, controllers, services, guards, and DTOs. Prisma schema, migrations, and seed live in `apps/api/prisma/`.
- `apps/web/src/`: Next.js App Router pages in `app/`, Server Actions in `actions/`, reusable UI in `components/`, and helpers in `lib/`. Global styles live in `app/globals.css`.
- `packages/shared/src/`: shared contracts, enums, permissions, hierarchy, and ranking utilities; export public APIs through `index.ts`.
- `packages/config/`: shared TypeScript configuration.
- `docs/` and `plans/`: architecture documentation and implementation plans.

Tests are colocated with source. Follow additional instructions in `apps/web/AGENTS.md` when editing the frontend.

## Build, Test, and Development Commands

Use Node.js 24 (CI version; minimum 22.12), npm 11.6.1, and Docker Compose. Copy `.env.example` to root `.env` before setup.

- `make bootstrap`: install dependencies, start infrastructure, generate Prisma, push the schema, and seed local data.
- `make dev`: start infrastructure, build shared code, and launch web on port 3000 and API on port 4000.
- `make front` / `make back`: run one application.
- `make lint`, `make typecheck`, `make test`, `make build`: run the corresponding monorepo tasks.
- `make check`: run all four quality checks; generate Prisma first with `make db-generate` on a fresh checkout.
- `make db-migrate NAME=add_sprints`: create and apply a development migration.

## Coding Style & Naming Conventions

Use two-space indentation, LF endings, and final newlines; Makefile recipes require tabs. Match existing single quotes and semicolons. TypeScript is strict; ESLint rejects explicit `any`. Prettier is installed, but no formatting script is configured.

Use kebab-case filenames, PascalCase classes/components, and camelCase functions/variables. Follow suffixes such as `.service.ts`, `.controller.ts`, `.dto.ts`, and `.actions.ts`.

## Testing Guidelines

Use Vitest with colocated `*.spec.ts` files. Cover behavior changes, validation failures, permissions, and error paths; mock external dependencies in unit tests. Run `make test` or `npm --workspace=@openboard/api test`. No coverage threshold is configured.

## Commit & Pull Request Guidelines

Follow the predominant history style: `feat:`, `fix:`, `docs:`, or `chore:`, with optional scope, such as `fix(auth): enforce session expiry`.

PRs should describe behavior changes, link relevant issues, list validation performed, and include screenshots for UI changes. Include database migrations when changing persisted schemas. Ensure CI lint, typecheck, tests, and build pass. Keep secrets in ignored `.env` files; update `.env.example` for new configuration.
