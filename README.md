# Kiln

Kiln does two things: it reviews stacks of pull requests on GitHub, and it runs interviews with
Foreman that write the plan of a feature. It is part of Ember Workbench.

- The page of Kiln, with the live demo: https://ember-workbench.dev/kiln/
- The guide: https://ember-workbench.dev/kiln/guide/
- The PWA: https://ember-workbench.dev/kiln/app/
- The knowledge base: https://ember-workbench.dev/kiln/docs/

## What Kiln does now

- **The stack list.** Kiln puts your open pull requests in groups: a GitHub stack, a chain of
  branches, a tree of branches, or one pull request. The Tree, Cards and Graph views show the same
  groups. Each pull request shows its review, its checks, its restack need and its state, each
  with an icon and a word. On a phone, the list has a layout of its own.
- **The pull request page.** The conversation, the commits, the checks and the changed files of
  one pull request. The stack rail opens the other pull requests of the stack.
- **Links to the plan.** Kiln finds the issue of each pull request, then reads `links.json` of the
  knowledge base of the repo. It shows the work item and the ADRs of each pull request, and the
  plan line of each stack.
- **Interviews with Foreman.** Only in the desktop app. You pick a kind (an idea or a PRD), write
  one line and pick the folder of a repo. Foreman starts Claude Code there with your `claude`
  login, and asks you questions. Each write waits for your approval, and the page shows beside
  the chat first. It needs Node.js, for `npx`. The decision:
  [docs/adr/0013-foreman-in-the-main-process/index.html](docs/adr/0013-foreman-in-the-main-process/index.html).

Kiln is one Ember app with two builds:

- **Desktop:** an Electron app. It uses the accounts of the GitHub CLI, or it signs in with the
  Kiln GitHub App by the device flow.
- **Web and phone:** a PWA at https://ember-workbench.dev/kiln/app/. It signs in with the Kiln GitHub
  App.

## What is next

- **The tracker.** Issues with keys such as `KLN-23`, three estimates for each work item, forecasts
  in weeks, rollouts and the Live state, and feature cycles with predictions. It is in the code
  behind the Benchdog flag `tracker`, and the 12 `tracker.*` flags of its parts. When `tracker` is
  off, each part is off. The demo of the site hides it; the address `?tracker=on` shows it. The plan:
  [docs/prd/2026-12-06-kiln-tracker/index.html](docs/prd/2026-12-06-kiln-tracker/index.html).
- **Lumberyard.** A plan link opens the section of the PRD in Lumberyard, with its comments, and
  the Linked panel of a page shows the Kiln pull requests that change it.
- **Review in Kiln.** The plan also has comments and a review in Kiln, the documents of the plan
  in situ, and Collapse stack. The plan:
  [docs/prd/2026-12-04-kiln-plan/index.html](docs/prd/2026-12-04-kiln-plan/index.html).

## Build and test

```bash
pnpm install
pnpm gate                      # the full gate, as CI runs it
pnpm --filter kiln start       # the app
pnpm --filter docs-app start   # the guide
KILN_BASE=/kiln/app/ pnpm build && pnpm site   # the site in dist-site, as GitHub Pages serves it
```

`AGENTS.md` has the rules of the repo and each step of the gate.

## Container releases

A version tag publishes `ghcr.io/ember-workbench/kiln-server:<tag>` and
`ghcr.io/ember-workbench/kiln-worker:<tag>` for Linux amd64 and arm64. Use the same tag for both.
The published server image uses the `self-hosted` Docker build target. It includes the portable
PWA build and serves it on port 3000. Railway and Docker Compose use the default API target.

Route the public HTTPS origin as follows:

| Public path         | Service     | Path at the service |
| ------------------- | ----------- | ------------------- |
| `/identity/*`       | kiln-worker | Strip `/identity`   |
| `/api/*`            | kiln-server | Strip `/api`        |
| `/` and other paths | kiln-server | Preserve the path   |

The API route must support WebSocket upgrades. Set `KILN_PUBLIC_URL` on the server and include
the public origin in `KILN_ALLOWED_ORIGINS` on both services. Register the root of the origin as
the GitHub App callback URL. Supply the database settings and GitHub App credentials with the
deployment. See `server/till.yml` and `worker/src/config.ts` for the settings.

## License

MIT. See [LICENSE](LICENSE).
