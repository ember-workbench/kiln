// The Connections settings: the installs of the Kiln GitHub App, and the flow of a remove, in one
// statechart (load, confirm, remove, error, done).
import { describe, expect, it } from 'vitest'
import { Method } from '@kiln/github'
import {
  CONNECTIONS_PATH,
  ConnectionsFlow,
  ConnectionsState,
  DemoStore,
  FakeHost,
  PWA,
  serveConnections,
  settledConnections,
  type Host,
} from '@kiln/host'
import { waitFor } from '@switchyard-ts/core'

const flowOf = (host: Host) =>
  new ConnectionsFlow({
    rest: (method, path) => host.github.rest(method, path, {}, 'joegaudet'),
    host: () => host,
  })

const settle = (flow: ConnectionsFlow) => waitFor(flow, settledConnections)

/** A PWA host with the two installs of the demo, and a Kiln server that can remove them. */
const hostWith = (store = new DemoStore()) =>
  serveConnections(new FakeHost({ capabilities: PWA }), store)

describe('ConnectionsFlow: the connections of the Kiln GitHub App', () => {
  it('loads the installs, with the count of each install of selected repositories', async () => {
    const host = hostWith()
    const flow = flowOf(host)
    expect(flow.state).toBe(ConnectionsState.Idle)
    flow.open()
    expect(flow.state).toBe(ConnectionsState.Loading)
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.Ready)
    expect(flow.connections.map(c => [c.login, c.kind, c.repositories])).toEqual([
      ['joegaudet', 'user', 3],
      ['ember-workbench', 'org', 'all'],
    ])
    expect(flow.abilities).toEqual({ server: 'ok', remove: true, disconnect: true })
    expect(host.calls.map(c => c.operation)).toEqual([
      `${Method.Get.value} /user/installations?per_page=100&page=1`,
      `${Method.Get.value} /user/installations/61001/repositories?per_page=1`,
    ])
    expect(host.serverCalls).toEqual([`GET ${CONNECTIONS_PATH}`])
  })

  it('asks for a confirm, and a cancel removes nothing', async () => {
    const host = hostWith()
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    flow.ask({ kind: 'remove', connection: flow.connections[1]! })
    expect(flow.state).toBe(ConnectionsState.Confirming)
    expect(flow.target).toEqual({ kind: 'remove', connection: flow.connections[1] })
    flow.cancel()
    expect(flow.state).toBe(ConnectionsState.Ready)
    expect(flow.target).toBeNull()
    expect(host.serverCalls).toEqual([`GET ${CONNECTIONS_PATH}`])
  })

  it('removes a connection after the confirm, and keeps the others', async () => {
    const host = hostWith()
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    flow.ask({ kind: 'remove', connection: flow.connections[1]! })
    flow.confirm()
    expect(flow.state).toBe(ConnectionsState.Removing)
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.Done)
    expect(flow.done).toEqual({
      kind: 'remove',
      connection: expect.objectContaining({ id: 61002 }),
    })
    expect(flow.connections.map(c => c.login)).toEqual(['joegaudet'])
    expect(host.serverCalls.at(-1)).toBe('POST /github/installations/61002/remove')
  })

  it('shows the error of a refused remove in the confirm, and a second try can work', async () => {
    let refuse = true
    const host = hostWith().serve('POST', '/github/installations/61001/remove', () =>
      refuse
        ? { status: 403, body: { error: 'Only an admin of ember-workbench can remove it' } }
        : { status: 200, body: { removed: 61001 } },
    )
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    flow.ask({ kind: 'remove', connection: flow.connections[0]! })
    flow.confirm()
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.RemoveFailed)
    expect(flow.error).toBe('Only an admin of ember-workbench can remove it')
    expect(flow.connections).toHaveLength(2)
    refuse = false
    flow.confirm()
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.Done)
    expect(flow.error).toBeNull()
  })

  it('disconnects Kiln, and ends in Disconnected', async () => {
    const host = hostWith()
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    flow.ask({ kind: 'disconnect' })
    flow.confirm()
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.Disconnected)
    expect(host.serverCalls.at(-1)).toBe('POST /github/disconnect')
  })

  it('fails the load when GitHub fails, and Try again loads again', async () => {
    const host = new FakeHost({ capabilities: PWA }).respond(
      `${Method.Get.value} /user/installations?per_page=100&page=1`,
      new Error('GitHub answered 403'),
    )
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.Failed)
    expect(flow.error).toBe('GitHub answered 403')
    serveConnections(host, new DemoStore())
    flow.open()
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.Ready)
  })

  it('has no remove and no disconnect with no Kiln server', async () => {
    const host = new FakeHost()
    serveConnections(host, new DemoStore(), { server: false })
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    expect(flow.abilities).toEqual({ server: 'none', remove: false, disconnect: false })
  })

  it('has no remove and no disconnect when the host has no port for them', async () => {
    const host = hostWith()
    delete host.connections
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    expect(flow.abilities).toEqual({ server: 'read-only', remove: false, disconnect: false })
  })

  it('has no remove when the server has no private key of the app', async () => {
    const host = hostWith().serve('GET', CONNECTIONS_PATH, 200, { remove: false, disconnect: true })
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    expect(flow.abilities).toEqual({ server: 'ok', remove: false, disconnect: true })
  })

  it('keeps the list when the server does not answer, with no remove', async () => {
    const host = hostWith().serve('GET', CONNECTIONS_PATH, 500, { error: 'The server failed' })
    const flow = flowOf(host)
    flow.open()
    await settle(flow)
    expect(flow.state).toBe(ConnectionsState.Ready)
    expect(flow.abilities).toEqual({ server: 'failed', remove: false, disconnect: false })
  })

  it('refuses a confirm outside of Confirming', async () => {
    const flow = flowOf(hostWith())
    flow.open()
    await settle(flow)
    expect(() => flow.confirm()).toThrow()
  })
})
