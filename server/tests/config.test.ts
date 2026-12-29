// The settings of the server as a Till manifest. A missing key stops the start, and the message
// names the key, never a value.
import { describe, expect, it } from 'vitest'
import { TillMissingKeysError } from '@till-ts/core'
import { hostIssuer, readServerEnv, roleApps, serverManifest } from '../src/config.ts'
import { ENV } from './support.ts'

describe('the settings of the server', () => {
  it('read the database URL, the origins and the GitHub API', () => {
    const env = readServerEnv(ENV)
    expect(env.KILN_DATABASE_URL).toBe(ENV.KILN_DATABASE_URL)
    expect(env.KILN_GITHUB_API_URL).toBe('https://api.github.com')
    expect(env.KILN_ALLOWED_ORIGINS).toBe(ENV.KILN_ALLOWED_ORIGINS)
  })

  it('stop with the names of the missing keys and no value', () => {
    expect(() => readServerEnv({ KILN_ALLOWED_ORIGINS: 'secret-looking-value' })).toThrow(
      TillMissingKeysError,
    )
    try {
      readServerEnv({ KILN_ALLOWED_ORIGINS: 'secret-looking-value' })
    } catch (error) {
      expect(String(error)).toContain('KILN_DATABASE_URL')
      expect(String(error)).not.toContain('secret-looking-value')
    }
  })

  it('keep the database URL a secret', () => {
    expect(serverManifest.keys.KILN_DATABASE_URL.kind).toBe('secret')
    expect(serverManifest.keys.KILN_DATABASE_DIRECT_URL.kind).toBe('secret')
  })

  it('read the source of the roles: github by default, or benchdog, and no other value', () => {
    expect(readServerEnv(ENV).KILN_ROLES).toBe('github')
    expect(readServerEnv({ ...ENV, KILN_ROLES: 'benchdog' }).KILN_ROLES).toBe('benchdog')
    expect(() => readServerEnv({ ...ENV, KILN_ROLES: 'both' })).toThrow(/KILN_ROLES/)
  })

  it('read the GitHub org and the team prefixes of the roles, with their defaults', () => {
    const env = readServerEnv(ENV)
    expect([env.KILN_GITHUB_ORG, env.KILN_TEAM_PREFIX, env.KILN_BENCHDOG_TEAM_PREFIX]).toEqual([
      'Ember-Workbench',
      'kiln-',
      'benchdog-',
    ])
    const other = readServerEnv({
      ...ENV,
      KILN_GITHUB_ORG: 'acme',
      KILN_TEAM_PREFIX: 'tracker-',
      KILN_BENCHDOG_TEAM_PREFIX: 'flags-',
    })
    expect([
      other.KILN_GITHUB_ORG,
      other.KILN_TEAM_PREFIX,
      other.KILN_BENCHDOG_TEAM_PREFIX,
    ]).toEqual(['acme', 'tracker-', 'flags-'])
  })

  it('read the App ID, and keep the private key of the app a secret', () => {
    expect(readServerEnv(ENV).KILN_APP_ID).toBeUndefined()
    expect(readServerEnv({ ...ENV, KILN_APP_ID: '6090073' }).KILN_APP_ID).toBe('6090073')
    expect(serverManifest.keys.KILN_PRIVATE_KEY.kind).toBe('secret')
  })

  it('read the origin of the host app, and no host by default', () => {
    expect(hostIssuer(readServerEnv(ENV))).toBeNull()
    // Compose gives an empty text for a key with no value.
    expect(hostIssuer(readServerEnv({ ...ENV, KILN_HOST_ISSUER: '' }))).toBeNull()
    for (const [value, origin] of [
      ['https://host.example', 'https://host.example'],
      ['https://host.example/', 'https://host.example'],
      ['http://localhost:4300', 'http://localhost:4300'],
      ['http://127.0.0.1:4300', 'http://127.0.0.1:4300'],
    ] as const)
      expect(hostIssuer(readServerEnv({ ...ENV, KILN_HOST_ISSUER: value }))).toBe(origin)
  })

  it('stop for an issuer that is not an https origin: the keys come from it', () => {
    for (const value of [
      'http://host.example',
      'https://host.example/path',
      'https://host.example/?a=1',
      'https://user:pass@host.example',
      'ftp://host.example',
      'host.example',
    ])
      expect(() => readServerEnv({ ...ENV, KILN_HOST_ISSUER: value })).toThrow(/KILN_HOST_ISSUER/)
  })

  const SECRET = 'notes-secret-0123456789abcdef0123456789'

  it('read the other apps and their secrets, and keep the secrets a secret', () => {
    expect(roleApps(readServerEnv(ENV))).toEqual({ apps: [], secrets: new Map() })
    const env = readServerEnv({
      ...ENV,
      KILN_ROLE_APPS: 'notes, wiki',
      KILN_ROLE_APP_SECRETS: `notes=${SECRET}==, lumberyard=${SECRET}`,
    })
    expect(roleApps(env)).toEqual({
      apps: ['notes', 'wiki'],
      secrets: new Map([
        ['notes', `${SECRET}==`],
        ['lumberyard', SECRET],
      ]),
    })
    expect(serverManifest.keys.KILN_ROLE_APP_SECRETS.kind).toBe('secret')
  })

  it('stop for a wrong app or a wrong secret, and show no secret', () => {
    const start = (apps: string, secrets: string) => () =>
      readServerEnv({ ...ENV, KILN_ROLE_APPS: apps, KILN_ROLE_APP_SECRETS: secrets })
    expect(start('team', '')).toThrow(/KILN_ROLE_APPS.*"team" collides/)
    for (const [apps, secrets, words] of [
      // The two settings in the wrong place: the error must not show the entry.
      [`notes=${SECRET}`, '', /KILN_ROLE_APPS: entry 1 is not an app name/],
      ['notes', SECRET, /entry 1 is not <app>=<secret>/],
      ['notes', `wiki=${SECRET}`, /entry 1 names no app of KILN_ROLE_APPS/],
      ['notes', `notes=${SECRET},notes=${SECRET}x`, /"notes" has two secrets/],
      ['notes,wiki', `notes=${SECRET},wiki=${SECRET}`, /"wiki" has the secret of another app/],
      ['notes', `notes=${SECRET.slice(0, 31)}`, /secret of "notes" has 32 characters or more/],
      ['notes', `notes=${SECRET} ${SECRET}`, /secret of "notes" has 32 characters or more/],
    ] as const) {
      expect(start(apps, secrets)).toThrow(words)
      try {
        start(apps, secrets)()
      } catch (error) {
        expect(String(error)).not.toContain(SECRET.slice(0, 31))
      }
    }
  })

  it('stop when an app has the service token as its secret: that token writes flags', () => {
    const start = () =>
      readServerEnv({
        ...ENV,
        KILN_BENCHDOG_TOKEN: SECRET,
        KILN_ROLE_APPS: 'notes',
        KILN_ROLE_APP_SECRETS: `notes=${SECRET}`,
      })
    expect(start).toThrow('KILN_ROLE_APP_SECRETS: the secret of "notes" is KILN_BENCHDOG_TOKEN')
  })

  it('have no KILN_OWNERS: the GitHub org gives the owners', () => {
    expect(Object.keys(serverManifest.keys)).not.toContain('KILN_OWNERS')
  })
})
