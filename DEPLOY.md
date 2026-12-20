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
- `gh secret set MAIL_APP_PASSWORD`: a Google app password (https://myaccount.google.com/apppasswords),
  not your normal password.

### Drafts on YouTube, TikTok and Instagram

"Answers video" also takes a **caption** (blank = the standard one; `\n` = new line) and then:
- **YouTube:** uploads as **private**. Publish it in YouTube Studio (link in the run summary).
- **TikTok:** sends it to your **TikTok inbox** as a draft. Open the TikTok notification, paste the caption (it's in
  the email: TikTok's draft upload can't carry one) and post.
- **Instagram:** has no drafts, so nothing is posted until you run **Publish to Instagram** (GitHub app →
  Actions) for that date. It reuses the rendered video (kept 14 days) and its caption, or a new caption you type.

A platform is skipped until its secrets exist. Add secrets at GitHub → the repo → Settings → Secrets and variables
→ Actions → New repository secret (or `gh secret set NAME` and paste). Menus on these sites move around; the names
below were right in Dec 2026.

**0. A GitHub token so the workflow can save renewed logins** (TikTok and Instagram logins renew themselves):
github.com → your avatar → Settings → Developer settings → Personal access tokens → Fine-grained tokens →
Generate new token. Repository access: only `evaldaily`. Permissions: Repository → **Secrets: Read and write**.
Longest expiry allowed (put a reminder in your calendar to replace it). Save it as secret `SECRETS_PAT`.

**1. YouTube** (do this with the Google account that owns the channel):
1. https://console.cloud.google.com → project picker → New project → name it `evaldaily`.
2. APIs & Services → Library → search **YouTube Data API v3** → Enable.
3. Google Auth Platform (or "OAuth consent screen") → Get started: app name `evaldaily`, your email, audience
   **External**. Under Data access, add the scope `https://www.googleapis.com/auth/youtube.upload`.
   Under Audience, click **Publish app** so it's "In production". (In "Testing" the login dies after 7 days.)
4. Clients → Create client → type **Web application** → Authorized redirect URI:
   `https://developers.google.com/oauthplayground` → Create. Copy the **Client ID** and **Client secret**.
5. Open https://developers.google.com/oauthplayground → gear icon (top right) → tick **Use your own OAuth
   credentials** → paste the ID and secret.
6. In the left box type `https://www.googleapis.com/auth/youtube.upload` → **Authorize APIs** → sign in with the
   channel's account (pick the channel if asked). On "Google hasn't verified this app": Advanced → Go to evaldaily
   → Continue. That warning is normal for your own personal app.
7. Back in the playground click **Exchange authorization code for tokens** and copy the **Refresh token**.
8. Secrets: `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN`.

**2. Instagram:**
1. Instagram app → Settings → Account type and tools → **Switch to professional account** → **Creator** (free;
   any category, e.g. Games).
2. https://developers.facebook.com → log in with Facebook (register as a developer if asked) → My Apps →
   Create app → name `evaldaily` → use case for **Instagram** (manage content / "Instagram API") → create.
3. In the app: Instagram → **API setup with Instagram login** → Generate access tokens → **Add account** → log in
   with your Instagram and allow. If it asks, first add yourself under App roles → Roles → Instagram Tester and
   accept the invite in Instagram (Settings → Website permissions → Apps and websites → Tester invites).
4. Click **Generate token** next to your account and copy it (it starts with `IG`). Permissions it needs:
   `instagram_business_basic` and `instagram_business_content_publish`.
5. Secret: `IG_ACCESS_TOKEN`. The app can stay in Development mode for your own account. The token lasts 60 days
   and every "Answers video" run renews it, so keep running at least every ~50 days.

**3. TikTok:**
1. https://developers.tiktok.com → log in with your TikTok → Manage apps → **Connect an app** → individual.
   Fill in name `evaldaily`, an icon (`brand/`), category, description, website `https://evaldaily.com`.
   TikTok also asks for Terms of Service and Privacy Policy links and may ask you to verify the website.
2. **Add products**: **Login Kit** (Redirect URI `https://evaldaily.com/`) and **Content Posting API** (the
   upload/draft feature is enough; you don't need Direct Post). Scopes: `user.info.basic`, `video.upload`.
3. Submit the app for review. While waiting, use the **Sandbox** tab: create a sandbox, add your TikTok account
   as a target user, and use the sandbox's client key and secret for the steps below.
4. Log in once: open this in a browser, with your client key in place of `KEY`:
   `https://www.tiktok.com/v2/auth/authorize/?client_key=KEY&scope=user.info.basic,video.upload&response_type=code&redirect_uri=https%3A%2F%2Fevaldaily.com%2F&state=evaldaily`
   Approve. You land on evaldaily.com with `?code=…` in the address bar. Copy everything between `code=` and
   the next `&`.
5. Within a few minutes, in PowerShell (fill in KEY, SECRET and CODE):
   `curl.exe -s -X POST https://open.tiktokapis.com/v2/oauth/token/ -H "Content-Type: application/x-www-form-urlencoded" -d "client_key=KEY&client_secret=SECRET&code=CODE&grant_type=authorization_code&redirect_uri=https%3A%2F%2Fevaldaily.com%2F"`
   Copy the `refresh_token` value from the reply.
6. Secrets: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REFRESH_TOKEN`. When the app is approved, repeat
   steps 4–6 with the production key and secret (sandbox ones stop working there).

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
