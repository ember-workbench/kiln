// Smoke the actual image without GitHub credentials or calls to GitHub.
// Usage: node scripts/image-tests/smoke.mjs frontend|server|worker image:tag
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GenericContainer, Network, TestContainers, Wait } from 'testcontainers'

const [component, image] = process.argv.slice(2)
assert.ok(
  ['frontend', 'server', 'worker'].includes(component) && image,
  'Specify frontend|server|worker and an image',
)
// GenericContainer exposes Docker host settings to custom containers.
// Keep the same read-only root filesystem as the Helm chart.
class AppContainer extends GenericContainer {
  async beforeContainerCreated() {
    this.hostConfig.ReadonlyRootfs = true
  }
}
let container
let database
let network
const logs = []
const publicURL = process.env.KILN_SMOKE_PUBLIC_URL || 'https://kiln.test'
const configDir = component === 'frontend' ? mkdtempSync(join(tmpdir(), 'kiln-web-config-')) : null

let upstream
const requests = []
try {
  if (component === 'frontend') {
    // mkdtemp creates mode 0700; the non-root container needs to read this ConfigMap mount.
    chmodSync(configDir, 0o755)
    const manifest = execFileSync(
      'helm',
      [
        'template',
        'smoke',
        'charts/kiln',
        '--show-only',
        'templates/frontend-config.yaml',
        '--set-string',
        `publicURL=${publicURL}`,
      ],
      { encoding: 'utf8' },
    )
    // Use the actual ConfigMap data, as Kubernetes mounts it in the frontend Pod.
    for (const key of ['security-headers.conf']) {
      const block = manifest.split(`  ${key}: |\n`)[1]?.match(/^(?: {4}.+\n)+/)?.[0]
      assert.ok(block, `ConfigMap must contain ${key}`)
      writeFileSync(join(configDir, key), block.replace(/^ {4}/gm, ''))
    }
    upstream = createServer((req, res) => {
      requests.push([req.method, req.url, req.headers.origin])
      if (req.url.startsWith('/benchdog/')) {
        res.writeHead(302, { location: '/benchdog/login' })
      } else res.writeHead(401)
      res.end('recorded upstream response')
    })
    upstream.on('upgrade', (req, socket) => {
      requests.push(['upgrade', req.url])
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: upgrade\r\n\r\n',
      )
      socket.on('error', () => socket.destroy())
      socket.pipe(socket)
    })
    upstream.listen(0, '0.0.0.0')
    await once(upstream, 'listening')
  }
  network = await new Network().start()
  const environment = { KILN_ALLOWED_ORIGINS: 'http://localhost:4200,kiln://app' }
  if (component === 'frontend') {
    const port = upstream.address().port
    await TestContainers.exposeHostPorts(port)
    environment.KILN_API_UPSTREAM = `http://host.testcontainers.internal:${port}`
    environment.KILN_AUTH_UPSTREAM = `http://host.testcontainers.internal:${port}`
  }
  if (component === 'server') {
    database = await new GenericContainer('postgres:17-bookworm')
      .withNetwork(network)
      .withNetworkAliases('database')
      .withEnvironment({
        POSTGRES_USER: 'kiln',
        POSTGRES_PASSWORD: 'kiln-smoke',
        POSTGRES_DB: 'kiln',
      })
      .withWaitStrategy(Wait.forLogMessage('database system is ready to accept connections', 2))
      .withStartupTimeout(90000)
      .start()
    environment.KILN_DATABASE_URL = 'postgres://kiln:kiln-smoke@database:5432/kiln'
    environment.KILN_DATABASE_TLS = 'off'
  }
  const path =
    component === 'server' ? '/health' : component === 'frontend' ? '/healthz' : '/smoke-missing'
  // Match the chart's security settings as well as the image's non-root user.
  const application = new AppContainer(image)
    .withNetwork(network)
    .withUser('1000:1000')
    .withDroppedCapabilities('ALL')
    .withSecurityOpt('no-new-privileges')
    .withExposedPorts(3000)
    .withEnvironment(environment)
    .withWaitStrategy(Wait.forHttp(path, 3000).forStatusCode(component === 'worker' ? 404 : 200))
    .withStartupTimeout(90000)
    .withLogConsumer(stream => {
      stream.on('data', line => logs.push(String(line)))
      stream.on('err', line => logs.push(String(line)))
    })
  if (component === 'frontend') {
    application
      .withTmpFs({ '/tmp': 'rw,nosuid,size=32m' })
      .withBindMounts([{ source: configDir, target: '/etc/kiln', mode: 'ro' }])
  }
  container = await application.start()
  const endpoint = `http://${container.getHost()}:${container.getMappedPort(3000)}`
  if (component === 'server') {
    const health = await (await fetch(`${endpoint}/health`)).json()
    assert.equal(health.status, 'ok')
    assert.ok(health.migration, 'Migrations must have run')
  }
  if (component === 'server') {
    const dashboard = await fetch(`${endpoint}/benchdog/`, { redirect: 'manual' })
    assert.ok(dashboard.status < 500, 'Dashboard assets must be available')
  }
  if (component === 'frontend') {
    const pageResponse = await fetch(endpoint)
    const policy = pageResponse.headers.get('content-security-policy')
    assert.ok(policy, 'Nginx must supply the CSP header')
    assert.ok(policy.includes("script-src 'self';"))
    assert.ok(policy.includes(publicURL.replace(/^https:/, 'wss:')))
    const html = await pageResponse.text()
    assert.doesNotMatch(html, /http-equiv="Content-Security-Policy"/i)
    const environment = JSON.parse(
      decodeURIComponent(html.match(/<meta name="kiln\/config\/environment" content="([^"]*)"/)[1]),
    )
    assert.equal(environment.environment, 'production')
    assert.equal(environment.APP.server, '/identity')
    assert.equal(environment.APP.trackerServer, '/api')
    const api = await fetch(`${endpoint}/api/teams?limit=2`, {
      method: 'POST',
      headers: { origin: 'https://kiln.test' },
      body: '{}',
    })
    assert.equal(api.status, 401)
    assert.ok(
      requests.some(
        ([method, url, origin]) =>
          method === 'POST' && url === '/teams?limit=2' && origin === 'https://kiln.test',
      ),
    )
    await fetch(`${endpoint}/identity/health`)
    assert.ok(requests.some(([, url]) => url === '/health'))
    const dashboard = await fetch(`${endpoint}/benchdog/callback?code=fixture`, {
      redirect: 'manual',
    })
    assert.equal(dashboard.status, 302)
    assert.equal(
      dashboard.headers.get('content-security-policy'),
      null,
      'Frontend CSP must not override proxied applications',
    )
    assert.ok(requests.some(([, url]) => url === '/benchdog/callback?code=fixture'))
    const upgrade = request(`${endpoint}/api/dovetail/ws?room=team:TEST`, {
      headers: { connection: 'Upgrade', upgrade: 'websocket' },
    })
    const connected = once(upgrade, 'upgrade')
    upgrade.end()
    const [, socket] = await connected
    try {
      const echoed = once(socket, 'data')
      socket.write('room-fixture')
      assert.equal(String((await echoed)[0]), 'room-fixture')
      assert.ok(
        requests.some(
          ([method, url]) => method === 'upgrade' && url === '/dovetail/ws?room=team:TEST',
        ),
      )
    } finally {
      socket.destroy()
    }
    const { smokeFrontend } = await import('./frontend-browser.mjs')
    await smokeFrontend({ endpoint, publicURL })
  }
  console.log(`${component}: image smoke passed`)
} catch (error) {
  console.error(logs.join(''))
  throw error
} finally {
  upstream?.closeAllConnections()
  upstream?.close()
  await Promise.allSettled([container?.stop(), database?.stop()])
  await network?.stop()
  if (configDir) rmSync(configDir, { recursive: true, force: true })
}
