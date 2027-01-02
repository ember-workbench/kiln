# Kiln: show who wrote the code and who reviewed it

Date: 2026-12-07. Status: proposed. Nothing is built.

## Goal

Kiln shows, for each pull request, which AI lab (or person) wrote the code and which lab
reviewed it. It also shows a warning when the same lab wrote and reviewed a change.

## The data (skillsaw branch `feat/joe/cross-lab-review`)

Kiln reads only data that is already on GitHub or in `tree.json`. Kiln makes no new calls to a
lab.

| Source | Who wrote | Who reviewed | Written by |
|--------|-----------|--------------|------------|
| Commit trailers | `Co-Authored-By: <name> <email>` | `Reviewed-by: <lab>/<model>` | Each agent; the skills add `Reviewed-by` |
| Polish marker, first line of a round review | `"authors": ["<lab>"]` | `"reviewer": "<lab>/<model>"` | `polish review` (skillsaw CLI) |
| `<!-- skillsaw:review {...} -->` at the end of a comment or a reply | `authors` | `reviewer` | `remediate-comments`, other skills |
| `tree.json` ladder rung | (WI-1 adds it) | (WI-1 adds it) | `polish ladder add --record` |

Lab names: Claude → `anthropic`; Codex, GPT or ChatGPT → `openai`; Gemini or Jules →
`google`; Grok → `xai`; else the domain of the e-mail address. A commit with no AI trailer
has a person as its author: Kiln shows the GitHub login.

## What the user sees

1. **Stack list row**: two small chips after the title: "Written by anthropic" and
   "Reviewed by openai". With more than one author lab, the chip shows the count, and the
   tooltip lists them.
2. **PR frame header**: two cells, Authors and Reviewers, with the model when Kiln knows it.
   A warning badge "Same lab" when the reviewer lab is also an author lab.
3. **Polish tab** (kiln#16): each round shows "Reviewed by `<lab>/<model>`". A round with no
   `reviewer` shows "Reviewed by the author agent".
4. **Commits and timeline**: a chip on each commit for its author lab, and a second chip when
   it has `Reviewed-by`.
5. **Comment threads**: a reply with a `skillsaw:review` marker shows "Fixed by `<lab>`,
   reviewed by `<lab>`" under the reply.

Chips use the `--accent` tints and the lab name as text. They use no lab logo and no lab
colour, so that Kiln does not look like a lab product.

## Work items

Each item is one PR, test first, with a harness test and a Jig story for each new component
(Workbench standard).

| WI | Repo | Work | Depends on |
|----|------|------|------------|
| WI-1 | skillsaw | `polish ladder add --record` copies `reviewer` and `authors` into the rung of `tree.json`. | skillsaw cross-lab PR |
| WI-2 | kiln `packages/pr` | `labOf(name, email)` and `parseAttribution()`: read the trailers, the polish marker and the `skillsaw:review` marker into one `Attribution { authors, reviewers, sameLab }`. Pure, with unit tests for each source and for a bad marker. | none |
| WI-3 | kiln `packages/github` | Fetch the commit messages of the PR in the PR query (`commits.nodes.commit.message`), and the comment bodies that Kiln has now. | WI-2 |
| WI-4 | kiln app | `LabChip` component (harness + story), and the chips in the stack list row. | WI-2, WI-3 |
| WI-5 | kiln app | Authors and Reviewers cells and the "Same lab" badge in the PR frame header. | WI-4 |
| WI-6 | kiln app | "Reviewed by" in the round detail of the Polish tab, from the rung, else from the marker. | kiln#16, WI-1, WI-4 |
| WI-7 | kiln app | Chips on commits and under the replies of a thread. | WI-4 |
| WI-8 | kiln guide | A guide section "Who wrote and who reviewed". Ask first: the sites are in a reorganization. | WI-5 |

## Order

WI-2 and WI-1 first; they have no UI and no wait. Then WI-3, WI-4 and WI-5. WI-6 waits for
kiln#16 to merge. The three-pane work (`~/dev/kiln-three-pane/plan.md`) changes the PR frame
header, so WI-5 goes into the pane that replaces the header if that work merges first.

## Decisions (answered 2026-12-07)

1. Two author labs on a commit: show both labs.
2. A PR with no AI trailer and no marker: show "Written by `<login>`".
3. Same lab: a warning badge.
4. Trailers and markers: show them as claims, with the source in the tooltip.

## Open decisions (as first written)

1. A commit with AI trailers from two labs: show both labs, or only the first? Proposal:
   both.
2. A PR with no AI trailer and no marker: show "Written by `<login>`", or no chip? Proposal:
   no chip, so that a plain human PR stays plain.
3. "Same lab": a warning badge, or only information? Proposal: a warning; the user selects
   a different reviewer for the next round.
4. Kiln trusts the markers and trailers as they are. Anyone with push access can write
   them. Proposal: show them as claims, with the source in the tooltip.
