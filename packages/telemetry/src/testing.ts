// For tests only (the export `@kiln/telemetry/testing`). A fake OTLP/HTTP receiver on 127.0.0.1: it keeps the body of each POST by its path
// (`/v1/traces`, `/v1/logs`). The tests read what the exporters of @kiln/telemetry send.
import { createServer } from 'node:http'

export interface Receiver {
  url: string
  /** The bodies of each path, as text. */
  bodies: Map<string, string[]>
  /** All the bodies as one text, for a check that no secret went out. */
  all(): string
  /**
   * Waits until a path has a body. The log exporter of Benchdog redacts before the export, so
   * `flush()` can end before the request.
   */
  waitFor(path: string): Promise<void>
  close(): Promise<void>
}

export async function fakeReceiver(): Promise<Receiver> {
  const bodies = new Map<string, string[]>()
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const path = (req.url ?? '/').split('?')[0]!
      bodies.set(path, [...(bodies.get(path) ?? []), Buffer.concat(chunks).toString('utf8')])
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{}')
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  return {
    url: `http://127.0.0.1:${port}`,
    bodies,
    all: () => [...bodies.values()].flat().join('\n'),
    async waitFor(path) {
      for (let tries = 0; !bodies.has(path) && tries < 100; tries++)
        await new Promise(resolve => setTimeout(resolve, 10))
    },
    close: () =>
      new Promise<void>(resolve => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}

/** The OTLP JSON attributes as a plain object. */
export function attributesOf(
  list: { key: string; value: Record<string, unknown> }[] = [],
): Record<string, unknown> {
  return Object.fromEntries(list.map(({ key, value }) => [key, Object.values(value)[0]]))
}

interface OtlpSpan {
  name: string
  kind: number
  parentSpanId?: string
  traceId: string
  attributes?: { key: string; value: Record<string, unknown> }[]
  events?: { name: string; attributes?: { key: string; value: Record<string, unknown> }[] }[]
}

/** The resources and the spans of the bodies of /v1/traces. */
export function spansOf(receiver: Receiver) {
  return (receiver.bodies.get('/v1/traces') ?? []).flatMap(body => {
    const parsed = JSON.parse(body) as {
      resourceSpans: {
        resource: { attributes: { key: string; value: Record<string, unknown> }[] }
        scopeSpans: { spans: OtlpSpan[] }[]
      }[]
    }
    return parsed.resourceSpans.flatMap(({ resource, scopeSpans }) =>
      scopeSpans.flatMap(({ spans }) =>
        spans.map(span => ({
          resource: attributesOf(resource.attributes),
          ...span,
          attributes: attributesOf(span.attributes),
        })),
      ),
    )
  })
}
