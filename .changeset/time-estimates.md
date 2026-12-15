---
'kiln': minor
'@kiln/desktop': minor
---

Estimates are in time, not points. Each issue has an optimistic, a likely and a pessimistic time in days from the start to Live. Type a number of days, or `6h`, `2d` or `1w`. Kiln has no point scale. The real days to Live of each Live issue go back into the forecast as the bias of the team, and the range check counts the issues that went Live between the optimistic and the pessimistic time. Kiln does not read the old estimates in points, and it does not send estimates to Linear, because Linear keeps points. A `links.json` of version 3 gives the estimates of a plan in days. Kiln reads version 2 with no estimates.
