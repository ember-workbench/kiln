#!/usr/bin/env node
// The smoke test of the local Q/A stack (compose.local.yaml). Run it after
// `docker compose --env-file .env.local -f compose.local.yaml up --build --wait`:
//
//   node --use-system-ca scripts/qa-local-smoke.mjs
//
// `--use-system-ca` lets Node trust the mkcert CA in the keychain, as the browser does.
// It calls each service from the host, as the browser does, and prints one line for each check.
// It does not sign in: the sign-in needs a person on github.com.

/** The callback URLs to add to the GitHub Apps (kiln-github, lumberyard-kb). */
export const CALLBACKS = {
  pwa: 'https://kiln.test/',
  benchdog: 'https://kiln-api.test/benchdog/callback',
  lumberyard: 'https://lumberyard.test/auth/github/callback',
}

const PWA_ORIGIN = 'https://kiln.test'

/** The redirect_uri of a 302 to the authorize page of GitHub. */
function redirectUri(response) {
  if (response.status !== 302) throw new Error(`status ${response.status}, not 302`)
  const location = new URL(response.headers.get('location') ?? '')
  if (location.origin !== 'https://github.com') throw new Error(`goes to ${location.origin}`)
  return location.searchParams.get('redirect_uri')
}

function expectOk(response) {
  if (!response.ok) throw new Error(`status ${response.status}`)
}

/** The app config that Embroider puts in the page (`kiln/config/environment`). */
function pwaConfig(html) {
  const match = /<meta name="kiln\/config\/environment" content="([^"]*)"/.exec(html)
  if (!match) throw new Error('the page has no config meta tag')
  return JSON.parse(decodeURIComponent(match[1]))
}

/** Each check: a name, a URL, the request options, and a test of the answer. */
export const CHECKS = [
  { name: 'kiln-server health', url: 'https://kiln-api.test/health', check: expectOk },
  {
    name: 'kiln-worker health',
    url: 'https://kiln-auth.test/health',
    init: { headers: { origin: PWA_ORIGIN } },
    async check(response) {
      expectOk(response)
      const body = await response.json()
      if (!body?.app?.clientId) throw new Error('the answer has no app.clientId')
      const allowed = response.headers.get('access-control-allow-origin')
      if (allowed !== PWA_ORIGIN) throw new Error(`CORS allows ${allowed}, not ${PWA_ORIGIN}`)
      return `app ${body.app.slug}`
    },
  },
  {
    name: 'kiln-pwa head',
    url: 'https://kiln.test/',
    async check(response) {
      expectOk(response)
      const html = await response.text()
      for (const server of ['https://kiln-auth.test', 'https://kiln-api.test'])
        if (!html.includes(server)) throw new Error(`the policy does not name ${server}`)
      const app = pwaConfig(html).APP ?? {}
      const want = { server: 'https://kiln-auth.test', trackerServer: 'https://kiln-api.test' }
      for (const [key, value] of Object.entries(want))
        if (app[key] !== value) throw new Error(`APP.${key} is ${app[key] ?? null}, not ${value}`)
    },
  },
  {
    name: 'benchdog dashboard',
    url: 'https://kiln-api.test/benchdog/',
    check: expectOk,
  },
  {
    name: 'benchdog sign-in callback',
    url: 'https://kiln-api.test/benchdog/login',
    init: { redirect: 'manual' },
    check(response) {
      const uri = redirectUri(response)
      if (uri !== CALLBACKS.benchdog) throw new Error(`redirect_uri is ${uri}`)
    },
  },
  {
    name: 'lumberyard up',
    url: 'https://lumberyard.test/api/me',
    check(response) {
      if (response.status !== 401) throw new Error(`status ${response.status}, not 401`)
    },
  },
  {
    name: 'lumberyard sign-in callback',
    url: 'https://lumberyard.test/auth/github',
    init: { redirect: 'manual' },
    check(response) {
      const uri = redirectUri(response)
      if (uri !== CALLBACKS.lumberyard) throw new Error(`redirect_uri is ${uri}`)
    },
  },
]

/** Runs each check, also after a failure. Each result: `{ name, ok, detail }`. */
export async function runSmoke(fetchFn = fetch) {
  const results = []
  for (const { name, url, init, check } of CHECKS) {
    try {
      const detail = await check(await fetchFn(url, init))
      results.push({ name, ok: true, detail: detail ?? '' })
    } catch (error) {
      const code = error.cause?.code
      results.push({ name, ok: false, detail: code ? `${error.message} (${code})` : error.message })
    }
  }
  return results
}

async function main() {
  const results = await runSmoke()
  for (const { name, ok, detail } of results)
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`)
  const failed = results.filter(r => !r.ok).length
  console.log(failed ? `\n${failed} of ${results.length} checks failed` : '\nAll checks passed')
  console.log('\nSign in by hand:')
  console.log('  Kiln PWA            https://kiln.test/')
  console.log('  Benchdog dashboard  https://kiln-api.test/benchdog/')
  console.log('  Lumberyard          https://lumberyard.test/')
  process.exitCode = failed ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
