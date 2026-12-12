import { describe, expect, it } from 'vitest'
import { TillMissingKeysError } from '@till-ts/core'
import { FlagSourceKind, configuredSources, readFlagEnv } from '@kiln/flags'

describe('readFlagEnv', () => {
  it('reads the keys of the flag sources with Till, typed and with defaults', () => {
    const env = readFlagEnv({ KILN_WAFFLE_URL: 'https://app.example.com/kiln/waffle/' })
    expect(env.KILN_FLAGS_ENVIRONMENT).toBe('production')
    expect(env.KILN_WAFFLE_URL).toBe('https://app.example.com/kiln/waffle/')
    expect(env.KILN_WAFFLE_TOKEN).toBeUndefined()
  })

  it('refuses a key that is not of its type', () => {
    expect(() => readFlagEnv({ KILN_WAFFLE_URL: 'not a url' })).toThrow(TillMissingKeysError)
  })
})

describe('configuredSources', () => {
  it('gives each source whose keys are all set, and GitHub deployments always', () => {
    const env = readFlagEnv({
      KILN_BENCHDOG_URL: 'https://flags.example.com',
      KILN_BENCHDOG_TOKEN: 'b',
      KILN_WAFFLE_DATABASE_URL: 'postgres://reader@db.example.com/app',
      KILN_LAUNCHDARKLY_TOKEN: 'only-a-token',
    })
    expect(configuredSources(env)).toEqual([
      FlagSourceKind.Benchdog,
      FlagSourceKind.Waffle,
      FlagSourceKind.Deployments,
    ])
  })

  it('accepts the JSON view of Waffle with its token', () => {
    const env = readFlagEnv({
      KILN_WAFFLE_URL: 'https://app.example.com/kiln/waffle/',
      KILN_WAFFLE_TOKEN: 't',
    })
    expect(configuredSources(env)).toEqual([FlagSourceKind.Waffle, FlagSourceKind.Deployments])
  })
})
