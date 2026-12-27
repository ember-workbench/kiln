import Component from '@glimmer/component'
import { registerDestructor } from '@ember/destroyable'
import { service } from '@ember/service'
import type Owner from '@ember/owner'
import type RouterService from '@ember/routing/router-service'
import type { Doc, Hit, SearchProvider, SearchQuery } from '@scribe-ts/core'
import { local } from '@scribe-ts/local'
import { CommandPalette, PaletteMachine } from '@scribe-ts/palette'

/** One search entry: a page (its h1), or one h2 or h3 section of it. */
export interface GuideEntry extends Doc {
  /** The URL of the page, with `#anchor` for a section. */
  id: string
  title: string
  page: string
  text: string
}

// Vite finds the pages at build time. Each one loads on the first search, not with the guide.
const PAGES = import.meta.glob<string>(['./templates/*.gts', '!./templates/application.gts'], {
  query: '?raw',
  import: 'default',
})

/** Template source to plain text: no tags and no `{{…}}`. */
const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** The anchor of a heading. The pages give no ids, so the palette finds the heading by its text. */
const slug = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .replace(/ /g, '-')

/** Gives each heading its anchor. A page can repeat a heading: MiniSearch needs unique ids, and GitHub adds -1, -2. */
const anchors = () => {
  const seen = new Map<string, number>()
  return (heading: string) => {
    const base = slug(heading)
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return count ? `${base}-${count}` : base
  }
}

/** The entries of one page: `route` is the route of the page (`tracker`, or `index` for `/`). */
export function entriesOf(route: string, source: string): GuideEntry[] {
  const url = route === 'index' ? '/' : `/${route}`
  const parts = source.split(/(<h[1-3][^>]*>[\s\S]*?<\/h[1-3]>)/)
  const entries: GuideEntry[] = []
  const anchor = anchors()
  for (const part of parts) {
    const heading = /^<h([1-3])[^>]*>([\s\S]*?)<\/h[1-3]>$/.exec(part)
    if (!heading) {
      const last = entries.at(-1)
      if (last) last.text = plain(`${last.text} ${part}`).slice(0, 300)
      continue
    }
    const title = plain(heading[2]!)
    const page = entries[0]?.page ?? title
    const h1 = heading[1] === '1'
    entries.push({ id: h1 ? url : `${url}#${anchor(title)}`, title, page, text: '' })
  }
  return entries
}

/** Keeps the first good result of `load`. A load that failed runs again at the next call. */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined
  return () =>
    (result ??= load().catch((error: unknown) => {
      result = undefined
      throw error
    }))
}

async function loadGuide(): Promise<SearchProvider> {
  const pages = await Promise.all(
    Object.entries(PAGES).map(async ([file, load]) =>
      entriesOf(file.replace('./templates/', '').replace('.gts', ''), await load()),
    ),
  )
  const schema = { searchable: ['title', 'page', 'text'] }
  return local({ engine: 'minisearch', indexes: { guide: { schema, docs: pages.flat() } } })
}

const guide = loadOnce(loadGuide)

/** The guide index as a search provider. It reads the pages on its first search. */
const guideSearch: SearchProvider = {
  name: 'guide',
  supports: [],
  async search<T extends Doc = Doc>(index: string, query: SearchQuery) {
    return (await guide()).search<T>(index, query)
  },
  async multiSearch(requests) {
    return (await guide()).multiSearch(requests)
  },
}

const label = (hit: Hit) => {
  const { title, page } = hit.document as GuideEntry
  return title === page ? title : `${page} › ${title}`
}

/** Scrolls to the heading whose text gives `id`. It waits for the page to render. */
function scrollWhenThere(id: string) {
  const scroll = () => {
    const anchorOf = anchors()
    const heading = [...document.querySelectorAll('main h2, main h3')].find(
      h => anchorOf(h.textContent ?? '') === id,
    )
    heading?.scrollIntoView()
    return Boolean(heading)
  }
  if (scroll()) return
  const observer = new MutationObserver(() => scroll() && observer.disconnect())
  observer.observe(document.body, { childList: true, subtree: true })
  setTimeout(() => observer.disconnect(), 10_000)
}

/** The Scribe palette over the guide: ⌘K / Ctrl+K, or the search of the header, opens it. */
export default class GuidePalette extends Component {
  @service declare router: RouterService

  palette = new PaletteMachine({
    commands: [],
    search: { provider: guideSearch, index: 'guide', label, onSelect: hit => this.go(hit.id) },
  })

  constructor(owner: Owner, args: object) {
    super(owner, args)
    document.addEventListener('click', this.openFromControl)
    registerDestructor(this, () => document.removeEventListener('click', this.openFromControl))
  }

  /**
   * The search control of the shared header and footer opens this palette. On ember-workbench.dev
   * the palette of the Workbench takes its place: it searches this guide and the other tools.
   */
  openFromControl = (event: MouseEvent) => {
    const control = (event.target as Element | null)?.closest('[data-workbench-search]')
    const shared = document.querySelector('script[src*="command-palette/boot.js"]')
    if (!control || shared || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    this.palette.open()
  }

  async go(id: string) {
    const [path, anchor] = id.split('#')
    await this.router.transitionTo(path!)
    if (!anchor) return
    // The guide has hash URLs: an anchor alone is no page, and a reload would open the overview.
    history.replaceState(history.state, '', `#${path}#${anchor}`)
    scrollWhenThere(anchor)
  }

  <template>
    {{! The class tells the palette of the Workbench that this guide has its own search. }}
    <span class='guide-search' hidden></span>
    <CommandPalette @palette={{this.palette}} @placeholder='Search the guide…' />
  </template>
}
