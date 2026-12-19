import assert from 'node:assert/strict'
import { test } from 'node:test'
import { kilnPwa } from '../app/vite-pwa.mjs'

test('the production build reads CSP delivery from Ember environment configuration', () => {
  const previous = process.env.KILN_CSP
  try {
    for (const delivery of ['meta', 'header']) {
      process.env.KILN_CSP = delivery
      const plugin = kilnPwa()
      plugin.configResolved({ mode: 'production' })
      const html = plugin.transformIndexHtml('<meta charset="utf-8">', {
        filename: '/kiln/app/index.html',
      })
      assert.equal(html.includes('Content-Security-Policy'), delivery === 'meta')
      assert.ok(html.includes('manifest.webmanifest'))
    }
    process.env.KILN_CSP = 'invalid'
    assert.throws(() => kilnPwa().configResolved({ mode: 'production' }), /CSP delivery/)
  } finally {
    if (previous === undefined) delete process.env.KILN_CSP
    else process.env.KILN_CSP = previous
  }
})
