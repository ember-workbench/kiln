# Kiln handoff, 2026-12-09

This document collects the open Kiln work of six Claude sessions. A remote session can continue from it.
All work is on GitHub. Nothing is merged, tagged or published. The newest status is "Status on 2026-12-14".

## How to start in a remote session

1. Clone `ember-workbench/kiln` (it moved from `joegaudet/kiln`, #82). Check out the branch `docs/joe/kiln-handoff`, which holds this file.
2. Read the section "Rules" below before you change code.
3. Select a workstream from the "Work left" table. Each workstream names its branch and PR.
4. The design sources are in `design/`, next to this file. The live canvas is https://claude.ai/artifact/7guJXk2H1PrwXTr5ASvKrT.

## Status on 2026-12-14

A scheduled remote session did tasks TP-12, TP-13, the merge of `main` into the stack, D2 and the ship script. The owner said "Finish the work". Each PR stays a draft. Nothing is merged, tagged or published.

The repo moved to `ember-workbench/kiln` (#82). Use that name, not `joegaudet/kiln`.

| Task | Branch | PR | Commits | State |
|---|---|---|---|---|
| TP-12: the Graph boards and Graph A in the demo | `feat/joe/three-pane-tp12-graph` | #85 | 2476e11, merges 007ca17, 9c4c066, 4856d57 | Done. The boards are on this branch (651b039). The owner picks A, B or C (question 20). |
| TP-13: the sidebar of 314 px, and side bars that resize and stow | `feat/joe/three-pane-tp13-shell` | #86 | cd69a4c, 0a70dc7, f1b3bc2, merge 6b1651c | Done. Boards at 314 px: 2e719f6. |
| Merge `main` into the stack | #52 to #86 | #52 to #86 | see below | Done. No force push. |
| D2: #26 and #37 | — | #26, #37 | comments | Done. A comment on each says that the three-pane stack replaces it. The owner closes them. |
| Ship script | `docs/joe/kiln-handoff` | #72 | see the log of this branch | Done. Not run. |

### The merge of `main` into the stack

- The branch of #75 (`feat/joe/benchdog-iam`) holds the head of #52, so `main` has each change of #52. The merge into #52 (d450912) takes the side of `main`: the tree of #52 is the tree of `main`, and #52 shows no change.
- #53 (e89a7d6): only `pnpm-workspace.yaml` and `pnpm-lock.yaml` had conflicts. They take the side of `main` (Lattice 1.4.0).
- #53 (0592b03): with Lattice 1.4.0, the scripts of the page of #53 and #54 were 436,321 bytes with gzip, more than the 435,639 of NFR-1. The Workbench footer now loads after the start (`LazyFooter`). The scripts are 435,573 bytes: 66 bytes under the limit. TP-1 removes the footer, so the later branches do not need it.
- #54, TP-0 (501c9d9): `main` added ADR-0009 (Benchdog Authz). The livery ADR of TP-0 is now **ADR-0012** (`docs/adr/0012-livery-source-order`), because #77, #79 and #80 use ADR-0010 and ADR-0011. The skillsaw CLI wrote the pages again (`adr build`, `prd build`, `tree build`); `tree check` passes.
- #55, TP-1 (8657e5b): TP-1 removes the footer; `main` changed its URLs. The footer stays removed.
- #63, TP-9 (4715ccc): the livery routes of TP-9 used the role column. Now they use `need` of Benchdog Authz: `kiln.livery.read` (each role of the team) and `kiln.livery.write` (owners and admins). The CORS of the Kiln routes keeps PUT.
- #64, TP-10 (f717ce0): the body limit of PUT /team/livery made a new request, so Benchdog Authz found no principal, and each PUT answered 500. The guard now runs before the body limit.
- #64, TP-10 (11e0772): the Ember tests pin the time zone (America/New_York), as TP-11 does.
- #69, TP-11 (0420c53): the code comments name ADR-0012.

### The gate at the top of the stack (TP-13, #86)

`pnpm gate` on Node 24.22.3, at 6b1651c (the top of the stack, with `main` merged in): all 14 steps pass.

| Step | Pass | Fail |
|---|---|---|
| controls | 844 (with 25 separators) | 0 |
| screens | 86 | 0 |
| unit (Vitest) | 1416 (21 skipped: the Postgres tests need `KILN_TEST_DATABASE_URL`) | 0 |
| unit (node --test) | 110 | 0 |
| migrations | 4 | 0 |
| ember (`app`) | 612 | 0 |
| guide-ember | 43 | 0 |

On GitHub, CI ran the gate on each branch after the merges. At 18:17 UTC the gate passed on #52 to #63, #69 and #85. It failed on #64 (TP-10) before and after the merge: its board test expects 9:02 AM, and CI runs in UTC. 11e0772 pins `TZ=America/New_York` in testem, as TP-11 does, and CI runs again. The macOS job `package (desktop)` waited for a runner, and GitHub cancelled it on some branches (#53, TP-8, TP-11) with no runner. The ship script starts a cancelled check again (`rerun-failed-jobs`) and waits.

### Owner questions (new on 2026-12-14)

| # | Question | Source |
|---|---|---|
| 20 | The Graph view: Graph A (built), B or C? See section 2a. | TP-12, #85 |
| 21 | The Graph rows show the link words, not the link chips (as the Tree of board Stacks). The chips stay in the Cards view and the PR frame. Keep it? | #85 |
| 22 | Kiln does not keep the widths of the side bars after a reload. Keep them in the preferences (`localStorage`)? | #86 |
| 23 | The inspector of a page with no inspector button does not stow. Keep it? | #86 |
| 24 | From 600 to 1023 px the sidebar stays 272 px (decision 3), and it has no separator there. Keep it? | #86 |
| 25 | #53 and #54 are 66 bytes under the NFR-1 limit. A new byte in the shell of `main` fails them again. Raise the limit, or keep it? | #53 |
| 26 | The livery ADR is now ADR-0012. #77 and #79 both use ADR-0010. One of them must change its number. | #54, #77, #79 |
| 27 | The Workbench footer of #53 still links to `joegaudet.com/kiln` (the footer kit). TP-1 removes the footer. | #53 |

### Ship

The owner runs one command from a clone of `ember-workbench/kiln` with the branch `docs/joe/kiln-handoff`:

```bash
bash scripts/ship-three-pane.sh --check   # changes nothing: the state of each PR
bash scripts/ship-three-pane.sh           # merges #52 … #86 in order, then runs the release
```

- It merges #52, #53, #54 to #64, #69, #85 and #86 in order, with a merge commit at the head that the checks passed on. It sets the base of the next PR to `main`, waits until GitHub can merge it, waits for its checks, and marks it ready for review.
- Then it runs `bash ~/.claude/skills/oss-release/release.sh` from the root of the repo. `--no-release` stops before it.
- It is safe to run again after a failure: it skips each merged PR, and does only the steps that are not done. It stops on a failed check, on a conflict, on a closed PR, and on a PR whose head branch is not the expected one. It starts a cancelled check (a macOS job with no runner) again, two times at most.
- A session tested it with a fake `gh` (all green, a failed check, a failed merge and a run again, a conflict). Nobody ran it against GitHub.

### Still open after 2026-12-14

- The owner answers questions 20 to 27 (and 1 to 15 above).
- The owner runs the ship script. CI must be green on each PR first; the script waits for it.
- Guide pages and the site: not changed (the rules ask the owner first). Section 4 is still open.
- The design gaps of section 2 are still open (blocker lines on the Story stick, and the rest).

## Status on 2026-12-10

A scheduled remote session continued this handoff. Each PR stays a draft. Nothing is merged, tagged or published.

| Task | Branch | Commits | State |
|---|---|---|---|
| TP-11, PR #69 | `feat/joe/three-pane-tp11-polish` | a8091ac, 3e69466 | Done, except the open items below. The full gate passes at 3e69466. |
| Factories one-pager, PR #70 | `docs/joe/factory-plan` | ffb8edd | Done. Status In review. `one-pager check` is ok. |
| Design to ship, PR #71 | `docs/joe/skillsaw-workflows` | 90a0cd4 | Done. Set B (Gem facets) is the default. The owner must publish the artifacts again. |
| skillsaw PR #45 | `feat/joe/cross-lab-review` | 11b9c4a | Rebased and green (an earlier session). |

The gate of #69 at 3e69466 (Node 24.11.1): controls 707 controls on 32 screens, screens 86 of 86, Vitest 1309 pass and 21 skipped (Postgres tests with no `KILN_TEST_DATABASE_URL`), node --test 109, migrations 3, Ember `app` 602, Ember guide 35. No step fails.

### Still open after 2026-12-10

- #69: the demo sidebar has the repo joegaudet/harnessed, which no board draws. Owner decision 16.
- #69: on the first load, the Stacks inspector says "waits for a fix to its checks", not "test (chrome)". Owner decision 17.
- #69: no board draws the Graph view. Owner decision 18.
- #69: mark it ready for review only after the owner answers 16 to 18. The stack #53 to #69 still waits for the tracker PRs (D1).
- #70: publish the one-pager, and send the summary to the owner.
- #71: publish the one-pager and the tour again to their artifacts (owner). Then write the PRD after approval.
- The pages of #70 and #71 already have the old breadcrumb (`https://kiln.ember-workbench.dev`) from their first commits. This session did not build the pages again, so it added no new rewrites. Build them again after #45 merges.

**Next:** deploy Kiln on Railway first. See `RAILWAY-PLAN.md` next to this file.

## Rules

- Test first (TDD). Run the gate before you push: `volta run --node 24.11.1 pnpm gate`.
- Never merge, tag or publish. Draft PRs are permitted.
- Never use `git add .` or `--no-verify`. Do not suppress errors.
- Write all prose in ASD-STE100 Simplified Technical English.
- Each demo screen must match its board on the canvas exactly. "Close" is not done.
- Every control of the demo must work. The gate step `controls` clicks each control.
- Ask the owner before you change a guide page or the marketing site.
- A release is one command for the owner (`oss-release`). Fix the script, and do not do the steps by hand.
- The repo is `ember-workbench/kiln` now. Push with a token that can write to it. Do not force-push: to bring a branch up to date, merge its base into it.

## Source sessions

| Session | Topic | Branch / PR |
|---|---|---|
| `1ec3719c` | Ladders, insights and tracker release; demo parity; three-pane build TP-0 to TP-11 | #52, #53, #54 to #64, #69 |
| `aadc648c` | Three-pane mock-up, tracker design, white label, the build plan | `design/kiln-three-pane/` |
| `3bb8bfb5` | Kiln design to ship (skillsaw and design skills in Kiln) | #71 |
| `132fcc54` | Factories in Kiln (Gas City and any factory) | #70 |
| `08064255` | Cross-lab review in skillsaw; Kiln lab attribution plan | skillsaw #45, `design/kiln-lab-attribution-plan.md` |
| `383b6dfd` | Workbench site standard; Kiln site PR | #45 (on #34) |

## The PR stacks

```
main
├── #29 … #51  tracker stack (WI-4 … WI-26), all draft
│   └── #52  release/joe/kiln-tracker-ladders (the Kiln release)
│       └── #53  demo design parity
│           └── #54 TP-0 → #55 TP-1 → … → #64 TP-10 → #69 TP-11 (WIP)
├── #34 scribe palette → #45 site standard (pagesUrl fix)
├── #70  docs: Factories in Kiln one-pager (draft)
└── #71  docs: Kiln design to ship one-pager and tour
```

Other open Kiln PRs: #26 (FR-20 dark top bar), #37 (canvas pass), #16 (WI-11 Polish tab), #65 to #67.

## Work left

### 1. Release (owner runs it)

- The owner runs `bash ~/dev/ship-ladders-tracker.sh`. The last run stopped at the local npm publish of `@benchdog-ts/stats` and `@benchdog-ts/authz` (0.6.0). The likely cause is a 2FA timeout. Run it again. If it fails again, read the `npm error` lines.
- **Blocker:** skillsaw PR #45 (`feat/joe/cross-lab-review`) has merge conflicts with `main`. The conflicts are in `README.md`, `site/_src/pages/guide/rules.html` and `site/_src/pages/index.html`. The release script merges this PR, so it will stop there. Rebase the branch, run `pnpm site` and the gates, and push.
- The Kiln step of the script bumps Lattice to 1.2.0, then merges #52. #52 does not build in CI on Lattice 1.1.0.
- After the Kiln release: revert the local Lattice overlay in `~/dev/wt-kiln-release-ladders` if it is still applied.

### 2. Three-pane build (TP-11 and the stack)

- **TP-11, PR #69:** done on 2026-12-10 (a8091ac, 3e69466). The full gate passes.
  - Done: the screenshots at 1440 px and 2560 px against each board; the PR page fills the centre pane; each PR of the demo has content; the Graph view uses the parts of board Stacks; the text check passes on 86 of 86 screens.
  - Done: Checks run is the dashed circle; the story stick chart fills its frame (axis 0 to 55); testem pins `TZ=America/New_York` for the 9:02 AM of the boards.
  - Open: owner decisions 16 to 18. Then mark the PR ready for review.
- **D1 was not respected.** The plan said to start the build after the 8 tracker PRs (#29, #32, #35, #36, #38, #39, #40, #41) merge. On 2026-12-14, `main` has the tracker through #75, and the stack #52 to #86 has `main` merged in (no rebase).
- **D2:** the three panes replace FR-20. Done 2026-12-14: a comment on #26 and on #37 says that the three-pane stack replaces them. The owner closes them.
- `/team/livery` has no server handler (#61, #62).
- Design gaps on the canvas that the build can not copy:
  - The Story stick has no blocker lines.
  - On Issues, a click on an issue does not change the inspector.
  - On Operate, a change of environment does not change the rows.
  - There is no dark-theme board.
  - The logo upload and "Built on Kiln" on Branding are only drawn.

### 2a. TP-12: the Graph boards (owner decision 18)

The canvas has three new boards of the Graph view: `GraphA.dc.html`, `GraphB.dc.html` and `GraphC.dc.html`. Each board uses the sidebar, the toolbar, the stack band, the signals and the inspector of board Stacks.

| Board | Option | What it shows |
|---|---|---|
| Graph A | Lanes beside the rows | A lane of nodes for each stack, top first, down to the trunk of its base. The colour of a node is the next step: ready to merge, checks fail, needs restack, or waits. A key names each colour. |
| Graph B | The branch line | The base on the left. Each pull request is a card to the right of its base, with a coloured top edge. |
| Graph C | The merge order | One numbered step for each pull request, from the base up: "Merge", "Restack on main, then merge", "Fix its checks". |

**Recommended: Graph A.** The demo builds it (TP-12). The reasons:

1. It keeps the rows of the Tree: the same signals in the same order. A user who changes the view finds each pull request at the same place.
2. The lane is a drawing next to the rows, so it is hidden from a screen reader. The rows have all the text. B and C put the text in the drawing.
3. It grows down, not to the side. A stack of 6 or more pull requests fits at 1440 px. Board B cuts its fourth card at 1440 px, and needs a scroll to the side.
4. It works under 600 px (FR-24) with no new layout: each row draws its part of the lane with CSS.
5. Board C repeats the Next step card of the inspector.
6. It is the smallest change to the code of TP-11.

To change to B or C: keep `laneNodeOf` and the key (`app/app/components/stack-list/lane.ts`), and change only `graph.gts` and its CSS.

### 3. Owner decisions (open)

| # | Decision | Source |
|---|---|---|
| 1 | Add a `paper` key to the skillsaw `livery`? #60 uses `--livery-paper`. | three-pane plan §5 |
| 2 | Is "Built on Kiln" on by default, and can a team turn it off? | plan §5, #62 |
| 3 | The sidebar stays 272 px wide from 600 px to 1023 px. Keep it? | #64 |
| 4 | Can a repo of another org set the brand through `.skillsaw/config.json`? | #64 |
| 5 | The Conversation count includes failed checks. Keep it? | #64 |
| 6 | The Inbox search is `involves:@me -author:@me`. Keep it? | #64 |
| 7 | The Tree view has no link chips. Keep it? | #64 |
| 8 | FR-20 note in the skillsaw ladders PRD stays open. | #54 |
| 9 | Add #53 to #69 to the release, or into #52? | session 1ec3719c |
| 10 | "Cycles" nav name. Feature cycles are now a tab of Insights. | session 1ec3719c |
| 11 | Design to ship: the owner picked "Gem facets", but BRAND.md §1 gives each tool one gem. Confirm the set. | #71 |
| 12 | Design to ship: Foreman in the Agent tab changes FR-11. Approve, then write an ADR. | #71 |
| 13 | Design to ship: the Implement button needs a skillsaw implement skill, or the `quality-coder` agent. | #71 |
| 14 | Factories: approve the one-pager before a PRD. | #70 |
| 15 | Cross-lab review: must the other lab check the fixes, or write them? | session 08064255 |
| 16 | The demo has the repo joegaudet/harnessed. **Answered 2026-12-10: keep it.** | #69 |
| 17 | The name of the failed check in the Stacks inspector. **Answered 2026-12-10: no new query. Show "its checks" until the user opens the stack.** | #69 |
| 18 | No board draws the Graph view. **Answered 2026-12-10: draw a board first, with three options for the owner to pick from (TP-12).** Done 2026-12-14: boards Graph A, B and C, and Graph A in the demo (#85). The pick is question 20. | #69 |
| 19 | The width of the sidebar. **Answered 2026-12-10: 314 px. Use the Joinery app shell, with bars that the user can resize and stow (TP-13).** Done 2026-12-14 (#86). | #69 |

### 4. Guide and site (ask the owner first)

- 16 guide pages are stale after the three-pane work: demo, sign-in, pwa, index, issues, operate, planning, feature-cycles, story-stick, import, team-settings, forecasts, stack-list, pull-requests, pr-page, plan-links. All screenshots are stale.
- White label needs a new guide page.
- **#45** (site standard) changes `pagesUrl` to `https://ember-workbench.dev/kiln/docs/`. Kiln `main` still has `https://kiln.ember-workbench.dev`, which gives a 404. #45 is mergeable and green. It waits for the Kiln release.
- After the release, the owner runs `bash ~/dev/ship-workbench-sites.sh --kiln --only kiln`.
- Known gaps of #45: the Kiln guide has no dark theme, and no copy buttons (it has no `pre` blocks).

### 5. Design to ship (#71)

1. Done on 2026-12-10 (90a0cd4): set B is the default in `tour.html`, and the gems are on the stage cards of `ui/launcher.html` and on the stepper of `ui/flow.html`. Decision 11 (BRAND.md) is still open.
2. The owner publishes the one-pager and the tour again to their artifacts. A remote session cannot.
3. After approval, write the PRD with `skillsaw:prd`.
4. Do not commit the 16 breadcrumb rewrites in `~/dev/wt-kiln-skillsaw-workflows`. They have the old `pagesUrl`. Build the pages again after #45 merges.
5. Run `npx @skillsaw/cli tree stale` and publish the stale pages again.
6. Done on 2026-12-10: the one-pager, the tour (1440 and 390 px) and each state of the five mock-ups were opened in headless Chromium. The defects are fixed in 90a0cd4.

### 6. Factories in Kiln (#70)

1. Done on 2026-12-10 (ffb8edd): each state and dialog of the 7 mock-ups was opened in headless Chromium, and the defects are fixed.
2. Done on 2026-12-10: the status is In review, and the Draft PR is #70.
3. Publish the one-pager and send the summary to the owner.
4. Risks: the PWA local-network access and the remote grants are not tested. Spike them first.
5. The plan waits for Kiln #32 (`@kiln/flags`) and the three-pane stack.
6. The same breadcrumb rewrites exist in `~/dev/wt-kiln-factory-plan`. Do not commit them.

### 7. Lab attribution (not started)

- The plan is `design/kiln-lab-attribution-plan.md`, with 8 work items. Its 4 decisions are answered in the file.
- Order: WI-2 and WI-1, then WI-3, WI-4 and WI-5. WI-6 waits for #16.
- WI-1 is in skillsaw and needs skillsaw #45 first.

### 8. Other items

- Benchdog: create the flags. Spike FW-1 on Vercel. Decide the move rules. Build the WI-26 Docker image.
- skillsaw: `design check` fails on pages that `one-pager ui` makes (`design refresh` drops the banner and runtime). File an issue.
- skillsaw: the mock-ups of #70 and #71 wrote `data-when="step:a|step:b"`. The runtime reads `step:a|b`, so only the first value showed. Make `one-pager check` (or the runtime) find this. File an issue.
- skillsaw branch `feat/joe/flow-icon-colour` holds a WIP commit (04dd0e1) of leftover site colours. Review it or delete it.
- The tools `codex`, `gemini` and `opencode` of cross-lab review are not tested on a real machine.

## Design files in this folder

| Path | What it is |
|---|---|
| `design/kiln-three-pane/plan.md` | The three-pane build plan (TP-0 to TP-8, models, decisions D1 to D3). |
| `design/kiln-three-pane/canvas/*.dc.html` | The canvas boards: Main, Stacks, Sidebar, Issues, Stick, Operate, Branding, AcmeExample, NorthwindExample. Published at https://claude.ai/artifact/7guJXk2H1PrwXTr5ASvKrT. |
| `design/ladders-insights-build/` | The older ladders and insights boards, the design spec and two handoffs. |
| `design/kiln-tracker-plan.md` | The tracker plan. |
| `design/kiln-lab-attribution-plan.md` | The lab attribution plan. |
| `design/factory-pane.png` | The only screenshot of the factories mock-ups. |
| `design/site-standard/kiln-*.jpg` | The Kiln landing page and guide, before and after the site standard. |

## Artifacts

- The summary page of this handoff: https://claude.ai/artifact/7hyX7RkxQN1NaXnHsrGHZB
- Three-pane canvas: https://claude.ai/artifact/7guJXk2H1PrwXTr5ASvKrT
- Source deck (Lumberyard Viewer Redesign, Option B): https://claude.ai/artifact/2WM3S9kNDMp8Q4d9992VnG
- Design to ship one-pager: https://claude.ai/artifact/XXXDWeFtMBA99d9Pitdhnn
- Design to ship tour: https://claude.ai/artifact/NVdcXYg1PKxowvBCHQN8Uw
- Kiln knowledge base: https://claude.ai/artifact/MrX23DGr8TUYzK9MXrSrMf
- Sites quality plan: https://claude.ai/artifact/KBS3NhGqVxZ2Y9uuTbMn97
- Sites ship sheet: https://claude.ai/artifact/AAPKgxC8GaycX5ULDK8iuP

## Not in any repo

- `~/.claude/skills/polish-loop` and `~/.claude/skills/remediate-comments` have the cross-lab `reviewer` argument. They exist only on the owner's machine.
- The 48 TP-10 screenshots were in a local scratchpad. The gate step `screens` of #69 makes them again.
