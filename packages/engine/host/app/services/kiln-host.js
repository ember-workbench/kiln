import Service, { service } from '@ember/service'

const servers = new Worker(new URL('../../demo-server.js', import.meta.url), { type: 'module' })
const waiting = new Map()
let requests = 0
servers.addEventListener('message', ({ data: { id, ...answer } }) => {
  waiting.get(id)(answer)
  waiting.delete(id)
})

/** The host of Kiln (`KilnHost` of `@kiln-ts/engine/host`). */
export default class KilnHostService extends Service {
  @service router

  login = 'joegaudet'
  api = '/api/kiln'
  github = '/api/github'

  /** The requests of Kiln, for the test. */
  calls = (globalThis.kilnCalls = [])

  async fetch(url, { method = 'GET', body } = {}) {
    const id = requests++
    const call = { method, url }
    this.calls.push(call)
    const { status, body: value } = await new Promise(resolve => {
      waiting.set(id, resolve)
      servers.postMessage({ id, url, method, body })
    })
    // `signedOut` is the end of the session of the host: it opens its own page.
    const ended = globalThis.signedOut === true
    Object.assign(call, { status: ended ? 401 : status, error: value?.error })
    if (ended) this.router.transitionTo('sign-in')
    return Response.json(ended ? {} : value, { status: ended ? 401 : status })
  }
}
