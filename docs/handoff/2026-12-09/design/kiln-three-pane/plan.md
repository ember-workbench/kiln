# Kiln three-pane workspace and white label: the build plan

State on 2026-12-07. The source of the design is the canvas
https://claude.ai/artifact/7guJXk2H1PrwXTr5ASvKrT. A copy of each board is in `canvas/` beside this
file. The canvas is a mock-up: it shows the layout, the content and the tokens. It is not code to copy.

## 1. The trigger

Start when all 8 tracker PRs of joegaudet/kiln are merged to `main`:
#29 (WI-4), #32 (WI-6), #35 (WI-11), #36 (WI-12), #38 (WI-13), #39 (WI-14), #40 (WI-15), #41 (WI-16).

Check: `gh pr view <n> --repo joegaudet/kiln --json state -q .state` is `MERGED` for each.
Do not merge them yourself. Joe merges them.

## 2. Decisions of Joe (2026-12-07)

- D1. The build starts when the 8 tracker PRs are merged (above).
- D2. The three panes replace FR-20 (the dark Workbench top bar of PR #26). There is no top bar.
  The gem, the name, the account switch and the links go to the sidebar head. Record the change
  in the PRD that holds FR-20 (on the #26 branch, or on `main` after #26 merges). If #26 or #37
  are still open at the start, update them, or ask Joe if they conflict in other ways.
- D3. White label is in the build: brand colours as CSS variables from one livery, the settings
  screen with the contrast checks, and the read of the livery.

## 3. Rules (from kiln/CLAUDE.md)

- One PR for each work item, test first (see it fail), then the code. Stack the PRs.
- Use Joinery components and tokens, Lattice for lists, Switchyard for flows, Harnessed
  harnesses with `should`, a Jig story for each component, `a11yAuditChecked()` in each test.
- Run `pnpm gate` (Node 24). Report pass and fail counts.
- Record decisions in the skillsaw pages (`npx @skillsaw/cli prd build`, `adr new`), not in Markdown.
- Ask Joe before a change to the guide or the marketing site (sites reorg check-in).
- Prose in ASD-STE100.
- Never merge, tag or publish.

## 4. Work items, in order

| WI | What | Main files | Model |
|---|---|---|---|
| TP-0 | Record D2 and D3: change FR-20 in its PRD, add FRs for the sidebar, the inspector and the livery. ADR: the source order of the livery. | `docs/prd/…`, `docs/adr/…` | `sonnet` (Sonnet 5.5) |
| TP-1 | The shell: sidebar, centre with a slim toolbar, inspector. No top bar. ⌘B hides the sidebar, the toolbar button hides the inspector. Under 600 px the panes stack (FR-24). The desktop drag region moves to the toolbar; the sidebar head leaves room for the window controls. | `templates/application.gts`, `styles/app.css`, `desktop/src/window.ts` | `opus` (Opus 5.5) |
| TP-2 | The sidebar: brand and account switch, search (⌘K), Stacks, Inbox, Review requests, the Tracker group (Issues, Story stick, Operate, behind their flags), the repo → stack → PR tree with sticky headers and one signal for each PR, the user and the theme in the foot, a settings link. | new `components/sidebar/` | `opus` (Opus 5.5) |
| TP-3 | The PR frame: the stack rail and the Back link go (the tree takes their place). The plan panel becomes the inspector with Plan, Review and Details tabs. The four PR tabs stay in the centre. Check FR-25 (two panes) again. | `components/pr-frame/` | `opus` (Opus 5.5) |
| TP-4 | The stack list in the shell; the inspector shows the summary of the selected stack and the next step. | `components/stack-list/` | `sonnet` (Sonnet 5.5) |
| TP-5 | The tracker in the shell: the issue panel (WI-13) as the inspector of Issues, the panel of the selected bar (WI-16) as the inspector of the Story stick, the selected flag of Operate (WI-6) as its inspector. | `components/issues/`, `components/story-stick/`, Operate | `sonnet` (Sonnet 5.5) |
| TP-6 | Livery tokens: each brand colour is a variable from `accent` and `paper`, the tints with `color-mix(in oklab, …)` as in Skillsaw. The state colours do not change. Kiln look as the default; the dark theme still works. | `styles/app.css` | `sonnet` (Sonnet 5.5) |
| TP-7 | The livery source: the team livery on the Kiln server (WI-4), then the `livery` block of `.skillsaw/config.json` of the repo (one GraphQL query, as `links.json` of FR-7), then the Kiln look. Strict value class: hex colours only, name ≤ 40 characters, SVG logo cleaned as Skillsaw `safeSvg` does. | `packages/stacks` or a new package | `opus` (Opus 5.5) |
| TP-8 | The White label settings screen: presets, name, logo, accent, paper, the 5 WCAG AA checks (pure function with unit tests, oklab mix), Save blocked until each check passes, the config preview. | new route `settings/white-label` | `opus` (Opus 5.5) |

Each WI gets its Jig stories, its harness, its render tests, and the axe audit in light and dark.

### Which model to use

- Use `opus` (Claude Opus 5.5, `claude-opus-5-5`) for the work items with layout across the app, security or math: TP-1, TP-2, TP-3, TP-7 and TP-8.
- Use `sonnet` (Claude Sonnet 5.5, `claude-sonnet-5-5`) for the work items that follow a pattern that exists: TP-0, TP-4, TP-5 and TP-6.
- Use `opus` for the review of each PR before it opens, for each work item.
- If a `sonnet` work item fails the gate two times for the same cause, do it again with `opus`.
- Do one work item at a time, in the order of the table. The PRs are stacked.

## 5. Open items for Joe

- `paper` is a new key; Skillsaw's `livery` has no `paper` yet. Add it to Skillsaw too?
- The "Built on Kiln" line: on by default, and can a team turn it off?
- The guide and the site: their screenshots change. Ask before any change.
