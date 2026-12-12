---
'kiln': minor
'@kiln/desktop': minor
---

Rollouts move issues and file OPS issues (Kiln Tracker WI-18). The server takes the audit sink of Benchdog at `POST /hooks/benchdog`: the first rollout step moves the merged issues of a flag to In release, and `rollout.completed` moves them to Live. A halted rollout or a stale flag files one issue in the team OPS. Operate shows the open issues that Benchdog filed. Kiln sends the client errors and the route timings of each flag variation to Benchdog through `POST /metrics`, for the guards.
