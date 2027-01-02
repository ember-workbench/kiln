# Kiln in-depth design: the shared brief for each board

One Kiln app for stacks, polish ladders, plans, issues, forecasts and rollouts. It joins two designs:
the ladders canvas (`~/dev/ladders-insights-build/canvas/Main.dc.html`, `PullRequest.dc.html`,
`Plan.dc.html`, `Bar.dc.html`, `Footer.dc.html`, with PNGs) and the Kiln Tracker mock-ups
(`/private/tmp/claude-504/-Users-joegaudet-dev/1ec3719c-5ca8-4e8f-acad-8f4de0316533/scratchpad/tracker-src/*.html`
and PNGs in `.../scratchpad/tracker-ui/*.png`: story-stick, issues, cycles, operate). The ladders canvas
gives the LOOK. The tracker mock-ups give the CONTENT and the behaviour of the tracker screens.
Read the sources of the boards you need before you write.

## Look (use these exact values; inline styles, as the canvas boards do)

- Page ground `#f6f4f1`; surface (cards) `#ffffff`; border `#e7e2da`; text `#1c1917`; muted text
  `#57534e` (4.5:1 on both grounds); faint text only for 18 px and larger.
- Brand amber: `#b45309` (links, primary buttons, the selected place), hover `#92400e`, tint
  `#fdf3e7` (selected row, chips), light bar tint `#f3d9b8` (earlier rounds, ranges). The gem goes
  from `#d97706` to `#78350f`.
- State colours (each also has a word or an icon, never colour alone): ok `#15803d` on `#ecfdf3`;
  review/info `#1d4ed8` on `#eef4ff`; warn `#854d0e` on `#fef9c3`; fail `#b91c1c` on `#fef2f2`;
  neutral `#57534e` on `#f1efeb`.
- Fonts: Inter (400 to 800) for text, JetBrains Mono for ids, branches, paths and numbers in tables.
  Load them in `<helmet>` with the Google Fonts css2 link of the canvas boards.
- Radius 12 px for cards, 8 px for buttons and inputs, 999 px for chips. Card padding 16 to 24 px.
  Page max width 1376 px, side padding 32 px.
- Headings: page title 32 px 800, section title 18 px 700, card label 12 px 600 with 0.04em
  letter-spacing in muted text. No emoji. Icons are inline stroke SVG (24 viewBox, stroke 2),
  `aria-hidden="true"`.

## Chrome

- The bar: `<dc-import name="Bar" active="<id>" hint-size="100%,56px"></dc-import>`, where `<id>` is one
  of `stacks`, `reviews`, `plans`, `issues`, `insights`, `operate`.
- The footer: `<dc-import name="Footer" hint-size="100%,190px"></dc-import>` at the end of the page.
- The root of a board: `<div style="min-height: 100vh; background: #f6f4f1; color: #1c1917;
  font-family: Inter, system-ui, sans-serif; font-size: 14px; line-height: 1.45; display: flex;
  flex-direction: column">`, then the bar, then a `<main>` with `max-width: 1376px; margin: 0 auto;
  padding: 24px 32px 48px; width: 100%; box-sizing: border-box`, then the footer.

## One data set (use it on each board so the boards agree)

- Repo `joegaudet/harnessed`. Team `HAR` (Harnessed). Stack #5, base `main`, PRD "Playwright driver"
  (`docs/prd/2026-12-01-playwright-driver`, epic `HAR-58`, Approved, Joe Gaudet, updated 2026-12-03).
- Work items, estimates in points as minimum / median / maximum (minimum and maximum are the 10th and
  the 90th percentile):

| WI | Title | Issue | PR | State | min / median / max | Polish |
|---|---|---|---|---|---|---|
| WI-1 | The runner, on its own | HAR-60 | #141 | Ready to merge | 2 / 3 / 5 | 7.1 → 8.6, 2 rounds, none open |
| WI-2 | The driver interface | HAR-61 | #142 | Re-review | 3 / 5 / 8 | 7.9 → 8.4, 1 round, stale (2 commits after round 1), 1 open |
| WI-3 | The Playwright driver | HAR-62 | #144 | To review | 3 / 5 / 13 | 6.8 → 8.7, 3 rounds, none open |
| WI-4 | The fixtures | HAR-63 | #145 | Draft | 2 / 3 / 8 | No rounds |
| WI-5 | The guide of the driver | HAR-64 | none | Not started | 1 / 2 / 5 | No branch |

- Requirements FR-1 to FR-9 and NFR-1 to NFR-3; 7 of 9 FRs have a pull request. Decisions ADR-0011
  "Drivers implement one interface", DEC-1 "Three browsers from the first release", DEC-2 "The runner
  owns the browser".
- The Monte Carlo forecast of the plan (2,000 seeded runs of the ranges, blockers WI-1 → WI-2 → WI-3 →
  WI-4, WI-3 → WI-5): span of the plan 13 to 29 points, median 18; the medians alone 18. Work 18 points,
  done 3, left 15. "What is left lands in 1 to 3 weeks, most likely 1.5." Build time 0.4 to 1.6 days
  for each point, most likely 0.8 (from 28 Live issues of HAR). Ship time from merge to Live 1.1 to 4
  days. Calibration: "22 of 28 Live issues of HAR landed inside their range (79%). The target is 80%,
  so the range hints get wider." The chance to land by a week count: 1 week 22%, 2 weeks 71%, 3 weeks
  91%. Critical path: WI-2, WI-3, WI-4. WI-3 sets the span in 61% of the runs.
- Feature cycles of HAR (Insights): Live features 1.4 each week (31 in 22 weeks); merge to Live 5
  days (3 to 8, P10 to P90); rollouts with a halt 39% (12 of 31); time to restore 2.4 days. The
  feature now: flag `driver.playwright`, "Live in 3 to 8 days, most likely 5", from the 10 Live
  features most like it. The check of the predictions: 19 of 22 inside the range, 86%.
- Coder insights of `joegaudet/harnessed`: four groups.
  1. Check, Open: "A console.log stays in src", evidence #131 #134 #138 #141, insight PR #147 draft,
     recurrence before 4 of 10.
  2. Rule, Measured: "Focus goes back to the button when a dialog closes", evidence #112 #118 #121,
     PR #124 merged 2026-11-02, recurrence 3 of 10 before, 1 of 10 after (−67%).
  3. Guide, Listed: "The team accepts CQ-CC on state label functions", evidence #126 #129 #133, no PR
     yet: 3 insight pull requests are open.
  4. Skill, Dismissed: "A new GitHub query needs its schema test", evidence #108 #115 #119,
     dismissed: "The team writes these by hand."
- Flags in Operate (Benchdog): `driver.playwright` rolling out 25% (5% → 25% → 50% → 100% → Live after
  24 h), guarded by client errors, run time p90 and flake rate; `runner.split` Live; `driver.webkit`
  On for the group `owners`; `fixtures.v2` Off; `reporter.html` Stale. Issues that Benchdog filed:
  OPS-4 "Remove the flag reporter.html". Audit log with `rollout.advanced`, `flag.updated`,
  `rollout.completed`.

## Words

Write all copy in ASD-STE100: short sentences (25 words or fewer), active voice, the words of the
user. Use real words from the data set; never lorem ipsum. Forecasts are lengths of time ("in 1 to 3
weeks"), never calendar dates.

## The format of a board (Design canvas `.dc.html`)

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Kiln: the plan Playwright driver</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&amp;family=JetBrains+Mono:wght@400;500;600&amp;display=swap" rel="stylesheet">
<style>
body{margin:0}
a{color:#b45309}a:hover{color:#92400e}
</style>
</helmet>
<div style="...root...">
...
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1440,"height":2400}}'>
class Component extends DCLogic {
  renderVals() {
    return { /* values for the template */ };
  }
}
</script>
</body>
</html>
```

Rules (each fails silently when you break it):
- Keep `<script src="./support.js"></script>` exactly. Close every non-void element; quote every
  attribute. The page is fluid (no fixed px width on the root); use a `max-width` container, flex and
  grid with `gap`; wide tables and the story stick sit in an `overflow-x: auto` box.
- `{{ path }}` is a dotted lookup into `renderVals()` only, never an expression. Compute in
  `renderVals()`. Repeats: `<sc-for list="{{ items }}" as="item" hint-placeholder-count="3">` with
  `{{ item.x }}`. Branches: `<sc-if value="{{ cond }}" hint-placeholder-val="{{ true }}">`. Events:
  `onClick="{{ fn }}"` with a function from `renderVals()`, state with `this.state` and
  `this.setState`. A style that varies by item: compute the whole style string in `renderVals()` and
  bind `style="{{ item.style }}"`.
- Copy that a person retypes stays literal markup, not a prop. `data-props` only for a few real levers
  (for example a scenario enum). All UI is markup in `<x-dc>`; never build it with innerHTML or
  appendChild. No `<iframe>`, no emoji, no network except the font link.
- Accessible as drawn: real `<button>`, `<a href>`, `<input>` with `<label>`; `aria-label` on icon-only
  buttons; text contrast 4.5:1; colours that must be told apart also differ in lightness; touch
  targets 44 px where a phone uses them.
- A chart (the story stick, the distribution, the cycle bars) is markup: positioned `<div>`s with
  widths and lefts in % computed in `renderVals()` from the data. Each bar has a text label. Give the
  chart an `aria-label` summary and a visible legend.

Write only your board file(s) at
`/private/tmp/claude-504/-Users-joegaudet-dev/1ec3719c-5ca8-4e8f-acad-8f4de0316533/scratchpad/kiln-design/project/<Name>.dc.html`.
Do not write any other file, do not publish, do not commit.
