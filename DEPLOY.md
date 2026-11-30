# Deploying evaldaily

evaldaily runs on Cloudflare's free plan: one Worker serves both the site and `/api/*`, and a D1 database holds
the puzzles, guesses and stats.

- Live URL: https://evaldaily.com (also https://www.evaldaily.com and the original
  https://evalio.evalio-api.workers.dev). The domain was bought through Cloudflare Registrar.
- Worker: `evalio`. D1 database: `evalio` (its id is in `apps/api/wrangler.jsonc`).

All commands run from the repo root unless noted. `make` targets are listed in brackets; on Windows without
`make`, run the command shown instead.

## One-time setup (already done)

1. Log in to Cloudflare: `cd apps/api && pnpm exec wrangler login`.
2. Create the database: `pnpm exec wrangler d1 create evalio`, then put the printed `database_id` into
   `apps/api/wrangler.jsonc`.
3. Deploy once (see below). Then set `url` in `site.config.ts` to the printed `*.workers.dev` address and deploy
   again. The share text links to this URL and the API only accepts browser requests from it.

A brand-new `workers.dev` subdomain can take a few minutes before HTTPS works.

## Deploy the code  [`make deploy`]

```sh
pnpm -r test                                   # unit + API tests
pnpm --filter @evalio/web build                # builds apps/web/dist
cd apps/api
pnpm exec wrangler d1 migrations apply DB --remote
pnpm exec wrangler deploy
```

Migrations only apply once each, so running them on every deploy is safe.

## Monthly routine: next month's puzzles

Do this at least a few days before the month starts. Example for January 2027:

1. **Generate** (Docker, about 30–90 minutes, resumable; keep the laptop awake and plugged in):
   `MSYS_NO_PATHCONV=1 docker compose run --rm pipeline generate --month 2027-01`  [`make generate MONTH=2027-01`]
   It writes `pipeline/output/2027-01.json`, `.sql` and `-preview.html`. These contain answers and are
   gitignored. Never commit or share them.
2. **Review** `pipeline/output/2027-01-preview.html` in a browser.
3. **Load** it into the live database:
   `cd apps/api && pnpm exec wrangler d1 execute DB --remote --file ../../pipeline/output/2027-01.sql`
   [`make seed-remote MONTH=2027-01`]
4. **Check**: on the 1st, the site shows puzzle #N. Until then, the API refuses dates more than a day ahead,
   so answers stay hidden.

Notes:
- The seed SQL deletes and re-inserts that month's puzzles. Run it **before** the month starts. Once a day has
  guesses, re-seeding that day fails on purpose, so stats can't be orphaned.
- Each month's games and positions are excluded from later months automatically, as long as earlier months'
  JSON files stay in `pipeline/output/`. Keep them (back them up somewhere private).

## Switching to a custom domain

1. Add the domain to Cloudflare, then in the dashboard go to Workers & Pages → `evalio` → Settings →
   Domains & Routes → Add custom domain.
2. Set `url` in `site.config.ts` to the new address (and `name`, if it changes).
3. Deploy. Nothing else hard-codes the name or URL.

## Checks after a deploy

```sh
curl https://<site>/api/health                         # {"ok":true,...,"db":"ok"}
curl "https://<site>/api/daily?date=<today UTC>"       # 200 with 5 positions (or 404 before launch)
curl "https://<site>/api/daily?date=<a week ahead>"    # 403: future days are locked
curl "https://<site>/api/daily?date=<a past day>"      # 200: the archive (any day from launch on)
```

Optional and free: Cloudflare Web Analytics (cookieless). Turn it on from the dashboard.
