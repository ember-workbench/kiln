import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CALLBACKS, CHECKS, runSmoke } from './qa-local-smoke.mjs'

const authorize = callback =>
  `https://github.com/login/oauth/authorize?client_id=Iv1.x&redirect_uri=${encodeURIComponent(callback)}&state=s`

/** The page of the PWA, with the config meta tag of Embroider. */
const pwaPage = (
  app = { server: 'https://kiln-auth.test', trackerServer: 'https://kiln-api.test' },
) =>
  '<meta http-equiv="Content-Security-Policy" content="connect-src https://kiln-auth.test https://kiln-api.test">' +
  `<meta name="kiln/config/environment" content="${encodeURIComponent(JSON.stringify({ APP: app }))}">`

/** A fetch that answers as a healthy local stack, with `change` to break one answer. */
function stack(change = {}) {
  const answers = {
    'https://kiln-api.test/health': () => Response.json({ ok: true }),
    'https://kiln-api.test/benchdog/': () => new Response('<html>Benchdog</html>'),
    'https://kiln-api.test/benchdog/login': () =>
      new Response(null, { status: 302, headers: { location: authorize(CALLBACKS.benchdog) } }),
    'https://kiln-auth.test/health': () =>
      Response.json(
        { kiln: 1, app: { slug: 'kiln-github', clientId: 'Iv1.x' } },
        { headers: { 'access-control-allow-origin': 'https://kiln.test' } },
      ),
    'https://kiln.test/': () => new Response(pwaPage()),
    'https://lumberyard.test/api/me': () => new Response('{}', { status: 401 }),
    'https://lumberyard.test/auth/github': () =>
      new Response(null, { status: 302, headers: { location: authorize(CALLBACKS.lumberyard) } }),
    ...change,
  }
  return async (url, init) => {
    const answer = answers[url]
    if (!answer) throw new TypeError(`fetch failed: ${url}`)
    return answer(init)
  }
}

test('runSmoke passes on a healthy stack', async () => {
  const results = await runSmoke(stack())
  assert.deepEqual(
    results.filter(r => !r.ok),
    [],
  )
  assert.equal(results.length, CHECKS.length)
})

test('runSmoke names the check that fails and keeps on', async () => {
  const results = await runSmoke(
    stack({
      'https://kiln-auth.test/health': () => new Response('no key', { status: 500 }),
      'https://lumberyard.test/auth/github': () =>
        new Response(null, {
          status: 302,
          headers: {
            location: authorize('https://lumberyard.ember-workbench.dev/auth/github/callback'),
          },
        }),
    }),
  )
  const failed = results.filter(r => !r.ok).map(r => r.name)
  assert.deepEqual(failed, ['kiln-worker health', 'lumberyard sign-in callback'])
  assert.equal(results.length, CHECKS.length)
})

test('runSmoke reports a service that is down', async () => {
  const results = await runSmoke(stack({ 'https://kiln.test/': undefined }))
  const pwa = results.find(r => r.name === 'kiln-pwa head')
  assert.equal(pwa.ok, false)
  assert.match(pwa.detail, /fetch failed/)
})

test('the callbacks are the URLs to add to the GitHub Apps', () => {
  assert.deepEqual(CALLBACKS, {
    pwa: 'https://kiln.test/',
    benchdog: 'https://kiln-api.test/benchdog/callback',
    lumberyard: 'https://lumberyard.test/auth/github/callback',
  })
})

test('runSmoke fails when the PWA signs in with the hosted server', async () => {
  const results = await runSmoke(
    stack({
      'https://kiln.test/': () =>
        new Response(pwaPage({ server: null, trackerServer: 'https://kiln-api.test' })),
    }),
  )
  const pwa = results.find(r => r.name === 'kiln-pwa head')
  assert.equal(pwa.ok, false)
  assert.match(pwa.detail, /APP\.server is null, not https:\/\/kiln-auth\.test/)
})

test('runSmoke names the cause of a failed fetch, such as a certificate that Node does not trust', async () => {
  const results = await runSmoke(async () => {
    throw new TypeError('fetch failed', { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } })
  })
  assert.equal(results[0].detail, 'fetch failed (UNABLE_TO_VERIFY_LEAF_SIGNATURE)')
})
