'use strict'

const { existsSync } = require('node:fs')

// CI runs the suite in the runner's preinstalled Chrome. Elsewhere, the Playwright Chromium at
// /opt/pw-browsers/chromium (cloud dev containers often have one) is used when it is there, and
// CHROME_BIN names any other Chrome or Chromium.
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium'
const chrome =
  process.env.CHROME_BIN || (!process.env.CI && existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : null)

// The boards draw the clock of the demo (14:02 UTC) as 9:02 AM, the time in New York. Chrome
// reads TZ, so the tests show the same time on each computer and in CI.
process.env.TZ = 'America/New_York'

// Chrome's sandbox can't start inside a container, or as root.
const noSandbox = process.env.CI || process.getuid?.() === 0

// `KILN_EMBER_SHARD=2/3` runs one shard of the tests (tests/helpers/shard-filter.ts), as a job of CI.
const shard = process.env.KILN_EMBER_SHARD
const query = shard ? `&shard=${encodeURIComponent(shard)}` : ''

if (typeof module !== 'undefined') {
  module.exports = {
    test_page: `tests/index.html?hidepassed${query}`,
    cwd: 'dist',
    disable_watching: true,
    launch_in_ci: ['Chrome'],
    launch_in_dev: ['Chrome'],
    browser_start_timeout: 120,
    ...(chrome && { browser_paths: { Chrome: chrome } }),
    browser_args: {
      Chrome: {
        ci: [
          noSandbox ? '--no-sandbox' : null,
          '--headless',
          '--disable-dev-shm-usage',
          '--disable-software-rasterizer',
          '--mute-audio',
          '--remote-debugging-port=0',
          '--window-size=1440,900',
          // The light scheme, as on the CI runners. A Mac in dark mode otherwise runs another path.
          '--blink-settings=preferredColorScheme=1',
        ].filter(Boolean),
      },
    },
  }
}
