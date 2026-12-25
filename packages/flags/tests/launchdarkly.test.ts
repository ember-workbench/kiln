// The fixtures come from the examples of the `FeatureFlags`, `FeatureFlag` and
// `FeatureFlagConfig` schemas in the LaunchDarkly OpenAPI spec
// (https://app.launchdarkly.com/api/v2/openapi.json, operation `getFeatureFlags`:
// https://launchdarkly.com/docs/api/feature-flags/get-feature-flags). Changes to the examples: the
// environment key is `production`, and `on`, `fallthrough`, `rules` and the flag key change for
// each case. One flag also has a `staging` environment.
import { describe, expect, it } from 'vitest'
import { FlagSourceKind } from '@kiln/flags'
import { launchdarklyExposures, launchdarklySource } from '../src/launchdarkly.ts'
import page1 from './fixtures/launchdarkly/flags-page-1.json' with { type: 'json' }
import page2 from './fixtures/launchdarkly/flags-page-2.json' with { type: 'json' }

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 11, 1)

/** A fake `fetch` that answers each page by its offset and records each request. */
function recorded(pages: Record<string, unknown>) {
  const requests: Request[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push(request)
    const offset = new URL(request.url).searchParams.get('offset') ?? '0'
    return Response.json(pages[offset] ?? { items: [], _links: {} })
  }
  return { requests, fetch }
}

const options = { token: 'api-token', project: 'my-project' }

describe('launchdarklyExposures', () => {
  it('gives the share of all users that get each flag in production', async () => {
    const { fetch } = recorded({ '0': page1, '4': page2 })
    expect(Object.fromEntries(await launchdarklyExposures({ ...options, fetch }))).toEqual({
      // The flag is off.
      'off-flag': 0,
      // The default rule serves the on variation to all users. The segment rule does not count.
      'all-users': 1,
      // A rollout of 25% to the on variation and 75% to the off variation.
      'rollout-25': 0.25,
      // Only a segment gets the feature: the default rule serves the off variation.
      'named-only': 0,
      // On in staging, off in production.
      'staging-only': 0,
    })
  })

  it('reads pages until an empty one when the answer has no total', async () => {
    const page = (...keys: string[]) => ({ items: keys.map(key => ({ key })) })
    const { fetch, requests } = recorded({ '0': page('a', 'b'), '2': page('c') })

    expect([...(await launchdarklyExposures({ ...options, fetch })).keys()]).toEqual([
      'a',
      'b',
      'c',
    ])
    expect(requests.map(r => new URL(r.url).searchParams.get('offset'))).toEqual(['0', '2', '3'])
  })

  it('reads every page, with the token and the production environment', async () => {
    const { fetch, requests } = recorded({ '0': page1, '4': page2 })
    await launchdarklyExposures({ ...options, fetch })
    expect(requests).toHaveLength(2)
    const [first, second] = requests.map(request => new URL(request.url))
    expect(first?.origin + (first?.pathname ?? '')).toBe(
      'https://app.launchdarkly.com/api/v2/flags/my-project',
    )
    expect(first?.searchParams.get('env')).toBe('production')
    expect(first?.searchParams.get('summary')).toBe('0')
    expect(second?.searchParams.get('offset')).toBe('4')
    expect(requests[0]?.headers.get('authorization')).toBe('api-token')
  })

  it('reads another environment and another base URL', async () => {
    const { fetch, requests } = recorded({ '0': page2 })
    const exposures = await launchdarklyExposures({
      ...options,
      baseUrl: 'https://app.launchdarkly.us',
      environment: 'staging',
      fetch,
    })
    expect(exposures.get('staging-only')).toBe(1)
    expect(new URL(requests[0]!.url).host).toBe('app.launchdarkly.us')
    expect(new URL(requests[0]!.url).searchParams.get('env')).toBe('staging')
  })

  it('throws with the provider and the field when an answer is bad', async () => {
    const flag = structuredClone(page1.items[0]!)
    ;(flag.environments.production as { on: unknown }).on = 'yes'
    const fetch = async () => Response.json({ ...page1, items: [flag], totalCount: 1 })
    await expect(launchdarklyExposures({ ...options, fetch })).rejects.toThrow(
      /LaunchDarkly.*items\.environments.*production.*on/,
    )
  })

  it('throws with the status when LaunchDarkly refuses', async () => {
    const fetch = async () => new Response('{"code":"unauthorized"}', { status: 401 })
    await expect(launchdarklyExposures({ ...options, fetch })).rejects.toThrow(/401/)
  })
})

describe('launchdarklySource', () => {
  it('polls the flags and makes steps, a kill, a removal and the bake', async () => {
    let now = T0
    let pages: Record<string, unknown> = { '0': page1, '4': page2 }
    const fetch = (input: string | URL | Request, init?: RequestInit) =>
      recorded(pages).fetch(input, init)
    const source = launchdarklySource({ ...options, fetch, now: () => now })
    expect(source.kind).toBe(FlagSourceKind.LaunchDarkly)
    expect(source.history.histories().every(flag => !flag.fromStart)).toBe(true)

    await source.poll()
    now += HOUR
    // `rollout-25` goes to 100%, `all-users` is turned off, and `off-flag` is archived or deleted.
    const [, allUsers, rollout, namedOnly] = page1.items
    const full = structuredClone(rollout!)
    full.environments.production.fallthrough = { variation: 0 }
    const off = structuredClone(allUsers!)
    off.environments.production.on = false
    pages = { '0': { ...page1, items: [off, full, namedOnly], totalCount: 3 } }
    await source.poll()
    now += 25 * HOUR

    const byKey = new Map((await source.histories()).map(flag => [flag.key, flag]))
    const kinds = (key: string) =>
      byKey
        .get(key)
        ?.events.map(event => [event.kind.value, (event.at - T0) / HOUR, event.exposure])
    expect(kinds('rollout-25')).toEqual([
      ['step', 0, 0.25],
      ['step', 1, 1],
      ['completed', 25, undefined],
    ])
    expect(kinds('all-users')).toEqual([
      ['step', 0, 1],
      ['killed', 1, 0],
    ])
    expect(kinds('off-flag')).toEqual([['removed', 1, undefined]])
    expect(byKey.get('rollout-25')?.fromStart).toBe(false)
  })
})
