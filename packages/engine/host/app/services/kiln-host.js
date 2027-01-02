import Service, { service } from '@ember/service'
import { Method } from '@kiln/github'
import { siteDemo } from 'kiln/stories/seed'

const { host, flags } = siteDemo()
const LOGIN = 'joegaudet'

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** What the gateway of a host gives: the recorded answers of the demo of the site. */
async function answerOf(url, { method = 'GET', body } = {}) {
  const input = body === undefined ? undefined : JSON.parse(body)
  if (url === '/api/github/graphql') {
    const { data, rateLimit } = await host.github.graphql(input.query, input.variables, LOGIN)
    return json({ data: { ...data, rateLimit } })
  }
  if (url.startsWith('/api/github/')) {
    const path = url.slice('/api/github'.length)
    return json((await host.github.rest(Method.valueFor(method), path, {}, LOGIN)).data)
  }
  const path = url.slice('/api/kiln'.length)
  if (path === '/teams') return json({ teams: [] })
  if (path === '/flags') {
    const values = Object.entries(flags).map(([key, value]) => [key, { value }])
    return json({ flags: Object.fromEntries(values) })
  }
  const answer = await host.kilnServer.request(method, path, input)
  return json(answer.body, answer.status)
}

/** The host of Kiln (`KilnHost` of `@kiln-ts/engine/host`). */
export default class KilnHostService extends Service {
  @service router

  login = LOGIN
  api = '/api/kiln'
  github = '/api/github'

  /** The requests of Kiln, for the test. */
  calls = (globalThis.kilnCalls = [])

  async fetch(url, init) {
    this.calls.push(url)
    // `window.signedOut` is the end of the session of the host: it opens its own page.
    if (globalThis.signedOut) {
      this.router.transitionTo('sign-in')
      return json({ error: 'signed out' }, 401)
    }
    return answerOf(url, init)
  }
}
