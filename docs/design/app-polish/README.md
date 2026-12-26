# Kiln: the polish of the app

This folder has the approved design and the plan of the work. It comes from the design audit of 2026-12-26. The owner approved the artboards. The plan of the four apps is the tab "App changes" of the Ember Workbench unslop plan.

This branch (`design/app-polish`) is for reading. Do not merge it, and do not base work on it.

## Steps

| Step | Branch | Closes | What |
| --- | --- | --- | --- |
| 1 | `polish/1-phone` | 1 | On a phone, show the page first. The sidebar is a drawer that a labelled button opens; Esc, the scrim and a choice close it, and the focus goes back to the button. A link to a pull request opens on that pull request. |
| 2 | `polish/2-sidebar` | 2, 4, 7 | The sidebar is 100dvh and sticky, with the account and the settings pinned at its foot. Line icons in place of the typed characters. On the Stacks page, one line for each stack; the pull requests of a stack show there on a pull request page. |
| 3 | `polish/3-stack-list` | 3, 5, 6, 10 | 52 px rows, the title takes the free width, the plan name comes first, normal states are quiet, and the panel has the one filled Merge button. |
| 4 | `polish/4-type-and-tabs` | 8, 9 | Six text sizes (12, 13, 14, 16, 20, 28), the tabs scroll in one row, the stack cards go two by two. |

## Decisions that the owner approved

- The drawer changes the phone layout of the plan (FR-24: the three panes stack now, `app.css`, `@container kiln-frame (width < 600px)`). Record it in the plan page and its changelog, as AGENTS.md says. The test "under 600 px the panes stack" in `app/tests/acceptance/shell-test.ts` changes with it.
- Add 390 px to the screen check of the gate (`scripts/demo-screens.mjs`: only the loading screens use it now), with a rule for the phone: no side scroll, and the main heading of the page is in the first window.

## Other work now

- A cloud session moves Kiln to Joinery 2 (board card `kiln-joinery-2`, started 2026-12-26 06:30Z). Do not do that move. Run `git ls-remote --heads origin` before step 1. If its branch is there and its pull request is open, use it as the base of step 1. If it is not there, start from `main`, and keep the changes to the Joinery parts small so that a later merge is easy.
- The scripts of the page have a limit of 435,639 bytes with gzip (`scripts/check-pwa.mjs`). Stay under it.

## Rules for each pull request

1. **Match the artboard.** The `.proposed.png` pictures show the target. The `.dc.html` file beside each picture has the exact sizes, colours and words: read the numbers from it. Use the tokens and the components of the repo. Do not paste the HTML.
2. **An icon goes beside its text.** In a tile, a row, an empty state or a card, the icon is at the left of the title and the description, and it spans the two lines. Never put the icon above the text. The owner gave this rule.
3. **Test first.** Write a test that fails for the finding, then write the code. Each High finding needs a test that measures it in a browser (a box, a computed colour, a count of controls in the window), not only a check of the markup. Do not weaken a test to make it pass. If a test expects an old name or an old size, correct the test and say why in the commit.
4. **Phone.** Check each changed screen at 390 x 844 CSS px. No control is cut, `document.documentElement.scrollWidth` is not more than 390, and each control is 44 px or more.
5. **Light and dark.** Check each changed screen in the two themes. Text has a contrast of 4.5:1 or more.
6. **The gate.** Run the full gate of the repo and the health gate (`npx -y @skillsaw/cli@0.26.0 quality gate`, after `pipx install lizard==1.26.2`). Do not lower a minimum of `.skillsaw/config.json`.
7. **Guide text.** When a change makes a sentence or a screenshot of the guide wrong, correct it in the same pull request. Do not change the landing page (`docs/site/index.html`, `docs/site/site.css`), the bar, the footer or the theme of the guide: a different session builds the new marketing sites (direction B).
8. **Changesets.** Add one for each published package that changes.
9. **Draft pull requests only.** Do not merge, release, publish, tag, close a pull request, or force-push a branch that you did not create. A merge to `main` deploys the live site.
10. **Stack.** One branch for each step, `polish/<n>-<short-name>`. The base of each pull request is the branch of the step before it; the first one is based on `main`. Title: what changes for the user. Body: the findings that it closes, before and after pictures (commit no pictures to the branch only for the body: describe them if you cannot attach them), the tests, the results of the gate with counts, and what is not checked.
11. All text is in ASD-STE100 Simplified Technical English.

## The findings

### `app`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | On a phone the whole sidebar stacks above the page. A link to #144 opens on the list, and the title starts 1,052px down. app.css:752 | Show the page first and move the sidebar to a drawer. This reopens FR-24 of the plan, so it is your call. |
| 2 | High | On long pages, your account, settings and theme sit at the end of the document. On Stack #5 that is 1,580px down. app.css:463 | Keep the sidebar at 100dvh and sticky, with the foot pinned. |
| 3 | High | Titles get 193px of a 758px table, so they wrap to three lines. Rows are 100 to 134px tall and six of 11 pull requests fit. | Titles take the free width, statuses take only what they need. 52px rows fit all 11. |
| 4 | Medium | Stacks lists every pull request twice, in the sidebar and again beside it. | One line per stack in the sidebar here. Open it to its pull requests on a pull request page. |
| 5 | Medium | “Up to date” and “Checks pass” look as loud as “Checks fail”. | Grey for normal. Colour and weight only where someone must act. |
| 6 | Medium | “Next step” tells you to merge #224 but gives you no button. The stack page has one. | Put Merge #224 in the panel, as the one filled button on the screen. |
| 7 | Medium | Nav icons are typed characters (✎ ≡ ↧ ◎ ▤ ▬ ⚑), so their size and weight change with the font. sidebar/index.gts:147 | One 16px line icon set, 1.75 stroke, shared with Benchdog. |
| 8 | Medium | app.css uses 20 text sizes, including 11.5, 12.5, 13.5 and 14.5px. | Six sizes: 12, 13, 14, 16, 20, 28. |
| 9 | Low | At 1440px the Polish tab drops to a second row, and the four stack cards break three and one. | Tabs scroll in one row. Cards go two by two. |
| 10 | Low | The list leads with “Stack #12”, which says nothing. The plan name comes last and gets cut. | Lead with the plan name, then repo and number. |
