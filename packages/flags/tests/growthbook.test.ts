import { describe, expect, it } from 'vitest'
import { FlagSourceKind } from '@kiln/flags'
import { growthbookExposures, growthbookSource, readGrowthBookPage } from '../src/growthbook.ts'
// Two pages of GET /api/v1/features. The fields follow the FeatureV1 and PaginationFields schemas
// of the GrowthBook OpenAPI spec, because the spec gives no example answer:
// https://github.com/growthbook/growthbook/blob/d5221699606693b6607c8e49f32b9c09d845473e/packages/back-end/generated/spec.yaml
// https://docs.growthbook.io/api#tag/features/operation/listFeatures
import page1 from './fixtures/growthbook/features-page-1.json'
import page2 from './fixtures/growthbook/features-page-2.json'

/** The one item of a list, or a throw. */
const only = <T>(list: readonly T[]): T => {
  if (list.length !== 1) throw new Error(`Expected 1 item, got ${list.length}`)
  return list[0] as T
}

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 11, 1)
const features = [readGrowthBookPage(page1), readGrowthBookPage(page2)].flatMap(
  page => page.features,
)

/** A fetch that answers with the pages of the fixtures, by the offset of the request. */
function pagedFetch(asked: URL[]): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    asked.push(url)
    expect(request.headers.get('authorization')).toBe('Bearer secret')
    return Response.json(url.searchParams.get('offset') === '3' ? page2 : page1)
  }
}

describe('growthbookExposures', () => {
  it('gives the share of all users that get each feature in production', () => {
    const exposures = Object.fromEntries(growthbookExposures(features, 'production'))
    expect(exposures['checkout-v2']).toBeCloseTo(0.25)
    // Rules for a condition or a saved group are named users: they do not count.
    expect(exposures['beta-banner']).toBe(0)
    expect(exposures['search-fast']).toBe(1)
    // Off in production: 0, whatever the rules say.
    expect(exposures['old-header']).toBe(0)
    // Half the users are in the test, and half of those get the variation that is not off.
    expect(exposures['pricing-test']).toBeCloseTo(0.25)
    // An archived feature is gone, so the history gets a removal.
    expect('legacy-nav' in exposures).toBe(false)
  })

  it('reads only the environment that it is given', () => {
    const exposures = growthbookExposures(features, 'dev')
    expect(exposures.get('checkout-v2')).toBe(1)
    // A feature with no rules for the environment is off there.
    expect(exposures.get('search-fast')).toBe(0)
  })
})

describe('the rules of a feature', () => {
  /** The exposure of a string feature with the off value `a` and these rules. */
  const exposureOf = (rules: object[], defaultValue = 'a', valueType = 'string') => {
    const environments = { production: { enabled: true, defaultValue, rules } }
    const page = readGrowthBookPage({
      features: [{ id: 'f', archived: false, valueType, environments }],
      hasMore: false,
      nextOffset: null,
    })
    return growthbookExposures(page.features, 'production').get('f')
  }

  it('takes a rollout or an experiment with no coverage as a rule for all users', () => {
    expect(exposureOf([{ type: 'rollout', enabled: true, value: 'b' }])).toBe(1)
    const value = [
      { value: 'a', weight: 1 },
      { value: 'b', weight: 3 },
    ]
    expect(exposureOf([{ type: 'experiment', enabled: true, value }])).toBe(0.75)
  })

  it('gives 0 to an experiment with no weight, or with one value, and to a rule with a list', () => {
    const value = [{ value: 'b', weight: 0 }]
    expect(exposureOf([{ type: 'experiment', enabled: true, value }])).toBe(0)
    expect(exposureOf([{ type: 'experiment', enabled: true, value: 'b' }])).toBe(0)
    expect(exposureOf([{ type: 'force', enabled: true, value }])).toBe(0)
    expect(exposureOf([{ type: 'rollout', enabled: true, value, coverage: 0.5 }])).toBe(0)
  })

  it('leaves out a rule that links an experiment, a rule that is off and a rule for named users', () => {
    const rule = { type: 'force', enabled: true, value: 'b' }
    expect(exposureOf([{ ...rule, type: 'experiment-ref' }])).toBe(0)
    expect(exposureOf([{ ...rule, enabled: false }])).toBe(0)
    expect(exposureOf([{ ...rule, prerequisites: [{}] }])).toBe(0)
    expect(exposureOf([{ ...rule, condition: '{}' }])).toBe(1)
  })

  it('gives the users out of the coverage of a rule to the next rule', () => {
    const rule = { type: 'rollout', enabled: true, value: 'b', coverage: 0.5 }
    expect(exposureOf([rule, rule])).toBe(0.75)
    expect(exposureOf([rule], 'true', 'boolean')).toBe(1)
  })
})

describe('growthbookSource', () => {
  it('reads each page of the features, with the token and the project', async () => {
    const asked: URL[] = []
    const source = growthbookSource({
      url: 'https://gb.example.com',
      token: 'secret',
      project: 'prj_web',
      fetch: pagedFetch(asked),
      now: () => T0,
    })
    expect(source.kind).toBe(FlagSourceKind.GrowthBook)
    await source.poll()
    expect(asked.map(url => url.pathname)).toEqual(['/api/v1/features', '/api/v1/features'])
    expect(asked.map(url => url.searchParams.get('offset'))).toEqual(['0', '3'])
    expect(asked[0]?.searchParams.get('projectId')).toBe('prj_web')
    // The archived feature is not in the history. A feature at 0 is there, with no events.
    const keys = (await source.histories()).map(history => history.key)
    expect(keys).toEqual([
      'checkout-v2',
      'beta-banner',
      'search-fast',
      'old-header',
      'pricing-test',
    ])
  })

  it('makes steps, a kill and a removal from the changes between polls', async () => {
    let now = T0
    const feature = structuredClone(only(page1.features.slice(0, 1)))
    const production = feature.environments.production!
    const rollout = production.rules[0] as { coverage: number }
    const source = growthbookSource({
      token: 'secret',
      fetch: async () => Response.json({ features: [feature], hasMore: false, nextOffset: null }),
      now: () => now,
    })
    await source.poll()
    now += HOUR
    rollout.coverage = 1
    await source.poll()
    now += HOUR
    production.enabled = false
    await source.poll()
    now += HOUR
    feature.archived = true
    await source.poll()
    const flag = only(await source.histories())
    expect(flag).toMatchObject({ key: 'checkout-v2', source: FlagSourceKind.GrowthBook })
    expect(flag.fromStart).toBe(false)
    expect(flag.events.map(event => [event.kind.value, event.exposure])).toEqual([
      ['step', 0.25],
      ['step', 1],
      ['killed', 0],
      ['removed', undefined],
    ])
  })

  it('throws with the provider and the field when an answer is bad', async () => {
    const feature = { ...only(page1.features.slice(0, 1)), archived: 'no' }
    const source = growthbookSource({
      token: 'secret',
      fetch: async () => Response.json({ features: [feature], hasMore: false, nextOffset: null }),
    })
    await expect(source.poll()).rejects.toThrow(/GrowthBook.*features\.archived/)
  })

  it('throws with the status when the API refuses', async () => {
    const source = growthbookSource({
      token: 'bad',
      fetch: async () => new Response('{"message":"Unauthorized"}', { status: 401 }),
    })
    await expect(source.poll()).rejects.toThrow(/401/)
  })
})
