.DEFAULT_GOAL := help

.PHONY: help dev front back logs infra infra-down infra-logs infra-ps \
	shared-build install bootstrap \
	db-generate db-migrate db-migrate-deploy db-migrate-status db-migrate-reset db-push db-seed db-studio \
	lint typecheck test build check

# ==============================================================================
# Ayuda
# ==============================================================================
help: ## Muestra todos los comandos disponibles
	@printf "\n\033[1mOpenBoard — Comandos Make\033[0m\n\n"
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@printf "\n\033[2mEjemplo migración con nombre: make db-migrate NAME=init_schema\033[0m\n\n"

# ==============================================================================
# Ejecución principal (Todo, Front, Back, Infraestructura)
# ==============================================================================
dev: ## Inicia TODO: dependencias, infraestructura Docker, paquete shared, backend (:4000) y frontend (:3000)
	@test -d node_modules || npm install
	@$(MAKE) infra
	@test -d apps/api/src/generated/prisma || npm run db:generate
	@npm --workspace=@openboard/shared run build
	npm run dev

front: ## Inicia SOLO el frontend Next.js (:3000) (compila @openboard/shared si falta)
	@test -d packages/shared/dist || npm --workspace=@openboard/shared run build
	npm --workspace=@openboard/web run dev

back: ## Inicia SOLO el backend NestJS (:4000) (genera Prisma Client y compila shared si faltan)
	@test -d apps/api/src/generated/prisma || npm run db:generate
	@test -d packages/shared/dist || npm --workspace=@openboard/shared run build
	npm --workspace=@openboard/api run dev

infra: ## Inicia SOLO la infraestructura local con Docker Compose (Postgres, Redis, MinIO, Mailpit)
	docker compose up -d
	@printf "Esperando a que PostgreSQL esté listo..."
	@until docker compose exec -T postgres pg_isready -U $${POSTGRES_USER:-openboard} -d $${POSTGRES_DB:-openboard} >/dev/null 2>&1; do \
		printf "."; \
		sleep 1; \
	done
	@printf " OK\n"

infra-down: ## Detiene los contenedores de infraestructura local
	docker compose down

logs: infra-logs ## Muestra logs en vivo de la infraestructura Docker (alias de infra-logs)

infra-logs: ## Muestra logs en vivo de la infraestructura Docker
	docker compose logs -f

infra-ps: ## Muestra el estado de los contenedores Docker
	docker compose ps

# ==============================================================================
# Setup inicial
# ==============================================================================
install: ## Instala las dependencias del monorepo
	npm install

bootstrap: install infra db-generate db-push db-seed ## Bootstrap inicial completo (install + infra + schema + seed)

# ==============================================================================
# Base de datos y Migraciones (Prisma)
# ==============================================================================
db-generate: ## Genera el cliente tipado de Prisma
	npm run db:generate

db-migrate: db-generate ## Crea y aplica una migración en desarrollo (ej: make db-migrate NAME=add_sprints)
	npm --workspace=@openboard/api exec -- prisma migrate dev $(if $(NAME),--name $(NAME),)

db-migrate-deploy: ## Aplica migraciones pendientes (modo producción / CI)
	npm --workspace=@openboard/api exec -- prisma migrate deploy

db-migrate-status: ## Consulta el estado actual de las migraciones
	npm --workspace=@openboard/api exec -- prisma migrate status

db-migrate-reset: ## Reinicia la base de datos y reaplica migraciones + seed (¡destructivo!)
	npm --workspace=@openboard/api exec -- prisma migrate reset

db-push: db-generate ## Sincroniza schema.prisma directo contra Postgres sin crear archivo de migración
	npm run db:push

db-seed: db-generate ## Carga datos iniciales (compila shared + ejecuta prisma/seed.ts)
	npm run db:seed

db-studio: ## Abre Prisma Studio para explorar la base de datos en el navegador
	npm --workspace=@openboard/api exec -- prisma studio

# ==============================================================================
# Calidad y Build
# ==============================================================================
lint: ## Ejecuta ESLint estricto en todo el monorepo
	npm run lint

typecheck: ## Ejecuta verificación de tipos TypeScript en todo el monorepo
	npm run typecheck

test: ## Ejecuta todos los tests unitarios con Vitest
	npm run test

build: ## Compila shared, backend y frontend para producción
	npm run build

check: lint typecheck test build ## Ejecuta lint + typecheck + test + build
