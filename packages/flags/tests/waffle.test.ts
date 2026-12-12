import { describe, expect, it } from 'vitest'
import {
  FlagSourceKind,
  readWaffleTables,
  waffleExposures,
  waffleHttp,
  wafflePostgres,
  waffleSource,
} from '@kiln/flags'

/** The one item of a list, or a throw. */
const only = <T>(list: readonly T[]): T => {
  if (list.length !== 1) throw new Error(`Expected 1 item, got ${list.length}`)
  return list[0] as T
}

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 11, 1)

// The rows of the three Waffle tables, as the Waffle models of django-waffle 5 store them.
const tables = {
  flags: [
    { name: 'checkout.v2', everyone: null, percent: '25.0' },
    { name: 'beta.only', everyone: null, percent: null },
    { name: 'search.fast', everyone: true, percent: null },
    { name: 'old.header', everyone: false, percent: '50.0' },
  ],
  switches: [
    { name: 'maintenance', active: false },
    { name: 'new.footer', active: true },
  ],
  samples: [{ name: 'log.sample', percent: '12.5' }],
}

describe('waffleExposures', () => {
  it('gives the share of the users that get each flag, switch and sample', () => {
    expect(Object.fromEntries(waffleExposures(readWaffleTables(tables)))).toEqual({
      'flag:checkout.v2': 0.25,
      // Testing, staff, superusers, groups and users are named people: they do not count.
      'flag:beta.only': 0,
      'flag:search.fast': 1,
      // Everyone No turns the flag off for all users, whatever the percent.
      'flag:old.header': 0,
      'switch:maintenance': 0,
      'switch:new.footer': 1,
      'sample:log.sample': 0.125,
    })
  })
})

describe('wafflePostgres', () => {
  it('reads the three tables with a read-only query function', async () => {
    const asked: string[] = []
    const read = wafflePostgres({
      query: async (sql: string) => {
        asked.push(sql)
        if (sql.includes('waffle_flag')) return tables.flags
        if (sql.includes('waffle_switch')) return tables.switches
        return tables.samples
      },
    })
    expect(waffleExposures(await read())).toEqual(waffleExposures(readWaffleTables(tables)))
    expect((await read()).flags[0]?.percent).toBe(25)
    expect(asked.slice(0, 3)).toEqual([
      'select name, everyone, percent from waffle_flag',
      'select name, active from waffle_switch',
      'select name, percent from waffle_sample',
    ])
  })

  it('reads custom models with other table names', async () => {
    const asked: string[] = []
    const read = wafflePostgres({
      query: async (sql: string) => (asked.push(sql), []),
      tables: { flags: 'app_flag' },
    })
    await read()
    expect(asked[0]).toBe('select name, everyone, percent from app_flag')
  })

  it('refuses a table name that is not a plain identifier', () => {
    expect(() =>
      wafflePostgres({ query: async () => [], tables: { flags: 'x; drop table y' } }),
    ).toThrow(/table name/)
  })
})

describe('waffleHttp', () => {
  it('reads the JSON of the Kiln view in the Django app, with the token', async () => {
    let request: Request | undefined
    const read = waffleHttp({
      url: 'https://app.example.com/kiln/waffle/',
      token: 'secret',
      fetch: async (input, init) => {
        request = new Request(input, init)
        return Response.json(tables)
      },
    })
    expect(waffleExposures(await read())).toEqual(waffleExposures(readWaffleTables(tables)))
    expect(request?.headers.get('authorization')).toBe('Bearer secret')
  })

  it('throws with the status when the view refuses', async () => {
    const read = waffleHttp({
      url: 'https://app.example.com/kiln/waffle/',
      token: 'bad',
      fetch: async () => new Response('no', { status: 403 }),
    })
    await expect(read()).rejects.toThrow(/403/)
  })
})

describe('waffleSource', () => {
  it('polls the tables and gives the history of each flag from the changes', async () => {
    let now = T0
    let percent = '5.0'
    const source = waffleSource({
      read: async () =>
        readWaffleTables({
          flags: [{ name: 'checkout.v2', everyone: null, percent }],
          switches: [],
          samples: [],
        }),
      now: () => now,
    })
    expect(source.kind).toBe(FlagSourceKind.Waffle)
    await source.poll()
    now += HOUR
    percent = '100.0'
    await source.poll()
    now += 25 * HOUR
    const flag = only(await source.histories())
    expect(flag.key).toBe('flag:checkout.v2')
    expect(flag.fromStart).toBe(false)
    expect(flag.events.map(event => event.kind.value)).toEqual(['step', 'step', 'completed'])
  })
})

describe('the answers of Waffle', () => {
  it('refuses a row that Kiln cannot read, and names Waffle', async () => {
    const read = waffleHttp({
      url: 'https://app.example.com/kiln/waffle/',
      token: 't',
      fetch: async () => Response.json({ flags: [{ name: 7 }], switches: [], samples: [] }),
    })
    await expect(read()).rejects.toThrow(/Waffle.*flags/)
  })

  it('refuses a percent that is not a number', async () => {
    const read = wafflePostgres({
      query: async sql => (sql.includes('waffle_sample') ? [{ name: 's', percent: 'lots' }] : []),
    })
    await expect(read()).rejects.toThrow(/Waffle/)
  })
})
