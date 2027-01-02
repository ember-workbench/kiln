#!/usr/bin/env node
// Writes `.env.local` for `compose.local.yaml`: the local Q/A stack of Kiln, the Benchdog
// dashboard and Lumberyard, signed in with the real GitHub Apps on the ember-workbench org.
//
//   node scripts/qa-local-env.mjs [--app <app.json>] [--lumberyard <dir>] [--index <url>] [--out <file>]
//
// - The Kiln GitHub App comes from the App file (default `~/.config/kiln/app.json`).
// - The Lumberyard GitHub App and `KB_INDEX` come from the Railway service `lumberyard`
//   (`railway variables --json`). Run `railway login` first.
// - The random keys stay the same from one run to the next, so the sessions stay valid.
// - The file has mode 0600 and git ignores it. The script prints the key names, never a value.
// - It makes the certificate of the .test names with mkcert (`qa-local/certs`, ignored by git and
//   Docker), and prints the /etc/hosts line when a name does not resolve.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

/** The names of the stack. Traefik serves each one on https, port 443. */
export const HOSTS = {
  pwa: 'kiln.test',
  server: 'kiln-api.test',
  worker: 'kiln-auth.test',
  lumberyard: 'lumberyard.test',
}

/** The files of the certificate in `qa-local/certs`. Traefik reads them at `/certs`. */
export const CERT_FILE = 'local.pem'
export const KEY_FILE = 'local-key.pem'

/** The /etc/hosts line of the names. A .test name has no public DNS. */
export function hostsLine() {
  return `127.0.0.1 ${Object.values(HOSTS).join(' ')}`
}

/**
 * Makes the certificate of the names with mkcert, when its files are missing. The CA of mkcert
 * must be in the keychain (`mkcert -install`). Gives true when it made the files.
 */
export function ensureCertificate({ dir, exists = existsSync, run }) {
  const cert = join(dir, CERT_FILE)
  const key = join(dir, KEY_FILE)
  if (exists(cert) && exists(key)) return false
  run('mkcert', ['-cert-file', cert, '-key-file', key, ...Object.values(HOSTS)])
  return true
}

/** The names that do not resolve to this computer in 2 seconds. */
async function unresolvedHosts() {
  const resolves = async name => {
    const timeout = new Promise(done => setTimeout(() => done(false), 2000).unref())
    const found = lookup(name).then(
      ({ address }) => address === '127.0.0.1' || address === '::1',
      () => false,
    )
    return (await Promise.race([found, timeout])) ? null : name
  }
  return (await Promise.all(Object.values(HOSTS).map(resolves))).filter(Boolean)
}

/** The Railway project "kiln", which also has the service `lumberyard`. */
export const RAILWAY_PROJECT = 'e67eeec6-9cd2-4bcf-b04c-e385d59099a2'

/**
 * The keys that the script copies from the Lumberyard service. Never add `KB_SECRET`,
 * `DATABASE_URL` or `GITHUB_TOKEN`: the local stack has its own secret and database, and a
 * production token could open a real pull request.
 */
export const LUMBERYARD_KEYS = [
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_APP_ID',
  'GITHUB_APP_PRIVATE_KEY',
  'GITHUB_APP_SLUG',
  'KB_INDEX',
  'KB_TENANT',
  'KB_WORKBENCH_REPO',
  'KB_WORKBENCH_DIR',
  'KB_PUBLIC_COMMENTS',
]

const LUMBERYARD_REQUIRED = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'KB_INDEX']

/** The keys that the script makes with random bytes, when the old file does not have them. */
export const RANDOM_KEYS = [
  'KB_SECRET',
  'KILN_WEBHOOK_KEY',
  'KILN_LINEAR_TOKEN_KEY',
  // The service token of the Benchdog in kiln-server. Operate needs it.
  'KILN_BENCHDOG_TOKEN',
]

/** The fields of the App file (`~/.config/kiln/app.json`) to the keys of the server and the worker. */
export function kilnAppValues(app) {
  const fields = ['id', 'client_id', 'client_secret', 'pem']
  const missing = fields.filter(field => !String(app?.[field] ?? '').trim())
  if (missing.length > 0) throw new Error(`The Kiln App file has no ${missing.join(', ')}`)
  return {
    KILN_APP_ID: String(app.id),
    KILN_CLIENT_ID: app.client_id,
    KILN_CLIENT_SECRET: app.client_secret,
    // Both the server and the worker read `\n` in one line as a line end.
    KILN_PRIVATE_KEY: app.pem.replace(/\r?\n/g, '\\n'),
  }
}

/** The allowed keys of the Railway service `lumberyard`. */
export function lumberyardValues(variables) {
  const missing = LUMBERYARD_REQUIRED.filter(key => !String(variables?.[key] ?? '').trim())
  if (missing.length > 0)
    throw new Error(`The Railway service lumberyard has no ${missing.join(', ')}`)
  const values = {}
  for (const key of LUMBERYARD_KEYS) {
    const value = variables[key]
    if (value !== undefined && value !== '') values[key] = String(value).replace(/\r?\n/g, '\\n')
  }
  return values
}

/** The random keys: the old value when there is one, else 32 random bytes in base64. */
export function randomValues(old, random = randomBytes) {
  return Object.fromEntries(
    RANDOM_KEYS.map(key => [key, old[key] || random(32).toString('base64')]),
  )
}

/** One `KEY='value'` line for each key. Compose reads a single-quoted value as is. */
export function envFile(values) {
  const lines = [
    '# Made by scripts/qa-local-env.mjs. Do not commit. Run the script again to update it.',
  ]
  for (const [key, value] of Object.entries(values)) {
    if (/[\r\n]/.test(value)) throw new Error(`The value of ${key} has a line end`)
    // In a single-quoted value, Compose reads `\'` as a quote and each other `\` as is. So a
    // value with `\'` or a `\` at the end cannot go into the file unchanged.
    if (/\\'|\\$/.test(value)) throw new Error(`The value of ${key} has a \\ before a quote`)
    lines.push(`${key}='${value.replace(/'/g, "\\'")}'`)
  }
  return `${lines.join('\n')}\n`
}

/** Reads the lines that `envFile` writes. */
export function parseEnvFile(text) {
  const values = {}
  for (const line of text.split('\n')) {
    const match = /^([A-Z0-9_]+)='((?:\\'|[^'])*)'$/.exec(line)
    if (match) values[match[1]] = match[2].replace(/\\'/g, "'")
  }
  return values
}

/** The text of `.env.local` and the names of its keys. */
export function qaLocalEnv({ app, railway, old = '', lumberyardDir, index, random = randomBytes }) {
  const previous = parseEnvFile(old)
  const values = {
    LUMBERYARD_DIR: lumberyardDir,
    ...kilnAppValues(app),
    ...lumberyardValues(index ? { ...railway, KB_INDEX: index } : railway),
    ...randomValues(previous, random),
  }
  // A path is a file of the production image, and the local container does not have it.
  if (!/^https?:\/\//.test(values.KB_INDEX))
    throw new Error('KB_INDEX of the service is not a URL: give the URL of index.json with --index')
  return { text: envFile(values), names: Object.keys(values) }
}

/** Parses JSON. The error names the file only: a V8 parse error quotes a part of the text. */
export function readJson(text, label) {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`Could not read ${label} as JSON`)
  }
}

/** Writes the file with mode 0600. `mode` of writeFileSync applies only to a new file. */
export function writeEnvFile(path, text) {
  writeFileSync(path, text, { mode: 0o600 })
  chmodSync(path, 0o600)
}

function railwayVariables(service) {
  const out = execFileSync(
    'railway',
    ['variables', '-p', RAILWAY_PROJECT, '-e', 'production', '-s', service, '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  )
  return readJson(out, `the variables of the Railway service ${service}`)
}

async function main() {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const { values: args } = parseArgs({
    options: {
      app: { type: 'string', default: resolve(homedir(), '.config/kiln/app.json') },
      lumberyard: { type: 'string', default: resolve(repo, '../lumberyard') },
      out: { type: 'string', default: resolve(repo, '.env.local') },
      index: { type: 'string' },
    },
  })
  const lumberyardDir = resolve(args.lumberyard)
  if (!existsSync(resolve(lumberyardDir, 'Dockerfile')))
    throw new Error(`${lumberyardDir} is not a Lumberyard checkout (no Dockerfile)`)
  const { text, names } = qaLocalEnv({
    app: readJson(readFileSync(args.app, 'utf8'), args.app),
    railway: railwayVariables('lumberyard'),
    old: existsSync(args.out) ? readFileSync(args.out, 'utf8') : '',
    lumberyardDir,
    index: args.index,
  })
  writeEnvFile(args.out, text)
  console.log(`qa-local-env: wrote ${args.out} with ${names.join(', ')}`)

  const certs = resolve(repo, 'qa-local/certs')
  mkdirSync(certs, { recursive: true })
  const run = (command, list) => execFileSync(command, list, { stdio: 'inherit' })
  if (ensureCertificate({ dir: certs, run }))
    console.log(`qa-local-env: made the certificate in ${certs}`)

  const missing = await unresolvedHosts()
  if (missing.length > 0) {
    console.log(`\nqa-local-env: ${missing.join(', ')} do not resolve. Run this one time:`)
    console.log(`  echo '${hostsLine()}' | sudo tee -a /etc/hosts`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(`qa-local-env: ${error.message}`)
    process.exit(1)
  }
}
