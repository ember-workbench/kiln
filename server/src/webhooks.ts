// The webhooks out of a team (Kiln Tracker FR-29, WI-26). An owner or an admin of the team adds
// an https URL, and the server gives the signing secret one time. After each pass of the room,
// the server posts each new change of state to each webhook of the team:
//
//   POST <url>
//   content-type: application/json
//   x-kiln-event: issue.state
//   x-kiln-signature: sha256=<HMAC-SHA256 of the body with the secret, as hex>
//
// The body is the Millwork value `WebhookEventValue`. A delivery with no 2xx answer goes again at
// the next pass. Two instances can send the same change at one time, so a receiver gets each
// change at least once: it reads `event` to find a second delivery. The table keeps the secret
// sealed with `KILN_WEBHOOK_KEY`, never in clear text. A write of the team does not wait for the
// deliveries: they run after the pass (`afterPass` of the tracker).
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { BlockList, isIP } from 'node:net'
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { KilnDatabase } from '@kiln/db'
import { defineValue, num, one, orNull, readValue, text } from '@kiln/github'
import type { ServerDeps } from './app.ts'
import { openToken, sealToken } from './linear.ts'
import { ADMINS_ONLY, teamParam, type Guards } from './members.ts'
import { Permission } from './policy.ts'
import { WORKSPACE } from './tracker.ts'

export interface WebhookEventWire {
  type: string
  team: string
  issue: string
  key: string | null
  event: string
  from: string | null
  to: string
  /** The time of the change, in ms since 1970. */
  at: number
  actor: { kind: string; id: string }
}
const ActorValue = defineValue<{ kind: string; id: string }>('webhook-actor', {
  kind: text(),
  id: text(),
})
/** The body of a delivery. */
export const WebhookEventValue = defineValue<WebhookEventWire>('webhook-event', {
  type: text(),
  team: text(),
  issue: text(),
  key: orNull(text()),
  event: text(),
  from: orNull(text()),
  to: text(),
  at: num(),
  actor: one(ActorValue),
})

const UrlValue = defineValue<{ url: string }>('webhook-url', { url: text() })

/** The most changes of state that one webhook gets in one pass. The rest go at the next pass. */
const BATCH = 50

/** The addresses of the server itself and of private networks: a webhook cannot point at them. */
const PRIVATE = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [
  ['::', 127],
  ['::ffff:0:0', 96],
  ['fc00::', 7],
  ['fe80::', 10],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv6')

/**
 * True for an https URL on a public host name or address. A host with no dot (a Compose service),
 * `localhost` and the names `.local`, `.internal` and `.localhost` are private.
 * shortcut: checks the URL, not the address that DNS gives at the delivery, so a public name that
 * resolves to a private address still gets a delivery. Check the address at the connect when a
 * self-hosted server has admins that the owner does not trust.
 */
const isPublicHttps = (raw: string) => {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  const family = isIP(host)
  if (family !== 0) return !PRIVATE.check(host, family === 6 ? 'ipv6' : 'ipv4')
  return host.includes('.') && !/(^|\.)(localhost|local|internal)\.?$/.test(host)
}

export function webhookRoutes(app: Hono, deps: ServerDeps, guards: Guards): void {
  app.get('/teams/:team/webhooks', async c => {
    const team = teamParam(c.req.param('team'))
    await guards.need(c, Permission.WebhookRead, ADMINS_ONLY, team)
    const rows = await deps.db
      .selectFrom('kiln_webhooks')
      .select(['id', 'url'])
      .where('team', '=', team)
      .orderBy('created_at')
      .execute()
    return c.json({ webhooks: rows })
  })

  app.post('/teams/:team/webhooks', async c => {
    const team = teamParam(c.req.param('team'))
    const by = await guards.need(c, Permission.WebhookWrite, ADMINS_ONLY, team)
    const key = deps.env.KILN_WEBHOOK_KEY
    if (!key) throw new HTTPException(503, { message: 'Set KILN_WEBHOOK_KEY on the server first' })
    let url = ''
    try {
      url = readValue(UrlValue, await c.req.json()).value.url
    } catch {
      // The check below gives the words.
    }
    if (!isPublicHttps(url) || url.length > 2000)
      throw new HTTPException(400, {
        message: 'Send { "url": "https://..." } with a public host',
      })
    const id = randomUUID()
    const secret = `whsec_${randomBytes(24).toString('base64url')}`
    await deps.db
      .insertInto('kiln_webhooks')
      .values({
        id,
        team,
        url,
        secret: sealToken(secret, key),
        created_by: by,
        created_at: new Date(deps.now()),
      })
      .execute()
    deps.log(`webhook ${team} ${id} by ${by}`)
    return c.json({ id, url, secret })
  })

  app.post('/teams/:team/webhooks/:id/remove', async c => {
    const team = teamParam(c.req.param('team'))
    await guards.need(c, Permission.WebhookWrite, ADMINS_ONLY, team)
    await deps.db
      .deleteFrom('kiln_webhooks')
      .where('team', '=', team)
      .where('id', '=', c.req.param('id'))
      .execute()
    return c.body(null, 204)
  })
}

export interface DeliverOptions {
  db: KilnDatabase
  fetch: typeof globalThis.fetch
  /** `KILN_WEBHOOK_KEY`. With no key, nothing goes out. */
  key: string | undefined
  log: (line: string) => void
}

type Hook = { id: string; url: string; secret: string; created_at: Date }

/** The changes of state of the team from the time of the hook on that it did not get. */
function pendingChanges(db: KilnDatabase, team: string, hook: Hook) {
  return db
    .selectFrom('tracker_state_changes as c')
    .leftJoin('tracker_issues as i', join =>
      join
        .onRef('i.workspace', '=', 'c.workspace')
        .onRef('i.team', '=', 'c.team')
        .onRef('i.issue', '=', 'c.issue'),
    )
    .select([
      'c.issue',
      'c.event',
      'c.from_state',
      'c.to_state',
      'c.at',
      'c.actor_kind',
      'c.actor_id',
      'i.key',
    ])
    .where('c.workspace', '=', WORKSPACE)
    .where('c.team', '=', team)
    .where('c.at', '>=', hook.created_at)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('kiln_webhook_deliveries as d')
            .select('d.event')
            .where('d.webhook', '=', hook.id)
            .whereRef('d.event', '=', 'c.event'),
        ),
      ),
    )
    .orderBy('c.at')
    .orderBy('c.event')
    .limit(BATCH)
    .execute()
}

/** The signing secret of a webhook, or null when `key` is not the key that sealed it. */
function secretOf(hook: Hook, options: DeliverOptions, key: string): string | null {
  try {
    return openToken(hook.secret, key)
  } catch {
    options.log(`webhook ${hook.id}: the server cannot open its secret`)
    return null
  }
}

/** Posts one body, signed. True for a 2xx answer. */
async function post(options: DeliverOptions, hook: Hook, secret: string, body: string) {
  const signature = createHmac('sha256', secret).update(body).digest('hex')
  try {
    const res = await options.fetch(hook.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-kiln-event': 'issue.state',
        'x-kiln-signature': `sha256=${signature}`,
      },
      body,
      // An https URL that redirects to another host gets no delivery.
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) options.log(`webhook ${hook.id}: the answer was ${res.status}`)
    return res.ok
  } catch (error) {
    options.log(`webhook ${hook.id}: ${error instanceof Error ? error.name : 'failed'}`)
    return false
  }
}

type Pending = Awaited<ReturnType<typeof pendingChanges>>[number]

/** The body of a delivery (`WebhookEventValue`). */
const bodyOf = (team: string, change: Pending): WebhookEventWire => ({
  type: 'issue.state',
  team,
  issue: change.issue,
  key: change.key ?? null,
  event: change.event,
  from: change.from_state,
  to: change.to_state,
  at: change.at.getTime(),
  actor: { kind: change.actor_kind, id: change.actor_id },
})

/** Posts the pending changes to one webhook until one fails. Gives the count of the deliveries. */
async function deliverTo(options: DeliverOptions, key: string, team: string, hook: Hook) {
  const { db } = options
  const changes = await pendingChanges(db, team, hook)
  const secret = changes.length === 0 ? null : secretOf(hook, options, key)
  if (secret === null) return 0
  let delivered = 0
  for (const change of changes) {
    // shortcut: a failed delivery goes again at each pass with no back-off; add a back-off
    // and a limit of tries when a team has a webhook that stays down.
    if (!(await post(options, hook, secret, JSON.stringify(bodyOf(team, change))))) break
    await db
      .insertInto('kiln_webhook_deliveries')
      .values({ webhook: hook.id, event: change.event, delivered_at: new Date() })
      .onConflict(conflict => conflict.columns(['webhook', 'event']).doNothing())
      .execute()
    delivered++
  }
  return delivered
}

/**
 * Posts the changes of state of the team that each webhook did not get, from the time of the
 * webhook on, the oldest first. Gives the count of the deliveries that got a 2xx answer.
 */
export function deliverWebhooks(options: DeliverOptions): (team: string) => Promise<number> {
  return async team => {
    const { db, key } = options
    if (!key) return 0
    const hooks = await db
      .selectFrom('kiln_webhooks')
      .selectAll()
      .where('team', '=', team)
      .execute()
    let delivered = 0
    for (const hook of hooks) delivered += await deliverTo(options, key, team, hook)
    return delivered
  }
}
