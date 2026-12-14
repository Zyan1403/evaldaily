# evaldaily task runner. Run from the repo root (WSL2 shell or Git Bash).
MONTH ?=

.PHONY: dev down test test-e2e typecheck lint generate preview fixture seed-local seed-dev seed-remote deploy video

dev:            ## start web (:5173) + api (:8787) in Docker
	docker compose up --build

down:
	docker compose down

test:           ## unit + api tests (JS) and pipeline tests (Docker)
	pnpm -r test
	docker compose run --rm --entrypoint pytest pipeline -q

test-e2e:       ## Playwright, desktop + mobile, against the dev fixture
	pnpm --filter @evalio/web e2e

typecheck:
	pnpm -r typecheck

lint: typecheck

generate:       ## make generate MONTH=2026-12  -> pipeline/output/2026-12.{json,sql} + preview (1-3 h, resumable)
	docker compose run --rm pipeline generate --month $(MONTH)

preview:        ## make preview MONTH=2026-12   -> pipeline/output/2026-12-preview.html
	docker compose run --rm pipeline preview --month $(MONTH)

fixture:        ## make fixture MONTH=2026-12   -> low-depth dev fixture in apps/api/fixtures (minutes)
	docker compose run --rm pipeline generate --month $(MONTH) --profile dev --out /fixtures --dev-day /fixtures/dev-day.json

seed-local:     ## make seed-local MONTH=2026-12 -> real month into the Docker dev DB (play it with ?date=2026-12-01)
	docker compose run --rm --no-deps api sh -c "cd apps/api && pnpm exec wrangler d1 migrations apply DB --local && pnpm exec wrangler d1 execute DB --local --file ../../pipeline/output/$(MONTH).sql"

seed-dev:       ## dev fixture month (apps/api/fixtures/dev-2026-12.sql) into the Docker dev DB
	docker compose run --rm --no-deps api sh -c "cd apps/api && pnpm exec wrangler d1 migrations apply DB --local && pnpm exec wrangler d1 execute DB --local --file fixtures/dev-2026-12.sql"

video:          ## make video DATE=2026-12-07 [LABEL=yesterday|dated] -> pipeline/output/videos/*.mp4 (contains answers)
	docker compose run --rm --build video --date $(DATE) $(if $(LABEL),--label $(LABEL))

seed-remote:    ## make seed-remote MONTH=2026-12 (M5)
	cd apps/api && pnpm exec wrangler d1 execute DB --remote --file ../../pipeline/output/$(MONTH).sql

deploy:         ## build the web app and deploy the Worker (M5)
	pnpm --filter @evalio/web build
	cd apps/api && pnpm exec wrangler d1 migrations apply DB --remote && pnpm exec wrangler deploy
