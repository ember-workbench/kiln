// The load of the list (the loading state, work item 3): one statechart with the states Empty,
// Cached, Loading, Loaded and Failed, so the app keeps no status boolean. Board Loading A shows
// the first read, and board Loading B the update of the last list from the cache.
import { describe, expect, it } from 'vitest'
import { ListLoad, LoadState } from '@kiln/host'

const LIST = { groups: ['Stack #12'] }
const NEWER = { groups: ['Stack #12', 'Stack #3'] }
const AT = Date.UTC(2026, 11, 4, 14, 2)
const LATER = AT + 60_000

describe('ListLoad: the load of the list (boards Loading A and Loading B)', () => {
  it('starts Empty, with no list, no time and no error', () => {
    const load = new ListLoad<typeof LIST>()
    expect(load.state).toBe(LoadState.Empty)
    expect([load.list, load.at, load.replaced, load.error]).toEqual([null, null, null, null])
    expect(load.firstRead).toBe(false)
  })

  it('Empty → Loading: the first read, with no list to show (board Loading A)', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    expect(load.state).toBe(LoadState.Loading)
    expect(load.firstRead).toBe(true)
    expect(load.updating).toBe(false)
  })

  it('Loading → Loaded: GitHub answers, and the list shows with its time', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.done(LIST, AT)
    expect(load.state).toBe(LoadState.Loaded)
    expect([load.list, load.at, load.replaced]).toEqual([LIST, AT, null])
    expect(load.firstRead).toBe(false)
    expect(load.justUpdated).toBe(false)
  })

  it('Loading, first rows: they show while the read runs, with no time of a list yet', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.firstRows(LIST)
    expect(load.state).toBe(LoadState.Loading)
    expect([load.list, load.at]).toEqual([LIST, null])
    expect([load.firstRead, load.updating, load.cached]).toEqual([false, true, false])
    load.done(NEWER, AT)
    expect([load.list, load.at, load.justUpdated]).toEqual([NEWER, AT, false])
  })

  it('first rows never replace a list that shows', () => {
    const load = new ListLoad<typeof LIST>()
    load.fromCache(LIST, AT)
    load.read()
    expect(load.can.firstRows).toBe(false)
  })

  it('Loading → Failed: the first read fails, and the error shows with no list', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.fail('Bad credentials')
    expect(load.state).toBe(LoadState.Failed)
    expect([load.list, load.error]).toEqual([null, 'Bad credentials'])
    expect(load.firstRead).toBe(false)
  })

  it('Empty → Cached: the last list of the account shows at once from the cache (board Loading B)', () => {
    const load = new ListLoad<typeof LIST>()
    load.fromCache(LIST, AT)
    expect(load.state).toBe(LoadState.Cached)
    expect([load.list, load.at]).toEqual([LIST, AT])
    expect(load.updating).toBe(true)
    expect(load.firstRead).toBe(false)
  })

  it('Cached → Loading → Loaded: the update ends, and the list changes in place', () => {
    const load = new ListLoad<typeof LIST>()
    load.fromCache(LIST, AT)
    load.read()
    expect(load.state).toBe(LoadState.Loading)
    expect(load.updating).toBe(true)
    expect(load.list).toBe(LIST)

    load.done(NEWER, LATER)
    expect(load.state).toBe(LoadState.Loaded)
    expect([load.list, load.at, load.replaced]).toEqual([NEWER, LATER, AT])
    expect(load.updating).toBe(false)
    expect(load.justUpdated).toBe(true)
  })

  it('Cached → Loading → Failed: the update fails, and the cached list stays with the error', () => {
    const load = new ListLoad<typeof LIST>()
    load.fromCache(LIST, AT)
    load.read()
    load.fail('GitHub did not answer')
    expect(load.state).toBe(LoadState.Failed)
    expect([load.list, load.at, load.error]).toEqual([LIST, AT, 'GitHub did not answer'])
    expect(load.updating).toBe(false)
  })

  it('a refresh from Loaded: the list stays while the read runs, then the new list shows', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.done(LIST, AT)
    load.refresh()
    expect(load.state).toBe(LoadState.Loading)
    expect(load.updating).toBe(true)
    load.done(NEWER, LATER)
    expect([load.state, load.list, load.replaced]).toEqual([LoadState.Loaded, NEWER, null])
    expect(load.justUpdated).toBe(false)
  })

  it('"Updated just now" ends at the next read: only the update of the cached list says it', () => {
    const load = new ListLoad<typeof LIST>()
    load.fromCache(LIST, AT)
    load.read()
    load.done(NEWER, LATER)
    expect(load.justUpdated).toBe(true)
    load.refresh()
    load.done(NEWER, LATER + 60_000)
    expect([load.justUpdated, load.replaced]).toEqual([false, null])
  })

  it('a refresh from Cached starts the update, as a read does', () => {
    const load = new ListLoad<typeof LIST>()
    load.fromCache(LIST, AT)
    load.refresh()
    expect(load.state).toBe(LoadState.Loading)
    expect(load.list).toBe(LIST)
  })

  it('a refresh from Failed reads again, and the error stays until GitHub answers', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.fail('Bad credentials')
    load.refresh()
    expect(load.state).toBe(LoadState.Loading)
    expect(load.error).toBe('Bad credentials')
    load.done(LIST, AT)
    expect([load.state, load.error]).toEqual([LoadState.Loaded, null])
  })

  it('a cache that answers after the read started shows its list while the read runs', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.fromCache(LIST, AT)
    expect(load.state).toBe(LoadState.Loading)
    expect([load.list, load.updating]).toEqual([LIST, true])
  })

  it('a late cache does not replace the list of GitHub', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.done(NEWER, LATER)
    load.fromCache(LIST, AT)
    expect([load.state, load.list]).toEqual([LoadState.Loaded, NEWER])
  })

  it('a read or a refresh while a read runs does nothing', () => {
    const load = new ListLoad<typeof LIST>()
    load.read()
    load.read()
    load.refresh()
    expect(load.state).toBe(LoadState.Loading)
  })

  it('an answer with no read (a late answer after a clear) does nothing', () => {
    const load = new ListLoad<typeof LIST>()
    load.done(LIST, AT)
    load.fail('late')
    expect([load.state, load.list, load.error]).toEqual([LoadState.Empty, null, null])
  })

  it('update changes the list in place in each state with a list: the links and the polish', () => {
    const load = new ListLoad<typeof LIST>()
    load.update(NEWER)
    expect(load.list).toBe(null)
    load.read()
    load.done(LIST, AT)
    load.update(NEWER)
    expect([load.state, load.list, load.at]).toEqual([LoadState.Loaded, NEWER, AT])
  })

  it('clear goes back to Empty from each state: a sign-out, another account or another list', () => {
    for (const setUp of [
      (l: ListLoad<typeof LIST>) => l.fromCache(LIST, AT),
      (l: ListLoad<typeof LIST>) => l.read(),
      (l: ListLoad<typeof LIST>) => (l.read(), l.done(LIST, AT)),
      (l: ListLoad<typeof LIST>) => (l.read(), l.fail('no')),
    ]) {
      const load = new ListLoad<typeof LIST>()
      setUp(load)
      load.clear()
      expect(load.state).toBe(LoadState.Empty)
      expect([load.list, load.at, load.replaced, load.error]).toEqual([null, null, null, null])
    }
  })
})
