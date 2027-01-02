# Kiln

Kiln is a review app for GitHub pull request stacks: one Ember app with an Electron build and a
PWA build. The plan and each design decision are in the PRD page
`docs/prd/2026-12-04-kiln-plan/index.html`. Its source is the one-pager
`docs/one-pagers/2026-12-04-kiln/index.html`, with the mock-ups in its `ui/` folder.
Work proceeds one release step at a time, one pull request for each work item, test first. Do
not reopen a decision that the plan records without a question to Joe. If a prototype shows
that a decision is wrong, say so, and record the change in the plan (see "Plans and decisions").

## Skillsaw

When working in this repository, use the Skillsaw skills that apply to your task.

## The gate

Run the gate; do not assume it. Use Node 24 (`volta run --node 24.11.1`, or Node 24 first in
`PATH`).

```bash
pnpm install
pnpm gate
```

`pnpm gate` runs each check that CI runs, in the same order: format, the copies check
(`scripts/check-copies.mjs`: one version of `@switchyard-ts/ember` and of `@harnessed-ts/core` in
the lockfile), the migration check of the server (`server/tests/migrations.test.ts` on PGlite), build, the check of the PWA
build (`scripts/check-pwa.mjs`: the policy, the manifest, the shell list, no `FakeHost`, and the
scripts of the page at 435,639 bytes with gzip or less, rebuild NFR-1), the check of the guide
build (`scripts/check-guide.mjs`), lint,
typecheck, the unit tests (Vitest) and the Ember tests (`app`, in headless Chrome), then the
Ember tests of the guide (`docs-app`). `pnpm gate --from <step>` starts at one step.

CI runs the same steps in parts, at the same time: one job for each part of `PARTS`, and one job for
each shard of `SHARDS` (`scripts/gate.mjs`). The job `gate` passes only when each part passes. To
run what one job runs, use `pnpm gate --part controls --shard 2/6`. For `controls` and `demo`, run
`pnpm gate --part site` first. When you add a step, put it in a part: `scripts/gate.test.mjs` fails
for a step in no part, and for a part or a shard that `ci.yml` does not run. A shard of `controls`
has some of the screens (`shardOf`); a shard of `ember` has some of the tests
(`app/tests/helpers/shard-filter.ts`).

The gate step `controls` (`scripts/demo-controls.mjs`, three-pane plan TP-9) is the click test of
the demo. It serves `dist-site` of the site step on 127.0.0.1, opens each screen of `SCREENS` in
Chromium (`channel: 'chrome'`), and activates each control: button, link, tab, switch, menu item,
select, input and the separator of a side bar (ArrowRight, TP-13). Each control must have a
visible effect. A button, a link, a summary, a tab, a toggle, a radio, a checkbox, a switch, a
tree item and a select must show the pointer cursor, not the arrow (`arrowCursor`). Kiln gives
them the pointer in `app/app/styles/cursor.css`. A link to another site must open a new tab with
`noopener`. The step fails on a console error, an uncaught error, or a request that leaves
127.0.0.1. It also fails when the route of a screen goes to another screen (`routeProblem`), or
when a screen has no control of its own. `--screen <name>`, `--match <text>` and `--verbose` help while you work. The writes of
the demo go to `DemoStore` of `@kiln/host` (`siteDemo()` in `app/app/stories/seed.ts`): Merge,
the controls of Operate and the team livery change the answers until a reload.

The gate step `screens` (`scripts/demo-screens.mjs`, three-pane plan TP-11) opens each screen of
`SCREENS` and the page of each pull request of the demo (`DEMO_PRS`) at 1440 and 2560 px, and on a
phone of 390 by 844 px. On the phone it fails on a side scroll, and on a main heading (`h1`) that is
not in the first window (`phoneProblems`). At each width it fails when the route goes to another
screen, or when the screen still loads after 10 seconds. It also fails
on an empty main section, an empty state, a PR page with an empty description, a tab bar with
each count at 0, no commit, check or changed file, or a plan that names no issue. It also fails
when the content uses less than 85% of the width of the centre pane, or leaves an empty block
wider than 120 px (`LAYOUT`), or when a text has a size that is not in the type scale (`SIZES`). Only the form of White label (`FORMS`) keeps a narrow column. The
recorded data of each pull request of the demo is in `packages/host/src/demo-fixtures.ts`.

`pages.yml` deploys the site of Kiln to GitHub Pages under `/kiln/` (`https://ember-workbench.dev/kiln/`).
`pnpm site` (`scripts/site.mjs`) copies the parts into `dist-site` and checks the links:

- `/kiln/`: the page of Kiln, from `docs/site/`. It has no framework and the look of the BRAND.md
  of the Workbench. Each planned feature says what is built now.
- `/kiln/app/`: the PWA. `KILN_BASE` sets the path of the PWA for the build and for the check
  (`/kiln/app/` in `pages.yml`). With no `KILN_BASE`, the path is `/`, as the desktop build needs.
- `/kiln/demo/`: the PWA on the recorded answers of the stories (`pnpm --filter kiln build:demo`).
  It needs no sign-in and calls no network.
- `/kiln/guide/`: the guide (`docs-app`). `/kiln/stories/`: the Jig stories. `/kiln/docs/`: the
  knowledge base.

`docs/site/sw.js` removes the service worker of the old address `/kiln/`. The share image
`docs/site/og-image.png` comes from the landing page: run `node scripts/render-card.mjs`
after a change of the headline. The Kiln GitHub App needs the Callback URL `https://ember-workbench.dev/kiln/app/`.

The gate does not start Electron. The CI job `smoke-desktop` runs the smoke test of the desktop
build in real Electron (NFR-1). To run it on your computer, run it after `pnpm build`. It uses a
fake gh and a fake GitHub on 127.0.0.1 for the device flow, so it calls no network. On Linux it needs a display, and as root it needs
`KILN_SMOKE_NO_SANDBOX=1`:

```bash
xvfb-run -a pnpm smoke:desktop
```

## The macOS package and the versions

electron-builder packages the desktop app (ADR-0007). Its config is the `build` key of
`desktop/package.json`, and `desktop/tests/package.test.ts` checks it. Run this command on a Mac:

```bash
pnpm package:desktop
```

- The command runs `pnpm build`, then `electron-builder --mac --arm64 --publish never` in
  `desktop/`.
- It writes to `desktop/out/`: `Kiln-<version>-arm64.dmg`, `Kiln-<version>-arm64.zip`, a
  `.blockmap` for each, and `latest-mac.yml`. A release uploads the four `Kiln-*` files.
  `latest-mac.yml` goes up later, with the update feed.
- The release: `release.yml` comes from the Workbench release kit (`release-kit.json`, the `app`
  target). Do not edit it. A tag `v<version>` on `main` builds on `macos-latest`, attests each
  file, and attaches it to the GitHub release. The tag must equal the version of
  `app/package.json`. Run `node scripts/release-kit/release-kit.mjs --check` after a kit change.
- The app is signed ad hoc, and Apple does not notarize it. The Developer ID signature comes when
  the owner has an Apple Developer account.
- The asar archive holds only `dist/*.cjs` and the Ember build in `web/`. So `desktop` has no
  runtime dependency: esbuild bundles each one.
- The CI job `package-desktop` packages the app on `macos-latest`. It opens the zip, checks the
  signature, and runs the smoke test against the packaged app.

Run the smoke test against a packaged app. A packaged app ignores `KILN_DEV_GITHUB_URL`, so the
test does not start the device flow:

```bash
ditto -x -k desktop/out/Kiln-*-arm64.zip /tmp/kiln-packed
KILN_SMOKE_APP=/tmp/kiln-packed/Kiln.app pnpm smoke:desktop
```

The product has one version: the version of `app/package.json`. Changesets
(`.changeset/config.json`) keeps `kiln` and `@kiln/desktop` in one fixed group, so the two
versions stay the same. Each package is private, so changesets makes no git tag. For a change
that users can see, add a changeset:

```bash
pnpm changeset
```

Two scripts run spikes of the plan against the real services: `scripts/fw1.mjs` (FW-1: the
device flow, the lists and their cost in points, and the links, with a real account) and `scripts/fw8.mjs`
(FW-8: the deployed auth worker). The gate runs only their tests. A cloud session cannot run
them: its proxy refuses the device flow routes of github.com, GraphQL and vercel.com. The owner
runs them, and their reports have no token.

`scripts/perf.mjs` is the performance test of NFR-5. It serves the Jig build (`pnpm --filter kiln
build:jig`) on 127.0.0.1 and opens each story of `app/app/stories/perf/` 20 times in Chromium:
the desktop, and a phone with the 4G profile and a CPU 4 times slower. It is not in the gate,
because the times depend on the computer. Give it a browser:

```bash
node scripts/perf.mjs --channel chrome --out perf-report.json
```

The route `#/fw7` is the probe of FW-7: the CSS viewport of each screen, the events of a fold,
and markers in IndexedDB and in the cache that a later visit reads again. No page links to it.
Remove it when FW-7 closes.

`pnpm install` runs no install script of Electron (`allowBuilds` in `pnpm-workspace.yaml`).
The Electron binary downloads when it starts for the first time.

## Local Q/A

`compose.local.yaml` runs the full stack on your computer, signed in with the real GitHub Apps
on the ember-workbench org. Traefik serves each app on https at a `.test` name, with a mkcert
certificate. Postgres is also on `localhost:5433` (databases `kiln` and `lumberyard`).

| URL                               | Service                                            |
| --------------------------------- | -------------------------------------------------- |
| `https://kiln.test/`              | `kiln-pwa`: `qa-local/pwa.Dockerfile` (nginx)      |
| `https://kiln-api.test/benchdog/` | `kiln-server`, with the Benchdog dashboard         |
| `https://kiln-auth.test/health`   | `kiln-worker`: the auth worker                     |
| `https://lumberyard.test/`        | `lumberyard`: the `Dockerfile` of `LUMBERYARD_DIR` |

Before the first run, check out Lumberyard next to Kiln (`../lumberyard`, or give `--lumberyard
<dir>`), run `mkcert -install` and `railway login`, and add the names to `/etc/hosts`. Make sure
that `~/.config/kiln/app.json` (the Kiln App file) exists. Then run the one-shot:

```bash
bash scripts/qa-local.sh             # --check: show the state; --down: stop the stack
bash scripts/qa-local.sh --cleanup   # after the Q/A: stop and remove the callback URLs
```

`scripts/qa-local.sh` does each step, and each step checks its own state first:

1. It checks the tools, the checkouts and the `.test` names.
2. It checks that `kiln-github` and `lumberyard-kb` are installed on the org. For an App that is
   not, it opens the install page in a cmux browser pane and waits for you to click Install.
3. It runs `scripts/qa-local-github.mjs`. GitHub has no API for the callback URLs of an App, so
   the script fills the settings form of each App in a cmux browser pane: it adds the `APPS`
   URLs (`CALLBACKS` of `scripts/qa-local-smoke.mjs`) and keeps the others. When GitHub asks for
   a sign-in, 2FA or the password, it waits for you in the pane. These URLs apply to all users
   of the production Apps: `--cleanup` removes them.
4. It runs `scripts/qa-local-env.mjs`, then
   `docker compose --env-file .env.local -f compose.local.yaml up --build --wait`, then
   `node --use-system-ca scripts/qa-local-smoke.mjs`.
5. It opens the three apps in cmux browser panes.

Set `GH_USER` to the gh account with access to the org, and `DOCKER_HOST` when the Docker
context of the shell is not the one to use.

- `scripts/qa-local-env.mjs` writes `.env.local` (mode 0600, ignored by git and by Docker): the
  Kiln App from the App file, the Lumberyard App and `KB_INDEX` from the Railway service
  `lumberyard`, and random keys that stay the same from one run to the next. It prints the key
  names, never a value. If `KB_INDEX` of the service is a path, give the URL with `--index`.
- The script also makes the certificate in `qa-local/certs` with mkcert (ignored by git and by
  Docker). A `.test` name has no public DNS: when a name does not resolve, the script prints the
  `sudo tee -a /etc/hosts` command that adds the line of `hostsLine()`. macOS reads
  `/etc/hosts` before `/etc/resolver/test`.
- Traefik (`qa-local/traefik/dynamic.yml`) is the only service on a host port (443). It sends
  each name to its service on the Compose network.
- The compose file holds no secret. Each service gets only its own secrets from `.env.local`.
  Each browser URL is `https://<name>.test`, never a service name: the origin checks and the
  callbacks compare the exact origin. `scripts/qa-local-compose.test.mjs` checks these rules.
- The PWA build sets `KILN_SERVER` (the auth worker, `APP.server`) and `KILN_TRACKER_SERVER`.
- Lumberyard gets `GITHUB_TOKEN=local-qa-publish-is-off`, so a publish fails and opens no real
  pull request. It has no dev sign-in.
- Node does not read the keychain by default, so the smoke script needs `--use-system-ca`.
- After a rebuild of the PWA, clear the site data of `kiln.test`: the service worker keeps the
  old files.
- The webhooks of GitHub and Linear do not get to your computer, so a pull request event moves
  no issue. The desktop app is not in the stack: run it with `pnpm build`.
- Stop the stack with `docker compose --env-file .env.local -f compose.local.yaml down`. Add
  `-v` to delete the data.

## The packages

- `packages/github`: the GitHub client (GraphQL and REST with `fetch`) and the queries. A test
  checks each query against the GitHub schema of `@octokit/graphql-schema`.
  - The answers are Millwork values (rebuild WI-6): `values.ts` has the field helpers and
    `readValue`, and `answers.ts` has a value class for the list answer and the PR answer.
  - `defineValue<W>` needs a field for each key of the wire type `W`, of the same type. Use
    `orNull` for a field that GitHub sends as null.
  - The lists of nodes (`nodes`, `searchNodes`, `entries`) are forgiving. Kiln drops a bad node,
    and `readValue` counts it in `dropped`. The list and the PR frame show the count.
  - Each other field is strict: a bad field refuses the answer with `UnreadableAnswer`.
  - The loaders of the page read the answers, not the client: on the desktop the client runs in
    the main process, and IPC sends only JSON. The enums stay wire strings, and the mappers read
    them with `valueFor`.
  - Each recorded answer must read with no drop (`packages/pr/tests/recorded-answers.test.ts`).
- `packages/stacks`: the groups of the list, the signals and the merge line. Also the links of
  FR-7: the read of `links.json` of a knowledge base (`load-links.ts`, one query of 1 point, read
  again after 15 minutes), and the issue ID by the rules of Linear (`links.ts`). Only the keys of
  a links file count. `LinksFileValue` reads `links.json`: each link is https, and Kiln drops an
  item or a page with another link.
- `packages/tracker`: the engine of the tracker (Kiln Tracker PRD,
  `docs/prd/2026-12-06-kiln-tracker/index.html`). An estimate is in calendar days from the
  start to Live: optimistic, likely and pessimistic (`min`, `median` and `max`). Kiln has no
  points and no scale. `schedule.ts` places the bars of the story stick in estimated days,
  `simulate.ts` gives the range of a plan, and `forecast.ts` gives the forecast in calendar days
  and the check of the ranges. The bias of a team (the real days to Live over the likely days of
  its Live issues) corrects each forecast. `cycles.ts` makes the cycle of a feature (one
  Benchdog flag and its issues) from the changes of state, the merges and the Benchdog audit
  log. `predict.ts` predicts a feature from the 10 most similar Live features. `keys.ts` has the
  rules of issue keys: `MemoryKeyLedger` is the reference. Each key ledger runs the tests of
  `src/testing.ts` (the export `@kiln/tracker/testing`, for tests only). Pure functions
  with a seed. The vectors of the plan in `spec/vectors` come from the engine of the one-pager
  mock-up. `spec/gen-rebuild-forecast.mjs` writes their forecast days (Node 24), and
  `spec/gen-feature-cycles.mjs` makes the history of the feature vectors. Each project
  with the engine runs them (NFR-2 and NFR-9).
- `packages/tracker-docs`: the schema of the team document of the tracker (Tracker WI-11). It
  uses only the `DocEngine` interface of Dovetail, and the tests run on the Yjs engine (DEC-12).
  - The room `team:<KEY>` has the document `issues` and one text `issue:<ID>` for each issue.
  - The team document has the maps `team`, `issues` (`<id>/<field>`), `relations`
    (`<from>/<kind>/<to>`), `events` (`<id>/<event id>`), `aliases` and `views` (`<view id>`),
    and the maps of projects, cycles, triage and the inbox (see that section). Each fact is one
    key, so two peers never lose a change.
  - `TeamDoc` has the readers and the writers. A reader drops an entry that it cannot read.
  - `checkChange` is the one check of a change. The writers of `TeamDoc` and `checkUpdate` (for
    `validateUpdate` of the server) both use it.
  - Only the server writes keys and aliases. Nobody changes or deletes an entry of `events`.
  - A client writes events, relations and issues only in its own name (`Actor`). Only the
    server writes as GitHub or Benchdog. An agent cannot move an issue to Done, In release or
    Live (FR-28). A person cannot move an issue to In release or Live: GitHub and Benchdog do.
    The author and the time of creation of an issue do not change.
  - The history entries have the origin `HISTORY_ORIGIN`, so an undo keeps them.
  - `views.ts` has the pure reads of the issue screens (Tracker WI-13): the listed issues, the
    stages with their days, the Live records, the range check, the hint of a size and the effect
    on the plan. The app gives the words.
  - `releases.ts` (Tracker WI-18): `ReleaseStep` (In release, Live), `releaseStepOf` of a flag
    event, `moveFlagIssues`, and `fileOpsIssue` with `OpsKind` (a halt or a stale flag). An open
    OPS issue of the same kind and flag gets no second issue.
  - `import.ts` imports the work items of a plan (Tracker WI-14, FR-14). The ID of each issue is a
    UUID version 5 of the plan and the work item, so a second import changes the same issues. The
    field `import` holds `<repo>/prd/<folder>#WI-n`. `deleteImport` uses `TeamDoc.deleteIssue`,
    and keeps each issue that has a change of state. `deleteIssue` keeps the key of the server,
    so a new import of the work item gets the same key. Two peers that import the same plan
    offline write two times of creation, so the server refuses the update of one of them. The
    import button of the story stick is off while Kiln is offline.
  - `@kiln/tracker-docs/testing` has the team HAR of the design data set, for tests and stories.
- `packages/db`: the Postgres of the Kiln server (Kiln Tracker DEC-16, NFR-10 and WI-34).
  - `config.ts` reads `KILN_DATABASE_URL` and finds the provider by the host: Neon, Supabase or
    any Postgres. It sets the pool mode, the URL of the migrations and TLS. TLS checks the
    certificate by default. Supabase needs its CA in `KILN_DATABASE_CA_FILE`. The comments name
    the pages of Neon and Supabase that give each fact. Read them again before you change a rule.
  - The code keeps no session state outside a transaction (no `SET`, `LISTEN` or session
    advisory lock), because Neon and Supabase pool in transaction mode. Run the migrations with
    `createDatabase(config, { migrations: true })`: the Kysely migrator needs a session.
  - `PostgresKeyLedger` passes the tests of `MemoryKeyLedger`. The gate runs them on PGlite
    (`tests/pglite.ts`). With `KILN_TEST_DATABASE_URL`, the unit step also runs them on that
    Postgres server with a real pool. CI sets it to the Postgres service of the gate job.
- `packages/host`: the `Host` interface, the capabilities of each build, `DesktopHost` (it calls
  `window.kiln.invoke` of the preload script), `FakeHost` and `fakeMainProcess`. The optional
  `kilnServer` port calls the Kiln server with a session. `WebHost` has it when the build sets
  `KILN_TRACKER_SERVER`. `FakeHost.serve` records its answers. `DesktopHost` has none yet.
  The optional `tracker` port opens the team room as a `TeamSource` (Tracker WI-13).
  `FakeHost.withTeam` gives a `MemoryTeamSource`, which a test can take offline.
  - `ShellBars` (three-pane plan TP-13) is the statechart of the side bars, with a region for
    the sidebar and one for the inspector: Shown, Resizing and Stowed. The sidebar is 280 px
    (240 to 480) from 1024 px, and 272 px with no separator from 600 to 1023 px (open owner
    decision 3). The inspector keeps the width of its page (280 to 560). The app compiles
    the package with the legacy decorators, so `region` is a call after the class, not `accessor`.
- `packages/web`: the PWA: WebHost, the sign-in machine (Switchyard), the sealed token store on
  IndexedDB, the server check, and the page side of the service worker. Its `./build` entry has
  the build parts: the policy, the manifest, the shell list and the service worker itself
  (`app/vite-pwa.mjs` uses them). The `tracker` port of WebHost asks `GET /teams`, then opens
  the room of the first team with Dovetail (`team-room.ts`, loaded on the first open).
- `packages/telemetry`: Benchdog Observe for the Node services (kiln-server and kiln-auth). See
  "Benchdog Observe".
- `packages/test-support`: the Harnessed harnesses of the Kiln components. It is built (tsup and
  tsc), because the harnesses use the TC39 decorators and the app compiles legacy ones.
- `worker`: the auth worker, as Vercel functions and as one Node server for Railway. The two
  serve the same routes from `handle` of `src/routes.ts`. Vercel serves
  `kiln-auth.ember-workbench.dev` until the cutover.
  - `src/node.ts` is the Node server, and `src/main.ts` starts it on `PORT`.
    `pnpm --filter @kiln/worker bundle` writes `dist/main.mjs` with esbuild.
  - `worker/Dockerfile` builds the image from the root of the repo. `worker/railway.json` sets
    the Dockerfile and the health check `GET /health`. `worker/railyard.json` is the Railyard
    spec of the service `kiln-auth`. It has no secret.
  - `tests/node.test.ts` sends each call to the Node server and to the Vercel functions, and
    the answers must be equal. `tests/railway.test.ts` bundles `main.ts` and starts it in Node.
  - The cutover to Railway, in this order:
    1. Set the IDs in `worker/railyard.json`. Then run `railyard deploy worker/railyard.json`.
       It makes the service and builds `worker/Dockerfile` (the variable
       `RAILWAY_DOCKERFILE_PATH`).
    2. In the settings of the service, set the config file to `/worker/railway.json`. The path
       does not follow the root directory. From now on, each deploy needs `GET /health`.
    3. Copy the five keys of `KEYS` in `src/config.ts` from the Vercel project of the worker (team
       `josephgaudet-3780`) to the Railway service: `KILN_APP_ID`, `KILN_CLIENT_ID`,
       `KILN_CLIENT_SECRET`, `KILN_PRIVATE_KEY` and `KILN_ALLOWED_ORIGINS`. Copy them in the
       dashboards. Do not write a value in a file, a log or a message. Then deploy again.
    4. Make sure that `GET /health` of the Railway domain gives the slug of the app. The health
       check calls GitHub, so a deploy with a bad key or no GitHub fails.
    5. Add the custom domain `kiln-auth.ember-workbench.dev` to the service, and change its
       DNS record to the target that Railway gives. The URL stays the same, so `KILN_SERVER`
       and the server of the PWA do not change.
    6. Run `node scripts/fw8.mjs --server https://kiln-auth.ember-workbench.dev`. Then remove the
       Vercel project.
- `server`: the Kiln server of the tracker (Kiln Tracker WI-4), as Vercel functions with Hono on
  the Postgres of `packages/db`.
  - `POST /session` checks the GitHub token of the app with `GET /user` and gives a session for
    one day. The database keeps the SHA-256 of the session token, and never the GitHub token.
    With `KILN_CLIENT_ID` and `KILN_CLIENT_SECRET`, `checkTokenApp` (`src/github.ts`) first asks
    GitHub if the token is of the Kiln GitHub App, and compares `app.client_id` of the answer.
    When one has no value, the log names the two, at the start and at each sign-in.
  - `GET /dovetail/ws` (`api/dovetail.ts`) is the Dovetail server of `nodeServer`, with the
    Postgres stores and the Postgres bus of `@dovetail-ts/server/postgres` (Dovetail ADR 0028).
    A session joins the room `team:<KEY>` only when the GitHub org gives its login a team role
    (see "Access" below). At each join, and at a write when the roles of GitHub changed, the room
    writes the row of `kiln_team_members` and the role of the team document (`memberJoined` of
    `src/rooms.ts`). So an open connection does not keep an old role of the document.
  - The tracker of the rooms (Tracker WI-12, `src/tracker.ts`):
    - `validateUpdate` applies each update of the document `issues` to a copy of the stored
      document, and refuses it when `checkUpdate` of `@kiln/tracker-docs` finds a problem. The
      log names the map, the key and the problem, never a value. A room takes only `issues` and
      `issue:<ID>`.
    - The store of the rooms wraps `PostgresDocPersistence`. After it stores an update of
      `issues`, a pass of the room runs: it gives the keys with `PostgresKeyLedger` (FR-37), then
      projects the document into the `tracker_*` tables. A pass that fails is logged, and the
      update stays. Passes of one room run one at a time, and a burst of updates runs at most
      two.
    - The ledger gets a team at the first sync of its room, with the room key as the team ID and
      the prefix. The workspace is `kiln` (`WORKSPACE`).
    - The server writes keys and aliases to the store, and relays them on the bus with the origin
      `server`. Use `writeDoc` of Dovetail 1.2.0 (WI-27) when it is released.
    - Only the pass writes the projection. `GET /export` (FR-13, owners only) reads it, with the
      snapshot of each document of the team rooms.
  - `src/config.ts` has the Till manifest of the settings. The first start of an instance runs
    the migrations on the direct URL, never on a pooler in transaction mode. Only `startRooms`
    (the Dovetail function) opens the LISTEN of the bus, also on the direct URL.
  - `POST /session` reads its body as a Millwork value (`defineValue` of `@kiln/github`).
  - `GET /teams` gives the teams of the user of the session (Tracker WI-13), with `OPS` last,
    because the app opens the first team.
  - `POST /hooks/github` (`src/hooks.ts`, Tracker WI-15, FR-15) is the `pull_request` webhook of
    the Kiln GitHub App. It checks `x-hub-signature-256` with `KILN_GITHUB_WEBHOOK_SECRET`, and
    with no secret it refuses each event. Only a repo of `KILN_GITHUB_ORG` moves an issue: each
    other event answers 200 with no move. `Tracker.movePullRequest` finds the key with
    `findIssue` of `@kiln/stacks` and the prefixes of the ledger. It moves the issue with
    `moveByPullRequest` of `@kiln/tracker-docs`, as GitHub, in the lock of the team, then runs
    the pass. Open, open again and ready for review give In review. A merge into the default
    branch gives Done. A move only goes forward. A refused move is logged and answers 200. The
    HTTP functions have a tracker whose bus only publishes: only `startRooms` opens the LISTEN.
    - The author must have a role in the repo or the org, at open and at the merge
      (`authorMayMove`): a branch of the same repo (this includes the apps of the org), or
      `author_association` OWNER, MEMBER or COLLABORATOR. A pull request of a person with no role
      moves no issue; a maintainer moves the issue by hand.
    - A webhook can name a private member CONTRIBUTOR or NONE. So `isMember` of `src/org-roles.ts`
      looks up each other author with the installation token of the roles. It runs only when the
      pull request names an issue that exists. When GitHub fails, the hook answers 503, and the
      owner delivers the event again.
    - For Dependabot and Renovate (`QUOTING_BOTS`), only the branch and the title name the issue:
      the description quotes release notes.
  - `POST /hooks/benchdog` (`src/benchdog-hook.ts`, Tracker WI-18, FR-19 and FR-20) takes each
    entry of the webhook audit sink of Benchdog. It checks `x-benchdog-signature` with
    `KILN_BENCHDOG_WEBHOOK_SECRET`, and with no secret it refuses each entry. It reads the entry
    with `cycleEventOfAudit` for `KILN_FLAGS_ENVIRONMENT` only. A step over 0% moves the merged
    issues of the flag to In release, and `rollout.completed` moves them to Live
    (`Tracker.releaseFlag`, `moveFlagIssues` of `@kiln/tracker-docs`), as Benchdog, at the time of
    the entry. `rollout.halted` files an issue in the team `OPS` (`Tracker.fileOps`,
    `fileOpsIssue`). The owners join the room `team:OPS`. A kill files nothing. Each write of the
    server runs in `Tracker.#change`: the lock of the team, the load, the write, then the pass.
  - `GET /cron/flags` also runs `syncFlagIssues` (`src/flag-issues.ts`): the issues of each
    polled flag move to In release and Live (`withBake`), and each stale flag of Operate files an
    OPS issue with a fixed ID.
  - `POST /metrics` (Tracker WI-18, FR-18) takes `{ samples }` from a session, checks them with
    `readMetricSamples` of `@kiln/flags/metrics`, and sends them to `POST /metrics` of Benchdog.
    Each sample must be a metric of `KILN_METRICS` for a variation that the user gets.
    With no Benchdog, it drops them. The `metrics` service of the app sends the client errors and
    the route timings of each flag variation each minute.
  - Operate (Tracker FR-3, WI-6): `GET /operate` and `POST /operate/flags/{key}/{step|halt|restart}`
    are for the owners only (`kiln.operate.read` and `kiln.operate.write`: 401 with no session,
    403 for another user). The
    server reads the flag sources of `configuredSources(readFlagEnv(env))` of `@kiln/flags`.
    Benchdog is the admin API at `KILN_BENCHDOG_URL` (`src/benchdog.ts`): step and start again
    are a PUT of the flag with `If-Match`, and halt is the kill. The answer is the Millwork value
    `OperateAnswerValue` of `@kiln/flags`, and it never holds a token or a database URL.
  - `GET /cycles` (Tracker WI-32, FR-32 to FR-36) gives the feature cycles of a team of the user
    of the session (`?team=KEY`, or the first team in the order of `GET /teams`): 401 with no
    session, 403 for a team of another user. `flagHistories` (`src/flag-issues.ts`) reads the
    audit log of Benchdog, then the saved poll of each polled source. The cron sync uses it too.
    `src/cycles.ts` joins the histories with the projection of the team. A flag key with no
    history at a source is a feature with no flag: its first good production deployment after the
    last merge is its Live time (`deployments` of `ServerDeps`, not set by a build yet). The
    answer is `cyclesOf` of `@kiln/flags` as the Millwork value `CyclesAnswerValue`.
  - Agents (Tracker WI-25, FR-28, `src/agents.ts`): `POST /teams/:team/agents` (owners) gives a
    token for the agent `agent:<name>` of one team, and `kiln_agent_tokens` keeps only its
    SHA-256. A new token of the same name replaces the old one.
    `POST /teams/:team/agents/:name/revoke` stops it. `POST /mcp` is the MCP server of
    `@modelcontextprotocol/sdk` (Streamable HTTP, no session, JSON answers) with the tools
    `kiln_ready_issues`, `kiln_issue`, `kiln_take_issue` and `kiln_comment_issue`. The tools read
    the stored team document, not the projection. A take runs in `Tracker.#change` as the agent.
    A comment is a thread of `@dovetail-ts/tiptap` in `issue:<ID>`. An agent token also joins the
    room of its team: `KilnUser.agentTeam` is set, and `validateUpdate` checks it as
    `ActorKind.Agent`. An agent writes no issue text in the room, a comment has 10 KB or less,
    and a Linear-backed team gives an agent no ready issue and refuses its take and comment.
    `checkChange` lets an agent take an issue that nobody has, let go of its own issue, move its
    own issue to a started or review state, and write its own events (`DocProblem.AgentOnly`).
    The comment limit counts the bytes of UTF-8. `agents.ts` of
    `@kiln/tracker-docs` has `readyIssues`, `findIssueByKey`, `agentIssue` and `takeIssue`.
  - `GET /team/livery` and `PUT /team/livery` (`src/livery.ts`, three-pane plan TP-9): the team
    livery of the White label screen, in `kiln_team_liveries`. The team is `?team=KEY`, or the
    first team of the user. GET needs `kiln.livery.read` (each role of the team). PUT needs
    `kiln.livery.write` (the owners and the admins of the team). ADR-0012 gives the source order.
    PUT reads the body with `LiveryValue` and `readLivery` of `@kiln/stacks`, and answers 422 for a
    bad value. The row keeps `accentDark` and `builtOnKiln`.
  - The Connections settings (`src/connections.ts`): `GET /github/connections` says if the server
    can remove an install (`KILN_APP_ID` and `KILN_PRIVATE_KEY`) and disconnect
    (`KILN_CLIENT_ID` and `KILN_CLIENT_SECRET`). `POST /github/installations/:id/remove` and
    `POST /github/disconnect` need a session and the GitHub token of the same user in the body.
    GitHub decides who may remove an install: the user of a personal account, or an active admin
    of the organization. An install of another user answers 404, so the answer names no owner. A
    user has 10 writes in one hour. The app lists the installs with the user token
    (`GET /user/installations`), and `ConnectionsFlow` of `@kiln/host` is the statechart.
  - `GET /flags` gives the client payload of Benchdog for the login of the session (FR-2). The
    group `owners` is the login when it is an owner. With no Benchdog, the payload is empty.
  - Access (plan `docs/plans/benchdog-iam.md`, ADR 0009 and ADR 0014): Benchdog Authz
    (`@benchdog-ts/authz`) decides each guard of Kiln and each permission of the Benchdog
    dashboard. `KILN_ROLES` selects the source of the roles (`rolesSource` of
    `src/org-roles.ts`): `github` (the default, the teams of the GitHub org `KILN_GITHUB_ORG`, ADR 0014) or `benchdog` (the grants of Benchdog, only for an active member of the org).
    - `src/policy.ts` is the one policy. The role `owner` has no tenant: each `kiln.*` permission
      and each dashboard permission. `team-admin`, `team-member` and `team-guest` take the team key
      as the tenant, and a grant with no tenant applies in each team. A `team-guest` only reads
      (FR-29): `kiln.cycle.read` and `kiln.member.read`. `admin`, `approver`, `editor` and `viewer`
      are the dashboard roles of Benchdog (`DASHBOARD_ROLES`), with no Kiln permission. `admin` has
      no `authz.grant.write` and no `authz.role.write`, so an admin cannot make themselves an owner.
      `lumberyard-owner`, `lumberyard-editor` and `lumberyard-member` have one `lumberyard.*`
      permission each. `policyWith` adds the same three roles for each app of `KILN_ROLE_APPS` (see
      "Other apps" below). `kiln-server` is the role of the service token: `flag.read`, `flag.write`,
      `flag.kill` and `audit.read`, and no `authz.*` permission. A principal with no grant gets
      `NO_MATCH`.
    - Each guard calls `need(c, access, Permission.X, '<message>', team)` of `src/access.ts`. Keep
      the status codes and the messages of a guard when you change it. A new guard gets a new
      permission `kiln.<resource>.<action>` in `Permission`, and a row in `tests/policy.test.ts`.
    - With `github`, the grant source is `orgRoles` (`src/org-roles.ts`): `githubOrgRoles` of
      `@benchdog-ts/authz` for the prefix `KILN_TEAM_PREFIX` (`kiln-`) and for
      `KILN_BENCHDOG_TEAM_PREFIX` (`benchdog-`). Do not write a second copy of it. The map:
      - An org owner: `owner`, `team-admin` (no tenant) and the dashboard role `admin`.
      - `kiln-admins`: `owner` and `team-admin` (no tenant). `kiln-members`: `team-member` (no
        tenant). No GitHub team gives `team-guest` now.
      - `benchdog-admins|approvers|editors|viewers`: `admin|approver|editor|viewer`. Two teams
        give the higher role.
      - Another login: no grant.
    - With `benchdog`, the grant source is `benchdogRoles` (`src/org-roles.ts`) on the table
      `benchdog_authz_grants`. A login that is not an active member of the org has no role, also
      with a grant. An org owner has the same roles as with `github`, and the server ignores the
      stored grants of an owner. Another member has the stored grants. The table has each login in
      lower case. The server keeps a membership for 4 minutes, and it does not keep the grants. A
      grant of `owner` with no tenant also gives `team-admin` in each team.
    - With `benchdog`, only an `owner` writes a grant, on the Access pages. The rules are in
      `managedStore` (`src/access-store.ts`): the person is an active member of the org, the role is
      in the policy, only a `team-*` role has a tenant (the key of the team), and no grant has a
      resource. Each login goes to the table in lower case. A role definition does not change: the
      guards use the policy of the code. Effective and Explain show the access behind the org, and
      the list shows the stored grants, so an owner can revoke the grant of a person who left. Each
      write asks GitHub again about its author, with no cache.
    - `KILN_OWNERS` is gone. With `github`, the server writes no grant. To give access, add the
      person to a team of the org. To remove it, remove the person from the team: the role ends
      within 5 minutes (the cache of `githubOrgRoles`).
    - The GitHub calls use an installation token of the Kiln GitHub App on the org, with the
      organization permission Members: read only (`installationTokens` of `src/github-app.ts`,
      `KILN_APP_ID` and `KILN_PRIVATE_KEY`). With no ID or no key, nobody has a role.
    - Fail closed: when GitHub or the token fails, `grantsFor` throws `GitHubOrgError`. Authz
      then denies with the reason `ERROR`, and `need` answers 503 (`ROLES_UNAVAILABLE`). The rooms
      refuse each join and write, and the tracker refuses each issue text. The log gets the status
      and the rate limit of GitHub, never the token.
    - The rooms and the tracker read the roles of the org. A person joins the room of a team only
      with an effective `team-admin`, `team-member` or `team-guest` role in the tenant (an owner
      with no team role does not join). A person writes an issue text only with an effective
      `owner`, `team-admin` or `team-member` role. A deny grant removes its role.
    - The member routes keep their path and their guard. `POST /teams/:team/members` and
      `.../members/:login/remove` answer 410: the message names the org, or Benchdog with
      `KILN_ROLES=benchdog`. `GET /teams/:team/members` gives the room members with their role now.
      `GET /teams` gives each team of the server (a room member row or a key of the ledger) where
      the login has a team role.
    - The service principal `kiln:server` has no grant: its role comes from the token, and the
      server asks GitHub nothing for it.
    - The principal of a Kiln route is the session or the host token of the bearer header, or the
      service token `KILN_BENCHDOG_TOKEN` (compared in constant time, principal `kiln:server`). Only
      the `/benchdog/*` routes read the session cookie.
  - The host token (ADR 0015, `src/host-token.ts`): the server of a host app calls Kiln through a
    gateway with an ES256 JWT that lives 60 seconds. `KILN_HOST_ISSUER` is the `iss`, an https
    origin. With no value, the check is off. The keys are at `<iss>/.well-known/jwks.json`.
    - `aud` is `kiln` and nothing more, also for `/benchdog/api/*`. `sub` is `gh:<GitHub ID>`.
      `login`, `node_id`, `iat` and `exp` must be there. `jose` accepts a token with no `exp`, so
      `personOf` checks it.
    - Kiln takes only the person. The principal is the login with the case of GitHub, and a role
      claim has no effect. A login with a colon does not pass (`kiln:server`, `agent:<name>`).
    - A cookie never holds a host token. The gateway removes `Cookie` and `Origin`: the origin guard
      refuses the origin of the host.
    - When the connection to the host fails, a host token gives 503. When its key set times out (5
      seconds) or answers with an error status, a host token gives 401 with no log line, because
      `oidcIdentity` does not tell the reason. A session works as before.
    - The server keeps the key set for 10 minutes. A key that the host removes passes in that time,
      and a restart of the server ends it. A token of a new key can get 401 for 30 seconds.
    - `POST /rooms/token` gives the person of a host token a room token (`r_`, 60 seconds). The
      browser of the host app opens `/dovetail/ws` with it. It works one time: `authenticate` of
      `src/rooms.ts` deletes it. The table `kiln_room_tokens` keeps its SHA-256. Do not read the
      table in a route.
    - The tests sign real tokens with `hostApp()` of `tests/host-app.ts`.
  - Other apps (ADR 0015, `src/service-roles.ts`): `KILN_ROLE_APPS` names the apps, with commas. Each
    one adds the roles `<app>-owner`, `<app>-editor` and `<app>-member`. This repo is public, so do
    not write the name of such an app in it.
    - `GET /service/roles/:login?app=<app>` answers `{ login, app, roles }`, with an empty list for a
      login with no role. The caller sends the secret of its app (`KILN_ROLE_APP_SECRETS`, as
      `<app>=<secret>` with commas). An app reads only its own roles: 403 for another app.
    - The roles are the effective roles behind the org. An owner of Kiln gets `<app>-owner`, because
      the server ignores the stored grants of an org owner. With `KILN_ROLES=benchdog`, a deny grant
      takes it from a member, but not from an org owner.
    - Lumberyard has its roles in the code. It can have a secret, but not a name in `KILN_ROLE_APPS`.
    - `readServerEnv` stops the start for a wrong issuer, app or secret, and shows no secret.
  - The Benchdog in the server (`src/benchdog-mount.ts`): the admin API of `@benchdog-ts/hono` at
    `/benchdog/api/*` on `KyselyStore` and `KyselyMetricStore`, and the files of
    `@benchdog-ts/dashboard` at `/benchdog/`. `authzAdmin()` serves the Access pages on
    `githubManagedStore`: they read the roles of the org, and each write of a grant or a role
    answers 400 with the name of the org. That is with `KILN_ROLES=github`. An error of a request
    under `/benchdog/` also has a `title`, because the dashboard shows only that.
    - The Benchdog migrations have their own migrator (`kiln_benchdog_migration`): the tables of
      `@benchdog-ts/kysely`, `AUTHZ_TABLES_SQL`, and the copy of `kiln_team_members` into grants.
      `2026_12_28_kiln_revoke_old_grants` revokes each grant of before that date.
    - CSRF: an unsafe request under `/benchdog/` that signs in by the cookie must have the origin
      of `KILN_PUBLIC_URL`. On `/benchdog/*`, only that origin may call, with no CORS.
    - The sign-in (`src/benchdog-sign-in.ts`): `GET /benchdog/login` and `GET /benchdog/callback`
      do the web flow of the Kiln GitHub App (`KILN_CLIENT_ID`, `KILN_CLIENT_SECRET`). The
      callback checks `state`, makes a Kiln session, and sets the cookie `__Host-kiln_benchdog`
      (HttpOnly, Secure, SameSite=Lax, `Path=/`, no `Domain`). The state cookie is
      `__Host-kiln_benchdog_state`. The prefix `__Host-` stops a sibling host on
      `*.ember-workbench.dev` from setting them. `POST /benchdog/logout` ends the session.
    - When `KILN_BENCHDOG_URL` is `<KILN_PUBLIC_URL>/benchdog/api`, the calls of Kiln go to
      `app.fetch` and never leave the process. `withAuditSinks` sends each audit entry to
      `benchdogHook` in the process: no webhook secret.
    - The Docker image copies the dashboard files and sets `KILN_BENCHDOG_DASHBOARD_DIR`.
  - `GET /cron/flags` is the Vercel cron job of `vercel.json` (every 5 minutes, the Pro plan). It
    needs `Bearer <CRON_SECRET>`. It polls Waffle, LaunchDarkly, Statsig and GrowthBook, and
    keeps each `SnapshotHistory` in `kiln_flag_snapshots`, with the row locked from the read to
    the write.
  - The gate step `migrations` runs `server/tests/migrations.test.ts` on PGlite. A PGlite takes
    seconds to start, so each test file starts one and empties it for each test.
- `desktop`: the Electron main process (esbuild, CommonJS): the window, the preload script, the
  IPC router, the gh accounts, the scheme `kiln://app`, and the sign-in with the Kiln GitHub App
  by the device flow (DEC-25, ADR-0005). The logic is in `desktop/src` with Vitest tests.
  `desktop/electron` has only the Electron glue. It has its own `tsconfig.json`, which
  `pnpm typecheck` checks.
  - The tokens of the app stay in the main process, sealed with the async API of `safeStorage`
    in `kiln-app-accounts.bin` of the user data folder. With no secret store, they stay in memory.
  - A refresh needs the client secret, so it goes through `POST /auth/refresh` of the worker, with
    the origin `kiln://app`.
  - `KILN_CLIENT_ID` and `KILN_SERVER` set the app and the worker. A build that is not packaged
    also reads `KILN_DEV_GITHUB_URL` and `KILN_DEV_API_URL`: the smoke test sets them to its fake
    GitHub.
- `docs-app`: the guide at `/kiln/guide/` (Ember, Joinery): the overview page and the guide
  pages, one route each, in four groups: Start, Review, Plan and Connect (`app/pages.ts`). A
  production build is for `/kiln/guide/`, and the gate step `guide` (`scripts/check-guide.mjs`)
  checks it. The tests (`pnpm test:guide`) use `GuideBarHarness`, `GuideNavHarness` and
  `GuidePageHarness`. See it: `pnpm --filter docs-app start`.
  - A page of a feature that Kiln does not have yet starts with `<GuideStatus>`: Planned or In
    progress, and what is built now. The test of the contents checks each status.
  - The header, the footer, `workbench-landing.css` and `workbench-guide.css` come from the Ember
    Workbench kit (`workbench-footer.json`, `scripts/workbench-footer/`). Do not edit the kit or
    the files that it writes. Update them with
    `node scripts/workbench-footer/footer.mjs --from <kit>`.
  - A code sample is `{{codeSample '<language>' CODE}}` in a `<pre>` (`docs-app/app/code-sample.ts`).
  - Write the guide from the code, the PRD and the README. Do not describe a feature that Kiln
    does not have.
- `app`: the Ember app (Vite and Embroider). Its render and acceptance tests use the harnesses,
  and each one ends with `a11yAuditChecked()`. They check with `should`, never with `assert`, and
  they read no element with `querySelector`: the lint step refuses both. A value that is not on
  the page (a call of a fake, the URL) goes through `value()` of `app/tests/helpers/value.ts`:
  `await value(() => callsOf(host)).should.eql([...])`. A new harness read gets a test in
  `app/tests/integration/harnesses-test.gts`.

## Benchdog Observe

Benchdog Observe shows the traces, the logs, the issues and the RUM of Kiln in the Benchdog
dashboard of kiln-server (`/benchdog/`). Each setting is optional: with none, nothing starts and
nothing goes out.

- `@kiln/telemetry` (`packages/telemetry`) starts `@benchdog-ts/otel` with the redaction rules of
  Kiln (`KILN_RULES` in `src/rules.ts`, also for the browser): the secret keys, the JWT and API key
  detectors, the secret query parameters, the user and password of a URL, a bearer token and the
  Kiln tokens. Each rule masks. The fetch spans come from the undici instrumentation.
  `@kiln/telemetry/testing` has a fake OTLP receiver for the tests.
- The services are esbuild bundles, so no require hook patches a module. kiln-server gives its own
  copy of `pg` to `instrumentPg`, and takes its request spans from the Hono middleware of
  `@hono/otel` (`requestSpans` in `server/src/telemetry.ts`). The span has the path, never the
  query. kiln-auth makes its spans with `serverSpan` in `worker/src/node.ts`, and records each
  error of 500 or more with `recordError`. The bundle of each needs the `createRequire` banner.
- An issue record has 5 lines of the code around each frame (the context lines of Benchdog). In a
  test, keep a secret value in a constant at the top of the file, not next to the error.
- kiln-server: `KILN_OTLP_ENDPOINT` (`standaloneManifest`) starts telemetry in `src/main.ts`
  before the app. The release is `RAILWAY_GIT_COMMIT_SHA` when Railway gives it, else the version
  of `app/package.json`. The environment is `KILN_FLAGS_ENVIRONMENT`. `kilnFlags` puts each flag
  variation on the span (`flagChecked`). The CORS of the Kiln routes allows `traceparent`,
  `tracestate` and `baggage`.
- `KILN_OBSERVE_CLICKHOUSE_URL` (a secret of `serverManifest`) gives the mount a
  `ClickHouseObserveStore` as `observe`, `privacy` and `sourceMaps`. The admin API checks the
  Observe permissions with the roles of Kiln: `benchdog-viewers` and up read the pages.
- kiln-auth: `KILN_OTLP_ENDPOINT` (`OPTIONAL_KEYS` of `worker/src/config.ts`), service
  `kiln-auth`, environment `production`. The Vercel functions send nothing.
- The PWA: `KILN_OTLP_ENDPOINT` of the build sets `APP.otlpEndpoint`, and the policy adds the
  origin to `connect-src`. `services/observe.ts` starts `startRum` of `@kiln/web` before the host,
  because the RUM core wraps `fetch`. The service is `kiln-app`. Only the origin of
  `KILN_TRACKER_SERVER` gets `traceparent`. The consent is the cookieless mode of OBSERVE.md
  section 3.2: Kiln shows no banner, keeps no ID, and sends page views, web vitals and errors with
  no ID. Spans and events do not go out. No session replay. The tests, the demo and the desktop
  app send nothing: the page of the desktop app connects to nothing.
- The app build makes no source maps, so CI uploads none.

## The issues

`#/issues` (Tracker WI-13, behind the flag `tracker.issues`) is the list by state, the board and
the issue panel of the Issues design board. The `tracker` service holds the team document, the
edits that wait to sync, the undo of the person (Mod+Z) and the presence. Each write goes through
the writers of `TeamDoc`, so the form and the server refuse the same changes. The board writes the
state and the rank of a card. A refused move puts the card back.

The views of the issues (Tracker WI-20, FR-21) are behind the flag `tracker.views`:

- The View switch gets Table and Sheet, and `ViewTools` (`components/issues/view-tools.gts`)
  shows the saved views, the filters, Group by, Swimlanes and the columns. `ViewState` holds the
  view now.
- The board takes the swimlanes of Lattice (ember-lattice WI-19). `groupKeys` gives each key of
  the rows, so the board drops no card. The swimlanes by project also have each open project. A move to another swimlane sets its field with the state
  and the rank, as one undo step. A move in the same state writes no change of state.
- `IssueTable` is the table (a Lattice treegrid: `issueTree` puts each sub-issue under its
  parent, and a loop of parents becomes roots) and the sheet (a Lattice grid with
  `<g.SelectionColumn>`). The sheet sets one field of the selected issues with `bulkSet`: each
  issue is its own write, and the report names each issue that the document refused.
- The team document has the map `views` (`<view id>`), read by `savedViews`. A view with an
  `owner` is for that person only: nobody else writes or deletes it. A view with no owner is for
  the team. `checkChange` checks each view, so the server refuses the same views.

The palette and search (Tracker WI-21, FR-22) are behind the flag `tracker.palette`:

- The page has the `CommandPalette` of `@scribe-ts/palette`, opened with Mod+K or the button
  **Search or run a command**. `components/issues/palette.ts` has the commands and the search.
- `issueCommands` gives the commands of the issue of the panel. The palette reads `commands`
  through a getter, so each title names the issue now. Each run writes through the `tracker`
  service, so Mod+Z of the page takes it back. Kiln does not use the `UndoStack` of Scribe.
  After a run the button of the palette gets the focus, so Mod+Z reaches the page.
- `IssueSearch` reads the local team document with `@scribe-ts/local` (MiniSearch): the key,
  the title and the old keys of `TeamDoc.aliases()`. Online, it also asks the server with
  `@scribe-ts/postgres` through the `kilnServer` port, for the other teams only. A 200 answer must
  read as a Millwork value.
- `POST /scribe/search-results` of the server (`server/src/search.ts`) is the search endpoint of
  `@scribe-ts/server` on the view `tracker_issue_search`. It needs a session (401), and its
  filter keeps each hit in the teams of the user. The migration adds `pg_trgm`, so a PGlite of a
  test needs the extension: use `newPGlite()` of `packages/db/tests/pglite.ts`.
- Test the palette with `PaletteHarness` of `@scribe-ts/test-support`.

## Projects, cycles, triage and the inbox

`#/issues/planning` (Tracker WI-22, FR-23, behind the flags `tracker.issues` and
`tracker.planning`) has four tabs: Projects, Cycles, Triage and Inbox. No design board has these
screens, so the page uses the parts of the Issues board. The issues page links to it.

- The team document has the maps `projects`, `initiatives` and `cycles` (`<id>/<field>`),
  `milestones` and `updates` (`<project id>/<id>`), `subscriptions` (`<issue id>/<login>`),
  `attachments` (`<issue id>/<id>`) and `inbox` (`<login>`). `checkChange` checks each one.
- An issue points at a project or a cycle by name (its fields `project` and `cycle`), so the name
  and the creation of a project, an initiative or a cycle do not change (`DocProblem.Fixed`).
- A project names its repos of GitHub (`repos`, each as owner/name). `openProjectNames` gives the
  projects that take new issues: the choices of the panel, New issue, the sheet and the palette.
- Only the author changes or deletes a project update or an attachment. A person subscribes and
  marks the inbox only in that person's name. An attachment is an https link.
- The author and the assignee always follow an issue, so the panel shows them no Subscribe
  button. `subscribed` reads the subscription row of one person.
- The panel shows only the refusals of its own writes. The page alert shows the other refusals.
- `planning.ts` of `@kiln/tracker-docs` has the reads: `projects`, `initiatives`, `cycles`,
  `cycleLoad` (the medians against the capacity), `triageIssues`, `subscribers`, `attachments`
  and `inbox` (the moves of others on the issues that a person follows, for 14 days).
- An estimate is optional for now (FR-9). So an accept is a move to Backlog, and a decline is a move
  to Canceled. The panel shows the cycle as the Issues board has it:
  "Cycle 4 · likely 18 of 24 days".
- The server does not project these maps into tables yet. `GET /export` has them in the snapshot.

## The feature cycles

`#/insights/cycles` (Tracker WI-32, behind the flag `tracker.cycles`) is the InsightsCycles
board. The item Cycles of the bar opens it, because the Coder insights have the name Insights. The `cycles` service reads `GET /cycles` with
`CyclesLoad` of `@kiln/flags/cycles-load`. The server makes all the numbers with `cyclesOf` of
`@kiln/flags` (`src/insights.ts`), and the page only gives the words
(`app/app/components/cycles/text.ts`). The halt rate says how many Live features have a source
that reports halts (`haltCoverage`). A source with no halts shows n/a. The chart of the runs and
the chart of the cycles are markup, because no Workbench part draws a histogram or a bar of
stages with marks. `cyclesAnswer` of `@kiln/host` is the recorded answer of the board.

## Forecasts, the range check and the insights of the estimates

The flag `tracker.forecast` (Tracker WI-23, FR-24 to FR-26) gives the forecast in time. When the
flag is off, the forecast panel of the stick shows only where the plan ends in estimated days.

- The issues page gets the Ranges card, the Plan card (the forecast of the first started project
  with days left) and the link **Insights**. The issue panel gets the hint of a likely time:
  the days to Live of the Live issues with that likely time, and how many landed inside.
- `#/insights/estimates?project=<name>` (`components/estimates/`) shows the range check and the
  bias, a Lattice grid of the likely times (the days to Live), the progress of the projects and the
  cycles, and the issues in each state. No design board has this screen, so it uses the parts of
  the InsightsCycles board. The project detail of the planning page links to it.
- `insights.ts` of `@kiln/tracker-docs` has the reads: `estimateInsights`, `progressOf` and
  `stageCounts`. The range check of a project uses the bias of the whole team.
- The server has no `GET /api/forecast` yet. The app runs the forecast in the Web Worker.

## Linear-backed teams and imports

Tracker WI-24 (FR-27, DEC-5): a team has one source of issues, Kiln or Linear. A write to Linear
has no rollback: test a change on a scratch Linear workspace first.

- The team document has `team/backing` (`Backing` of `@kiln/tracker-docs`). Only the server
  writes it. In a Linear-backed team, `checkChange` refuses each write of a person or an agent
  with `DocProblem.LinearBacked`, except the field `time`: the estimate in days stays in Kiln. The server writes as `ActorKind.Linear`, and `checkChange`
  treats it as the server. `validateUpdate` also refuses each issue text of a Linear-backed room.
- `external.ts` of `@kiln/tracker-docs`: `linkLinear`, `mirrorIssue` (field by field, so a
  second delivery writes nothing) and `importIssues`. The key of a mirrored issue is the
  identifier of Linear, and the ID is the UUID of Linear. The ledger gives a Linear-backed team no
  key (`Tracker.#giveKeys` reads `kiln_linear_links`). Linear keeps its estimate in points, so
  Kiln does not mirror or send an estimate.
- `server/src/linear.ts` is the GraphQL client of Linear, the check of `Linear-Signature`, and the
  seal of the Linear API key (AES-256-GCM with `KILN_LINEAR_TOKEN_KEY`). The comments name the
  pages of the documentation of Linear. Do not write a query from memory. The table
  `kiln_linear_links` keeps the sealed key.
- `server/src/linear-routes.ts`: `POST /teams/:team/linear` (owners: link a new team),
  `POST /teams/:team/linear/issues/:id` (members: Linear first, then the document),
  `POST /hooks/linear` (it reads the issue again from Linear) and `POST /teams/:team/import`
  (owners: the pages of Linear, Jira or GitHub Issues, read in `server/src/imports.ts`). The
  import gives keys, then adds each old key to the ledger and to the document as an alias. An
  alias can be a key or `owner/repo#n` of GitHub Issues (`GITHUB_ISSUE`).
- The tests read recorded answers in `server/tests/answers/linear/`, `jira-search.json` and
  `github-issues.json`. No test calls Linear, Jira or GitHub.
- In the app, the `tracker` service sends an edit of a Linear-backed team through the
  `kilnServer` port, behind the flag `tracker.linear`. With no network, it refuses the edit with
  the words of `DocProblem.LinearBacked`. The issues page shows the note **Linear backs this
  team**.

## The parity rows and your own server

Tracker WI-26 (FR-29, FR-30). `packages/tracker-docs/spec/parity.json` is the parity matrix of
the one-pager: each row names its tests, and `tests/parity-matrix.test.ts` checks that each named
test exists. A renamed test must change the matrix too.

- `parity.ts` of `@kiln/tracker-docs`: the maps `types`, `fields`, `templates`, `rules`
  (`<id>`, admins only), `values` (`<issue id>/<field id>`), `roles` (`<login>`) and `fired`
  (`<rule id>/<issue id>/<event id>`). Only the server writes `roles` and `fired`. A person with
  no role is a member. `checkChange` refuses each write of a guest (`DocProblem.ReadOnly`), except
  its own `inbox` and `subscriptions` entries, and
  each change of the settings maps by a person who is not an admin (`DocProblem.AdminOnly`).
- `checkFieldValue` checks a custom field value by its kind. The inline editors of the issue
  panel (`components/issues/custom-rows.gts`) use the same check. The issue field `type` points at a
  type of the team.
- A saved view has `fields` (`<field id>=<value>`). A view saved before WI-26 reads with no
  field filter (`readSavedView`).
- `runRules` runs each rule one time for each change of state after the rule was saved. A rule
  never sets the state, so a rule cannot start another rule. The server runs it in the pass of
  the room (`Tracker.#runRules`).
- The server (`src/members.ts`, `src/webhooks.ts`): the teams of the GitHub org give the roles
  (ADR 0014). At each join of a room, `Tracker.setRole` writes the role into the team document
  (`docRoleOf`: `team-admin` is `admin`). The write routes of the members answer 410. Each team
  is private: Kiln has no workspace membership above the GitHub sign-in, so it has no public
  team.
- Webhooks out: `POST /teams/:team/webhooks` gives a signing secret one time, and the table keeps
  it sealed with `KILN_WEBHOOK_KEY`. `deliverWebhooks` runs after each pass (`afterPass` of the
  tracker), posts each new change of state with `x-kiln-signature`, and marks it in
  `kiln_webhook_deliveries`. A failed delivery goes again at the next pass. The URL must be https on a
  public host: `isPublicHttps` refuses `localhost`, a private address and a name with no dot.
- `#/issues/settings` (`components/settings/`, behind the flags `tracker.issues` and
  `tracker.parity`): the tabs Types, Fields, Templates and Rules, with Formwright forms for an
  admin, and **Make the issue** from a template. No design board has this screen, so it uses the
  parts of the Issues board. Test it with `TeamSettingsHarness`, and the forms with `FormHarness`
  of `@ember-formwright/test-support`.
- Your own server: `server/src/main.ts` starts the database (the migrations run first), then
  serves the routes and the Dovetail rooms on one port (`standaloneServer`). With `CRON_SECRET`, it
  polls the flags each 5 minutes. `pnpm --filter @kiln/server bundle` writes `dist/main.mjs` with
  esbuild. `server/Dockerfile` and `server/compose.yaml` (Postgres 17, `KILN_DATABASE_TLS: 'off'`
  on the private network) run it. `server/till.yml` lists each key of `serverManifest` and
  `flagManifest` and `standaloneManifest`, and a test checks it. `main.ts` reads `PORT`, `HOST`,
  `KILN_OTLP_ENDPOINT` and `CRON_SECRET` through `readStandaloneEnv` and `readServerEnv`, never
  from `process.env`.

## The import of a plan

The story stick of a plan has the button **Import into <KEY>** (Tracker WI-14, behind the flag
`tracker.import`, in `app/app/components/story-stick/plan-import.gts`). The route `stick-plan`
opens the team with `tracker.open`, as the route `issues` does. A plan whose `links.json` has the
tracker kind `kiln` and another space does not go into the team.

## The story stick over issues

`#/issues/stick?project=<project>` (or `?cycle=<cycle>`) is the stick over the issues of the team
(Tracker WI-16, FR-16, behind the flags `tracker.issues` and `tracker.issue-stick`). The plan of
an issue in the issue panel links to it. `issueStick` of `@kiln/tracker-docs` gives the items:
the key is the ID of the bar, and each assignee is a lane. `StickChart`
(`app/app/components/story-stick/chart.gts`) draws the stick of a plan and the stick over issues.
`StickForecast` is the forecast panel of the Plan board; the Web Worker of the stick gives its
`outlookOf`. The edits go through the writers of `TeamDoc` with the undo of the person: the
median (a drag of the end of a bar, Shift+Arrow on a bar, or the panel), the lane (the
assignee) and a new blocker (only `blockerChoices`, so no loop). LatticeTimeline has no drag:
the page reads the pointer on the bar that Lattice draws.

## Jig stories

Each component of the page has Jig stories in `app/app/stories/`, as `<name>.story.gts`. A story
gets its data from `app/app/stories/seed.ts`: a `FakeHost` with recorded answers and a fake
clock, so no story calls the network or starts a timer. The app does not load the stories: only
the Jig page (`app/jig/`) and the story tests do. `staticAppPaths` in `app/ember-cli-build.mjs`
keeps the folder out of the modules of the app, and the check of the PWA build refuses the code
of `FakeHost`.

- A play function reads the page with the Kiln harnesses. The plugin `harnessed()` of
  `@jig-ts/harnessed` gives it `env`: build each harness with it, and check with `should`. The
  `harness` of the context has no `should` in 0.2.0, so do not check with it.
- See the stories: `pnpm --filter kiln exec vite`, then open `/jig/`.
- Build the Jig page: `pnpm --filter kiln build:jig` (to `app/dist-jig/`).
- `app/tests/stories-test.ts` runs each story as an Ember test: the story renders, its play
  function passes, and it passes the axe audit in the light and in the dark theme.

## The look of the app

The approved boards of the app polish (2026-12-26) set these rules:

- Six text sizes: 12, 13, 14, 16, 20 and 28 px, the tokens `--kiln-text-xs` to `--kiln-text-xl` of
  `app.css`. `scripts/type-scale.test.mjs` refuses another size in `app/app/styles`, and the gate
  step `screens` measures the text of each screen (`SIZES`).
- Grey for a normal state (Approved, Checks pass, Up to date). A colour and weight say that someone
  must act. A page has one filled button.
- Icons are lucide line icons with a stroke of 1.75, not typed characters. An icon goes beside its
  text, never above it.
- A stack leads with the name of its plan (`StackListService.nameOf`), then its repo and number.
- The rail (`components/stack-list/rail.gts`) and the drawing of the panel (`stack-drawing.gts`)
  show the stack down to its base branch. Only the pull request at the base can merge.

## The phone layout

Under 600 CSS px of the shell, the page shows first (FR-24). `ShellService.phone` holds it, from the
width of the frame. `ShellFrame` then puts the sidebar into a Joinery Sheet, the drawer. The title
row of `ShellToolbar` stays at the top and has the button **Menu**. Escape, the scrim, the button of
its head and each link of the drawer close it, and the focus goes back to the button. The drawer is
closed at first, so the frame asks `SidebarService.read` for the list and the team. Each control is
44 px high or more. The PR frame has the way back to its stack in the title row and its actions in
a bar at the bottom (`components/pr-frame/phone.gts`).

Under 600 CSS px of the shell, the list has the phone layout (FR-24): `data-layout='phone'` on
the list. `app/app/components/stack-list/layout.ts` has the limit and the width observer. The
Tree has one `LatticeGrid` for each layout, in the template form of Lattice 1.1, because the row
height of a grid does not change. The two grids share the expanded rows through `@state` and
`@onStateChange`, so a stack that the user collapsed stays collapsed after a refresh or a change
of the layout.

The tests of the phone layout count lines of text, and `system-ui` is a different font on each
computer. So `app/tests/index.html` sets `--font-sans` to the metrics of Arial: Arial on macOS,
Liberation Sans on Linux (`fonts-liberation`). `app/tests/unit/test-font-test.ts` fails when the
computer has neither font.

A plain package exports its source (`src/index.ts`). A test imports a package by its name.

## Rules

- Write the test first, and see it fail. Then write the code.
- Use the Ember Workbench libraries: Joinery components and tokens, Lattice for the lists and
  the diff, Switchyard for the flows, Harnessed harnesses and `should` matchers for the tests,
  and Jig stories. Before you write a part of the page by hand, look for a Joinery or Lattice
  component that does it (the shell, a badge, a spinner, a dialog, a menu). Write it by hand
  only when no Workbench component fits, and say why in a comment.
- No test calls the network. A GitHub test uses a recorded answer and the `fetch` option.
- Do not write a GitHub request or response from memory. Read the GitHub documentation or the
  schema, and put its URL next to the code. Spike FW-1 of the plan checks each name.
- A document of a pull request is untrusted HTML. Show it only in a sandboxed frame with no
  token.
- Kiln never sets `ANTHROPIC_API_KEY` and never runs `claude --bare`: the Claude panel uses the
  user's own `claude` login.
- Write all prose in ASD-STE100 Simplified Technical English.

## Plans and decisions

The plan, the one-pager and the ADRs are skillsaw pages: one HTML file for each, and the HTML is
the source. `docs/index.html` is their knowledge base. Do not write a new plan or ADR in
Markdown.

- A new decision: `npx @skillsaw/cli adr new <slug> --title "<Decision>" --owner "<Deciders>" --prd docs/prd/2026-12-04-kiln-plan`.
- After you edit a page: `npx @skillsaw/cli prd build <file>` (or `adr build`, `one-pager build`),
  then `npx @skillsaw/cli tree build`. Do not edit `docs/prd/index.html`,
  `docs/one-pagers/index.html`, `docs/index.html` or `docs/*/_assets/`: the CLI writes them.
- `docs/tree.json` places the pages in the knowledge base. Its `up` link goes to the Ember
  Workbench knowledge base.

## Prose

Write the site, the guide and the pages at about 80% strictness to ASD-STE100 Simplified
Technical English:

- Use the active voice. Use the imperative for instructions.
- Use simple, common words: "use", not "utilize"; "show", not "display".
- Keep each sentence under 20 words. Put one action in each sentence.
- Remove fluff, filler adjectives, jokes and ambiguity. Write "do not", not "don't".

Code, commands, identifiers, quoted text and the UI copy of examples stay as they are.
