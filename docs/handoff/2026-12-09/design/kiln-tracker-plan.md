# Kiln Tracker: the implementation plan

Source: https://joegaudet.com/kiln/docs/prd/2026-12-06-kiln-tracker/index.html
(on `main` of joegaudet/kiln, `docs/prd/2026-12-06-kiln-tracker/`). This plan does not
repeat the PRD. It gives the status of each work item, the order, the gates in other repos,
and the decisions that only Joe can make. State on 2026-12-06.

## 1. Decisions that block work (Joe)

| Item | Blocks | Question |
|---|---|---|
| FW-1 | the deploy of WI-4 (step 1) | Which host (Railway or Fly.io), which Postgres (Neon or Supabase), which monthly limit? |
| FW-4 | step 3 (WI-11, WI-12, WI-13) | Yjs or Loro for the team document (DEC-12), and the size limit of a team document (DEC-10)? |
| Open DECs | the steps that use them | DEC-5, 7, 8 and 10 to 14 have no owner choice yet. Read the "Alternatives considered" section and choose. |
| Kiln GitHub App + auth worker | step 1 (`POST /session`) | `~/dev/kiln-setup-auth.sh` is not run yet. `POST /session` checks the token of that App. |

Recommendation for FW-1: run WI-4 on Fly.io with Neon first. WI-34 already knows the Neon
pooler. Then do the one-week check of FW-1 before the first deploy with real data.

## 2. Status of the work items

Legend: **done** = on `main` of its repo. **PR** = open pull request. **part** = some code
exists. **open** = no code.

| Step | WI | Repo | State | Estimate (min, med, max) |
|---|---|---|---|---|
| 1 | WI-4 Kiln server (Hono, Postgres, sessions, rooms) | kiln | open | 5, 8, 13 |
| 1 | WI-5 Kysely store for Benchdog | benchdog | open (a Prisma store exists; keep Kysely, the PRD chose it) | 3, 5, 8 |
| 1 | WI-6 Benchdog flags in Kiln, Operate | kiln | open | 3, 5, 8 |
| 1 | WI-10 Postgres stores for Dovetail | dovetail | done for `DocPersistence` (`packages/server/tests/postgres.test.ts`). Check that `NotificationStore` runs the memory-store tests. | 3, 5, 8 |
| 1 | WI-34 `packages/db`, key ledger on Postgres | kiln | done | 3, 5, 8 |
| 2 | WI-1, WI-2, WI-3 engine, range, forecast | kiln | done | — |
| 2 | WI-7 `LatticeTimeline` | ember-lattice | PR #21, green, mergeable | 8, 13, 21 |
| 2 | WI-8 links.json version 2 | skillsaw | PR #32, green, mergeable | 2, 3, 5 |
| 2 | WI-9 story stick, read only | kiln | PR #7, draft (waits for #21 and #32) | 3, 5, 8 |
| 3 | WI-11 document schema (`packages/tracker-docs`) | kiln | open | — |
| 3 | WI-12 tracker rooms, checks, keys, projection | kiln | open | 5, 8, 13 |
| 3 | WI-13 issue list and panel | kiln | open | 5, 8, 13 |
| 3 | WI-27 server writes, IndexedDB cache, tracked map | dovetail | part: `core/src/db.ts` keeps doc updates in IndexedDB. No server-origin write, no tracked map. | 5, 8, 13 |
| 3 | WI-28 Lattice data source on a shared map | dovetail | part: `integrations/src/lattice.ts` gives live rows. No board or timeline source, no write back. | 3, 5, 8 |
| 3 | WI-33 key rules, `MemoryKeyLedger` | kiln | done | — |
| 4 | WI-14 import a PRD, tracker kind `kiln` | kiln + skillsaw | open | 3, 5, 8 |
| 4 | WI-15 pull requests move issues | kiln | open | 2, 3, 5 |
| 4 | WI-16 stick over issues, with edits | kiln | open | 5, 8, 13 |
| 5 | WI-17 metrics, guards, `rollout.completed` | benchdog | open | 5, 8, 13 |
| 5 | WI-18 metrics, OPS issues, Live state | kiln | open | 3, 5, 8 |
| 5 | WI-29 rollout events in the audit log | benchdog | open | 2, 3, 5 |
| 5 | WI-30, WI-31 cycle and prediction | kiln | done | — |
| 5 | WI-32 feature cycles in the app and server | kiln | open | 5, 8, 13 |
| 6 | WI-19 swimlanes on the Lattice board | ember-lattice | open | 3, 5, 8 |
| 6 | WI-20 board, table, sheet, saved views | kiln | open | 5, 8, 13 |
| 6 | WI-21 palette and search | kiln | open | 3, 5, 8 |
| 7 | WI-22 projects, cycles, triage, inbox | kiln | open | 8, 13, 21 |
| 7 | WI-23 forecasts, range check, insights | kiln | open | 3, 5, 8 |
| 8 | WI-24 Linear-backed teams, imports | kiln | open | 8, 13, 21 |
| 9 | WI-25 agents take ready work | kiln (+ foreman) | open | 5, 8, 13 |
| 10 | WI-26 parity rows, your own server | kiln | open | 8, 13, 21 |

Done: 9 of 34. In a PR: 3. Partly built: 3.

## 3. Order of work

Each step ships behind its flag, for the group owners first. A sibling release comes before
the Kiln work that uses it.

### Step 2 first (the critical path now)

Step 2 needs no server, so it ships before step 1.

1. Release skillsaw with WI-8:
   `cd ~/dev/skillsaw && bash ~/.claude/skills/oss-release/release.sh --merge claude/tracker-wi8-links-v2`
2. Release ember-lattice with WI-7:
   `cd ~/dev/ember-lattice && bash ~/.claude/skills/oss-release/release.sh --merge claude/tracker-wi7-timeline`
3. On kiln#7: bump `@ember-lattice/*` and skillsaw, remove the local link, make CI green,
   and take the PR out of draft.
4. Regenerate the links.json of this PRD with skillsaw version 2, so the stick draws this plan.

### Step 1: the server and the flags

1. Dovetail: finish WI-10 (the `NotificationStore` check). Release.
2. Benchdog: WI-5, the Kysely store, on the shared `store-tests`. Release.
3. Kiln: WI-4 server package (`server/`), on `packages/db`. Gate: a migration check on PGlite.
4. Kiln: WI-6, the Benchdog admin API on the server, `@benchdog-ts/ember` in the app,
   and the Operate area.
5. Deploy after FW-1 and after the auth setup (section 1).

### Step 3: issues (after FW-4)

1. Dovetail: WI-27 and WI-28. Release.
2. Kiln: WI-11, then WI-12, then WI-13. WI-11 is the base of the two others.

### Step 4: Kiln tracks its own build

WI-14, then import this PRD into Kiln. From this point the build continues in Kiln, not in
this file. Then WI-15 and WI-16.

### Step 5: Benchdog monitors Kiln

1. Benchdog: WI-29, then WI-17. Release.
2. Kiln: WI-18, then WI-32.

### Steps 6 to 10

Follow the PRD order. WI-19 (ember-lattice) comes before WI-20. Step 8 (WI-24) writes to
Linear and has no rollback: test it on a scratch Linear workspace first.

## 4. Rules for each work item

- TDD: the test first, red, then green.
- Each new Lattice surface (WI-7, WI-19) has a harness test and a Jig story.
- Demos, stories and site pages use Joinery parts and styles.
- The engine vectors (`packages/tracker/spec/vectors/`) run in the app and on the server (NFR-9).
- One branch and one PR for each work item, from `origin/main`. Do not branch from
  `~/dev/wt-kiln-tracker`: it is a stale branch (`docs/joe/kiln-tracker`, PR #2 closed).
- Release each repo with `oss-release` (`release.sh --merge <branch>`). Kiln itself has no
  npm packages: use `~/dev/ship-kiln-0.1.sh` for its app release.

## 5. Risks

- Step 1 puts the first user data on a server. The backup and restore check (NFR-7) must pass
  before the flag goes past the owners.
- FW-4 can change the engine from Yjs to Loro. Do not start WI-11 before that decision.
- Step 8 writes to Linear with no rollback.
