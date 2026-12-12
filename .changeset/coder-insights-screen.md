---
'kiln': minor
'@kiln/desktop': minor
---

Kiln shows the Coder insights of each repo at `#/repo/<owner>/<repo>/insights` (FR-23 of the ladders and insights PRD). Each group shows its kind, its live state, its evidence pull requests, its insight pull request and its recurrence. The stack list shows the link "Coder insights", with the badge "1 insight" for a new insight pull request (FR-25). A live merged or closed state of an insight pull request wins over the Open that `links.json` records.
