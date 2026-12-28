# Kiln: Benchdog admin API, dashboard and Benchdog Authz on Railway (2026-12-11)

## Goal

`kiln-server` on Railway serves the Benchdog admin API and the dashboard. All access checks of
Kiln go through Benchdog Authz (`@benchdog-ts/authz`): the dashboard permissions of ADR 0105 and
Kiln's own route guards (owners, team admins, members, guests, agents). Kiln dogfoods the SDK. Kiln's flag features (Operate, `GET /flags`, metrics, cycles,
the Benchdog hook) then work against a real Benchdog.

## Facts (checked 2026-12-11)

- Benchdog 0.7.0 is on npm (`admin-api`, `hono`, `kysely`, `dashboard`, `core`, `authz`).
- `kiln-server` runs `feat/joe/server-railway` (kiln#73, base `release/joe/kiln-tracker-ladders`)
  by `railway up`. It is Hono + Kysely on Railway Postgres. The public URL is
  https://kiln-api.ember-workbench.dev.
- Kiln calls Benchdog over HTTP: `KILN_BENCHDOG_URL` + `Bearer KILN_BENCHDOG_TOKEN`
  (`packages/flags/src/config.ts`, `server/src/benchdog.ts`). Neither is set on Railway.
- Kiln sessions are bearer tokens (`findSession`). The Benchdog dashboard uses same-origin
  cookies (`credentials: 'same-origin'`).
- Kiln team roles: `TeamRole` Admin, Member, Guest (`server/src/members.ts`). Owners are `KILN_OWNERS`.
- The GitHub App `kiln-github` has the web-flow secret (`KILN_CLIENT_ID`, `KILN_CLIENT_SECRET`
  in `~/.config/kiln/app.json`). The worker uses them; `kiln-server` does not have them.

## Decisions (defaults, no question asked)

- D1 Host: mount in `kiln-server`, not a new Railway service.
- D2 Store: `KyselyStore` + `KyselyMetricStore` on the same Postgres; run `benchdogMigrations`
  and `metricMigrations` from Kiln's migration runner (`server/src/migrate.ts`).
- D3 Authz (option B, chosen by the owner 2026-12-11): `createAuthz` with `memoryEngine(policy)`
  and the store `pgAuthzStore(drizzle(pool))` of `@benchdog-ts/authz-drizzle` on the same `pg`
  pool as Kysely. Drizzle is used only for the Authz store. A Kiln migration runs
  `AUTHZ_TABLES_SQL` (no drizzle-kit). Mount `authzAdmin()` as the `authz` option of the admin
  API, so the dashboard shows the Access pages.
  - One policy file `server/src/policy.ts`. Roles: `owner` (no tenant: all Kiln permissions and
    all dashboard permissions), and per team (tenant = the team key) `team-admin`,
    `team-member`, `team-guest`. Service role `kiln-server` (dashboard `flag.read`,
    `flag.write`, `flag.kill`, `audit.read`; no `authz.*`).
  - Kiln permissions, named `kiln.<resource>.<action>`, one for each guard that exists now
    (Operate, agents, members, Linear routes, export, teams, cycles, webhooks admin). Read the 25
    call sites of `ownerOf`, `adminOf`, `memberRole` and `owners(` in `server/src/` and give
    each one a permission. Keep every status code and message the same: the existing tests stay
    green with no change to their expectations.
  - Grants are the one source of truth for roles. A migration copies each row of
    `kiln_team_members` into a grant. The member routes write grants (and still call
    `tracker.setRole`, so the doc `roles` map stays in step). `kiln_team_members` stays as the
    list of members for the rooms; its `role` column is no longer read (remove it in a later PR).
  - `KILN_OWNERS` is a bootstrap: at start, the server grants `owner` to each login in it
    (idempotent, audit source `cli`, reason "KILN_OWNERS bootstrap"). It never removes a grant.
  - Principal: `{ id: <github login>, kind: 'user' }` from the Kiln session (bearer or cookie),
    or `{ id: 'kiln:server', kind: 'service' }` for the service token.
  - The Benchdog group `owners` = the principals with the `owner` grant.
  - Use `@benchdog-ts/hono/authz` for route checks where it fits the existing guards.
- D4 Service token: `KILN_BENCHDOG_TOKEN`, compared in constant time; user `kiln:server`.
- D5 Dashboard sign-in: `GET /benchdog/login` starts the GitHub App web flow;
  `GET /benchdog/callback` checks `state`, exchanges the code, makes a Kiln session, and sets
  an HttpOnly, Secure, SameSite=Lax cookie with `Path=/benchdog`. `POST /benchdog/logout` clears it.
  - Changed by the security review (2026-12-12): the cookies are `__Host-kiln_benchdog` and
    `__Host-kiln_benchdog_state`, with `Path=/`, `Secure` and no `Domain`. A sibling host on
    `*.ember-workbench.dev` cannot set them. Only the `/benchdog/*` routes read the cookie.
- D9 In-process client: `benchdogOf` gets a fetch that routes to `app.fetch`, so Kiln's calls to
  `KILN_BENCHDOG_URL` never leave the process. The token stays in the process.
- D6 Audit sink: an in-process `AuditSink` (`withAuditSinks`) calls `benchdogHook` directly.
  No webhook secret and no HTTP loop.
- D7 Environments: one environment, `KILN_FLAGS_ENVIRONMENT`.
- D8 Observe pages: out of scope. ClickHouse is private in the other Railway project.

## Work items (one PR: `feat/joe/benchdog-iam` → `feat/joe/server-railway`)

1. Test first: the policy (each role against each permission, with `explain`), the grant
   migration from `kiln_team_members`, the `KILN_OWNERS` bootstrap, `authenticate` (cookie,
   Kiln bearer session, service token, bad token, none), sign-in flow (bad state 400, good code
   sets the cookie). Run the `authzHostContract` of `@benchdog-ts/authz-tests` if it is on npm.
2. Mount `@benchdog-ts/hono` at `/benchdog/api/*` and the dashboard files at `/benchdog/*`.
   The admin API needs PUT, PATCH and DELETE: the global CORS and origin guard must allow the
   server's own origin and the Benchdog methods on `/benchdog/*` only.
   CSRF rule (test it): on `/benchdog/api/*`, a request that authenticates by cookie with an
   unsafe method (POST, PUT, PATCH, DELETE) must have `Origin` equal to `KILN_PUBLIC_URL`.
   `*.ember-workbench.dev` is the same site, so SameSite=Lax alone is not enough.
3. Migrations: the Benchdog flag and metric tables, `AUTHZ_TABLES_SQL`, and the copy of
   `kiln_team_members` into grants.
3b. Move each Kiln guard to Authz (D3). One commit per file, the full server suite green after
   each one.
4. Sign-in routes (D5). Config: `KILN_CLIENT_ID`, `KILN_CLIENT_SECRET`, `KILN_PUBLIC_URL`.
5. Audit sink to `benchdogHook` (D6).
6. In-process client (D9). `@benchdog-ts/api-tests` is not on npm: test the mount with a few
   route tests (GET /me, PUT flag as admin, 403 for a non-owner, 401 with no session).
7. Docs: AGENTS.md server section (the policy, the roles, the bootstrap), guide pages
   `own-server`, `operate` and `teams-roles`, and one ADR: "Kiln checks access with Benchdog Authz".

## Deploy (user runs one script after review)

`~/dev/ship-kiln-benchdog-iam.sh`: set the Railway variables (`KILN_BENCHDOG_URL`,
`KILN_BENCHDOG_TOKEN` generated, `KILN_CLIENT_ID`/`SECRET` from `~/.config/kiln/app.json`,
`KILN_PUBLIC_URL`), `railway up` of a clean checkout of the branch, then smoke checks.
Manual step: add `https://kiln-api.ember-workbench.dev/benchdog/callback` as a callback URL of
the GitHub App `kiln-github`.

## Status

- [x] Owner chose option B (Authz for Benchdog and for Kiln's own guards), 2026-12-11
- [x] Build (cloud task), 2026-12-11: kiln#75 (draft). Work items 1 to 7 and 3b are done.
  - 1: `tests/policy.test.ts`, `tests/access.test.ts`, `tests/benchdog-sign-in.test.ts`.
    `@benchdog-ts/authz-tests` is not on npm, so its `authzHostContract` does not run.
  - 2 and 6: `src/benchdog-mount.ts`, `tests/benchdog-mount.test.ts`. The CSRF rule covers
    each unsafe request by cookie under `/benchdog/` (the admin API and the sign-out).
  - 3: the Benchdog migrator (`kiln_benchdog_migration`) in `src/migrate.ts`.
  - 3b: one commit for each file. The server tests did not change their status codes or
    messages. The tracker reads the guest role from the grants too.
  - 4: `src/benchdog-sign-in.ts`. 5: `benchdogStore` in `src/benchdog-mount.ts`.
  - 7: AGENTS.md, the guide pages `own-server`, `operate`, `teams-roles`, and ADR 0009.
- [ ] Review
  - [x] Security review fixes (cloud task), 2026-12-12, on kiln#75, one commit for each item:
    1. The rooms and the tracker read the grants and fail closed. A person joins a team room
       only with an effective `team-admin`, `team-member` or `team-guest` role in the tenant. A
       person writes an issue text only with an effective `owner`, `team-admin` or `team-member`
       role (`#writer`). The member routes write the grant before the row, and remove it first.
    2. Kiln ignores each store grant to `kiln:server`. The admin API refuses a new one with 400.
    3. The cookies are `__Host-kiln_benchdog` and `__Host-kiln_benchdog_state` (`Path=/`,
       `Secure`, no `Domain`). The Kiln routes read the bearer header only.
    4. Change of behavior: `team-guest` has only `kiln.cycle.read` and `kiln.member.read`. A
       guest gets 403 on `POST /teams/:team/linear/issues/:id` (FR-29).
    5. The docs say that `KILN_OWNERS` only adds owner grants at start.
- [ ] Deploy script. It must know:
  - The migrations run at the start: `2026_12_06_benchdog_tables`,
    `2026_12_07_benchdog_metrics`, `2026_12_11_kiln_authz_tables` and
    `2026_12_11_kiln_team_member_grants` (table `kiln_benchdog_migration`). No Kiln migration of
    `@kiln/db` is new.
  - The variables: `KILN_PUBLIC_URL=https://kiln-api.ember-workbench.dev`,
    `KILN_BENCHDOG_URL=https://kiln-api.ember-workbench.dev/benchdog/api`,
    `KILN_BENCHDOG_TOKEN` (generated), `KILN_CLIENT_ID`, `KILN_CLIENT_SECRET`. The image sets
    `KILN_BENCHDOG_DASHBOARD_DIR`. `KILN_FLAGS_ENVIRONMENT` keeps its default `production`.
  - The manual step: the callback URL `https://kiln-api.ember-workbench.dev/benchdog/callback` of
    the GitHub App `kiln-github`.
  - Not built: no cron calls `POST /benchdog/api/cron/rollouts`, so the guards of Benchdog do
    not halt a rollout yet.

## Change: the roles come from the GitHub org (2026-12-15)

The owner decided on 2026-12-12: "I want to manage IAM through our GitHub org". ADR 0014 ("Kiln
takes roles from GitHub org teams") replaces the source of the roles of D3. The policy and the
checks of D3 stay.

- The teams of the org `Ember-Workbench` give the roles (`server/src/org-roles.ts`, with
  `githubOrgRoles` of `@benchdog-ts/authz` 0.9.0). The server writes no grant.
- `kiln-admins` and the org owners: `owner` and `team-admin` in each team. `kiln-members`:
  `team-member` in each team. `benchdog-admins|approvers|editors|viewers`: the dashboard roles.
- The bootstrap of `KILN_OWNERS` is gone. The member routes and the Access pages refuse each write.
  `kiln_team_members` stays as the list of room members. No code reads it for access.
- The GitHub calls use an installation token of the Kiln GitHub App on the org (Members: read):
  `KILN_APP_ID` and `KILN_PRIVATE_KEY`. When GitHub fails, the server refuses access (503).
- The grants of the store (the bootstrap and the copy of the members) stayed in the database.
  The migration `2026_12_28_kiln_revoke_old_grants` revokes them.
