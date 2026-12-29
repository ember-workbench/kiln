// The settings of the server as a Till manifest. A missing key stops the start, and the message
// names the key, never a value.
import { describe, expect, it } from 'vitest'
import { TillMissingKeysError } from '@till-ts/core'
import { readServerEnv, serverManifest } from '../src/config.ts'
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

  it('have no KILN_OWNERS: the GitHub org gives the owners', () => {
    expect(Object.keys(serverManifest.keys)).not.toContain('KILN_OWNERS')
  })
})
