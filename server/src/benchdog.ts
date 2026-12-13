// The admin API of Benchdog, as the Kiln server calls it (Kiln Tracker WI-6). The token stays
// on the server. The routes are those of `createAdminApi` in `@benchdog-ts/admin-api` 0.5.0
// (packages/admin-api/src/index.ts of ember-workbench/benchdog): GET /environments, GET and PUT
// /environments/{env}/flags/{key}, POST .../kill and GET /environments/{env}/audit.
// The calls are by hand because Benchdog 0.5.0 ships no client for its admin API
// (`@benchdog-ts/client` reads only the client payload). Millwork values check each answer.
import type { AuditEntry, Flag, FlagSet } from '@benchdog-ts/core'
import type { MetricSample } from '@kiln/flags/metrics'
import { defineCodec } from '@millwork-ts/core'
import {
  UnreadableAnswer,
  bool,
  defineValue,
  entries,
  list,
  num,
  one,
  orMissing,
  orNullOrMissing,
  readValue,
  text,
  type Field,
  type ValueClass,
} from '@kiln/github'

/** A JSON object that Kiln keeps as it is, such as the flag in an audit entry. */
const OBJECT = defineCodec<object, object>({
  name: 'object',
  isValue: (raw): raw is object => typeof raw === 'object' && raw !== null && !Array.isArray(raw),
  parse(raw: unknown) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
      throw new TypeError('not an object')
    return raw
  },
  format: raw => raw,
})
const object = (): Field<object> => ({ codec: OBJECT as Field<object>['codec'], optional: false })

// Millwork values of the fields that Kiln reads. Kiln checks each answer with them, and keeps the
// raw flag, so a PUT sends back each field that Kiln does not read.
const EnvironmentsValue = defineValue<{ environments: { name: string }[] }>(
  'benchdog-environments',
  {
    environments: list(
      one(defineValue<{ name: string }>('benchdog-environment', { name: text() })),
    ),
  },
)
const GatesValue = defineValue<{
  boolean?: boolean
  percentageOfActors?: number
  groups?: string[]
  actors?: string[]
}>('benchdog-gates', {
  boolean: orMissing(bool()),
  percentageOfActors: orMissing(num()),
  groups: orMissing(list(text())),
  actors: orMissing(list(text())),
})
const FlagValue = defineValue<{
  key: string
  enabled?: boolean
  offVariation?: string
  gates?: object
  fallthrough?: object
}>('benchdog-flag', {
  key: text(),
  enabled: orMissing(bool()),
  offVariation: orMissing(text()),
  gates: orMissing(one(GatesValue)) as unknown as Field<object | undefined>,
  fallthrough: orMissing(object()),
})
const FlagSetValue = defineValue<{ flags: Record<string, object> }>('benchdog-flag-set', {
  flags: entries(one(FlagValue)) as unknown as Field<Readonly<Record<string, object>>>,
})
export interface AuditEntryWire {
  seq?: number
  action: string
  at: string
  environment: string
  flag?: string
  reason?: string
  actor: { id: string; name?: string }
  before?: object | null
  after?: object | null
}
/** One entry of the audit log, from GET .../audit or from the webhook sink (WI-18). */
export const AuditEntryValue = defineValue<AuditEntryWire>('benchdog-audit-entry', {
  seq: orMissing(num()),
  action: text(),
  at: text(),
  environment: text(),
  flag: orMissing(text()),
  reason: orMissing(text()),
  actor: one(
    defineValue<{ id: string; name?: string }>('benchdog-actor', {
      id: text(),
      name: orMissing(text()),
    }),
  ),
  before: orNullOrMissing(object()),
  after: orNullOrMissing(object()),
})
const AuditValue = defineValue<{ entries: AuditEntryWire[] }>('benchdog-audit', {
  entries: list(one(AuditEntryValue)),
})

/** Checks a raw answer with its value, or throws a 502 that names the bad field. */
function check<W>(cls: ValueClass<W>, raw: unknown) {
  try {
    return readValue(cls, raw).value
  } catch (error) {
    if (error instanceof UnreadableAnswer)
      throw new BenchdogError(`Kiln cannot read the answer of Benchdog: ${error.reason}`, 502)
    throw error
  }
}

export class BenchdogError extends Error {
  override name = 'BenchdogError'
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export interface BenchdogAdminOptions {
  /** KILN_BENCHDOG_URL: the base path of the admin API, such as `https://x.dev/benchdog/api`. */
  url: string
  token: string
  fetch: typeof globalThis.fetch
}

export type BenchdogAdmin = ReturnType<typeof benchdogAdmin>

export function benchdogAdmin(options: BenchdogAdminOptions) {
  const base = options.url.replace(/\/+$/, '')
  const path = (...parts: string[]) => parts.map(encodeURIComponent).join('/')

  async function call(
    method: string,
    route: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    let response: Response
    try {
      response = await options.fetch(`${base}${route}`, {
        method,
        headers: {
          authorization: `Bearer ${options.token}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
    } catch {
      throw new BenchdogError('Benchdog did not answer', 502)
    }
    if (response.status === 404) throw new BenchdogError('Benchdog has no such flag', 404)
    if (!response.ok) throw new BenchdogError(`Benchdog answered ${response.status}`, 502)
    return response
  }

  /** The raw JSON of an answer, after the check of its value. */
  const read = async <T>(response: Response, cls: ValueClass<never>): Promise<T> => {
    const raw: unknown = await response.json().catch(() => null)
    check(cls as ValueClass<unknown>, raw)
    return raw as T
  }

  return {
    async environments(): Promise<string[]> {
      const body = await read<{ environments: { name: string }[] }>(
        await call('GET', '/environments'),
        EnvironmentsValue as never,
      )
      return body.environments.map(environment => environment.name)
    },
    async flags(env: string): Promise<FlagSet> {
      const response = await call('GET', `/environments/${path(env)}/flags`)
      const raw: unknown = await response.json().catch(() => null)
      // A flag that Kiln cannot read is dropped from the set, as a bad node of a GitHub list.
      const read = check(FlagSetValue, raw) as { flags: Readonly<Record<string, object>> }
      const flags = (raw as FlagSet).flags
      return {
        ...(raw as FlagSet),
        flags: Object.fromEntries(Object.keys(read.flags).map(key => [key, flags[key]!])),
      }
    },
    /** The flag, and the ETag of its flag set for the If-Match of a change. */
    async flag(env: string, key: string): Promise<{ flag: Flag; etag: string | null }> {
      const response = await call('GET', `/environments/${path(env)}/flags/${path(key)}`)
      return {
        flag: await read<Flag>(response, FlagValue as never),
        etag: response.headers.get('etag'),
      }
    },
    /** The last entries of the audit log, newest first. */
    async audit(env: string, limit = 500): Promise<AuditEntry[]> {
      const body = await read<{ entries: AuditEntry[] }>(
        await call('GET', `/environments/${path(env)}/audit?limit=${limit}`),
        AuditValue as never,
      )
      return body.entries
    },
    async put(env: string, flag: Flag, etag: string | null, reason: string): Promise<void> {
      await call(
        'PUT',
        `/environments/${path(env)}/flags/${path(flag.key)}`,
        { flag, reason },
        etag ? { 'if-match': etag } : {},
      )
    },
    /** POST /metrics (Benchdog PR #136): the samples of the guards of the rollouts. */
    async metrics(environment: string, samples: readonly MetricSample[]): Promise<void> {
      await call('POST', '/metrics', { environment, samples })
    },
    async kill(env: string, key: string, reason: string): Promise<void> {
      await call('POST', `/environments/${path(env)}/flags/${path(key)}/kill`, { reason })
    },
  }
}
