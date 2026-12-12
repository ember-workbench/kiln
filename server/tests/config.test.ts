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
})
