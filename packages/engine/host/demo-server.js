// The servers of the host: the recorded answers of the demo of the site. It is a worker, because the
// private packages of Kiln permit one copy on a page, and the engine has it.
import { Method } from '@kiln/github'
import { siteDemo } from 'kiln/stories/seed'

const { host, flags } = siteDemo()
const LOGIN = 'joegaudet'

async function answerOf({ url, method, body }) {
  const input = body === undefined ? undefined : JSON.parse(body)
  if (url === '/api/github/graphql') {
    const { data, rateLimit } = await host.github.graphql(input.query, input.variables, LOGIN)
    return { status: 200, body: { data: { ...data, rateLimit } } }
  }
  if (url.startsWith('/api/github/')) {
    const path = url.slice('/api/github'.length)
    const { data } = await host.github.rest(Method.valueFor(method), path, {}, LOGIN)
    return { status: 200, body: data }
  }
  const path = url.slice('/api/kiln'.length)
  // The person is in no team, so the page opens no WebSocket.
  if (path === '/teams') return { status: 200, body: { teams: [] } }
  if (path === '/flags') {
    const values = Object.entries(flags).map(([key, value]) => [key, { value }])
    // The page of the team settings is behind this flag.
    values.push(['tracker.parity', { value: true }])
    return { status: 200, body: { flags: Object.fromEntries(values) } }
  }
  return host.kilnServer.request(method, path, input)
}

addEventListener('message', async ({ data: { id, ...request } }) => {
  const answer = await answerOf(request).catch(error => ({
    status: 500,
    body: { error: error.message },
  }))
  postMessage({ id, ...answer })
})
