---
'kiln': patch
---

The Kiln server: the pull requests in the repos of the GitHub org of `KILN_GITHUB_ORG` move issues.
With `KILN_CLIENT_ID` and `KILN_CLIENT_SECRET`, `POST /session` asks GitHub if the token is of the
Kiln GitHub App. Set the two on your server.
