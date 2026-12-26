import { describe, expect, it } from 'vitest'
import type { CycleEvent } from '@kiln/tracker'
import { FlagSourceKind } from '@kiln/flags'
import { unleashExposure, unleashSource, type UnleashStrategy } from '../src/unleash.ts'
// The two pages of `GET /api/admin/search/events`. The envelope (`events`, `total`) is the example
// answer of https://docs.getunleash.io/api/search-events. Event 27335 is the `feature-strategy-add`
// example of https://docs.getunleash.io/concepts/events, with `environment` changed from `default`
// to `production`. The docs give no example for the other events. We made them from the event
// schema and the words of the docs for each event type.
import page1 from './fixtures/unleash/events-page-1.json'
import page2 from './fixtures/unleash/events-page-2.json'

/** The one item of a list, or a throw. */
const only = <T>(list: readonly T[]): T => {
  if (list.length !== 1) throw new Error(`Expected 1 item, got ${list.length}`)
  return list[0] as T
}

const kinds = (events: readonly CycleEvent[]) =>
  events.map(event => [event.kind.value, new Date(event.at).toISOString(), event.exposure])

const strategy = (name: string, more: Partial<UnleashStrategy> = {}): UnleashStrategy => ({
  id: name,
  name,
  ...more,
})
const rollout = (percent: string, more: Partial<UnleashStrategy> = {}) =>
  strategy('flexibleRollout', { parameters: { rollout: percent }, ...more })

describe('unleashExposure', () => {
  it('gives 0 for a flag that is off', () => {
    expect(unleashExposure(false, [strategy('default')])).toBe(0)
  })

  it('gives 1 for the standard strategy, or for no strategy, as the SDK does', () => {
    expect(unleashExposure(true, [strategy('default')])).toBe(1)
    expect(unleashExposure(true, [])).toBe(1)
  })

  it('gives the share of a gradual rollout', () => {
    expect(unleashExposure(true, [rollout('25')])).toBe(0.25)
    expect(unleashExposure(true, [rollout('250')])).toBe(1)
    expect(unleashExposure(true, [rollout('nonsense')])).toBe(0)
  })

  it('does not count named users, constraints or segments', () => {
    expect(unleashExposure(true, [strategy('userWithId')])).toBe(0)
    expect(unleashExposure(true, [rollout('50', { segments: [1] })])).toBe(0)
    const constraint = { contextName: 'region', operator: 'IN', values: ['eu'] }
    expect(unleashExposure(true, [rollout('50', { constraints: [constraint] })])).toBe(0)
  })

  it('takes the largest share and leaves out disabled strategies', () => {
    expect(unleashExposure(true, [rollout('10'), rollout('40'), strategy('userWithId')])).toBe(0.4)
    expect(unleashExposure(true, [rollout('10'), strategy('default', { disabled: true })])).toBe(
      0.1,
    )
  })
})

/** A fetch that answers with the two pages, by offset, and keeps each request. */
function recorded(status = 200) {
  const requests: Request[] = []
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push(request)
    if (status !== 200) return new Response('{"message":"no"}', { status })
    const offset = new URL(request.url).searchParams.get('offset')
    return Response.json(offset === '0' ? page1 : page2)
  }
  return { requests, fetch }
}

const NOW = Date.parse('2024-11-01T00:00:00.000Z')

describe('unleashSource', () => {
  it('replays the event log of production into steps, a kill, Completed and the removal', async () => {
    const { requests, fetch } = recorded()
    const source = unleashSource({
      url: 'https://unleash.example.com/',
      token: 'admin-token',
      fetch,
      now: () => NOW,
    })
    expect(source.kind).toBe(FlagSourceKind.Unleash)
    const flag = only(await source.histories())
    expect(flag).toMatchObject({ key: 'new-feature', fromStart: true })
    expect(kinds(flag.events)).toEqual([
      ['step', '2024-10-03T12:00:00.000Z', 0.67],
      ['step', '2024-10-04T12:00:00.000Z', 1],
      ['completed', '2024-10-05T12:00:00.000Z', undefined],
      ['killed', '2024-10-07T09:00:00.000Z', 0],
      ['step', '2024-10-07T10:00:00.000Z', 1],
      // The archive and the delete after it make one removal.
      ['removed', '2024-10-20T09:00:00.000Z', undefined],
    ])

    // Two pages: the second starts after the events of the first.
    expect(requests.map(r => new URL(r.url).searchParams.get('offset'))).toEqual(['0', '5'])
    const first = new URL(requests[0]!.url)
    expect(first.origin + first.pathname).toBe(
      'https://unleash.example.com/api/admin/search/events',
    )
    expect(first.searchParams.get('type')).toMatch(/^IS_ANY_OF:feature-environment-enabled,/)
    expect(first.searchParams.get('limit')).toBe('1000')
    expect(first.searchParams.has('project')).toBe(false)
    expect(requests[0]!.headers.get('authorization')).toBe('admin-token')
  })

  it('reads only the environment that the options name', async () => {
    const { fetch } = recorded()
    const source = unleashSource({
      url: 'https://unleash.example.com',
      token: 't',
      environment: 'development',
      project: 'my-other-project',
      fetch,
      now: () => NOW,
    })
    const flag = only(await source.histories())
    expect(kinds(flag.events)).toEqual([
      ['step', '2024-10-05T08:00:00.000Z', 1],
      ['completed', '2024-10-06T08:00:00.000Z', undefined],
      ['removed', '2024-10-20T09:00:00.000Z', undefined],
    ])
  })

  it('filters by project when the options name one', async () => {
    const { requests, fetch } = recorded()
    await unleashSource({
      url: 'https://u.example.com',
      token: 't',
      project: 'web',
      fetch,
    }).histories()
    expect(new URL(requests[0]!.url).searchParams.get('project')).toBe('IS:web')
  })

  it('throws with the provider and the field when an answer is bad', async () => {
    const bad = structuredClone(page1) as { events: { data: { disabled: unknown } | null }[] }
    bad.events[0]!.data!.disabled = 'yes'
    const source = unleashSource({
      url: 'https://u.example.com',
      token: 't',
      fetch: async () => Response.json(bad),
    })
    await expect(source.histories()).rejects.toThrow(
      /^Kiln cannot read the answer of Unleash: .*disabled/,
    )
  })

  it('throws with the status when Unleash refuses', async () => {
    const { fetch } = recorded(401)
    const source = unleashSource({ url: 'https://u.example.com', token: 'bad', fetch })
    await expect(source.histories()).rejects.toThrow(/401/)
  })

  it('names a strategy with no ID by its name, and skips an event with no flag', async () => {
    const event = (id: number, type: string, more: object = {}) => ({
      id,
      type,
      createdAt: `2024-10-0${id}T00:00:00.000Z`,
      featureName: 'f',
      environment: 'production',
      ...more,
    })
    const share = (rollout: string) => ({ name: 'flexibleRollout', parameters: { rollout } })
    const events = [
      event(1, 'feature-environment-enabled', { featureName: null }),
      event(1, 'feature-strategy-add', { data: share('10') }),
      event(2, 'feature-environment-enabled'),
      event(3, 'feature-strategy-update', { preData: share('10'), data: share('50') }),
      event(4, 'feature-strategy-remove', { preData: share('50') }),
      event(6, 'feature-environment-disabled'),
      event(7, 'feature-environment-disabled'),
      event(8, 'feature-deleted', { featureName: 'gone' }),
    ].map((item, index) => ({ ...item, id: index + 1 }))
    const source = unleashSource({
      url: 'https://unleash.example.com',
      token: 't',
      fetch: async () => Response.json({ events, total: events.length }),
      now: () => Date.parse('2024-10-06T00:00:00.000Z'),
    })

    const flag = only(await source.histories())
    expect(flag.events.map(e => [e.kind.value, e.exposure])).toEqual([
      ['step', 0.1],
      ['step', 0.5],
      ['step', 1],
      ['completed', undefined],
      ['killed', 0],
    ])
  })
})
