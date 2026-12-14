# Kiln

Kiln is a review app for stacks of pull requests on GitHub. It is part of Ember Workbench.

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

Kiln is one Ember app with two builds:

- **Desktop:** an Electron app. It uses the accounts of the GitHub CLI, or it signs in with the
  Kiln GitHub App by the device flow.
- **Web and phone:** a PWA at https://ember-workbench.dev/kiln/app/. It signs in with the Kiln GitHub
  App.

## What is next

- **The tracker.** Issues with keys such as `KLN-23`, three estimates for each work item, forecasts
  in weeks, rollouts and the Live state, and feature cycles with predictions. The engine is built
  and tested in `packages/tracker`, and the database package for Neon, Supabase or Postgres is in
  `packages/db`. The screens and the server are not built. The plan:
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

`CLAUDE.md` has the rules of the repo and each step of the gate.

## Run your own server

Each successful tagged release publishes frontend, server, and auth worker images, plus an OCI Helm chart.
The chart serves the main Kiln UI and its APIs, with optional Postgres, external databases, Kubernetes Secrets, and TLS ingress.
The frontend image uses relative service paths and receives its CSP from Nginx.
The same image works under different installation hostnames.
See the [chart instructions and values](charts/kiln/README.md) for installation and External Secrets examples.

## License

MIT. See [LICENSE](LICENSE).
