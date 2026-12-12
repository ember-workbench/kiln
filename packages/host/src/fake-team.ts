import type { DocHandle } from '@dovetail-ts/crdt'
import type { TeamSource } from './host.ts'

/**
 * A team source in memory, for the tests and the stories (Kiln Tracker WI-13). It has no server:
 * online, each write is synced at once. `setOnline(false)` is a client with no network.
 */
export class MemoryTeamSource implements TeamSource {
  #online = true
  #listeners = new Set<() => void>()

  constructor(
    readonly handle: DocHandle,
    readonly login: string,
  ) {}

  get online(): boolean {
    return this.#online
  }

  get synced(): boolean {
    return this.#online
  }

  setOnline(online: boolean): void {
    this.#online = online
    for (const listener of this.#listeners) listener()
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  destroy(): void {
    this.#listeners.clear()
  }
}
