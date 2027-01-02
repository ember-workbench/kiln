import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'
import { DiffView } from '@kiln/pr'
import { kilnHostOf } from 'kiln/kiln-host'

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
const THEME = 'kiln.theme'

/** The theme of the system, when the user did not pick one. */
const systemDark = (): boolean => {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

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
  // The sign-out of a host app does not tell Kiln, so nothing stays on the device there.
  #storage: PreferenceStorage | null = kilnHostOf(this) ? memoryStorage() : browserStorage()

  @tracked diffView: DiffView = this.#read()
  @tracked hideWhitespace = false
  /** The insight pull requests that the user saw on the Coder insights screen, by URL (FR-25). */
  @tracked insightsSeen: ReadonlySet<string> = this.#readSeen()
  /** The dark theme of Joinery (the `.dark` class on <html>): the switch of the sidebar foot. */
  @tracked dark: boolean = this.#readDark()

  constructor(...args: ConstructorParameters<typeof Service>) {
    super(...args)
    this.#applyTheme()
  }

  /** A test or a story gives a storage of its own. */
  use(storage: PreferenceStorage): void {
    this.#storage = storage
    this.diffView = this.#read()
    this.hideWhitespace = false
    this.insightsSeen = this.#readSeen()
    this.dark = this.#readDark()
    this.#applyTheme()
  }

  /** Picks the light or the dark theme, and keeps the pick for the next start. */
  setDark(dark: boolean): void {
    this.dark = dark
    this.#applyTheme()
    try {
      this.#storage?.setItem(THEME, dark ? 'dark' : 'light')
    } catch {
      // A full or a blocked storage keeps the choice until Kiln closes.
    }
  }

  #readDark(): boolean {
    try {
      const theme = this.#storage?.getItem(THEME)
      return theme === 'dark' || (theme !== 'light' && systemDark())
    } catch {
      return systemDark()
    }
  }

  #applyTheme(): void {
    // The theme of the page is the theme of the host app.
    if (kilnHostOf(this) !== null) return
    globalThis.document?.documentElement.classList.toggle('dark', this.dark)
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

  /** A value that a service kept for this start of Kiln, or null. */
  read(key: string): string | null {
    try {
      return this.#storage?.getItem(key) ?? null
    } catch {
      return null
    }
  }

  /** Keeps a value of a service for the next start of Kiln. */
  write(key: string, value: string): void {
    try {
      this.#storage?.setItem(key, value)
    } catch {
      // A full or a blocked storage keeps the value until Kiln closes.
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
