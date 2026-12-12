import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CycleStage, featureCycle, type CycleEvent } from '@kiln/tracker'
import { FlagSourceKind } from '@kiln/flags'
import { vercelExposure, vercelFlagsSource, type VercelFlagData } from '../src/vercel-flags.ts'

// The fixtures have the shape of the 200 answers in the OpenAPI document of Vercel
// (https://openapi.vercel.sh/): list flags and list flag versions
// (https://vercel.com/docs/rest-api/feature-flags/list-flag-versions). The example answers of the
// docs have only placeholders ("string", "123"), so the values here are made up.
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`fixtures/vercel-flags/${name}.json`, import.meta.url), 'utf8'))

const HOUR = 3_600_000
const DAY = 24 * HOUR
const T0 = Date.UTC(2026, 10, 1)

const kinds = (events: readonly CycleEvent[]) =>
  events.map(event => [event.kind.value, (event.at - T0) / HOUR, event.exposure])

/** A fake API: each path and cursor gives one fixture. It records each URL. */
function fakeApi(answers: Record<string, string>) {
  const asked: URL[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    asked.push(url)
    if (request.headers.get('authorization') !== 'Bearer vercel-token') {
      return new Response('{}', { status: 401 })
    }
    const key = [url.pathname, url.searchParams.get('state'), url.searchParams.get('cursor')]
      .filter(Boolean)
      .join(' ')
    const name = answers[key]
    return name ? Response.json(fixture(name)) : new Response('{}', { status: 404 })
  }
  return { asked, fetch }
}

const FLAGS = '/v1/projects/prj_kiln/feature-flags/flags'
const answers = {
  [`${FLAGS} active`]: 'flags-active-1',
  [`${FLAGS} active cursor_flags_2`]: 'flags-active-2',
  [`${FLAGS} archived`]: 'flags-archived',
  [`${FLAGS}/flag_checkout/versions`]: 'versions-checkout-1',
  [`${FLAGS}/flag_checkout/versions cursor_versions_2`]: 'versions-checkout-2',
  [`${FLAGS}/flag_search/versions`]: 'versions-search',
  [`${FLAGS}/flag_banner/versions`]: 'versions-banner',
}

const source = (fetch: typeof globalThis.fetch, now = T0 + 5 * DAY) =>
  vercelFlagsSource({
    token: 'vercel-token',
    project: 'prj_kiln',
    team: 'team_kiln',
    fetch,
    now: () => now,
  })

const variants = [
  { id: 'off', value: false },
  { id: 'on', value: true },
]
const base = { type: 'entity', kind: 'user', attribute: 'id' } as const
const flagWith = (production: Record<string, unknown>, more: Partial<VercelFlagData> = {}) =>
  ({
    variants,
    environments: {
      production: {
        active: true,
        pausedOutcome: { type: 'variant', variantId: 'off' },
        rules: [],
        fallthrough: { type: 'variant', variantId: 'on' },
        ...production,
      },
    },
    ...more,
  }) as VercelFlagData

describe('vercelExposure', () => {
  it('gives 0 for a flag that is off, whatever it serves', () => {
    expect(vercelExposure(flagWith({ active: false }), 'production', T0)).toBe(0)
  })

  it('gives 1 when all users get a variant that is not the off variant', () => {
    expect(vercelExposure(flagWith({}), 'production', T0)).toBe(1)
    const off = flagWith({ fallthrough: { type: 'variant', variantId: 'off' } })
    expect(vercelExposure(off, 'production', T0)).toBe(0)
  })

  it('gives the share of the weights that are not the off variant for a split', () => {
    const split = { type: 'split', base, defaultVariantId: 'off', weights: { off: 3, on: 1 } }
    expect(vercelExposure(flagWith({ fallthrough: split }), 'production', T0)).toBe(0.25)
  })

  it('does not count the rules for segments or named users, nor the targets', () => {
    const flag = flagWith({
      fallthrough: { type: 'variant', variantId: 'off' },
      rules: [
        {
          id: 'rule_staff',
          conditions: [
            {
              lhs: { type: 'entity', kind: 'user', attribute: 'email' },
              cmp: 'endsWith',
              rhs: '@kiln.dev',
            },
          ],
          outcome: { type: 'variant', variantId: 'on' },
        },
      ],
      targets: { on: { user: { id: [{ value: 'user_1' }] } } },
    })
    expect(vercelExposure(flag, 'production', T0)).toBe(0)
  })

  it('counts a rule with no condition: it is for all users', () => {
    const flag = flagWith({
      fallthrough: { type: 'variant', variantId: 'off' },
      rules: [{ id: 'rule_all', conditions: [], outcome: { type: 'variant', variantId: 'on' } }],
    })
    expect(vercelExposure(flag, 'production', T0)).toBe(1)
  })

  it('reads the stage of a progressive rollout at the time', () => {
    const rollout = {
      type: 'rollout',
      base,
      startTimestamp: T0,
      rollFromVariantId: 'off',
      rollToVariantId: 'on',
      defaultVariantId: 'off',
      finalPromille: 50_000,
      slots: [{ durationMs: HOUR, promille: 10_000 }],
    }
    const flag = flagWith({ fallthrough: rollout })
    expect(vercelExposure(flag, 'production', T0 - 1)).toBe(0)
    expect(vercelExposure(flag, 'production', T0)).toBe(0.1)
    expect(vercelExposure(flag, 'production', T0 + HOUR)).toBe(0.5)
  })

  it('reads the environment that production reuses', () => {
    const flag = flagWith({
      fallthrough: { type: 'variant', variantId: 'off' },
      reuse: { active: true, environment: 'preview' },
    })
    flag.environments.preview = {
      ...flag.environments.production!,
      reuse: undefined,
      fallthrough: { type: 'variant', variantId: 'on' },
    }
    expect(vercelExposure(flag, 'production', T0)).toBe(1)
  })

  it('takes the false variant of a boolean flag as the off variant', () => {
    const flag = flagWith({
      pausedOutcome: undefined,
      fallthrough: { type: 'variant', variantId: 'off' },
    })
    expect(vercelExposure(flag, 'production', T0)).toBe(0)
  })
})

describe('vercelFlagsSource', () => {
  it('maps the versions of each flag in production to cycle events, from the start', async () => {
    const api = fakeApi(answers)
    const flags = source(api.fetch)
    expect(flags.kind).toBe(FlagSourceKind.VercelFlags)
    const histories = await flags.histories()
    expect(histories.map(history => [history.key, history.fromStart])).toEqual([
      ['redesigned-checkout', true],
      ['new-search', true],
      ['old-banner', true],
    ])
    const [checkout, search, banner] = histories.map(history => kinds(history.events))
    // Each stage of the rollout is a step. The version of day 2 changes only preview.
    expect(checkout).toEqual([
      ['step', 24, 0.05],
      ['step', 30, 0.25],
      ['step', 42, 1],
      ['completed', 66, undefined],
    ])
    // The segment rule does not count. The flag goes off from 25%: a kill.
    expect(search).toEqual([
      ['step', 0, 0.25],
      ['killed', 24, 0],
    ])
    expect(banner).toEqual([
      ['step', 0, 1],
      ['completed', 24, undefined],
      ['removed', 72, undefined],
    ])
    expect(featureCycle(histories[0]!.events).stage).toBe(CycleStage.Live)
  })

  it('reads each page, with the token and the team', async () => {
    const api = fakeApi(answers)
    await source(api.fetch).histories()
    expect(api.asked.map(url => url.searchParams.get('cursor'))).toContain('cursor_versions_2')
    expect(api.asked.every(url => url.searchParams.get('teamId') === 'team_kiln')).toBe(true)
    expect(api.asked.every(url => url.origin === 'https://api.vercel.com')).toBe(true)
  })

  it('gives the rollout only the stages that started before now', async () => {
    const api = fakeApi(answers)
    const checkout = (await source(api.fetch, T0 + 26 * HOUR).histories())[0]!
    expect(kinds(checkout.events)).toEqual([['step', 24, 0.05]])
  })

  it('reads another environment when the options name it', async () => {
    const api = fakeApi(answers)
    const flags = vercelFlagsSource({
      token: 'vercel-token',
      project: 'prj_kiln',
      environment: 'preview',
      fetch: api.fetch,
      now: () => T0 + 5 * DAY,
    })
    const checkout = (await flags.histories())[0]!
    expect(kinds(checkout.events)).toEqual([
      ['step', 48, 1],
      ['completed', 72, undefined],
    ])
  })

  it('throws with the provider and the field when an answer is bad', async () => {
    const bad = structuredClone(fixture('versions-search')) as {
      versions: { data: { environments: { production: { active: unknown } } } }[]
    }
    bad.versions[0]!.data.environments.production.active = 'yes'
    const api = fakeApi(answers)
    const flags = source(async (input, init) => {
      const url = new URL(new Request(input, init).url)
      return url.pathname.endsWith('/flag_search/versions')
        ? Response.json(bad)
        : api.fetch(input, init)
    })
    await expect(flags.histories()).rejects.toThrow(
      /^Kiln cannot read the answer of Vercel Flags: .*active/,
    )
  })

  it('throws with the status when the API refuses', async () => {
    const flags = vercelFlagsSource({
      token: 'bad',
      project: 'prj_kiln',
      fetch: async () => new Response('{}', { status: 403 }),
    })
    await expect(flags.histories()).rejects.toThrow(/403/)
  })
})
