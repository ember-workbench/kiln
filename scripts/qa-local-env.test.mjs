import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LUMBERYARD_KEYS,
  RANDOM_KEYS,
  envFile,
  kilnAppValues,
  lumberyardValues,
  parseEnvFile,
  qaLocalEnv,
  randomValues,
  readJson,
  writeEnvFile,
  CERT_FILE,
  HOSTS,
  KEY_FILE,
  ensureCertificate,
  hostsLine,
} from './qa-local-env.mjs'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const APP = {
  id: 6090073,
  slug: 'kiln-github',
  client_id: 'Iv1.kiln',
  client_secret: 'kiln-secret',
  pem: '-----BEGIN RSA PRIVATE KEY-----\nAAA\nBBB\n-----END RSA PRIVATE KEY-----\n',
  html_url: 'https://github.com/apps/kiln-github',
}

const RAILWAY = {
  GITHUB_CLIENT_ID: 'Iv1.ly',
  GITHUB_CLIENT_SECRET: 'ly-secret',
  GITHUB_APP_ID: '123',
  GITHUB_APP_PRIVATE_KEY: 'pem\\nline',
  GITHUB_APP_SLUG: 'lumberyard-kb',
  KB_INDEX: 'https://ember-workbench.dev/docs/index.json',
  KB_SECRET: 'production-secret-never-copy-it-to-local',
  GITHUB_TOKEN: 'ghp_production',
  DATABASE_URL: 'postgres://production',
  RAILWAY_SERVICE_NAME: 'lumberyard',
}

test('kilnAppValues maps the App file to the keys of the server and the worker', () => {
  assert.deepEqual(kilnAppValues(APP), {
    KILN_APP_ID: '6090073',
    KILN_CLIENT_ID: 'Iv1.kiln',
    KILN_CLIENT_SECRET: 'kiln-secret',
    KILN_PRIVATE_KEY:
      '-----BEGIN RSA PRIVATE KEY-----\\nAAA\\nBBB\\n-----END RSA PRIVATE KEY-----\\n',
  })
})

test('kilnAppValues names the missing fields, never the values', () => {
  assert.throws(
    () => kilnAppValues({ ...APP, client_secret: '', pem: undefined }),
    error => error.message.includes('client_secret, pem') && !error.message.includes('Iv1.kiln'),
  )
})

test('lumberyardValues copies only the allowed keys', () => {
  const values = lumberyardValues(RAILWAY)
  assert.deepEqual(Object.keys(values).sort(), [
    'GITHUB_APP_ID',
    'GITHUB_APP_PRIVATE_KEY',
    'GITHUB_APP_SLUG',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
    'KB_INDEX',
  ])
  for (const key of ['KB_SECRET', 'GITHUB_TOKEN', 'DATABASE_URL'])
    assert.equal(LUMBERYARD_KEYS.includes(key), false, key)
})

test('lumberyardValues refuses a service with no sign-in client or no index', () => {
  assert.throws(() => lumberyardValues({ KB_INDEX: 'x' }), /GITHUB_CLIENT_ID/)
  assert.throws(() => lumberyardValues({ ...RAILWAY, KB_INDEX: undefined }), /KB_INDEX/)
})

test('randomValues makes each random key and keeps the values that exist', () => {
  let n = 0
  const random = () => Buffer.alloc(32, ++n)
  const made = randomValues({}, random)
  assert.deepEqual(Object.keys(made).sort(), [...RANDOM_KEYS].sort())
  for (const value of Object.values(made)) assert.ok(value.length >= 32)
  assert.equal(new Set(Object.values(made)).size, RANDOM_KEYS.length)

  const kept = randomValues({ KB_SECRET: 'kept-kept-kept-kept-kept-kept-kept' }, random)
  assert.equal(kept.KB_SECRET, 'kept-kept-kept-kept-kept-kept-kept')
})

test('envFile writes single-quoted values that parseEnvFile reads back', () => {
  const values = { A: "it's", B: 'x\\ny', C: '$HOME ${PATH}' }
  const text = envFile(values)
  assert.match(text, /^A='it\\'s'$/m)
  assert.match(text, /^C='\$HOME \$\{PATH\}'$/m)
  assert.deepEqual(parseEnvFile(text), values)
})

test('envFile refuses a value with a line end', () => {
  assert.throws(() => envFile({ A: 'one\ntwo' }), /A/)
})

test('qaLocalEnv builds the file from the App, Railway and the old file, and reports only names', () => {
  const old = envFile({ KB_SECRET: 'old-old-old-old-old-old-old-old-old', LUMBERYARD_DIR: '/x' })
  const { text, names } = qaLocalEnv({
    app: APP,
    railway: RAILWAY,
    old,
    lumberyardDir: '/Users/me/dev/lumberyard',
    random: () => Buffer.alloc(32, 7),
  })
  const values = parseEnvFile(text)
  assert.equal(values.KB_SECRET, 'old-old-old-old-old-old-old-old-old')
  assert.equal(values.LUMBERYARD_DIR, '/Users/me/dev/lumberyard')
  assert.equal(values.KILN_CLIENT_ID, 'Iv1.kiln')
  assert.equal(values.GITHUB_CLIENT_ID, 'Iv1.ly')
  assert.equal(values.GITHUB_TOKEN, undefined)
  const report = names.join(' ')
  for (const secret of ['kiln-secret', 'ly-secret', 'old-old', 'BEGIN RSA'])
    assert.equal(report.includes(secret), false, secret)
  assert.ok(names.includes('KILN_CLIENT_SECRET'))
})

test('qaLocalEnv refuses a KB_INDEX that is not a URL, and --index replaces it', () => {
  const args = { app: APP, lumberyardDir: '/ly', random: () => Buffer.alloc(32, 1) }
  const railway = { ...RAILWAY, KB_INDEX: '/srv/index.json' }
  assert.throws(() => qaLocalEnv({ ...args, railway }), /KB_INDEX.*--index/)
  const { text } = qaLocalEnv({ ...args, railway, index: 'https://example.com/index.json' })
  assert.equal(parseEnvFile(text).KB_INDEX, 'https://example.com/index.json')
})

test('readJson names the file, never a part of the text', () => {
  assert.deepEqual(readJson('{"a":1}', 'app.json'), { a: 1 })
  assert.throws(
    () => readJson('{"client_secret":SECRETVALUE}', 'app.json'),
    error =>
      error.message === 'Could not read app.json as JSON' && !error.message.includes('SECRET'),
  )
})

test('writeEnvFile gives mode 0600, also to a file that exists', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-local-env-'))
  try {
    const file = join(dir, '.env.local')
    writeFileSync(file, 'old', { mode: 0o644 })
    writeEnvFile(file, "A='1'\n")
    assert.equal(statSync(file).mode & 0o777, 0o600)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the stack names are .test names like the production names', () => {
  assert.deepEqual(HOSTS, {
    pwa: 'kiln.test',
    server: 'kiln-api.test',
    worker: 'kiln-auth.test',
    lumberyard: 'lumberyard.test',
  })
})

test('hostsLine is the /etc/hosts line of each name', () => {
  assert.equal(hostsLine(), '127.0.0.1 kiln.test kiln-api.test kiln-auth.test lumberyard.test')
})

test('ensureCertificate runs mkcert for each name when the files are missing', () => {
  const runs = []
  const made = ensureCertificate({
    dir: '/repo/qa-local/certs',
    exists: () => false,
    run: (command, args) => runs.push([command, ...args]),
  })
  assert.equal(made, true)
  assert.deepEqual(runs, [
    [
      'mkcert',
      '-cert-file',
      `/repo/qa-local/certs/${CERT_FILE}`,
      '-key-file',
      `/repo/qa-local/certs/${KEY_FILE}`,
      ...Object.values(HOSTS),
    ],
  ])
})

test('ensureCertificate keeps the files that exist', () => {
  const runs = []
  const made = ensureCertificate({ dir: '/c', exists: () => true, run: () => runs.push(1) })
  assert.equal(made, false)
  assert.deepEqual(runs, [])
})
