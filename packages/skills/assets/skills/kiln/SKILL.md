---
name: kiln
description: Review GitHub pull request stacks with Kiln, and make pull requests and plans that Kiln links (issue IDs, links.json of a skillsaw knowledge base). Use when you open or name a pull request in a stack, review a stack in Kiln, fix a Kiln gap mark, or change the Kiln app and its tests.
---

# Kiln

Kiln is a review app for stacks of pull requests on GitHub. It is one Ember app with two builds:
a desktop app (Electron) and a PWA at https://joegaudet.com/kiln/app/.

Guide: https://ember-workbench.dev/kiln/guide/

## Review a stack

1. Sign in. On the desktop, Kiln uses the accounts of the GitHub CLI: run `gh auth login`, then
   click **Check again**. You can also sign in with the Kiln GitHub App (device flow). The PWA
   signs in with the Kiln GitHub App. See https://ember-workbench.dev/kiln/guide/#/sign-in.
2. Open **Stacks**. Kiln puts your open pull requests in groups: a GitHub stack, a chain of
   branches, a tree of branches, or one pull request. **View** selects Tree, Cards or Graph.
3. Read the four signals of each pull request: Review, Checks, Restack and State. Each signal
   has an icon and a word, for example "Needs restack" or "Checks fail".
4. Click the title of a pull request to open the pull request page. Its tabs are Conversation,
   Commits, Checks and Files changed. The URL has the tab, for example
   `#/pr/ember-workbench/kiln/12/files`. The stack rail opens the other pull requests of the stack.

Pages: https://ember-workbench.dev/kiln/guide/#/stack-list,
https://ember-workbench.dev/kiln/guide/#/pr-page. To try Kiln with no account, open the demo:
https://ember-workbench.dev/kiln/guide/#/demo.

## Make a pull request that Kiln links to the plan

Kiln finds the issue ID of a pull request by the rules of Linear. It looks in this order:

1. The branch name, for example `lat-42-port-tests`.
2. The title.
3. The description, after a magic word, for example `Fixes LAT-42` or `Part of LAT-42`. A GitHub
   issue (`#12` or `owner/name#12`) counts only after a magic word.

Only an ID with a known key counts. A key is known when `links.json` has the `space` of its
tracker or an issue with that key. The case does not matter.

So, for each pull request of a stack:

- Put the issue ID in the branch name. Also name it in the description after a magic word.
- Give each pull request one issue. Kiln uses the first ID that it finds.

## links.json

Kiln reads three files of the knowledge base from the default branch of the repo:

| File                    | What Kiln reads                                                            |
| ----------------------- | -------------------------------------------------------------------------- |
| `docs/links.json`       | The work items of each issue, with their requirements, decisions and ADRs. |
| `docs/tree.json`        | The claude.ai link of each published page (`published`).                   |
| `.skillsaw/config.json` | `docs.tree` (the folder of the knowledge base) and `tracker.pagesUrl`.     |

`npx @skillsaw/cli tree build` writes `links.json`. Do not write it by hand. Run the command
again after you change a PRD or an ADR, and commit the result.

The shape, version 1:

```json
{
  "version": 1,
  "tracker": { "kind": "linear", "space": "LAT", "issueUrl": "https://linear.app/..." },
  "issues": { "LAT-42": ["prd/2026-12-02-lattice-plan#WI-8"] },
  "items": {
    "prd/2026-12-02-lattice-plan#WI-8": {
      "title": "Port the tests",
      "issue": null,
      "reqs": ["FR-3"],
      "decisions": ["DEC-2"],
      "adrs": ["adr/0003-harness-tests"],
      "depends": ["WI-7"]
    }
  },
  "pages": {}
}
```

- Kiln refuses a file with another `version`.
- Each link must be https. Kiln leaves out an item or a page with another link.
- Kiln reads the file again after 15 minutes.

A link to a page opens its claude.ai artifact when `tree.json` has it. Else it opens the page
under `tracker.pagesUrl`.

Page: https://ember-workbench.dev/kiln/guide/#/plan-links.

## Fix a gap mark

| Gap mark          | Cause                                       | Fix                                                               |
| ----------------- | ------------------------------------------- | ----------------------------------------------------------------- |
| No issue          | The pull request names no issue.            | Add the issue ID to the branch, the title or the description.     |
| Not in a plan     | No work item of `links.json` has the issue. | Put the issue on its work item in the PRD, then run `tree build`. |
| No knowledge base | The repo has no `links.json`.               | Make a skillsaw knowledge base, then run `tree build`.            |

## What Kiln does not do yet

The tracker (issue keys, estimates, forecasts, rollouts, feature cycles and the insights) is a
plan. Its engine is in `@kiln/tracker`, but it has no screens. Do not tell a user that Kiln shows
insights or forecasts. See https://ember-workbench.dev/kiln/guide/#/tracker.

## Change Kiln itself

Read `CLAUDE.md` of the repo first, and run `pnpm gate`.

- **Tests:** a render or acceptance test uses the harnesses of `@kiln/test-support` and the
  `.should` matchers of `@harnessed-ts/should`. It ends with `a11yAuditChecked()`. Do not use
  `assert` or `querySelector`: the lint step refuses both. Read a value that is not on the page
  with `value()` of `app/tests/helpers/value.ts`.

  ```gts
  import { render } from '@ember/test-helpers'
  import { ember } from '@harnessed-ts/ember'
  import { FilesHarness } from '@kiln/test-support'

  await render(<template><Files @pr={{pr}} /></template>)
  const files = new FilesHarness(ember())
  await files.threads.should.eql(['joegaudet: Export the type too.'])
  ```

- **UI:** use Joinery components and tokens (`@ember-joinery/ember`), Lattice for lists and the
  diff, and Switchyard for flows. Write a part by hand only when no Workbench component fits, and
  say why in a comment.
- **Closed sets:** a closed set of string values is a Real Enums class from `@real-enums/core`,
  as in `packages/stacks/src/enums.ts`.
- **Stories:** each component has Jig stories in `app/app/stories/`.
- No test calls the network. A GitHub test uses a recorded answer.
