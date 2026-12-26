'use strict'

// The product has one version: the version of this package (CLAUDE.md).
const { version } = require('../package.json')

module.exports = function (environment) {
  const ENV = {
    modulePrefix: 'kiln',
    environment,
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
      // The Kiln server of the tracker (Kiln Tracker WI-4), for the flags (FR-2) and Operate
      // (FR-3). With none, each flag keeps its default and Operate says that Kiln has no server.
      trackerServer: process.env.KILN_TRACKER_SERVER || null,
      // The auth server of the sign-in of the PWA (FR-3). With none, the hosted server. The
      // local Q/A stack (compose.local.yaml) sets it to its own worker.
      server: process.env.KILN_SERVER || null,
      // The OTel Collector of Benchdog Observe (OTLP/HTTP), for the RUM core of the PWA
      // (services/observe.ts). With none, the PWA sends no telemetry. The demo of the site calls
      // no network, so it never gets one.
      otlpEndpoint: (!process.env.KILN_DEMO && process.env.KILN_OTLP_ENDPOINT) || null,
      // `service.version` of the records: the release of the source maps and the regressions.
      release: version,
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
