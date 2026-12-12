// The server saves the history of each polled source between its runs (Kiln Tracker WI-6). Each
// polled source takes the saved history and adds the changes of the next poll to it.
import { describe, expect, it } from 'vitest'
import {
  FlagSourceKind,
  SnapshotHistory,
  growthbookSource,
  statsigSource,
  waffleSource,
  type PolledSource,
} from '@kiln/flags'

const T0 = Date.UTC(2026, 11, 1)

/** A history with one flag at 25%, as an earlier run saved it. */
const saved = (kind: FlagSourceKind, key: string) => {
  const history = new SnapshotHistory(kind)
  history.record(T0, new Map([[key, 0.25]]))
  return SnapshotHistory.fromJSON(JSON.parse(JSON.stringify(history.toJSON())))
}

const gone = async () => {
  throw new Error('no network in this test')
}

describe('a polled source with a saved history', () => {
  const sources: [string, FlagSourceKind, (history: SnapshotHistory) => PolledSource][] = [
    [
      'Waffle',
      FlagSourceKind.Waffle,
      history => waffleSource({ read: gone, history, now: () => T0 + 1 }),
    ],
    [
      'Statsig',
      FlagSourceKind.Statsig,
      history => statsigSource({ token: 'k', fetch: gone, history, now: () => T0 + 1 }),
    ],
    [
      'GrowthBook',
      FlagSourceKind.GrowthBook,
      history => growthbookSource({ token: 'k', fetch: gone, history, now: () => T0 + 1 }),
    ],
  ]

  it.each(sources)('%s keeps the events of the saved history', async (_name, kind, make) => {
    const history = saved(kind, 'checkout.v2')
    const source = make(history)
    expect(source.history).toBe(history)
    const [flag] = await source.histories()
    expect(flag?.key).toBe('checkout.v2')
    expect(flag?.events.map(event => [event.kind.value, event.exposure])).toEqual([['step', 0.25]])
  })
})
