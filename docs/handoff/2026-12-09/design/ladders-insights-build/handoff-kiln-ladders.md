# Kiln polish ladders: handoff (copy, 2026-12-06)

The merged PRD supersedes this file where they differ, EXCEPT the section "Design canvas: the source of truth" below, which wins over the PRD and over the scope text of your prompt for the shape of every Kiln screen:
`docs/prd/2026-12-06-ladders-insights-tracker/index.html` on branch
`docs/joe/insights-ladders-plan` of joegaudet/skillsaw (FR-13..FR-22, FR-27, NFR-5, NFR-6, NFR-8,
DEC-7..DEC-12). The original ladders PRD branch `docs/joe/kiln-ladders-prd` was never pushed, and
its claude.ai pages are private. Do not try to read them.

## What the owner asked
1. Each pull request of a GitHub stack shows its polish ladder in Kiln.
2. Better Kiln branding: the logo in the bar, and the Workbench footer.
3. One place for the PRDs, the polish ladders and the stacks.

## Facts
- Kiln reads `tree.json`/links only at the head of the default branch (`packages/github/src/queries/links.ts`, about line 39).
- The Polish tab of FR-19 of the Kiln plan is not built: `app/app/enums.ts` has four tabs.
- Kiln's `.skillsaw/config.json` has no `polish` key.

## Decisions
- DEC-7 (product): a ladder shows as the polish signal next to the other signals, and in full on the Polish tab.
- DEC-8 (product): a stack is named by its PRD title when the stack has one plan, else "Stack #n".
- DEC-9 (product): the Workbench dark bar with the Kiln gem, and the Workbench footer.
- DEC-10 (technical): Kiln reads a ladder from `tree.json` at the head commit of the pull request.
- DEC-11 (technical, changed by the merged PRD): round findings come from the rung findings, else the marker review of the round.
- DEC-12 (technical): requirement text comes from the PRD page at the head of the default branch, parsed for `article.req` and `article.work`.
- A stale ladder has commits after its last round. A restacked ladder was rebased onto a new base, so it shows no due round.
- "Run a round": copy `/polish-once pr=<n>` now; start it in the Claude panel after Kiln plan WI-7.

## Work items (program numbers)
| WI | Scope | Covers |
| --- | --- | --- |
| WI-2 | `"polish": {"report": "repo"}` in Kiln's `.skillsaw/config.json` | FR-22 |
| WI-9 | `headOid` in the model, `laddersQuery`, `ladderOf`, a cache by commit | FR-13, NFR-5, NFR-6 |
| WI-10 | The polish signal (fifth signal) wherever the four signals show; Due when stale, via the REST compare call | FR-14, FR-15 |
| WI-11 | Polish tab: vertical tab list of rungs, round detail from rung findings or the marker review; insight hint | FR-16, FR-24 |
| WI-12 | Stack name rule in the existing group label; requirement text in the existing plan panel of the PR frame | FR-17, FR-18 |
| WI-13 | Extend the `stick-plan` route of PR #7: pull requests and polish signals of each work item | FR-19 |
| WI-14 | The Kiln gem in `.kiln-brand`; the Workbench footer; app target in `workbench-footer.json` | FR-20, FR-21 |
| WI-17 | "Run a round" copies the command | FR-27 |

Spike FW-4 (answer it inside WI-10 / WI-12): does GitHub's compare call accept the 7-character head of
a rung, and does a 420 KB PRD page come back whole as a GraphQL blob? If not, store/compare the full
head and read the PRD page with REST.

## Design canvas: the source of truth (owner, 2026-12-06; wins over the PRD and your prompt)

The owner designed the Kiln screens on a design canvas. Build them as the canvas shows them. An earlier
version of this file said "build into the existing UI, no stack page, no Plan page, a fifth signal".
That was WRONG. Ignore it.

The boards are in `~/dev/ladders-insights-build/canvas/`: a PNG of each board (`Main.png`,
`PullRequest.png`, `Plan.png`) and its source (`*.dc.html`, with `Bar.dc.html` and `Footer.dc.html`).
The source has the exact colours, sizes, copy and markup. Read the source, then build with Joinery
parts and the Kiln CSS. Do not copy the inline styles as they are.

- Brand (WI-14, FR-20, FR-21), `Bar.dc.html` and `Footer.dc.html`: the dark Workbench bar
  (`#0b0b14`) with the Kiln gem and "Kiln" (800 weight), a nav "Stacks", "Plans", "Review requests"
  (with an amber count badge), and on the right the repo picker, search and the account. The
  Workbench footer: "Kiln MIT © Joe Gaudet", the links Guide, Docs, Stories, Demo, GitHub, and "More
  from Ember Workbench" with the gem of each tool. The page canvas is warm `#f6f4f1`, text
  `#1c1917`, links and primary actions amber `#b45309` (hover `#92400e`). Fonts: Inter and JetBrains
  Mono. Set these as Kiln tokens and the Joinery tokens (`--primary`, `--ring`, ...), in the
  pattern of `~/dev/benchdog/apps/dashboard/app/styles/app.css`. The gem SVG is
  `~/dev/ladders-insights-build/kiln-gem.svg`.
- Stack page (WI-12, FR-17, FR-18), `Main.png`: crumbs, the overline "STACK #5 · 4 PULL REQUESTS ·
  BASE main", the stack name from its plan (FR-17), the PRD chip and issue, Refresh, Open on GitHub
  and the primary Merge button. Four tiles: Plan, Polish, Review, Checks. "The stack, top first" with
  a view switch Ladders | Graph | Tree, and one card for each pull request on a numbered rail. The
  side column: the PRD card with the progress bar and the work items, Requirements chips, Decisions.
- Ladder on each card (WI-10, FR-14, FR-15): the "POLISH LADDER" box in each card: rounds and level,
  a bar for each round with its health and its open count (the last bar is amber, earlier bars a
  light tint), "Health 6.8 → 8.7 +1.9", the open count chip, and "Open the ladder" or "Run round 2".
  A stale ladder shows "Stale: 2 commits after round 1" and a dashed "?" bar labelled Due. No rounds:
  a dashed box with "No rounds yet. Run polish-once on <branch>" and "Copy the command".
- Pull request frame (WI-11, FR-16, FR-24, FR-27), `PullRequest.png`: the stack rail with a mini
  ladder under each item; the tabs as buttons with counts, with Polish last; the Polish ladder panel
  with "Run a round" and "Ladders of the plan", a vertical list of rounds (newest first, selected one
  amber), and the round detail: Health, Gates, Findings 2·0·0, each finding with "Show in the diff",
  "Open the report" and "Copy the team link". The right column: the Plan of the pull request with
  the work item, Covers, Acceptance criteria and Decisions (FR-18), next to a Claude tab.
- Plan page (WI-13, FR-19), `Plan.png`: route for a plan, reached from "Plans" in the bar. The
  heading, "Open Stack #5", "Read the full PRD", an on-this-page list, the work item cards in stack
  order with their pull request and mini ladder, the requirements table, the polish ladders of the
  plan, and the decisions. If kiln PR #7 already has a plan route (`stick-plan`), reuse its data
  and make the Plan page the place that the bar link "Plans" opens.
- The existing Kiln code (on kiln PR #7) that you build on: `app/app/templates/application.gts`
  (AppShell and TitleBar: the bar goes here), `app/app/components/stack-list/` (the list: keep the
  Tree, Cards and Graph views), `app/app/components/pr-frame/` (tabs, rail, plan panel),
  `app/app/route-map.ts`, `app/app/enums.ts` (`Tab`). The Coder insights screen (WI-15) uses the
  same bar, canvas and card styles.
- Each new part gets a test-support harness, a Jig story and `a11yAuditChecked()` (Kiln CLAUDE.md).
  Text on the warm canvas and on amber must keep 4.5:1 contrast.
- Design skills: read
  `~/.claude/plugins/marketplaces/claude-plugins-official/plugins/frontend-design/skills/frontend-design/SKILL.md`
  and follow the `agent-skills:frontend-ui-engineering` skill. Compare your screen with the board PNG
  in a screenshot before you finish, and put both images in the PR body.

### The joined Kiln design (2026-12-06, wins over the ladders canvas where they differ)

A second canvas joins the ladders design and the Kiln Tracker design:
https://claude.ai/artifact/QbxwZCqTwz5fHcsA7MWwdf (boards in
`/private/tmp/claude-504/-Users-joegaudet-dev/1ec3719c-5ca8-4e8f-acad-8f4de0316533/scratchpad/kiln-design/project/`).
- The bar nav is: Stacks, Review requests (count), Plans, Issues, Insights, Operate. Build only the
  links whose screens exist; hide the others behind their flags (Issues, Insights and Operate come with
  the tracker steps).
- The Plan tile of the stack page shows the forecast of its plan ("1 to 3 weeks, most likely 1.5")
  when the tracker engine (`packages/tracker`) can give it; else the work item count, as the ladders
  canvas shows.
- The Plan page has the Monte Carlo forecast and the story stick at its top. In this program, WI-13
  builds the work items, requirements, ladders and decisions parts; the forecast and the story stick
  come from the tracker engine and the story stick of kiln PR #7.
