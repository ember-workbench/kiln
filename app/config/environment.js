'use strict'

module.exports = function (environment) {
  const ENV = {
    modulePrefix: 'kiln',
    environment,
    // Static hosts embed the policy; the container's web server provides a CSP header.
    cspDelivery: process.env.KILN_CSP || 'meta',
    // The path of the site: `/kiln/` on GitHub Pages (pages.yml sets KILN_BASE), else `/`. Vite
    // takes its `base` from the same variable (vite.config.mjs), and the PWA check compares them.
    rootURL: (process.env.KILN_BASE || '/').replace(/\/?$/, '/'),
    // GitHub Pages has no fallback to index.html, so the PWA uses hash URLs. The sign-in
    // returns to the root, with code and state in the query (FR-3, RFC 6749 section 3.1.2).
    // The desktop build loads the same files.
    locationType: 'hash',
    EmberENV: {
      EXTEND_PROTOTYPES: false,
      FEATURES: {},
    },
    APP: {
      // Auth URL, matching the existing KILN_SERVER setting used by the PWA build.
      server: process.env.KILN_SERVER || null,
      // The Kiln server of the tracker (Kiln Tracker WI-4), for the flags (FR-2) and Operate
      // (FR-3). With none, each flag keeps its default and Operate says that Kiln has no server.
      trackerServer: process.env.KILN_TRACKER_SERVER || null,
    },
  }

  if (environment === 'test') {
    ENV.locationType = 'none'
    ENV.APP.LOG_ACTIVE_GENERATION = false
    ENV.APP.LOG_VIEW_LOOKUPS = false
    ENV.APP.rootElement = '#ember-testing'
    ENV.APP.autoboot = false
  }

  return ENV
}
