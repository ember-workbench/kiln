---
'kiln': minor
'@kiln/desktop': minor
---

The feature cycles in Insights (Kiln Tracker WI-32), behind the flag `tracker.cycles`. `#/insights/cycles` shows the Live features each week, the days from the merge to Live, the halt rate with the sources that report halts, and the time to restore. It also shows the feature now with its prediction, the check of the predictions, the 10 Live features most like the feature now, and the cycles of the last 12 features. The Kiln server gives the cycles at `GET /cycles`, from each configured flag source.
