---
'kiln': minor
'@kiln/desktop': minor
---

Linear-backed teams and imports (Kiln Tracker WI-24). An owner links a team of Kiln to a Linear team. Linear is then the only source of its issues: the server mirrors them, and an edit of the title, the state, the priority or the estimate goes to Linear first, behind the flag `tracker.linear`. With no network, Kiln says that this team needs the network. An owner can also import issues from Linear, Jira or GitHub Issues. Each issue gets a key of Kiln, and a search for its old key opens it.
