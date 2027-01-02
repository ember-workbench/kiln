// The team room of the tracker in the PWA (Kiln Tracker WI-13): one Dovetail connection to the
// Kiln server, and the sync of the team document `issues` in the room `team:<KEY>`. Each local
// update waits in IndexedDB until the server has it (NFR-4), or in memory in a host app. The Yjs engine is the reference
// engine of Dovetail (DEC-12, FW-4).
import { Connection, DocSession, IndexedDBDocStorage, openDovetailDB } from '@dovetail-ts/core'
import { MemoryDocStorage } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { WebSocketTransport } from '@dovetail-ts/transport-ws'
import type { TeamSource } from '@kiln/host'
import { TEAM_DOC } from '@kiln/tracker-docs'
import type { TeamRoomOptions } from './team-port.ts'

/**
 * Opens the room and starts the sync. shortcut: the storage keeps only the updates that
 * the server does not have, so a cold start with no network has no copy of the team; use the
 * `cache` of `DocSession` (Dovetail 2.1.0) when a sign-out also deletes that copy.
 */
export async function openTeamRoom(options: TeamRoomOptions): Promise<TeamSource> {
  const connection = new Connection({
    transport: () => new WebSocketTransport({ url: options.url }),
    getToken: async () => (await options.token()) ?? undefined,
    client: { name: 'kiln', version: '0' },
  })
  const handle = yjsEngine().create()
  const session = new DocSession({
    connection,
    room: `team:${options.team}`,
    doc: TEAM_DOC,
    handle,
    storage: options.keepUnsent
      ? new IndexedDBDocStorage(openDovetailDB('kiln-tracker'))
      : new MemoryDocStorage(),
  })
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const listener of listeners) listener()
  }
  const stops = [connection.onStateChange(notify), session.onSyncChange(notify)]
  await session.start()
  connection.connect()
  return {
    handle,
    login: options.login,
    get online() {
      return connection.isOpen
    },
    get synced() {
      return session.synced
    },
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    destroy() {
      for (const stop of stops) stop()
      listeners.clear()
      void session.destroy()
      connection.close()
    },
  }
}
