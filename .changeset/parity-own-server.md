---
'kiln': minor
'@kiln/desktop': minor
---

Issue types, custom fields, templates, rules, roles, webhooks out, and a Kiln server of your own (Kiln Tracker WI-26). Behind the flag `tracker.parity`, the issue panel has a Formwright form for the type and the custom fields, the view filters on a custom field, and `#/issues/settings` lists the types, fields, templates and rules of the team. Only an admin of the team changes them. The server adds the members and their roles, sends each change of state to the webhooks of a team, and runs the rules. `docker compose -f server/compose.yaml up` runs the server with Postgres.
