---
'kiln': minor
'@kiln/desktop': minor
---

Agents take ready work (Kiln Tracker WI-25). An owner makes a token for an agent of a team with `POST /teams/<KEY>/agents`. The agent connects to `POST /mcp` of the Kiln server, and gets the tools `kiln_ready_issues`, `kiln_issue`, `kiln_take_issue` and `kiln_comment_issue`. The server writes each change as the agent. An agent cannot move an issue to Done, In release or Live, and the server refuses each other change of an agent.
