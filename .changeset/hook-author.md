---
'kiln': patch
---

The Kiln server: a pull request moves its issue when the author has a role in the repo or in the
GitHub org, at open and at the merge. A pull request of a person with no role moves no issue; a
maintainer moves the issue by hand. For Dependabot and Renovate, only the branch and the title name
the issue. The log names `KILN_CLIENT_ID` and `KILN_CLIENT_SECRET` at the start when one has no
value.
