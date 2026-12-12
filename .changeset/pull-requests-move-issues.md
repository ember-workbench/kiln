---
'kiln': minor
'@kiln/desktop': minor
---

Pull requests move issues (Kiln Tracker WI-15). The Kiln server takes the `pull_request` webhook of the Kiln GitHub App at `POST /hooks/github`. An open pull request moves its issue to In review, and a merge into the default branch moves it to Done. A collapse of a stack moves each issue of the stack to Done. Set `KILN_GITHUB_WEBHOOK_SECRET` to turn it on.
