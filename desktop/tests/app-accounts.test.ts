import { describe, expect, it } from 'vitest'
import { GitHubError } from '@kiln/github'
import { AppAccounts, type Vault, type VaultFile } from '../src/app-accounts.ts'
import type { AppToken } from '../src/device-flow.ts'

const NOW = Date.parse('2026-12-05T10:00:00Z')
const SERVER = 'https://kiln-auth.ember-workbench.dev'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const fresh = (token = 'ghu_one'): AppToken => ({
  token,
  refreshToken: 'ghr_one',
  expiresAt: new Date(NOW + 8 * 3600_000).toISOString(),
  refreshTokenExpiresAt: new Date(NOW + 180 * 86400_000).toISOString(),
})

/** A vault with a fake key: the bytes are not the text, and the test can read them. */
function fakeVault(options: { available?: boolean; reEncrypt?: boolean } = {}): Vault {
  return {
    available: async () => options.available ?? true,
    encrypt: async text => new TextEncoder().encode(`sealed:${btoa(text)}`),
    decrypt: async bytes => {
      const text = new TextDecoder().decode(bytes)
      if (!text.startsWith('sealed:')) throw new Error('Error while decrypting the ciphertext')
      return { text: atob(text.slice('sealed:'.length)), reEncrypt: options.reEncrypt ?? false }
    },
  }
}

function memoryFile(initial: Uint8Array | null = null): VaultFile & { bytes: Uint8Array | null } {
  const file = {
    bytes: initial,
    read: async () => file.bytes,
    write: async (bytes: Uint8Array) => {
      file.bytes = bytes
    },
  }
  return file
}

function setup(
  options: {
    vault?: Vault
    file?: ReturnType<typeof memoryFile>
    answer?: () => Response | Promise<Response>
  } = {},
) {
  let now = NOW
  const log: string[] = []
  const requests: Array<{ url: string; origin: string | null; body: unknown }> = []
  const file = options.file ?? memoryFile()
  const deps = {
    vault: options.vault ?? fakeVault(),
    file,
    server: SERVER,
    now: () => now,
    log: (line: string) => void log.push(line),
    fetch: (async (input: string | URL | Request, init: RequestInit = {}) => {
      requests.push({
        url: String(input),
        origin: new Headers(init.headers).get('origin'),
        body: JSON.parse(String(init.body)),
      })
      return (
        options.answer?.() ??
        json({
          accessToken: 'ghu_two',
          expiresIn: 28800,
          refreshToken: 'ghr_two',
          refreshTokenExpiresIn: 15897600,
        })
      )
    }) as typeof globalThis.fetch,
  }
  return {
    accounts: new AppAccounts(deps),
    deps,
    file,
    log,
    requests,
    later: (ms: number) => void (now += ms),
  }
}

describe('the accounts of the Kiln GitHub App on the desktop (FR-2, DEC-25)', () => {
  it('has no account before the first sign-in', async () => {
    const { accounts } = setup()

    expect(await accounts.list()).toEqual([])
  })

  it('keeps the tokens sealed by the system, and finds them at the next start', async () => {
    const { accounts, deps, file } = setup()

    await accounts.add('octo-app', fresh())

    const bytes = new TextDecoder().decode(file.bytes!)
    expect(bytes).not.toContain('ghu_one')
    expect(bytes).not.toContain('ghr_one')
    const next = new AppAccounts(deps)
    expect(await next.list()).toEqual([{ login: 'octo-app', source: 'app' }])
    expect(await next.token('octo-app')).toBe('ghu_one')
  })

  it('writes no token to the disk when the system has no secret store', async () => {
    const { accounts, file, log } = setup({ vault: fakeVault({ available: false }) })

    await accounts.add('octo-app', fresh())

    expect(file.bytes).toBeNull()
    expect(await accounts.token('octo-app')).toBe('ghu_one')
    expect(log).toEqual([
      'Kiln keeps the sign-in of the app in memory only: the system has no secret store',
    ])
  })

  it('gives the token while it is fresh, with no call to the server', async () => {
    const { accounts, requests } = setup()
    await accounts.add('octo-app', fresh())

    expect(await accounts.token('octo-app')).toBe('ghu_one')
    expect(requests).toEqual([])
  })

  it('refreshes the token through the server a minute before it expires', async () => {
    const { accounts, deps, requests, later } = setup()
    await accounts.add('octo-app', fresh())
    later(8 * 3600_000 - 30_000)

    expect(await accounts.token('octo-app')).toBe('ghu_two')

    expect(requests).toEqual([
      {
        url: `${SERVER}/auth/refresh`,
        origin: 'kiln://app',
        body: { refreshToken: 'ghr_one' },
      },
    ])
    expect(await new AppAccounts(deps).token('octo-app')).toBe('ghu_two')
  })

  it('makes one refresh for calls at the same time', async () => {
    const { accounts, requests, later } = setup()
    await accounts.add('octo-app', fresh())
    later(8 * 3600_000)

    const tokens = await Promise.all([accounts.token('octo-app'), accounts.token('octo-app')])

    expect(tokens).toEqual(['ghu_two', 'ghu_two'])
    expect(requests).toHaveLength(1)
  })

  it('removes the account when the server refuses the refresh', async () => {
    const { accounts, later } = setup({ answer: () => json({ error: 'bad_refresh_token' }, 401) })
    await accounts.add('octo-app', fresh())
    later(8 * 3600_000)

    const call = accounts.token('octo-app')

    await expect(call).rejects.toThrow('The sign-in of octo-app ended. Sign in again.')
    await expect(call).rejects.toBeInstanceOf(GitHubError)
    expect(await accounts.list()).toEqual([])
  })

  it('keeps the account when the server does not answer, so a later call can refresh', async () => {
    const { accounts, later } = setup({
      answer: () => Promise.reject(new TypeError('fetch failed')),
    })
    await accounts.add('octo-app', fresh())
    later(8 * 3600_000)

    await expect(accounts.token('octo-app')).rejects.toThrow(
      'Kiln could not reach the server to refresh the sign-in',
    )
    expect(await accounts.list()).toEqual([{ login: 'octo-app', source: 'app' }])
  })

  it('says what the server answered when the answer has no token', async () => {
    const refresh = async (answer: () => Response) => {
      const { accounts, later } = setup({ answer })
      await accounts.add('octo-app', fresh())
      later(8 * 3600_000)
      return accounts.token('octo-app')
    }

    for (const [answer, status] of [
      [() => json({ accessToken: 'ghu_two' }, 500), 500],
      [() => json({ expiresIn: 1 }), 200],
      [() => json(null), 200],
      [() => new Response('<html>'), 200],
    ] as const)
      await expect(refresh(answer)).rejects.toThrow(
        `The server answered HTTP ${status} to the refresh`,
      )
  })

  it('keeps a refreshed token with no expiry, and the tokens of the other logins', async () => {
    const { accounts, later } = setup({
      answer: () =>
        json({
          accessToken: 'ghu_two',
          expiresIn: null,
          refreshToken: null,
          refreshTokenExpiresIn: null,
        }),
    })
    await accounts.add('octo-old', { ...fresh('ghu_old'), expiresAt: null })
    await accounts.add('octo-app', fresh())
    later(8 * 3600_000)

    expect(await accounts.token('octo-app')).toBe('ghu_two')
    later(400 * 86400_000)
    expect(await accounts.token('octo-app')).toBe('ghu_two')
    expect(await accounts.token('octo-old')).toBe('ghu_old')
  })

  it('removes an expired account that has no refresh token', async () => {
    const { accounts, later } = setup()
    await accounts.add('octo-app', { ...fresh(), refreshToken: null })
    later(9 * 3600_000)

    await expect(accounts.token('octo-app')).rejects.toThrow(
      'The sign-in of octo-app ended. Sign in again.',
    )
    expect(await accounts.list()).toEqual([])
  })

  it('keeps a token with no expiry until the user signs out', async () => {
    const { accounts, later } = setup()
    await accounts.add('octo-app', {
      token: 'ghu_one',
      refreshToken: null,
      expiresAt: null,
      refreshTokenExpiresAt: null,
    })
    later(400 * 86400_000)

    expect(await accounts.token('octo-app')).toBe('ghu_one')
  })

  it('replaces the tokens of a login that signs in again, and removes one at sign-out', async () => {
    const { accounts, deps } = setup()
    await accounts.add('octo-app', fresh())
    await accounts.add('octo-two', fresh('ghu_two'))
    await accounts.add('octo-app', fresh('ghu_three'))

    expect(await accounts.list()).toEqual([
      { login: 'octo-app', source: 'app' },
      { login: 'octo-two', source: 'app' },
    ])
    expect(await accounts.token('octo-app')).toBe('ghu_three')

    await accounts.remove('octo-app')

    expect(await new AppAccounts(deps).list()).toEqual([{ login: 'octo-two', source: 'app' }])
  })

  it('has no token for a login that did not sign in with the app', async () => {
    const { accounts } = setup()

    await expect(accounts.token('nobody')).rejects.toThrow('Kiln has no sign-in for nobody')
  })

  it('starts with no account when the file does not open, and says so in the log', async () => {
    const { accounts, log } = setup({
      file: memoryFile(new TextEncoder().encode('from another computer')),
    })

    expect(await accounts.list()).toEqual([])
    expect(log).toEqual(['Kiln could not open the saved sign-in of the app: sign in again'])
  })

  it('keeps the last tokens on the disk when two refreshes end at the same time', async () => {
    const vault = fakeVault()
    let hold: Promise<void> | null = null
    let release = () => {}
    const slow: Vault = {
      ...vault,
      encrypt: async text => {
        const wait = hold
        hold = null
        if (wait) await wait
        return vault.encrypt(text)
      },
    }
    const { accounts, deps, requests, later } = setup({ vault: slow })
    await accounts.add('octo-app', fresh())
    await accounts.add('octo-two', fresh())
    later(8 * 3600_000)
    hold = new Promise(resolve => (release = resolve))

    const tokens = Promise.all([accounts.token('octo-app'), accounts.token('octo-two')])
    await new Promise(done => setTimeout(done, 0))
    release()
    await tokens

    const next = new AppAccounts(deps)
    expect([await next.token('octo-app'), await next.token('octo-two')]).toEqual([
      'ghu_two',
      'ghu_two',
    ])
    expect(requests).toHaveLength(2)
  })

  it('writes the next sign-in after a write that failed', async () => {
    const { accounts, deps, file } = setup()
    const { write } = file
    file.write = () => Promise.reject(new Error('ENOSPC'))

    await expect(accounts.add('octo-app', fresh())).rejects.toThrow('ENOSPC')
    file.write = write
    await accounts.add('octo-two', fresh())

    expect(await new AppAccounts(deps).list()).toHaveLength(2)
  })

  it('keeps the sign-ins when the file cannot be sealed again', async () => {
    const { deps, file, log } = setup()
    await new AppAccounts(deps).add('octo-app', fresh())
    file.write = () => Promise.reject(new Error('ENOSPC'))

    const accounts = new AppAccounts({ ...deps, vault: fakeVault({ reEncrypt: true }) })

    expect(await accounts.list()).toEqual([{ login: 'octo-app', source: 'app' }])
    expect(log).toEqual(['Kiln could not seal the saved sign-in of the app again'])
  })

  it('seals the file again when the system rotated its key', async () => {
    const { deps } = setup()
    await new AppAccounts(deps).add('octo-app', fresh())
    let sealed = 0
    const vault = fakeVault({ reEncrypt: true })
    const counting: Vault = {
      ...vault,
      encrypt: async text => {
        sealed++
        return vault.encrypt(text)
      },
    }

    const accounts = new AppAccounts({ ...deps, vault: counting })
    expect(await accounts.list()).toEqual([{ login: 'octo-app', source: 'app' }])

    expect(sealed).toBe(1)
  })
})
