// Waffle (django-waffle): the flags, switches and samples of a Django app. Waffle keeps no history,
// so Kiln polls the three tables and makes the events from the changes (`SnapshotHistory`).
// The fields are those of `waffle/models.py` in django-waffle
// (https://github.com/django-waffle/django-waffle/blob/master/waffle/models.py).
import { defineCodec } from '@millwork-ts/core'
import {
  UnreadableAnswer,
  bool,
  defineValue,
  list,
  one,
  orNull,
  readValue,
  text,
  type Field,
} from '@kiln/github'
import { snapshotSource, type PolledSource } from './polled.ts'
import { FlagSourceKind } from './source.ts'
import type { Exposures, SnapshotHistory } from './snapshots.ts'

/** A row of `waffle_flag`. */
export interface WaffleFlagRow {
  name: string
  /** Yes: on for all. No: off for all. Null (Unknown): the other fields decide. */
  everyone: boolean | null
  /** From 0 to 100, or null. */
  percent: number | null
}

export interface WaffleSwitchRow {
  name: string
  active: boolean
}

export interface WaffleSampleRow {
  name: string
  percent: number
}

export interface WaffleTables {
  flags: WaffleFlagRow[]
  switches: WaffleSwitchRow[]
  samples: WaffleSampleRow[]
}

/** A Django DecimalField: Postgres and JSON send it as a string, such as "25.0", or a number. */
const DECIMAL = defineCodec<string | number, number>({
  name: 'decimal number',
  isValue: (raw): raw is number => typeof raw === 'number',
  parse(raw: unknown) {
    const number = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
    if (typeof number !== 'number' || !Number.isFinite(number)) throw new TypeError('not a number')
    return number
  },
  format: number => number,
})
const decimal = (): Field<number> => ({ codec: DECIMAL as Field<number>['codec'], optional: false })

// Millwork values: each row and each table is checked, as Kiln checks the answers of GitHub.
const FlagRowValue = defineValue<WaffleFlagRow>('waffle-flag', {
  name: text(),
  everyone: orNull(bool()),
  percent: orNull(decimal()),
})
const SwitchRowValue = defineValue<WaffleSwitchRow>('waffle-switch', {
  name: text(),
  active: bool(),
})
const SampleRowValue = defineValue<WaffleSampleRow>('waffle-sample', {
  name: text(),
  percent: decimal(),
})
const TablesValue = defineValue<WaffleTables>('waffle-tables', {
  flags: list(one(FlagRowValue)),
  switches: list(one(SwitchRowValue)),
  samples: list(one(SampleRowValue)),
})

/** Reads the raw tables as Millwork values, or throws with the field that Waffle sent wrong. */
export function readWaffleTables(raw: unknown): WaffleTables {
  try {
    return readValue(TablesValue, raw).value as WaffleTables
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new Error(`Kiln cannot read the answer of Waffle: ${error.reason}.`, { cause: error })
    throw error
  }
}

const share = (percent: number | null) =>
  percent === null ? 0 : Math.min(1, Math.max(0, percent / 100))

/**
 * The exposure of each flag, switch and sample, keyed `flag:`, `switch:` and `sample:`, because
 * Waffle lets the three have the same name. Testing, staff, superusers, groups and users are
 * named people, so they do not count, as for Benchdog.
 */
export function waffleExposures(tables: WaffleTables): Exposures {
  const exposures = new Map<string, number>()
  for (const flag of tables.flags) {
    exposures.set(
      `flag:${flag.name}`,
      flag.everyone === null ? share(flag.percent) : +flag.everyone,
    )
  }
  for (const item of tables.switches) exposures.set(`switch:${item.name}`, item.active ? 1 : 0)
  for (const sample of tables.samples) exposures.set(`sample:${sample.name}`, share(sample.percent))
  return exposures
}

export interface WafflePostgresOptions {
  /** Runs one SQL query with a read-only role on the database of the Django app. */
  query: (sql: string) => Promise<unknown[]>
  /** The tables of custom models (`WAFFLE_FLAG_MODEL` and the others). */
  tables?: Partial<Record<keyof WaffleTables, string>>
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/

/** Reads the Waffle tables from the database of the Django app. */
export function wafflePostgres(options: WafflePostgresOptions): () => Promise<WaffleTables> {
  const names = {
    flags: 'waffle_flag',
    switches: 'waffle_switch',
    samples: 'waffle_sample',
    ...options.tables,
  }
  for (const name of Object.values(names)) {
    if (!IDENTIFIER.test(name)) throw new Error(`Not a table name: ${name}`)
  }
  return async () =>
    readWaffleTables({
      flags: await options.query(`select name, everyone, percent from ${names.flags}`),
      switches: await options.query(`select name, active from ${names.switches}`),
      samples: await options.query(`select name, percent from ${names.samples}`),
    })
}

export interface WaffleHttpOptions {
  /** The URL of the Kiln view in the Django app (see the guide page Flag sources). */
  url: string
  token: string
  fetch?: typeof fetch
}

/** Reads the Waffle tables from a small JSON view in the Django app, with a bearer token. */
export function waffleHttp(options: WaffleHttpOptions): () => Promise<WaffleTables> {
  const get = options.fetch ?? fetch
  return async () => {
    const response = await get(options.url, {
      headers: { authorization: `Bearer ${options.token}`, accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`The Waffle view answered ${response.status}`)
    return readWaffleTables(await response.json())
  }
}

export interface WaffleSourceOptions {
  read: () => Promise<WaffleTables>
  now?: () => number
  /** The saved state of an earlier run. */
  history?: SnapshotHistory
}

export function waffleSource(options: WaffleSourceOptions): PolledSource {
  return snapshotSource({
    kind: FlagSourceKind.Waffle,
    read: async () => waffleExposures(await options.read()),
    now: options.now,
    history: options.history,
  })
}
