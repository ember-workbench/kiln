// The browser checks of the frontend image use the same harness as the Ember tests.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { configure } from '@harnessed-ts/core'
import { pw } from '@harnessed-ts/playwright'
import '@harnessed-ts/should/register'
import { SignInHarness } from '@kiln/test-support'

export async function smokeFrontend({ endpoint, publicURL }) {
  configure({ testIdAttribute: 'data-test-*', retryAssertions: true, defaultTimeout: 15000 })
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.KILN_SMOKE_BROWSER_CHANNEL
      ? { channel: process.env.KILN_SMOKE_BROWSER_CHANNEL }
      : {}),
  })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    // Simulate TLS termination: the browser sees HTTPS; the container receives HTTP.
    await page.route(`${publicURL}/**`, async route => {
      const url = new URL(route.request().url())
      const response = await fetch(`${endpoint}${url.pathname}${url.search}`)
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      })
    })
    const errors = []
    const connectionPolicyErrors = []
    // Recorded logo responses keep the browser test independent of external services.
    await page.route(/^https:\/\/(?:ember-workbench\.dev|joegaudet\.com)\//, route =>
      route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16"/></svg>',
      }),
    )
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (
        message.type() === 'error' &&
        message.text().includes('Content Security Policy') &&
        message.text().includes('connect-src')
      )
        connectionPolicyErrors.push(message.text())
    })
    await page.goto(`${publicURL}/`, { waitUntil: 'networkidle' })
    const signIn = new SignInHarness(pw(page))
    await signIn.canSignIn.should.be.true()
    await signIn.server.should.include(`${publicURL}/identity`)
    assert.deepEqual(errors, [], 'The main UI must render without uncaught errors')
    assert.deepEqual(connectionPolicyErrors, [], 'Configured connections must pass the CSP')
    console.log('Frontend browser smoke: main Kiln sign-in screen is visible')
  } finally {
    await browser.close()
  }
}
