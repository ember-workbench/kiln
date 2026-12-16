// The entry of the demo of the site (/kiln/demo/). It is outside app/, so the app does not load it,
// and the build of the PWA has no FakeHost. The host service finds `window.kilnDemo` and starts on
// it in the place of the sign-in: the recorded answers of the stories, and no network.
import Application from 'kiln/app'
import config from 'kiln/config/environment'
import { demoLoadingOf, demoTrackerOf, siteDemo } from 'kiln/stories/seed'

// `?loading=first` and `?loading=repeat` show the loading screens (boards Loading A and B).
// `?tracker=on` shows the tracker screens. With no query, the demo hides them.
window.kilnDemo = siteDemo(
  demoLoadingOf(window.location.search),
  demoTrackerOf(window.location.search),
)
Application.create(config.APP)
