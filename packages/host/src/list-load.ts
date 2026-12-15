// The load of the list (the loading state, chosen by the owner on 2026-12-14: board Loading B
// with board Loading A). One statechart holds the state of the load, so the app keeps no status
// boolean. It is in a package, because the app compiles legacy decorators and Switchyard needs
// the TC39 decorators.
//
// - Board Loading A, the first visit: Empty → Loading with no list. The panes show skeleton bars.
// - Board Loading B, a repeat visit: Empty → Cached with the last list of the account, then
//   Loading while Kiln updates it, then Loaded: "Updated just now", and the list changes in place.
import { Machine, State, transition } from '@switchyard-ts/core'

/** The state of the load of one list. */
export class LoadState extends State {
  declare private readonly brand: never
  /** No list and no read: the start, and after a sign-out or a change of the list. */
  static Empty = LoadState.of('empty')
  /** The last list of the account shows from the cache, and the read starts next. */
  static Cached = LoadState.of('cached')
  /** A read runs: with no list (board Loading A), or over a list (board Loading B). */
  static Loading = LoadState.of('loading')
  /** The list of GitHub shows. */
  static Loaded = LoadState.of('loaded')
  /** The last read failed. A list that showed before stays. */
  static Failed = LoadState.of('failed')
}

const hasNoList = (m: ListLoad<unknown>) => m.list === null
const hasList = (m: ListLoad<unknown>) => m.list !== null

export class ListLoad<L> extends Machine<LoadState> {
  /** The list that shows, or null. */
  list: L | null = null
  /** The time of the list in ms: when GitHub gave it. */
  at: number | null = null
  /** The time of the list that the last read replaced, or null after a first read. */
  replaced: number | null = null
  /** The message of the last read that failed, or null. */
  error: string | null = null

  /** True while Kiln reads the list for the first time: skeleton bars (board Loading A). */
  get firstRead(): boolean {
    return this.matches(LoadState.Loading) && this.list === null
  }

  /** True while a list shows that Kiln updates: the bar under the toolbar (board Loading B). */
  get updating(): boolean {
    return (this.matches(LoadState.Cached) || this.matches(LoadState.Loading)) && this.list !== null
  }

  /** True when an update replaced a list that showed: "Updated just now" (board Loading B). */
  get justUpdated(): boolean {
    return this.matches(LoadState.Loaded) && this.replaced !== null
  }

  /** The cache gives the last list of the account and its time, before the read. */
  @transition({ from: LoadState.Empty, to: LoadState.Cached })
  fromCache(list: L, at: number): void {
    this.list = list
    this.at = at
  }

  /** The cache answers after the read started: its list shows while the read runs. */
  @transition({ from: LoadState.Loading, guard: hasNoList, event: 'fromCache' })
  fromCacheWhileLoading(list: L, at: number): void {
    this.list = list
    this.at = at
  }

  /** The first read of the list, or the read after the list of the cache. */
  @transition({ from: [LoadState.Empty, LoadState.Cached], to: LoadState.Loading })
  read(): void {}

  /** Refresh, the focus of the window or the timer: a new read. The list stays meanwhile. */
  @transition({
    from: [LoadState.Cached, LoadState.Loaded, LoadState.Failed],
    to: LoadState.Loading,
  })
  refresh(): void {}

  /** GitHub answers: the list shows in place of the list before. */
  @transition({ from: LoadState.Loading, to: LoadState.Loaded })
  done(list: L, at: number): void {
    this.replaced = this.list === null ? null : this.at
    this.list = list
    this.at = at
    this.error = null
  }

  /** The read fails. A list that showed stays, and the error shows above it. */
  @transition({ from: LoadState.Loading, to: LoadState.Failed })
  fail(message: string): void {
    this.error = message
  }

  /** A change of the list in place: the polish signals after the links and the ladders. */
  @transition({ guard: hasList })
  update(list: L): void {
    this.list = list
  }

  /** No list: a sign-out, another account or another list. */
  @transition({ to: LoadState.Empty })
  clear(): void {
    this.list = null
    this.at = null
    this.replaced = null
    this.error = null
  }
}
