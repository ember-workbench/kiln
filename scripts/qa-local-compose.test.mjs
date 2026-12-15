// Checks `compose.local.yaml`, the local Q/A stack, without Docker.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { CERT_FILE, HOSTS, KEY_FILE, LUMBERYARD_KEYS, RANDOM_KEYS } from './qa-local-env.mjs'

const compose = parse(readFileSync(new URL('../compose.local.yaml', import.meta.url), 'utf8'))
const services = compose.services
const traefik = parse(
  readFileSync(new URL('../qa-local/traefik/dynamic.yml', import.meta.url), 'utf8'),
)

/** Each environment value and build argument of a service, as `[name, value]`. */
function settings(service) {
  const environment = service.environment ?? {}
  const args = service.build?.args ?? {}
  assert.equal(Array.isArray(environment), false, 'use a map for environment')
  assert.equal(Array.isArray(args), false, 'use a map for build.args')
  return [...Object.entries(environment), ...Object.entries(args)].map(([k, v]) => [k, String(v)])
}

test('the stack has the six services, each with a healthcheck', () => {
  assert.deepEqual(Object.keys(services).sort(), [
    'kiln-pwa',
    'kiln-server',
    'kiln-worker',
    'lumberyard',
    'postgres',
    'traefik',
  ])
  for (const [name, service] of Object.entries(services))
    assert.ok(service.healthcheck?.test, `${name} has no healthcheck`)
})

test('only Traefik (443) and Postgres publish a port, on localhost only', () => {
  const ports = Object.fromEntries(
    Object.entries(services)
      .filter(([, service]) => service.ports)
      .map(([name, service]) => [name, service.ports]),
  )
  assert.deepEqual(ports, {
    postgres: ['127.0.0.1:5433:5432'],
    traefik: ['127.0.0.1:443:443'],
  })
})

test('each URL is https on a .test name of the stack', () => {
  const names = Object.values(HOSTS)
  for (const [name, service] of Object.entries(services))
    for (const [key, value] of settings(service))
      for (const url of value.match(/https?:\/\/[^\s,]+/g) ?? []) {
        const { protocol, hostname, port } = new URL(url)
        assert.equal(protocol, 'https:', `${name} ${key}: ${url}`)
        assert.ok(names.includes(hostname), `${name} ${key}: ${url}`)
        assert.equal(port, '', `${name} ${key}: ${url}`)
      }
})

test('Traefik sends each name to its service, with the mkcert certificate', () => {
  const routes = Object.values(traefik.http.routers).map(router => {
    assert.deepEqual(router.entryPoints, ['websecure'])
    assert.deepEqual(router.tls, {})
    const [url] = traefik.http.services[router.service].loadBalancer.servers.map(s => s.url)
    return [router.rule, url]
  })
  assert.deepEqual(
    routes.sort(),
    [
      [`Host(\`${HOSTS.server}\`)`, 'http://kiln-server:3000'],
      [`Host(\`${HOSTS.worker}\`)`, 'http://kiln-worker:3000'],
      [`Host(\`${HOSTS.pwa}\`)`, 'http://kiln-pwa:80'],
      [`Host(\`${HOSTS.lumberyard}\`)`, 'http://lumberyard:8787'],
    ].sort(),
  )
  assert.deepEqual(traefik.tls.stores.default.defaultCertificate, {
    certFile: `/certs/${CERT_FILE}`,
    keyFile: `/certs/${KEY_FILE}`,
  })
  assert.ok(services.traefik.volumes.includes('./qa-local/certs:/certs:ro'))
})

/** The secret keys of each service. Each one comes from `--env-file .env.local`. */
const SECRETS = {
  'kiln-server': [
    'KILN_APP_ID',
    'KILN_CLIENT_ID',
    'KILN_CLIENT_SECRET',
    'KILN_PRIVATE_KEY',
    'KILN_WEBHOOK_KEY',
    'KILN_LINEAR_TOKEN_KEY',
    'KILN_BENCHDOG_TOKEN',
  ],
  'kiln-worker': ['KILN_APP_ID', 'KILN_CLIENT_ID', 'KILN_CLIENT_SECRET', 'KILN_PRIVATE_KEY'],
  lumberyard: [
    'KB_SECRET',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
    'GITHUB_APP_ID',
    'GITHUB_APP_PRIVATE_KEY',
    'GITHUB_APP_SLUG',
    'KB_INDEX',
  ],
}

test('the file holds no secret, and each service gets only its own secrets', () => {
  const all = new Set([...Object.values(SECRETS).flat(), ...RANDOM_KEYS])
  for (const [name, service] of Object.entries(services)) {
    assert.equal(service.env_file, undefined, `${name} must not read the whole .env.local`)
    for (const [key, value] of settings(service)) {
      if (!all.has(key)) continue
      assert.ok(SECRETS[name]?.includes(key), `${name} must not get ${key}`)
      assert.match(value, new RegExp(`^\\$\\{${key}(:\\?[^}]*)?\\}$`), `${name} ${key}`)
    }
    for (const key of SECRETS[name] ?? [])
      assert.ok(key in (service.environment ?? {}), `${name} does not get ${key}`)
  }
  for (const key of RANDOM_KEYS)
    assert.ok(
      Object.values(SECRETS).some(keys => keys.includes(key)),
      `no service gets ${key}`,
    )
})

test('the PWA build points at the local worker and the local server', () => {
  assert.deepEqual(services['kiln-pwa'].build.args, {
    KILN_SERVER: `https://${HOSTS.worker}`,
    KILN_TRACKER_SERVER: `https://${HOSTS.server}`,
    KILN_BASE: '/',
  })
})

test('kiln-server serves its own Benchdog dashboard on the public URL', () => {
  const environment = services['kiln-server'].environment
  assert.equal(environment.KILN_PUBLIC_URL, `https://${HOSTS.server}`)
  assert.equal(environment.KILN_BENCHDOG_URL, `https://${HOSTS.server}/benchdog/api`)
  assert.equal(environment.KILN_ALLOWED_ORIGINS, `https://${HOSTS.pwa}`)
  assert.equal(services['kiln-worker'].environment.KILN_ALLOWED_ORIGINS, `https://${HOSTS.pwa}`)
})

test('Lumberyard cannot open a real pull request and has no dev sign-in', () => {
  const environment = services.lumberyard.environment
  assert.equal(environment.KB_PUBLIC_URL, `https://${HOSTS.lumberyard}`)
  // A GITHUB_TOKEN wins over the token of the App, and GitHub refuses this one.
  assert.equal(environment.GITHUB_TOKEN, 'local-qa-publish-is-off')
  assert.equal('KB_DEV_LOGIN' in environment, false)
  assert.equal(LUMBERYARD_KEYS.includes('GITHUB_TOKEN'), false)
  assert.equal(
    services.lumberyard.build.context,
    '${LUMBERYARD_DIR:?run node scripts/qa-local-env.mjs}',
  )
})

test('the Docker context has no .env.local and no key: the images get no secret', () => {
  // server/Dockerfile, worker/Dockerfile and qa-local/pwa.Dockerfile copy the whole repo.
  const ignored = readFileSync(new URL('../.dockerignore', import.meta.url), 'utf8').split('\n')
  assert.ok(ignored.includes('.env*'), '.dockerignore must have the line .env*')
  assert.ok(ignored.includes('qa-local/certs'), '.dockerignore must have the line qa-local/certs')
})

test('Lumberyard gets each key that the env script copies from Railway', () => {
  for (const key of LUMBERYARD_KEYS)
    assert.ok(key in services.lumberyard.environment, `lumberyard does not get ${key}`)
})
