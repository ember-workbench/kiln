import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FlagSourceKind } from '../src/source.ts'
import { statsigExposures, statsigSource, type StatsigGatesPage } from '../src/statsig.ts'

// The fixtures have the shape of the example answer of "List Gates" in the Statsig Console API
// (https://docs.statsig.com/console-api/gates). That example has no rules, so the rules come from
// the rule schema of `ExternalGateDto` (https://api.statsig.com/openapi/20240601.json).
const fixture = (name: string): StatsigGatesPage =>
  JSON.parse(readFileSync(new URL(`fixtures/statsig/${name}`, import.meta.url), 'utf8'))

const page1 = fixture('gates-page-1.json')
const page2 = fixture('gates-page-2.json')
const gates = [...page1.data, ...page2.data]

/** The one item of a list, or a throw. */
const only = <T>(list: readonly T[]): T => {
  if (list.length !== 1) throw new Error(`Expected 1 item, got ${list.length}`)
  return list[0] as T
}

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 11, 1)

/** A fake Statsig: the gates of each page, and a record of each request. */
function fakeStatsig(pages: StatsigGatesPage[]) {
  const requests: Request[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push(request)
    const page = Number(new URL(request.url).searchParams.get('page'))
    return Response.json(pages[page - 1])
  }
  return { fetch, requests }
}

const page = (data: StatsigGatesPage['data']): StatsigGatesPage => ({
  ...page2,
  data,
  pagination: { nextPage: null },
})

describe('statsigExposures', () => {
  it('gives the share of all users that pass each gate in production', () => {
    expect(Object.fromEntries(statsigExposures(gates))).toEqual({
      // A rule for named users comes first: it does not count. The Everyone rule gives 25%.
      checkout_v2: 0.25,
      search_fast: 1,
      // A segment is a group of named users: it does not count.
      beta_only: 0,
      // A gate that is off is 0, whatever its rules.
      old_header: 0,
      // Only the rules of production count.
      new_nav: 0.1,
      // A rule with no conditions passes all users.
      log_sample: 0.3,
    })
  })

  it('reads the rules of another environment when the option names it', () => {
    expect(statsigExposures(gates, 'staging').get('new_nav')).toBe(0.5)
  })
})

describe('statsigSource', () => {
  it('reads each page of the gates with the Console API key', async () => {
    const statsig = fakeStatsig([page1, page2])
    const source = statsigSource({ token: 'console-key', fetch: statsig.fetch })
    expect(source.kind).toBe(FlagSourceKind.Statsig)
    await source.poll()
    expect(statsig.requests.map(request => new URL(request.url).searchParams.get('page'))).toEqual([
      '1',
      '2',
    ])
    const first = statsig.requests[0]!
    expect(first.url).toMatch(/^https:\/\/statsigapi\.net\/console\/v1\/gates\?/)
    expect(first.headers.get('STATSIG-API-KEY')).toBe('console-key')
    expect((await source.histories()).map(flag => flag.key).sort()).toEqual(
      gates.map(gate => gate.id).sort(),
    )
  })

  it('uses the base URL of the options', async () => {
    const statsig = fakeStatsig([page([])])
    const source = statsigSource({
      baseUrl: 'https://statsig.example.com/',
      token: 'k',
      fetch: statsig.fetch,
    })
    await source.poll()
    expect(statsig.requests[0]!.url).toMatch(
      /^https:\/\/statsig\.example\.com\/console\/v1\/gates\?/,
    )
  })

  it('makes steps, a kill, Completed and a removal from the changes between polls', async () => {
    const gate = page1.data[0]!
    const rule = gate.rules[1]!
    const at = (passPercentage: number, isEnabled = true) =>
      page([{ ...gate, isEnabled, rules: [{ ...rule, passPercentage }] }])
    const answers = [at(5), at(100), at(100, false), page([])]
    let now = T0
    let poll = 0
    const source = statsigSource({
      token: 'k',
      now: () => now,
      fetch: async () => Response.json(answers[poll]),
    })
    const step = async (hours: number) => {
      await source.poll()
      poll += 1
      now += hours * HOUR
    }
    await step(1)
    await step(30)
    await step(1)
    await step(1)
    const flag = only(await source.histories())
    expect(flag).toMatchObject({ key: 'checkout_v2', source: FlagSourceKind.Statsig })
    expect(flag.fromStart).toBe(false)
    expect(
      flag.events.map(event => [event.kind.value, (event.at - T0) / HOUR, event.exposure]),
    ).toEqual([
      ['step', 0, 0.05],
      ['step', 1, 1],
      ['completed', 25, undefined],
      ['killed', 31, 0],
      ['removed', 32, undefined],
    ])
  })

  it('throws with the provider and the field when an answer is bad', async () => {
    const bad = { ...page1, data: [{ ...page1.data[0]!, isEnabled: 'yes' }] }
    const source = statsigSource({ token: 'k', fetch: async () => Response.json(bad) })
    await expect(source.poll()).rejects.toThrow(
      /^Kiln cannot read the answer of Statsig: .*isEnabled/,
    )
  })

  it('throws with the status when Statsig refuses', async () => {
    const source = statsigSource({
      token: 'bad',
      fetch: async () => new Response('{"message":"Unauthorized"}', { status: 401 }),
    })
    await expect(source.poll()).rejects.toThrow(/401/)
  })
})
