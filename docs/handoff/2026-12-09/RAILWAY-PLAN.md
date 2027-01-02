# Kiln on Railway: deploy plan (2026-12-10)

The owner decided on 2026-12-10 that the Railway deploy of Kiln comes before the other work.
This plan puts the Kiln server and its Postgres on Railway, in the Railway project `kiln`.
Do the steps in order. Do not start a step before the step before it is done.

## What is live now

| Part | Where | State |
|---|---|---|
| Auth worker `kiln-auth` | Railway project `kiln`, production | Live at `https://kiln-auth.ember-workbench.dev`. It was built from the branch of #66, which is not merged. |
| PWA and site | GitHub Pages, `https://joegaudet.com/kiln/` | Live. It uses only the auth worker. |
| Kiln server (Tracker WI-4, WI-26) | Not deployed | The code is only on the release branch #52 (`server/`). It has `server/Dockerfile` and `server/compose.yaml`. |
| Vercel project `kiln-auth` | Vercel | Kept as a fallback. Delete it only when the owner says so. |

## Facts that the plan must obey

- The server reads `KILN_DATABASE_URL` and finds the provider from the host (`packages/db/src/config.ts`). It knows Neon and Supabase. Any other host is `Postgres`, with TLS on by default.
- The Railway private network (`*.railway.internal`) has no TLS. The public proxy (`*.proxy.rlwy.net`) has TLS.
- The policy of the PWA (`contentSecurityPolicy` in `packages/web/src/pwa-build.ts`) gives `connect-src` to GitHub and one server origin only. A tracker server on a second origin is blocked until the policy lists it.
- The PWA reads the server from `KILN_TRACKER_SERVER` at build time (`app/config/environment.js`). `pages.yml` does not set it now.
- The server runs the migrations before it opens its port. `GET /health` gives the last migration.

## Steps

### R1. Code (draft PR, stacked on #52, TDD)

1. Add `DatabaseProvider.Railway` for hosts that end in `.railway.internal`, with TLS off. Write the test of `config.ts` first and see it fail.
2. Add `server/railway.json`: the Dockerfile builder (`server/Dockerfile`), the watch paths `server/**` and `packages/**`, and the health check `GET /health`.
3. Add `server/railyard.json`: the services `postgres` and `kiln-server`, with no secret. Copy the pattern of `worker/railyard.json`.
4. Make `contentSecurityPolicy` take the auth server and the tracker server. Write the test first.
5. Set `KILN_TRACKER_SERVER: https://kiln-api.ember-workbench.dev` in the two build jobs of `pages.yml`.
6. Run the gate: `volta run --node 24.11.1 pnpm gate`. Push the branch and open a draft PR.

### R2. Railway services (owner approves first)

1. Add a Postgres 17 service with a volume to the project `kiln`.
2. Add the service `kiln-server` from `joegaudet/kiln`. Use the branch of R1 until #52 merges, then `main`. Set the config path to `/server/railway.json` in the dashboard, because Railyard cannot set it.
3. Set these keys. A generated secret goes only into Railway, never into a file.
   - `KILN_DATABASE_URL=${{Postgres.DATABASE_URL}}` (the private URL).
   - `KILN_ALLOWED_ORIGINS=https://joegaudet.com,kiln://app`
   - `KILN_OWNERS=joegaudet`
   - `CRON_SECRET`, `KILN_GITHUB_WEBHOOK_SECRET`, `KILN_WEBHOOK_KEY`: new random values.
   - The keys of the flag sources stay empty. A source with no key is off.
4. Deploy. The log must show the migrations, then the port.

### R3. Domain

1. Add the custom domain `kiln-api.ember-workbench.dev` to `kiln-server`.
2. Add the CNAME and the `_railway-verify` TXT record, with the same method as `kiln-auth.ember-workbench.dev`.
3. Wait for a valid certificate.

### R4. Smoke check

1. `GET https://kiln-api.ember-workbench.dev/health` gives 200 and the last migration.
2. `POST /session` with the owner's `gh auth token` gives a session. A bad token gives 401.
3. A call from an origin that is not in the list gets no CORS header.
4. The Dovetail socket `GET /dovetail/ws` accepts a session of a team member, and refuses others.

### R5. Release and cutover

1. The release script `~/dev/ship-ladders-tracker.sh` merges #52. Add #66 and the R1 PR to it, so the worker and the server come from `main`.
2. After the merge, point `kiln-auth` and `kiln-server` at `main`.
3. `pages.yml` builds the PWA with the tracker server. Sign in at `https://joegaudet.com/kiln/app/` and open Issues.
4. #67 (Railway PR environments) waits for the release of `@railyard-ts/core`.

## Cost

Railway Pro is already paid. Postgres is about $5 a month, and `kiln-server` is about $3 to $5 a month.

## After the deploy: the three-pane work

These follow the answers of the owner to decisions 16 to 19 of `HANDOFF.md`.

- **TP-12, Graph board (decision 18).** Draw three Graph board options on the canvas. The owner picks one, then the demo matches it.
- **TP-13, Joinery app shell (decision 19).** The sidebar is 314 px. Build the three panes on the Joinery app shell, with bars that the user can resize and stow (Joinery `Resizable` and the `Sidebar` with `collapsible`). Keep the width and the stowed state in the preferences.
- #69 stays a draft until TP-12 and TP-13 are done.
