import { ComponentHarness, Harness, role, testId, type Query } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The sidebar of the three panes: the head with the brand and the account, the search, the nav, the
 * Tracker group, a line for each open stack (with its pull requests on the page of one), and the foot.
 * `ShellHarness` reads the links of the nav.
 */
@Harness({ host: testId('kiln-sidebar') })
export class SidebarHarness extends ComponentHarness {
  /** The features of the interviews, each with its stage: "Virtual scroll for long lists Idea". */
  async features(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-feature-link')).texts()).map(flat)
  }

  /** The note "Built on Kiln" at the bottom of the sidebar, or an empty text. */
  async builtOn(): Promise<string> {
    const note = this.elementBy(testId('kiln-built-on'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** The source of the logo of the brand, or an empty text when the mark shows a letter. */
  async logo(): Promise<string> {
    const logo = this.elementBy(testId('kiln-logo'))
    return (await logo.count()) === 0 ? '' : ((await logo.attribute('src')) ?? '')
  }

  /** The mark of the brand: the first letter of its name, for example "K". */
  async mark(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-mark')).text())
  }

  /** The account of the head, for example "joegaudet". */
  async account(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-account-login')).text())
  }

  /** Opens the account menu of the head. */
  async openAccount(): Promise<void> {
    await this.elementBy(testId('kiln-account-trigger')).click()
  }

  /** Opens the search with the search field of the sidebar. */
  async openSearch(): Promise<void> {
    await this.elementBy(testId('kiln-search')).click()
  }

  /** The head of the Tracker group: the team key and the sync state, for example "HAR · Synced". */
  async trackerState(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-tracker-state')).text())
  }

  /**
   * The lines of the open stacks that show, in order: "Lattice plan ember-lattice #12, 1 failing, 1
   * ready", and "#229 Measure rows with ResizeObserver, Checks fail" for a pull request.
   */
  async tree(): Promise<string[]> {
    const shown = await this.elementBy(testId('kiln-tree-line')).filter(line => line.isVisible())
    return Promise.all(shown.map(line => this.#lineOf(line)))
  }

  /** The text of a line, and the name of its signal icon after a comma. */
  async #lineOf(line: Query): Promise<string> {
    const signal = await line.attribute('data-signal')
    return flat(await line.text()) + (signal ? `, ${signal}` : '')
  }

  /**
   * The size and the stroke of each icon of the nav, as [width, height, stroke width]: the icons
   * are one set of line icons, not typed characters. In-page driver only.
   */
  async navIcons(): Promise<[number, number, string][]> {
    const links = globalThis.document?.querySelectorAll('[data-test-kiln-nav-link]') ?? []
    return [...links].map(link => {
      const icon = link.querySelector<SVGElement>('svg')
      if (!icon) return [0, 0, '']
      const { width, height, strokeWidth } = globalThis.getComputedStyle(icon)
      return [parseFloat(width), parseFloat(height), strokeWidth.replace('px', '')]
    })
  }

  /**
   * Where the sidebar and its foot are in the window, in CSS px from the top of the page area, and
   * the height of the window: `[top of the sidebar, bottom of the foot, height]`. `scroll` scrolls
   * the page first. In-page driver only.
   */
  async footInWindow(scroll = 0): Promise<[number, number, number]> {
    const doc = globalThis.document
    const sidebar = doc?.querySelector<HTMLElement>('[data-test-kiln-sidebar]')
    const foot = sidebar?.querySelector<HTMLElement>('[data-test-kiln-sidebar-foot]')
    if (!sidebar || !foot) throw new Error('The page has no sidebar')
    // The scroller of the page: the test container in a test, else the document.
    let scroller: Element = sidebar
    while (
      scroller.parentElement &&
      !(
        scroller.scrollHeight > scroller.clientHeight &&
        /auto|scroll/.test(globalThis.getComputedStyle(scroller).overflowY)
      )
    )
      scroller = scroller.parentElement
    // The test container can scroll past the end of the page, and a window cannot: `most` is the end.
    const shell = sidebar.parentElement!
    const zoom = sidebar.getBoundingClientRect().width / sidebar.offsetWidth || 1
    const most = (shell.offsetHeight - globalThis.innerHeight) * zoom
    if (scroll > 0 && most <= 0) throw new Error('The page is not longer than the window')
    scroller.scrollTop = Math.min(scroll, most)
    await new Promise(resolve => globalThis.requestAnimationFrame(() => resolve(undefined)))
    // The page starts inside the border of its scroller.
    const start = scroller.parentElement
      ? scroller.getBoundingClientRect().top + scroller.clientTop
      : 0
    const px = (at: number) => Math.round((at - start) / zoom)
    const box = [px(sidebar.getBoundingClientRect().top), px(foot.getBoundingClientRect().bottom)]
    scroller.scrollTop = 0
    return [box[0]!, box[1]!, globalThis.innerHeight]
  }

  /** The number of skeleton bars in the place of the tree: the first read of the list runs. */
  async treeSkeleton(): Promise<number> {
    return this.elementBy(testId('kiln-tree-skeleton')).count()
  }

  /** The pull request that the tree marks as the current page, or an empty text. */
  async currentPr(): Promise<string> {
    const current = await this.elementBy(testId('kiln-tree-pr')).filter(
      async pr => (await pr.attribute('aria-current')) === 'page',
    )
    return current.length === 1 ? this.#lineOf(current[0]!) : ''
  }

  /** Opens a pull request of the tree by its number, for example 229. */
  async openPr(number: number): Promise<void> {
    const prs = await this.elementBy(testId('kiln-tree-pr')).filter(async pr =>
      flat(await pr.text()).includes(`#${number} `),
    )
    if (prs.length !== 1) throw new Error(`The tree has ${prs.length} pull requests #${number}`)
    await prs[0]!.click()
  }

  /** The stack that the sidebar marks: the stack of the page, or of its pull request. */
  async currentStack(): Promise<string> {
    const current = await this.elementBy(testId('kiln-tree-stack')).filter(async stack =>
      ['page', 'true'].includes((await stack.attribute('aria-current')) ?? ''),
    )
    return current.length === 1 ? this.#lineOf(current[0]!) : ''
  }

  /** Opens the page of a stack by its repo and its label, for example "Stack #12". */
  async openStack(repo: string, name: string): Promise<void> {
    const heads = await this.elementBy(testId('kiln-tree-stack')).filter(
      async head => (await head.attribute('data-test-kiln-tree-stack')) === `${repo} ${name}`,
    )
    if (heads.length !== 1)
      throw new Error(`The tree has ${heads.length} heads "${name}" of ${repo}`)
    await heads[0]!.click()
  }

  /** The text of the foot: the login and the time of the list. */
  async foot(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-sidebar-foot')).text())
  }

  /** Opens the settings with the link of the foot. */
  async openSettings(): Promise<void> {
    await this.elementBy(role('link', { name: 'Settings' })).click()
  }

  /** The name of the theme switch: "Use the dark theme" or "Use the light theme". */
  async themeLabel(): Promise<string> {
    return (await this.elementBy(testId('kiln-theme')).attribute('aria-label')) ?? ''
  }

  /** Changes the theme with the switch of the foot. */
  async toggleTheme(): Promise<void> {
    await this.elementBy(testId('kiln-theme')).click()
  }
}
