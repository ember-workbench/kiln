import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const render = (...args) =>
  execFileSync('helm', ['template', 'test', 'charts/kiln', ...args], { encoding: 'utf8' })

test('frontend policy permits same-origin services and the installation WebSocket origin', () => {
  const out = render('--set-string', 'publicURL=https://kiln.example.com')
  assert.match(out, /connect-src 'self' https:\/\/api.github.com wss:\/\/kiln.example.com;/)
  assert.match(
    out,
    /add_header Content-Security-Policy ".*script-src 'self';.*object-src 'none';.*" always;/,
  )
  assert.match(out, /mountPath: \/etc\/kiln/)
  const checksum = out.match(/checksum\/frontend-config: ([a-f0-9]{64})/)[1]
  const changed = render('--set-string', 'publicURL=https://another-kiln.example.com')
  assert.notEqual(changed.match(/checksum\/frontend-config: ([a-f0-9]{64})/)[1], checksum)
})

test('default chart deploys all images, persistent Postgres and no ingress', () => {
  const out = render()
  assert.match(out, /ghcr.io\/joegaudet\/kiln-server:v0.1.0/)
  assert.match(out, /ghcr.io\/joegaudet\/kiln-worker:v0.1.0/)
  assert.match(out, /ghcr.io\/joegaudet\/kiln-frontend:v0.1.0/)
  assert.match(out, /kind: StatefulSet/)
  assert.match(out, /volumeClaimTemplates:/)
  assert.doesNotMatch(out, /kind: Ingress/)
  assert.match(out, /secretRef:/)
  assert.match(out, /path: \/health/)
})

test('external database and disabled worker omit optional workloads', () => {
  const out = render(
    '--set',
    'postgresql.enabled=false,worker.enabled=false,frontend.enabled=false,server.existingSecret=external-db',
  )
  assert.doesNotMatch(out, /kind: StatefulSet|kiln-worker/)
  assert.match(out, /name: "external-db"/)
  assert.doesNotMatch(out, /name: KILN_DATABASE_TLS/)
})

test('disabled worker omits its ingress even when configured', () => {
  const out = render(
    '-f',
    'scripts/chart-tests/ingress-values.yaml',
    '--set',
    'worker.enabled=false,frontend.authUpstream=https://login.example.net',
  )
  assert.equal((out.match(/kind: Ingress/g) ?? []).length, 1)
  assert.doesNotMatch(out, /auth.example.com/)
})

test('the frontend proxies to chart Services and the public URL configures browser origins', () => {
  const out = render('--set-string', 'publicURL=https://kiln.example.com')
  assert.match(out, /http:\/\/test-kiln-server:3000/)
  assert.match(out, /http:\/\/test-kiln-worker:3000/)
  assert.match(out, /value: "https:\/\/kiln.example.com,kiln:\/\/app"/)
  assert.match(out, /value: "https:\/\/kiln.example.com"/)
  assert.equal((out.match(/name: KILN_PUBLIC_URL/g) ?? []).length, 1)
  assert.throws(() => render('--set', 'worker.enabled=false'))
})

test('invalid image digests and incomplete ingress configuration are rejected', () => {
  for (const value of [
    'worker.image.digest=not-a-digest',
    'server.ingress.enabled=true',
    'server.replicas=0',
  ])
    assert.throws(() => render('--set', value))
})

test('ingresses support independent hosts, annotations, paths and TLS', () => {
  const out = render('-f', 'scripts/chart-tests/ingress-values.yaml')
  assert.equal((out.match(/kind: Ingress/g) ?? []).length, 2)
  for (const expected of [
    'tracker.example.com',
    'auth.example.com',
    'tracker-tls',
    'auth-tls',
    'letsencrypt',
    'nginx',
  ])
    assert.ok(out.includes(expected), expected)
})

test('image digests override tags; component environment and secret refs render', () => {
  const out = render(
    '--set-string',
    `worker.image.digest=sha256:${'a'.repeat(64)},server.env.KILN_ALLOWED_ORIGINS=https://example.com,worker.existingSecret=github-app`,
  )
  assert.match(out, /kiln-worker@sha256:a{64}/)
  assert.match(out, /value: "https:\/\/example.com"/)
  assert.match(out, /name: "github-app"/)
})

test('packaged chart derives all image tags from the release appVersion', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kiln-chart-'))
  try {
    execFileSync('helm', [
      'package',
      'charts/kiln',
      '--version',
      '1.2.3-rc.1',
      '--app-version',
      'v1.2.3-rc.1',
      '-d',
      dir,
    ])
    const out = execFileSync('helm', ['template', 'test', join(dir, 'kiln-1.2.3-rc.1.tgz')], {
      encoding: 'utf8',
    })
    assert.match(out, /kiln-server:v1.2.3-rc.1/)
    assert.match(out, /kiln-worker:v1.2.3-rc.1/)
    assert.match(out, /kiln-frontend:v1.2.3-rc.1/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// Keep the chart compatible with the environment keys exposed by the existing Compose install.
test('accepts every Compose server environment setting and lets explicit values override defaults', () => {
  const compose = readFileSync('server/compose.yaml', 'utf8').split('  server:')[1]
  const keys = [...compose.matchAll(/^ {6}([A-Z][A-Z0-9_]+):/gm)].map(match => match[1])
  assert.ok(keys.length > 0)
  const settings = Object.fromEntries(keys.map(key => [key, `compose-${key.toLowerCase()}`]))
  const out = render(
    '--set-json',
    `server.env=${JSON.stringify(settings)}`,
    '--set',
    'server.existingSecret=compose-credentials',
    '--set-json',
    'server.extraEnv=[{"name":"KILN_CLIENT_SECRET","valueFrom":{"secretKeyRef":{"name":"github-app","key":"client-secret"}}}]',
  )
  const server = out.split('name: server')[1].split('startupProbe:')[0]
  for (const [key, value] of Object.entries(settings)) {
    assert.ok(server.includes(`name: ${key}\n              value: "${value}"`), key)
    assert.equal(server.split(`name: ${key}\n`).length - 1, 1, key)
  }
  assert.match(out, /name: "compose-credentials"/)
  assert.match(server, /secretKeyRef:/)
  assert.match(server, /name: github-app/)
})
