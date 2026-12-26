import { describe, expect, it } from 'vitest'
import {
  ConfigProblem,
  DatabaseConfigError,
  DatabaseProvider,
  PoolMode,
  TlsMode,
  databaseConfig,
  poolConfig,
  type DatabaseConfig,
} from '@kiln/db'

// The hosts and ports come from the documentation of each provider:
// https://neon.com/docs/connect/connection-pooling and https://neon.com/docs/connect/connect-securely
// https://supabase.com/docs/guides/database/connecting-to-postgres and
// https://supabase.com/docs/guides/platform/ssl-enforcement
const NEON_DIRECT =
  'postgresql://user1:AbC123dEf@ep-cool-darkness-123456.us-east-2.aws.neon.tech/dbname'
const NEON_POOLED =
  'postgresql://user1:AbC123dEf@ep-cool-darkness-123456-pooler.us-east-2.aws.neon.tech/dbname'
const SUPABASE_POOLER = 'aws-0-eu-central-1.pooler.supabase.com'
const CA =
  '-----BEGIN CERTIFICATE-----\nMIIDxTCCAq2gAwIBAgIBADANBgkqhkiG9w0BAQsFADB\n-----END CERTIFICATE-----\n'

const configOf = (env: Record<string, string>, files: Record<string, string> = {}) =>
  databaseConfig(env, {
    readFile: path => {
      const text = files[path]
      if (text === undefined) throw new Error(`ENOENT: ${path}`)
      return text
    },
  })

const problemOf = (env: Record<string, string>) => {
  try {
    configOf(env)
  } catch (error) {
    if (error instanceof DatabaseConfigError) return error.problem
    throw error
  }
  return null
}

const hostOf = (url: string) => new URL(url).host
const paramsOf = (url: string) => [...new URL(url).searchParams.keys()]

describe('the database of Neon (Kiln Tracker DEC-16)', () => {
  it('reads a pooled URL: PgBouncer in transaction mode, and the direct URL for migrations', () => {
    const config = configOf({
      KILN_DATABASE_URL: `${NEON_POOLED}?sslmode=require&channel_binding=require`,
    })

    expect(config.provider).toBe(DatabaseProvider.Neon)
    expect(config.mode).toBe(PoolMode.Transaction)
    expect(hostOf(config.url)).toBe('ep-cool-darkness-123456-pooler.us-east-2.aws.neon.tech')
    expect(hostOf(config.migrationUrl)).toBe('ep-cool-darkness-123456.us-east-2.aws.neon.tech')
    expect(new URL(config.migrationUrl).username).toBe('user1')
    expect(new URL(config.migrationUrl).password).toBe('AbC123dEf')
  })

  it('verifies the certificate with the public roots, and keeps the channel binding', () => {
    const config = configOf({
      KILN_DATABASE_URL: `${NEON_POOLED}?sslmode=require&channel_binding=require`,
    })

    expect(config.tls).toBe(TlsMode.Verify)
    expect(config.ca).toBeNull()
    expect(config.channelBinding).toBe(true)
    expect(paramsOf(config.url)).toEqual([])
  })

  it('reads a direct URL as a session of its own', () => {
    const config = configOf({ KILN_DATABASE_URL: NEON_DIRECT })

    expect(config.mode).toBe(PoolMode.Session)
    expect(config.migrationUrl).toBe(config.url)
    expect(config.channelBinding).toBe(false)
  })

  it('uses KILN_DATABASE_DIRECT_URL for migrations when it is set', () => {
    const config = configOf({
      KILN_DATABASE_URL: NEON_POOLED,
      KILN_DATABASE_DIRECT_URL: `${NEON_DIRECT.replace('user1', 'owner')}?sslmode=verify-full`,
    })

    expect(new URL(config.migrationUrl).username).toBe('owner')
    expect(paramsOf(config.migrationUrl)).toEqual([])
  })

  it('refuses a connection with no TLS', () => {
    expect(problemOf({ KILN_DATABASE_URL: `${NEON_POOLED}?sslmode=disable` })).toBe(
      ConfigProblem.TlsRequired,
    )
    expect(problemOf({ KILN_DATABASE_URL: NEON_POOLED, KILN_DATABASE_TLS: 'off' })).toBe(
      ConfigProblem.TlsRequired,
    )
  })
})

describe('the database of Supabase (DEC-16)', () => {
  const pooler = (port: number) =>
    `postgresql://postgres.abcdefghijklmnop:secret@${SUPABASE_POOLER}:${port}/postgres`

  it('reads the shared pooler on port 6543 as transaction mode, and migrates in session mode', () => {
    const config = configOf({ KILN_DATABASE_URL: pooler(6543), KILN_DATABASE_CA: CA })

    expect(config.provider).toBe(DatabaseProvider.Supabase)
    expect(config.mode).toBe(PoolMode.Transaction)
    expect(hostOf(config.migrationUrl)).toBe(`${SUPABASE_POOLER}:5432`)
    expect(new URL(config.migrationUrl).username).toBe('postgres.abcdefghijklmnop')
  })

  it('reads the shared pooler on port 5432 as session mode', () => {
    const config = configOf({ KILN_DATABASE_URL: pooler(5432), KILN_DATABASE_CA: CA })

    expect(config.mode).toBe(PoolMode.Session)
    expect(config.migrationUrl).toBe(config.url)
  })

  it('reads the direct host, and the dedicated pooler on its port 6543', () => {
    const direct = 'postgresql://postgres:secret@db.abcdefghijklmnop.supabase.co:5432/postgres'
    const dedicated = direct.replace(':5432', ':6543')

    expect(configOf({ KILN_DATABASE_URL: direct, KILN_DATABASE_CA: CA }).mode).toBe(
      PoolMode.Session,
    )
    const config = configOf({ KILN_DATABASE_URL: dedicated, KILN_DATABASE_CA: CA })

    expect(config.mode).toBe(PoolMode.Transaction)
    expect(hostOf(config.migrationUrl)).toBe('db.abcdefghijklmnop.supabase.co:5432')
  })

  it('verifies the certificate with the CA of the project', () => {
    const config = configOf({
      KILN_DATABASE_URL: `${pooler(6543)}?sslmode=require`,
      KILN_DATABASE_CA: CA,
    })

    expect(config.tls).toBe(TlsMode.Verify)
    expect(config.ca).toBe(CA)
  })

  it('reads the CA from a file', () => {
    const files = { '/run/secrets/prod-ca-2021.crt': CA }

    expect(
      configOf(
        { KILN_DATABASE_URL: pooler(6543), KILN_DATABASE_CA_FILE: '/run/secrets/prod-ca-2021.crt' },
        files,
      ).ca,
    ).toBe(CA)
    expect(
      configOf(
        { KILN_DATABASE_URL: `${pooler(6543)}?sslrootcert=/run/secrets/prod-ca-2021.crt` },
        files,
      ).ca,
    ).toBe(CA)
  })

  it('refuses to verify with no CA, and encrypts with no check only when told to', () => {
    expect(problemOf({ KILN_DATABASE_URL: pooler(6543) })).toBe(ConfigProblem.NeedsCa)

    const config = configOf({ KILN_DATABASE_URL: pooler(6543), KILN_DATABASE_TLS: 'no-verify' })

    expect(config.tls).toBe(TlsMode.NoVerify)
  })

  it('refuses a connection with no TLS', () => {
    expect(problemOf({ KILN_DATABASE_URL: pooler(6543), KILN_DATABASE_TLS: 'off' })).toBe(
      ConfigProblem.TlsRequired,
    )
  })
})

// The private network of Railway has no TLS. The public proxy has TLS:
// https://docs.railway.com/reference/private-networking and
// https://docs.railway.com/reference/tcp-proxy
describe('the database of Railway (Kiln Railway plan R1)', () => {
  const PRIVATE = 'postgresql://postgres:AbC123dEf@postgres.railway.internal:5432/railway'

  it('reads a host on the private network as Railway, with no TLS', () => {
    const config = configOf({ KILN_DATABASE_URL: PRIVATE })

    expect(config.provider).toBe(DatabaseProvider.Railway)
    expect(config.tls).toBe(TlsMode.Off)
    expect(config.mode).toBe(PoolMode.Session)
    expect(config.migrationUrl).toBe(config.url)
    expect(poolConfig(config).ssl).toBe(false)
  })

  it('keeps the TLS that the operator sets', () => {
    expect(configOf({ KILN_DATABASE_URL: PRIVATE, KILN_DATABASE_TLS: 'verify' }).tls).toBe(
      TlsMode.Verify,
    )
  })

  it('reads the public proxy as any other Postgres, with TLS', () => {
    const config = configOf({
      KILN_DATABASE_URL: 'postgresql://postgres:AbC123dEf@ballast.proxy.rlwy.net:41234/railway',
    })

    expect(config.provider).toBe(DatabaseProvider.Postgres)
    expect(config.tls).toBe(TlsMode.Verify)
  })

  it('does not read a host that only has railway.internal in its name', () => {
    expect(
      configOf({ KILN_DATABASE_URL: 'postgres://kiln@notrailway.internal/kiln' }).provider,
    ).toBe(DatabaseProvider.Postgres)
  })
})

describe('any other Postgres (DEC-16)', () => {
  it('connects to a local server with no TLS, and verifies a remote server', () => {
    const local = configOf({ KILN_DATABASE_URL: 'postgres://kiln@localhost:5432/kiln' })
    const remote = configOf({ KILN_DATABASE_URL: 'postgres://kiln@db.example.com/kiln' })

    expect(local.provider).toBe(DatabaseProvider.Postgres)
    expect(local.tls).toBe(TlsMode.Off)
    expect(remote.tls).toBe(TlsMode.Verify)
    expect(remote.mode).toBe(PoolMode.Session)
  })

  it('reads sslmode=disable and KILN_DATABASE_TLS', () => {
    expect(
      configOf({ KILN_DATABASE_URL: 'postgres://kiln@db.internal/kiln?sslmode=disable' }).tls,
    ).toBe(TlsMode.Off)
    expect(
      configOf({ KILN_DATABASE_URL: 'postgres://kiln@127.0.0.1/kiln', KILN_DATABASE_TLS: 'verify' })
        .tls,
    ).toBe(TlsMode.Verify)
  })

  it('reads a PgBouncer in transaction mode from KILN_DATABASE_POOL_MODE', () => {
    const config = configOf({
      KILN_DATABASE_URL: 'postgres://kiln@pgbouncer.internal:6432/kiln',
      KILN_DATABASE_DIRECT_URL: 'postgres://kiln@db.internal:5432/kiln',
      KILN_DATABASE_POOL_MODE: 'transaction',
    })

    expect(config.mode).toBe(PoolMode.Transaction)
    expect(hostOf(config.migrationUrl)).toBe('db.internal:5432')
  })

  it('refuses a migration through a pooler in transaction mode', () => {
    expect(
      problemOf({
        KILN_DATABASE_URL: 'postgres://kiln@pgbouncer.internal:6432/kiln',
        KILN_DATABASE_POOL_MODE: 'transaction',
      }),
    ).toBe(ConfigProblem.NeedsDirectUrl)
  })
})

describe('the TLS and the CA of a config', () => {
  const REMOTE = 'postgres://kiln@db.example.com/kiln'
  const tlsOf = (url: string) => configOf({ KILN_DATABASE_URL: url }).tls

  it('reads sslmode=no-verify, and KILN_DATABASE_TLS wins over the URL', () => {
    expect(tlsOf(`${REMOTE}?sslmode=no-verify`)).toBe(TlsMode.NoVerify)
    expect(
      configOf({ KILN_DATABASE_URL: `${REMOTE}?sslmode=disable`, KILN_DATABASE_TLS: 'verify' }).tls,
    ).toBe(TlsMode.Verify)
  })

  it('verifies a local or a Railway server only when the URL has an sslmode', () => {
    expect(tlsOf('postgres://kiln@localhost/kiln?sslmode=require')).toBe(TlsMode.Verify)
    expect(tlsOf('postgres://kiln@db.railway.internal/kiln?sslmode=require')).toBe(TlsMode.Verify)
  })

  it('connects to a socket folder with no TLS', () => {
    expect(tlsOf('postgres:///kiln?host=/var/run/postgresql')).toBe(TlsMode.Off)
    expect(tlsOf('postgres:///kiln?host=db.example.com')).toBe(TlsMode.Verify)
  })

  it('takes KILN_DATABASE_CA first, then KILN_DATABASE_CA_FILE, then sslrootcert', () => {
    const files = { '/env.crt': 'env', '/url.crt': 'url' }
    const url = `${REMOTE}?sslrootcert=/url.crt`
    const caOf = (env: Record<string, string>) =>
      configOf({ KILN_DATABASE_URL: url, ...env }, files).ca

    expect(caOf({ KILN_DATABASE_CA: 'a\\nb', KILN_DATABASE_CA_FILE: '/env.crt' })).toBe('a\nb')
    expect(caOf({ KILN_DATABASE_CA: ' ', KILN_DATABASE_CA_FILE: '/env.crt' })).toBe('env')
    expect(caOf({ KILN_DATABASE_CA_FILE: ' ' })).toBe('url')
  })

  it('uses the public roots of Node for sslrootcert=system', () => {
    expect(configOf({ KILN_DATABASE_URL: `${REMOTE}?sslrootcert=system` }).ca).toBeNull()
  })
})

describe('the problems of a config', () => {
  it('refuses no URL, a URL that is not Postgres, and a bad setting', () => {
    expect(problemOf({})).toBe(ConfigProblem.MissingUrl)
    expect(problemOf({ KILN_DATABASE_URL: 'mysql://kiln@localhost/kiln' })).toBe(
      ConfigProblem.BadUrl,
    )
    expect(problemOf({ KILN_DATABASE_URL: 'not a url' })).toBe(ConfigProblem.BadUrl)
    expect(
      problemOf({
        KILN_DATABASE_URL: 'postgres://kiln@localhost/kiln',
        KILN_DATABASE_TLS: 'maybe',
      }),
    ).toBe(ConfigProblem.BadSetting)
    expect(
      problemOf({
        KILN_DATABASE_URL: 'postgres://kiln@localhost/kiln',
        KILN_DATABASE_POOL_MAX: '0',
      }),
    ).toBe(ConfigProblem.BadSetting)
  })

  it('refuses a client certificate and an sslmode that Postgres does not have', () => {
    const problem = (query: string) =>
      problemOf({ KILN_DATABASE_URL: `postgres://kiln@localhost/kiln?${query}` })

    expect(problem('sslcert=/client.crt')).toBe(ConfigProblem.BadSetting)
    expect(problem('sslkey=/client.key')).toBe(ConfigProblem.BadSetting)
    expect(problem('sslmode=maybe')).toBe(ConfigProblem.BadSetting)
  })

  it('reads a blank setting as a setting that is not there', () => {
    expect(problemOf({ KILN_DATABASE_URL: ' ' })).toBe(ConfigProblem.MissingUrl)
    expect(
      configOf({ KILN_DATABASE_URL: NEON_DIRECT, KILN_DATABASE_DIRECT_URL: ' ' }).migrationUrl,
    ).toBe(NEON_DIRECT)
  })

  it('says what to do, and never shows the password', () => {
    try {
      configOf({
        KILN_DATABASE_URL:
          'postgresql://postgres.ref:hunter2@aws-0-x.pooler.supabase.com:6543/postgres',
      })
    } catch (error) {
      expect((error as DatabaseConfigError).message).toContain('KILN_DATABASE_CA_FILE')
      expect((error as DatabaseConfigError).message).not.toContain('hunter2')
    }
    expect.assertions(2)
  })
})

describe('the pool of node-postgres', () => {
  const base: DatabaseConfig = configOf({ KILN_DATABASE_URL: NEON_POOLED })

  it('verifies the certificate, with the CA when the config has one', () => {
    expect(poolConfig(base).ssl).toEqual({ rejectUnauthorized: true })
    expect(poolConfig({ ...base, ca: CA }).ssl).toEqual({ rejectUnauthorized: true, ca: CA })
    expect(poolConfig({ ...base, tls: TlsMode.NoVerify }).ssl).toEqual({
      rejectUnauthorized: false,
    })
    expect(poolConfig({ ...base, tls: TlsMode.Off }).ssl).toBe(false)
  })

  it('sets the size, the connect timeout and the channel binding', () => {
    const pool = poolConfig({ ...base, channelBinding: true })

    expect(pool.connectionString).toBe(base.url)
    expect(pool.max).toBe(10)
    expect(pool.connectionTimeoutMillis).toBe(10_000)
    expect(pool.enableChannelBinding).toBe(true)
  })

  it('reads the size and the timeout from the environment', () => {
    const config = configOf({
      KILN_DATABASE_URL: NEON_POOLED,
      KILN_DATABASE_POOL_MAX: '4',
      KILN_DATABASE_CONNECT_TIMEOUT_MS: '30000',
    })

    expect(poolConfig(config).max).toBe(4)
    expect(poolConfig(config).connectionTimeoutMillis).toBe(30_000)
  })

  it('connects for the migrations with one connection, to the migration URL', () => {
    const pool = poolConfig(base, { migrations: true })

    expect(pool.connectionString).toBe(base.migrationUrl)
    expect(pool.max).toBe(1)
  })
})
