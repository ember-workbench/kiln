import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { DiffView } from '@kiln/pr'

/** The part of `localStorage` that the preferences use. */
export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>

/** A storage in memory: the tests and the stories use one, so no test changes the next one. */
export function memoryStorage(): PreferenceStorage {
  const values = new Map<string, string>()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  }
}

const VIEW = 'kiln.diff-view'
const INSIGHTS_SEEN = 'kiln.insights-seen'

/** `localStorage`, or nothing when the page cannot use it. */
function browserStorage(): PreferenceStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * The choices of the user that stay for the next pull request and the next start of Kiln: the
 * view of the diff (FR-12), and the insight pull requests that the user saw (FR-25). They are
 * not secret, so `localStorage` keeps them. Hide whitespace stays only until Kiln closes.
 */
export default class PreferencesService extends Service {
  #storage: PreferenceStorage | null = browserStorage()

  @tracked diffView: DiffView = this.#read()
  @tracked hideWhitespace = false
  /** The insight pull requests that the user saw on the Coder insights screen, by URL (FR-25). */
  @tracked insightsSeen: ReadonlySet<string> = this.#readSeen()

  /** A test or a story gives a storage of its own. */
  use(storage: PreferenceStorage): void {
    this.#storage = storage
    this.diffView = this.#read()
    this.hideWhitespace = false
    this.insightsSeen = this.#readSeen()
  }

  /** Marks insight pull requests as seen, so the stack list shows no badge for them (FR-25). */
  markInsightsSeen(urls: readonly string[]): void {
    if (urls.every(url => this.insightsSeen.has(url))) return
    this.insightsSeen = new Set([...this.insightsSeen, ...urls])
    try {
      this.#storage?.setItem(INSIGHTS_SEEN, JSON.stringify([...this.insightsSeen]))
    } catch {
      // A full or a blocked storage keeps the seen state until Kiln closes.
    }
  }

  #readSeen(): ReadonlySet<string> {
    try {
      const urls: unknown = JSON.parse(this.#storage?.getItem(INSIGHTS_SEEN) ?? '[]')
      return new Set(Array.isArray(urls) ? urls.filter(url => typeof url === 'string') : [])
    } catch {
      return new Set()
    }
  }

  setDiffView(view: DiffView): void {
    this.diffView = view
    try {
      this.#storage?.setItem(VIEW, view.value)
    } catch {
      // A full or a blocked storage keeps the choice until Kiln closes.
    }
  }

  #read(): DiffView {
    try {
      return DiffView.valueFor(this.#storage?.getItem(VIEW) ?? '') ?? DiffView.Unified
    } catch {
      return DiffView.Unified
    }
  }
}

declare module '@ember/service' {
  interface Registry {
    preferences: PreferencesService
  }
}
