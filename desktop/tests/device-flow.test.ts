import { describe, expect, it } from 'vitest'
import { GitHubError, GitHubErrorKind } from '@kiln/github'
import { pollForToken, requestDeviceCode, type DeviceFlowDeps } from '../src/device-flow.ts'

const NOW = Date.parse('2026-12-05T10:00:00Z')

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const CODE = {
  device_code: 'dc_123',
  user_code: 'WDJB-MJHT',
  verification_uri: 'https://github.com/login/device',
  expires_in: 900,
  interval: 5,
}

/**
 * A fake GitHub: each request takes the next answer of its path. The test reads the requests,
 * and the waits of the poll. No test calls the network or waits.
 */
function setup(answers: Record<string, Array<() => Response>>) {
  const requests: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = []
  const waits: number[] = []
  let now = NOW
  const deps: DeviceFlowDeps = {
    clientId: 'Iv23liKiln',
    now: () => now,
    sleep: async (ms, signal) => {
      waits.push(ms)
      now += ms
      if (signal.aborted) throw signal.reason
    },
    fetch: (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = String(input)
      requests.push({
        url,
        headers: new Headers(init.headers),
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
      })
      const next = answers[new URL(url).pathname]?.shift()
      if (next === undefined) throw new Error(`no answer for ${url}`)
      return next()
    }) as typeof globalThis.fetch,
  }
  return { deps, requests, waits }
}

describe('the device flow of the Kiln GitHub App (FR-2, DEC-25)', () => {
  it('asks github.com for a device code with the client ID only, and no secret', async () => {
    const { deps, requests } = setup({ '/login/device/code': [() => json(CODE)] })

    const code = await requestDeviceCode(deps)

    expect(requests).toHaveLength(1)
    expect(requests[0]!.url).toBe('https://github.com/login/device/code')
    expect(requests[0]!.headers.get('accept')).toBe('application/json')
    expect(requests[0]!.body).toEqual({ client_id: 'Iv23liKiln' })
    expect(code).toEqual({
      userCode: 'WDJB-MJHT',
      verificationUri: 'https://github.com/login/device',
      expiresAt: '2026-12-05T10:15:00.000Z',
      deviceCode: 'dc_123',
      interval: 5,
    })
  })

  it('refuses a verification page that is not on github.com', async () => {
    const { deps } = setup({
      '/login/device/code': [() => json({ ...CODE, verification_uri: 'https://evil.example/x' })],
    })

    await expect(requestDeviceCode(deps)).rejects.toThrow(
      'GitHub sent a verification page that is not on github.com',
    )
  })

  it('gives the error of GitHub, which comes with HTTP 200', async () => {
    const { deps } = setup({
      '/login/device/code': [
        () => json({ error: 'unauthorized_client', error_description: 'Device flow is off.' }),
      ],
    })

    await expect(requestDeviceCode(deps)).rejects.toThrow(
      'GitHub refused the sign-in: Device flow is off.',
    )
  })

  it('polls at the interval until the user approves, then gives the tokens', async () => {
    const { deps, requests, waits } = setup({
      '/login/device/code': [() => json(CODE)],
      '/login/oauth/access_token': [
        () => json({ error: 'authorization_pending' }),
        () =>
          json({
            access_token: 'ghu_new',
            token_type: 'bearer',
            scope: '',
            expires_in: 28800,
            refresh_token: 'ghr_new',
            refresh_token_expires_in: 15897600,
          }),
      ],
    })
    const code = await requestDeviceCode(deps)

    const token = await pollForToken(deps, code, new AbortController().signal)

    expect(waits).toEqual([5000, 5000])
    expect(requests.slice(1).map(r => r.body)).toEqual([
      {
        client_id: 'Iv23liKiln',
        device_code: 'dc_123',
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      },
      {
        client_id: 'Iv23liKiln',
        device_code: 'dc_123',
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      },
    ])
    expect(requests[1]!.url).toBe('https://github.com/login/oauth/access_token')
    expect(token).toEqual({
      token: 'ghu_new',
      refreshToken: 'ghr_new',
      expiresAt: '2026-12-05T18:00:10.000Z',
      refreshTokenExpiresAt: '2027-06-07T10:00:10.000Z',
    })
  })

  it('keeps a token with no expiry when the app does not expire its tokens', async () => {
    const { deps } = setup({
      '/login/device/code': [() => json(CODE)],
      '/login/oauth/access_token': [() => json({ access_token: 'ghu_new', scope: '' })],
    })

    const token = await pollForToken(
      deps,
      await requestDeviceCode(deps),
      new AbortController().signal,
    )

    expect(token).toEqual({
      token: 'ghu_new',
      refreshToken: null,
      expiresAt: null,
      refreshTokenExpiresAt: null,
    })
  })

  it('waits 7 s more after slow_down, for each later poll, as Octokit does', async () => {
    const { deps, waits } = setup({
      '/login/device/code': [() => json(CODE)],
      '/login/oauth/access_token': [
        () => json({ error: 'slow_down' }),
        () => json({ error: 'authorization_pending' }),
        () => json({ access_token: 'ghu_new', scope: '' }),
      ],
    })

    await pollForToken(deps, await requestDeviceCode(deps), new AbortController().signal)

    expect(waits).toEqual([5000, 12000, 12000])
  })

  it('stops when the user denies the app on GitHub', async () => {
    const { deps } = setup({
      '/login/device/code': [() => json(CODE)],
      '/login/oauth/access_token': [() => json({ error: 'access_denied' })],
    })

    const poll = pollForToken(deps, await requestDeviceCode(deps), new AbortController().signal)

    await expect(poll).rejects.toThrow('You did not approve Kiln on GitHub.')
    await expect(poll).rejects.toBeInstanceOf(GitHubError)
  })

  it('stops on each other answer of GitHub with no token', async () => {
    const poll = async (answer: () => Response) => {
      const { deps } = setup({
        '/login/device/code': [() => json(CODE)],
        '/login/oauth/access_token': [answer],
      })
      const code = await requestDeviceCode(deps)
      return pollForToken(deps, code, new AbortController().signal)
    }

    await expect(poll(() => json({ error: 'expired_token' }))).rejects.toThrow(
      'The code expired. Start the sign-in again.',
    )
    await expect(poll(() => json({ error: 'incorrect_client_credentials' }))).rejects.toThrow(
      'GitHub refused the sign-in: incorrect_client_credentials',
    )
    await expect(poll(() => json({ scope: '' }))).rejects.toThrow('GitHub sent no token')
    await expect(poll(() => json({}, 503))).rejects.toThrow('GitHub answered HTTP 503')
    await expect(poll(() => new Response('<html>'))).rejects.toThrow('GitHub answered HTTP 200')
    await expect(
      poll(() => {
        throw new TypeError('fetch failed')
      }),
    ).rejects.toThrow('Kiln could not reach github.com')
  })

  it('gives no token when the user cancels during a poll', async () => {
    const cancel = new AbortController()
    const { deps } = setup({
      '/login/device/code': [() => json(CODE)],
      '/login/oauth/access_token': [
        () => {
          cancel.abort(new Error('cancelled'))
          return json({ access_token: 'ghu_new' })
        },
      ],
    })

    await expect(pollForToken(deps, await requestDeviceCode(deps), cancel.signal)).rejects.toThrow(
      'cancelled',
    )
  })

  it('refuses a device code with a field that is missing or has another type', async () => {
    for (const field of Object.keys(CODE)) {
      const { deps } = setup({ '/login/device/code': [() => json({ ...CODE, [field]: null })] })

      await expect(requestDeviceCode(deps), field).rejects.toThrow(
        'GitHub sent a device code with missing fields',
      )
    }
  })

  it('stops when the code expires, and sends no poll after the expiry', async () => {
    const { deps, requests } = setup({
      '/login/device/code': [() => json({ ...CODE, expires_in: 12, interval: 5 })],
      '/login/oauth/access_token': [
        () => json({ error: 'authorization_pending' }),
        () => json({ error: 'authorization_pending' }),
      ],
    })

    const poll = pollForToken(deps, await requestDeviceCode(deps), new AbortController().signal)

    await expect(poll).rejects.toThrow('The code expired. Start the sign-in again.')
    expect(requests).toHaveLength(3)
  })

  it('stops at once when the user cancels', async () => {
    const { deps, requests } = setup({ '/login/device/code': [() => json(CODE)] })
    const cancel = new AbortController()
    cancel.abort(new GitHubError(GitHubErrorKind.Auth, 'You cancelled the sign-in.'))

    const poll = pollForToken(deps, await requestDeviceCode(deps), cancel.signal)

    await expect(poll).rejects.toThrow('You cancelled the sign-in.')
    expect(requests).toHaveLength(1)
  })

  it('uses another GitHub URL when the deps give one (the smoke test)', async () => {
    const { deps, requests } = setup({ '/login/device/code': [() => json(CODE)] })

    await requestDeviceCode({ ...deps, githubUrl: 'http://127.0.0.1:4001' })

    expect(requests[0]!.url).toBe('http://127.0.0.1:4001/login/device/code')
  })
})
