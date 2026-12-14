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

## Daily answers video (TikTok)

A 1080×1920, 30 fps, ~47 s MP4 explaining one day's boards. It contains answers, so it is written to
`pipeline/output/videos/` (gitignored). Post it once the day is over.

1. **Notes**: write `pipeline/output/<month>-notes.json`, one entry per position id:
   `{ "head": "…<br><em>…</em>", "sub": "≤ ~115 chars", "arrows": [["e2","e4","g"]], "highlights": ["d6"] }`.
   `head` and `sub` may use `<em>` (green), `<span class="r">` (red) and `<br>`. Base every claim on what the board
   and the PV actually show. The renderer refuses to start if a position has no notes or a note doesn't fit the frame.
   - Facts to write from (material, castling, loose pieces, passed pawns, what each PV move takes):
     `docker compose run --rm pipeline notes-facts --month 2026-12 --from 2026-12-07 --to 2026-12-07`
   - Check the file (first green arrow = best move, other green arrows in the PV, red arrows = real attacks,
     no missing positions): `docker compose run --rm pipeline notes-check --month 2026-12`
2. **Render** (Docker, about 2–3 minutes):
   `docker compose run --rm --build video --date 2026-12-07`  [`make video DATE=2026-12-07`]
   Add `--label yesterday` or `--label dated` (`LABEL=…`) to override the default, which is "yesterday" when the
   date is yesterday in America/Toronto and "dated" otherwise.
   Output: `pipeline/output/videos/evaldaily-day7-dec7-answers.mp4`.

### From your phone (GitHub Actions, emailed to you)

GitHub app → the evaldaily repo → Actions → **Answers video** → Run workflow. Leave the date blank for
yesterday (Toronto time), or type one. About 5 minutes later the MP4 arrives by email. If it fails, GitHub
notifies you and the run's log says why (usually: that month isn't in the vault, or a day has no notes).

The runner can't see `pipeline/output/`, so each month's positions and notes are committed **encrypted** in
`video/vault/`. After generating a month and writing its notes:
`bash video/vault.sh encrypt 2027-01`, then commit `video/vault/`. Re-run it whenever the notes change.

One-time setup (done once; the key lives in `~/.evaldaily-video-key`, back it up somewhere private):
- `bash video/vault.sh keygen`, then `gh secret set VIDEO_KEY < ~/.evaldaily-video-key`
- `gh secret set MAIL_ADDRESS` (your Gmail; sender and recipient)
- `gh secret set MAIL_APP_PASSWORD`: a Google app password (Google Account → Security → 2-Step Verification
  → App passwords), not your normal password.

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
