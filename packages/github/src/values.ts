// Millwork values for the answers of GitHub (rebuild WI-6, DEC-9). A loader of the page reads
// an answer with `readValue`. The GitHub client does not, because on the desktop it runs in the
// main process, and IPC sends only JSON.
//
// Each value class names each field of its wire interface: the type of `defineValue<W>` refuses
// a class with a field too few, or a field of another type. A list of nodes is forgiving: Kiln
// drops a node that it cannot read, counts it, and shows the others (FR-8). Each other field is
// strict: a bad field outside a list refuses the whole answer.
//
// Millwork values: https://ember-workbench.dev/millwork/ (the JSON form of `value`, Millwork 1.1.1).
import {
  arrayOf,
  defineCodec,
  nullable,
  parseWith,
  reportInvalid,
  value,
  type FieldInput,
  type InvalidReport,
} from '@millwork-ts/core'

type AnyCodec = Exclude<FieldInput['codec'], string | undefined>

/** The read type of a wire type: each object and each list is read-only. */
export type Read<T> = T extends readonly (infer Item)[]
  ? readonly Read<Item>[]
  : T extends object
    ? { readonly [K in keyof T]: Read<T[K]> }
    : T

/** One field of a value class. `T` is its read type. */
export interface Field<T> {
  readonly codec: AnyCodec
  readonly optional: boolean
  /** Only the type checker reads it. It makes `Field` invariant in `T`. */
  readonly type?: (value: T) => T
}

/** A value class of a wire type. */
export interface ValueClass<W> {
  readonly type: string
  readonly codec: AnyCodec
  fromRaw(raw: unknown): Read<W>
}

/** A field for each key of the wire type, of the read type of that key. */
export type FieldsOf<W> = { readonly [K in keyof Required<W>]: Field<Read<W[K]>> }

const field = <T>(codec: unknown, optional = false): Field<T> => ({
  codec: codec as AnyCodec,
  optional,
})

/* The drops of one read --------------------------------------------------------------------- */

interface Collector {
  readonly dropped: InvalidReport[]
  readonly seen: WeakSet<object>
}

let active: Collector | null = null

function collect<T>(read: () => T): { result: T; dropped: InvalidReport[] } {
  const previous = active
  const collector: Collector = { dropped: [], seen: new WeakSet() }
  active = collector
  try {
    return { result: read(), dropped: collector.dropped }
  } finally {
    active = previous
  }
}

/** The reason of a Millwork error, with the path of the field: "viewer.login: required". */
function reasonOf(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).replaceAll(
    '[millwork] ',
    '',
  )
  const parts = text.split(': ')
  const reason = parts.pop() ?? text
  return parts.length > 0 ? `${parts.join('.')}: ${reason}` : reason
}

/** GitHub gave an answer that Kiln cannot read. */
export class UnreadableAnswer extends Error {
  override name = 'UnreadableAnswer'
  /** The field and the reason, for example "viewer.login: required". */
  readonly reason: string
  constructor(reason: string) {
    super(`Kiln cannot read the answer of GitHub: ${reason}.`)
    this.reason = reason
  }
}

/**
 * Reads a raw answer as a value. `dropped` has one report for each node that Kiln dropped. It
 * throws `UnreadableAnswer` when a field outside the lists is bad.
 */
export function readValue<W>(
  cls: ValueClass<W>,
  raw: unknown,
): { value: Read<W>; dropped: readonly InvalidReport[] } {
  const { result, dropped } = collect(() => {
    try {
      return parseWith(cls.codec, raw as never) as Read<W>
    } catch (error) {
      throw new UnreadableAnswer(raw === null || raw === undefined ? 'no answer' : reasonOf(error))
    }
  })
  return { value: result, dropped }
}

/* The fields -------------------------------------------------------------------------------- */

function primitive<T>(name: string, test: (raw: unknown) => raw is T) {
  return defineCodec<T, T>({
    name,
    isValue: test,
    parse(raw) {
      if (!test(raw)) throw new TypeError(`not a ${name}`)
      return raw
    },
    format: raw => raw,
  })
}

const TEXT = primitive('string', (raw): raw is string => typeof raw === 'string')
const NUMBER = primitive(
  'number',
  (raw): raw is number => typeof raw === 'number' && Number.isFinite(raw),
)
const BOOLEAN = primitive('boolean', (raw): raw is boolean => typeof raw === 'boolean')

const HTTPS_URL = defineCodec<string, string>({
  name: 'https URL',
  isValue: (raw): raw is string => typeof raw === 'string',
  parse(raw) {
    let url: URL | null = null
    try {
      url = new URL(raw)
    } catch {
      // Not a URL: the check below refuses it.
    }
    if (typeof raw !== 'string' || url?.protocol !== 'https:')
      throw new TypeError('not an https URL')
    return raw
  },
  format: raw => raw,
})

/** A string. The type of the wire can be a union of strings, such as an enum of GitHub. */
export const text = <T extends string = string>(): Field<T> => field(TEXT)
export const num = <T extends number = number>(): Field<T> => field(NUMBER)
export const bool = (): Field<boolean> => field(BOOLEAN)
/**
 * Any JSON value, not null. The caller checks it after the read, for example a field of an edit
 * that the checks of the team document read.
 */
export const anyJson = (): Field<unknown> =>
  field(primitive('JSON value', (raw): raw is unknown => raw !== null && raw !== undefined))
/** A link that Kiln opens: only https. */
export const httpsUrl = (): Field<string> => field(HTTPS_URL)

/** A string that passes `test`, for example a hex colour. `name` says what the value must be. */
export const textWhere = (name: string, test: (raw: string) => boolean): Field<string> =>
  field(
    defineCodec<string, string>({
      name,
      isValue: (raw): raw is string => typeof raw === 'string' && test(raw),
      parse(raw) {
        if (typeof raw !== 'string' || !test(raw)) throw new TypeError(`not ${name}`)
        return raw
      },
      format: raw => raw,
    }),
  )

/** A field that GitHub sends as null. */
export const orNull = <T>(of: Field<T>): Field<T | null> => field(nullable(of.codec), true)
/** A field that can be missing. Null reads as missing. */
export const orMissing = <T>(of: Field<T>): Field<T | undefined> => field(of.codec, true)
/** A field that can be null or missing: Kiln keeps the difference (FR-5). */
export const orNullOrMissing = <T>(of: Field<T>): Field<T | null | undefined> =>
  field(nullable(of.codec), true)

/** A nested object. */
export const one = <W>(cls: ValueClass<W>): Field<Read<W>> => field(cls.codec)

/** A list of strings or numbers. One bad item refuses the list. */
export const list = <T>(of: Field<T>): Field<readonly T[]> => field(arrayOf(of.codec))

/* The forgiving lists ----------------------------------------------------------------------- */

interface Memo<T> {
  readonly result: T
  readonly dropped: readonly InvalidReport[]
}

/** Reads one item strictly. A bad item gives a report and undefined; a null item, undefined. */
function readItem(codec: AnyCodec, raw: unknown, dropped: InvalidReport[]): unknown {
  if (raw === null || raw === undefined) return undefined
  try {
    return parseWith(codec, raw as never)
  } catch (error) {
    const report = { codec: codec.name, raw, error: new TypeError(reasonOf(error)) }
    dropped.push(report)
    reportInvalid(report)
    return undefined
  }
}

/**
 * A codec that reads each item of a list or a record and drops the bad ones. Millwork reads a
 * field again on each check, so the result of each raw list is kept. Each read counts the drops
 * of each raw list one time, also when two reads get the same raw answer.
 */
function forgiving<Raw extends object, T>(
  name: string,
  isRaw: (raw: unknown) => raw is Raw,
  read: (raw: Raw, dropped: InvalidReport[]) => T,
): AnyCodec {
  const memo = new WeakMap<object, Memo<T>>()
  return defineCodec<Raw, T>({
    name,
    isValue: (input): input is T => typeof input === 'object' && input !== null,
    parse(raw) {
      if (!isRaw(raw)) throw new TypeError(`not ${name}`)
      let hit = memo.get(raw)
      if (!hit) {
        const { result, dropped } = collect(() => {
          const own: InvalidReport[] = []
          const result = read(raw, own)
          active!.dropped.push(...own)
          return result
        })
        hit = { result, dropped }
        memo.set(raw, hit)
      }
      if (active && !active.seen.has(raw)) {
        active.seen.add(raw)
        active.dropped.push(...hit.dropped)
      }
      return hit.result
    },
    format: () => {
      throw new TypeError(`Kiln does not write ${name}`)
    },
  }) as AnyCodec
}

const isList = (raw: unknown): raw is unknown[] => Array.isArray(raw)
const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)
const isEmpty = (raw: unknown) => isRecord(raw) && Object.keys(raw).length === 0
const known = <T>(item: T | undefined): item is T => item !== undefined

/** The nodes of a connection. Kiln drops a bad node with one report, and a null node. */
export const nodes = <T>(of: Field<T>): Field<readonly T[]> =>
  field(
    forgiving('a list', isList, (raw, dropped) =>
      raw.map(item => readItem(of.codec, item, dropped)).filter(known),
    ),
  )

/**
 * The nodes of a search. A result that is not a pull request is an empty object: Kiln keeps it
 * with no report, and the mappers leave it out.
 */
export const searchNodes = <T>(of: Field<T>): Field<readonly (T | Read<Record<string, never>>)[]> =>
  field(
    forgiving('a list', isList, (raw, dropped) =>
      raw
        .map(item => (isEmpty(item) ? Object.freeze({}) : readItem(of.codec, item, dropped)))
        .filter(known),
    ),
  )

/** A record of entries. Kiln drops a bad entry with one report. */
export const entries = <T>(of: Field<T>): Field<Readonly<Record<string, T>>> =>
  field(
    forgiving('an object', isRecord, (raw, dropped) => {
      const out: Record<string, unknown> = {}
      for (const [key, item] of Object.entries(raw)) {
        const read = readItem(of.codec, item, dropped)
        if (read !== undefined) out[key] = read
      }
      return out
    }),
  )

/** A node of a union. Its `__typename` selects the value class. Use it in `nodes`. */
export function poly<U extends { __typename: string }>(classes: {
  readonly [K in U['__typename']]: ValueClass<Extract<U, { __typename: K }>>
}): Field<Read<U>> {
  const byType = classes as Readonly<Record<string, ValueClass<unknown>>>
  return field(
    defineCodec<Record<string, unknown>, unknown>({
      name: 'a node of a union',
      isValue: (input): input is unknown => typeof input === 'object' && input !== null,
      parse(raw) {
        const typename = String(raw.__typename)
        const cls = Object.hasOwn(byType, typename) ? byType[typename] : undefined
        if (!cls) throw new TypeError(`unknown __typename ${typename}`)
        return parseWith(cls.codec, raw as never)
      },
      format: () => {
        throw new TypeError('Kiln does not write a node of a union')
      },
    }),
  )
}

/* The value classes ------------------------------------------------------------------------- */

/** A value class of the wire type `W`, with a field for each key of `W`. */
export function defineValue<W>(type: string, fields: FieldsOf<W>): ValueClass<W> {
  const input = Object.entries(fields as Record<string, Field<unknown>>).map(([name, of]) => ({
    name,
    codec: of.codec,
    optional: of.optional,
  }))
  return value({ type: `kiln-${type}`, fields: input }) as unknown as ValueClass<W>
}
