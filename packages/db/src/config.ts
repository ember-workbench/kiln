// The config of the database of the Kiln server (Kiln Tracker PRD DEC-16 and WI-34). Kiln runs on
// any Postgres through node-postgres. Kiln knows Neon and Supabase by the host of the URL, and
// sets the pool mode, the URL of the migrations and TLS for each one. The facts come from:
//   https://neon.com/docs/connect/connection-pooling
//   https://neon.com/docs/connect/connect-securely
//   https://supabase.com/docs/guides/database/connecting-to-postgres
//   https://supabase.com/docs/guides/platform/ssl-enforcement
//   https://docs.railway.com/reference/private-networking
import { readFileSync } from 'node:fs'
import { Enum } from '@real-enums/core'
import type { PoolConfig } from 'pg'

/** The provider of the Postgres database. The label is the name to show. */
export class DatabaseProvider extends Enum {
  /** True when the provider accepts only connections with TLS. */
  readonly tlsRequired: boolean

  constructor(value: string, tlsRequired: boolean) {
    super(value)
    this.tlsRequired = tlsRequired
  }

  /** Hosts `*.neon.tech`. The pooled host has `-pooler` at the end of the endpoint ID. */
  static Neon = DatabaseProvider.of('neon', true)
  /** Hosts `db.<ref>.supabase.co` and `*.pooler.supabase.com`. Port 6543 is transaction mode. */
  static Supabase = DatabaseProvider.of('supabase', true)
  /**
   * Hosts `*.railway.internal`: the private network of Railway. It has no TLS, so Kiln connects
   * with no TLS by default. The public proxy (`*.proxy.rlwy.net`) is `Postgres`, with TLS.
   */
  static Railway = DatabaseProvider.of('railway', false)
  /** Any other Postgres: a container, a server, or another host. */
  static Postgres = DatabaseProvider.of('postgres', false)
}

/** How a connection of the pool maps to a session of Postgres. */
export class PoolMode extends Enum {
  /** True when a session keeps its state between transactions: SET, LISTEN, advisory locks. */
  readonly keepsSession: boolean

  constructor(value: string, keepsSession: boolean) {
    super(value)
    this.keepsSession = keepsSession
  }

  /** A connection of its own: a direct connection, or a pooler in session mode. */
  static Session = PoolMode.of('session', true)
  /** A pooler in transaction mode (PgBouncer of Neon, Supavisor of Supabase). */
  static Transaction = PoolMode.of('transaction', false)
}

/** The TLS of the connections. `KILN_DATABASE_TLS` sets it. */
export class TlsMode extends Enum {
  /** Encrypt, and check the certificate and the host name. The default. */
  static Verify = TlsMode.of('verify')
  /** Encrypt with no check of the certificate. Only when the operator sets it. */
  static NoVerify = TlsMode.of('no-verify')
  /** No TLS. Only for a Postgres that is not Neon or Supabase. */
  static Off = TlsMode.of('off')
}

/** Why Kiln cannot use the database settings. The word says what to do. */
export class ConfigProblem extends Enum {
  readonly word: string

  constructor(value: string, word: string) {
    super(value)
    this.word = word
  }

  static MissingUrl = ConfigProblem.of(
    'missing-url',
    'Set KILN_DATABASE_URL to the URL of the Postgres database.',
  )
  static BadUrl = ConfigProblem.of(
    'bad-url',
    'The URL of the database must start with postgres:// or postgresql://.',
  )
  static BadSetting = ConfigProblem.of('bad-setting', 'A database setting has a bad value.')
  static TlsRequired = ConfigProblem.of(
    'tls-required',
    'Neon and Supabase accept only connections with TLS. Remove sslmode=disable and KILN_DATABASE_TLS=off.',
  )
  static NeedsCa = ConfigProblem.of(
    'needs-ca',
    'Supabase signs its certificates with its own CA. Download the CA from the database settings of the project, and set KILN_DATABASE_CA_FILE. Or set KILN_DATABASE_TLS=no-verify.',
  )
  static NeedsDirectUrl = ConfigProblem.of(
    'needs-direct-url',
    'A pooler in transaction mode cannot run the migrations. Set KILN_DATABASE_DIRECT_URL to a direct connection.',
  )
}

export class DatabaseConfigError extends Error {
  readonly problem: ConfigProblem

  constructor(problem: ConfigProblem, detail?: string) {
    super(detail ? `${problem.word} ${detail}` : problem.word)
    this.name = 'DatabaseConfigError'
    this.problem = problem
  }
}

export interface DatabaseConfig {
  provider: DatabaseProvider
  /** The URL of the server, with no TLS parameters: the config of the pool sets TLS. */
  url: string
  /** The URL of the migrations: a session of its own, never a pooler in transaction mode. */
  migrationUrl: string
  /** The mode of `url`. */
  mode: PoolMode
  tls: TlsMode
  /** The CA in PEM, or null for the public roots of Node. */
  ca: string | null
  /** True for `channel_binding=require`: SCRAM-SHA-256-PLUS. */
  channelBinding: boolean
  poolMax: number
  /** A Neon compute that scaled to zero starts in a few hundred milliseconds. */
  connectTimeoutMs: number
}

export type DatabaseEnv = Readonly<Record<string, string | undefined>>

export interface ConfigOptions {
  /** Reads a CA file. The default reads the disk. */
  readFile?: (path: string) => string
}

const DEFAULT_POOL_MAX = 10
const DEFAULT_CONNECT_TIMEOUT_MS = 10_000

/** The TLS parameters of a URL. node-postgres reads them over the `ssl` of the pool, so Kiln takes them out. */
const TLS_PARAMS = [
  'sslmode',
  'sslrootcert',
  'sslcert',
  'sslkey',
  'sslpassword',
  'sslnegotiation',
  'channel_binding',
  'uselibpqcompat',
]
const SSL_MODES = ['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full', 'no-verify']

interface ParsedUrl {
  url: URL
  /** The URL with no TLS parameters. */
  clean: string
  sslmode: string | null
  rootCert: string | null
  channelBinding: boolean
}

/** The URL of a setting. Refuses a text that is not a URL of Postgres. */
function postgresUrl(text: string, name: string): URL {
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new DatabaseConfigError(ConfigProblem.BadUrl, `${name} is not a URL.`)
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:')
    throw new DatabaseConfigError(ConfigProblem.BadUrl, `${name} starts with ${url.protocol}//.`)
  return url
}

/** Refuses the TLS parameters that Kiln cannot use. */
function checkTlsParams(params: URLSearchParams, name: string): void {
  if (params.has('sslcert') || params.has('sslkey'))
    throw new DatabaseConfigError(
      ConfigProblem.BadSetting,
      `${name} has a client certificate. Kiln does not use client certificates.`,
    )
  const sslmode = params.get('sslmode')
  if (sslmode !== null && !SSL_MODES.includes(sslmode))
    throw new DatabaseConfigError(ConfigProblem.BadSetting, `${name} has sslmode=${sslmode}.`)
}

function parseUrl(text: string, name: string): ParsedUrl {
  const url = postgresUrl(text, name)
  const params = url.searchParams
  checkTlsParams(params, name)
  const sslmode = params.get('sslmode')
  const rootCert = params.get('sslrootcert')
  const channelBinding = params.get('channel_binding') === 'require'
  for (const param of TLS_PARAMS) params.delete(param)
  return {
    url,
    clean: url.toString(),
    sslmode,
    rootCert: rootCert === 'system' ? null : rootCert,
    channelBinding,
  }
}

/** The host of a URL, or the socket folder of `?host=`. Empty for the default socket. */
function hostOf(url: URL): string {
  return (url.hostname || url.searchParams.get('host') || '').toLowerCase()
}

const LOCAL_HOSTS = new Set(['', 'localhost', '127.0.0.1', '[::1]'])
const isLocal = (host: string) => LOCAL_HOSTS.has(host) || host.startsWith('/')

/** The provider of a URL, by its host. */
export function providerOf(url: URL): DatabaseProvider {
  const host = hostOf(url)
  if (host.endsWith('.neon.tech')) return DatabaseProvider.Neon
  if (host.endsWith('.supabase.co') || host.endsWith('.supabase.com'))
    return DatabaseProvider.Supabase
  if (host.endsWith('.railway.internal')) return DatabaseProvider.Railway
  return DatabaseProvider.Postgres
}

/** The pool mode of a URL of a provider (the pages of Neon and Supabase above). */
function modeOf(url: URL, provider: DatabaseProvider): PoolMode {
  if (provider === DatabaseProvider.Neon)
    return url.hostname.split('.')[0]?.endsWith('-pooler') ? PoolMode.Transaction : PoolMode.Session
  if (provider === DatabaseProvider.Supabase)
    return url.port === '6543' ? PoolMode.Transaction : PoolMode.Session
  return PoolMode.Session
}

/**
 * The URL of a session of its own for a pooled URL, or null. Neon: the endpoint ID with no
 * `-pooler`. Supabase: port 5432 of the same host, which is session mode on the shared pooler
 * and the direct connection on `db.<ref>.supabase.co`. The user and the password stay.
 */
function sessionUrlOf(parsed: ParsedUrl, provider: DatabaseProvider): string | null {
  const url = new URL(parsed.clean)
  if (provider === DatabaseProvider.Neon) {
    const [endpoint, ...rest] = url.hostname.split('.')
    url.hostname = [endpoint?.replace(/-pooler$/, ''), ...rest].join('.')
    return url.toString()
  }
  if (provider === DatabaseProvider.Supabase) {
    url.port = '5432'
    return url.toString()
  }
  return null
}

function setting<T>(
  env: DatabaseEnv,
  name: string,
  read: (text: string) => T | undefined,
): T | undefined {
  const text = env[name]?.trim()
  if (!text) return undefined
  const value = read(text)
  if (value === undefined)
    throw new DatabaseConfigError(ConfigProblem.BadSetting, `${name} cannot be ${text}.`)
  return value
}

const positive = (text: string) => {
  const value = Number(text)
  return Number.isInteger(value) && value > 0 ? value : undefined
}

/** A CA from the environment. A value with `\n` in place of new lines gets the new lines back. */
const pem = (text: string) => (text.includes('\n') ? text : text.replaceAll('\\n', '\n'))

/** True for a server that Kiln reaches with no TLS by default: a private network or this computer. */
function isPrivate(url: URL, provider: DatabaseProvider): boolean {
  if (provider === DatabaseProvider.Railway) return true
  return provider === DatabaseProvider.Postgres && isLocal(hostOf(url))
}

/** The TLS that the URL asks for. `KILN_DATABASE_TLS` wins over it. */
function tlsOfUrl(main: ParsedUrl, provider: DatabaseProvider): TlsMode {
  if (main.sslmode === 'disable') return TlsMode.Off
  if (main.sslmode === 'no-verify') return TlsMode.NoVerify
  if (main.sslmode === null && isPrivate(main.url, provider)) return TlsMode.Off
  return TlsMode.Verify
}

function tlsOf(env: DatabaseEnv, main: ParsedUrl, provider: DatabaseProvider): TlsMode {
  const tls =
    setting(env, 'KILN_DATABASE_TLS', value => TlsMode.valueFor(value)) ?? tlsOfUrl(main, provider)
  if (tls === TlsMode.Off && provider.tlsRequired)
    throw new DatabaseConfigError(ConfigProblem.TlsRequired)
  return tls
}

function migrationUrlOf(
  env: DatabaseEnv,
  main: ParsedUrl,
  provider: DatabaseProvider,
  mode: PoolMode,
): string {
  const direct = env.KILN_DATABASE_DIRECT_URL?.trim()
  if (direct) return parseUrl(direct, 'KILN_DATABASE_DIRECT_URL').clean
  if (mode.keepsSession) return main.clean
  const url = sessionUrlOf(main, provider)
  if (url === null) throw new DatabaseConfigError(ConfigProblem.NeedsDirectUrl)
  return url
}

function caOf(env: DatabaseEnv, main: ParsedUrl, readFile: (path: string) => string) {
  const text = env.KILN_DATABASE_CA
  if (text?.trim()) return pem(text)
  const file = env.KILN_DATABASE_CA_FILE?.trim() || main.rootCert
  return file ? readFile(file) : null
}

/**
 * The database config from the environment of the server:
 * - `KILN_DATABASE_URL`: the URL of the server. With a pooler, the pooled URL.
 * - `KILN_DATABASE_DIRECT_URL`: the URL of the migrations. Kiln finds it for Neon and Supabase.
 * - `KILN_DATABASE_TLS`: `verify` (the default), `no-verify` or `off`.
 * - `KILN_DATABASE_CA` or `KILN_DATABASE_CA_FILE`: the CA in PEM. Supabase needs it.
 * - `KILN_DATABASE_POOL_MODE`: `session` or `transaction`, for a pooler that Kiln does not know.
 * - `KILN_DATABASE_POOL_MAX` and `KILN_DATABASE_CONNECT_TIMEOUT_MS`.
 */
export function databaseConfig(env: DatabaseEnv, options: ConfigOptions = {}): DatabaseConfig {
  const readFile = options.readFile ?? ((path: string) => readFileSync(path, 'utf8'))
  const text = env.KILN_DATABASE_URL?.trim()
  if (!text) throw new DatabaseConfigError(ConfigProblem.MissingUrl)
  const main = parseUrl(text, 'KILN_DATABASE_URL')
  const provider = providerOf(main.url)
  const tls = tlsOf(env, main, provider)
  const mode =
    setting(env, 'KILN_DATABASE_POOL_MODE', value => PoolMode.valueFor(value)) ??
    modeOf(main.url, provider)
  const migrationUrl = migrationUrlOf(env, main, provider, mode)
  const ca = caOf(env, main, readFile)
  if (tls === TlsMode.Verify && provider === DatabaseProvider.Supabase && ca === null)
    throw new DatabaseConfigError(ConfigProblem.NeedsCa, `The host is ${hostOf(main.url)}.`)

  return {
    provider,
    url: main.clean,
    migrationUrl,
    mode,
    tls,
    ca,
    channelBinding: main.channelBinding,
    poolMax: setting(env, 'KILN_DATABASE_POOL_MAX', positive) ?? DEFAULT_POOL_MAX,
    connectTimeoutMs:
      setting(env, 'KILN_DATABASE_CONNECT_TIMEOUT_MS', positive) ?? DEFAULT_CONNECT_TIMEOUT_MS,
  }
}

/** The `ssl` option of node-postgres. A CA replaces the public roots of Node. */
function sslOf(config: DatabaseConfig): PoolConfig['ssl'] {
  if (config.tls === TlsMode.Off) return false
  if (config.tls === TlsMode.NoVerify) return { rejectUnauthorized: false }
  return config.ca === null
    ? { rejectUnauthorized: true }
    : { rejectUnauthorized: true, ca: config.ca }
}

/** The config of a pool of node-postgres. The migrations use one connection to `migrationUrl`. */
export function poolConfig(
  config: DatabaseConfig,
  options: { migrations?: boolean } = {},
): PoolConfig {
  return {
    connectionString: options.migrations ? config.migrationUrl : config.url,
    ssl: sslOf(config),
    max: options.migrations ? 1 : config.poolMax,
    connectionTimeoutMillis: config.connectTimeoutMs,
    enableChannelBinding: config.channelBinding,
  }
}
