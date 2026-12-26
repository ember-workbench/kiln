import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The sidebar of the three panes (board Sidebar): the head with the brand and the account, the
 * search, the nav, the Tracker group, the tree of repos, stacks and pull requests, and the foot.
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

  /** The lines of the tree that show, in order: each repo head, stack head and pull request. */
  async tree(): Promise<string[]> {
    const shown = await this.elementBy(testId('kiln-tree-line')).filter(line => line.isVisible())
    return Promise.all(shown.map(async line => flat(await line.text())))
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
    return current.length === 1 ? flat(await current[0]!.text()) : ''
  }

  /** Opens a pull request of the tree by its number, for example 229. */
  async openPr(number: number): Promise<void> {
    const prs = await this.elementBy(testId('kiln-tree-pr')).filter(async pr =>
      flat(await pr.text()).includes(`#${number} `),
    )
    if (prs.length !== 1) throw new Error(`The tree has ${prs.length} pull requests #${number}`)
    await prs[0]!.click()
  }

  /** Opens the page of a stack of the tree by the name of its head, for example "Stack #12". */
  async openStack(repo: string, name: string): Promise<void> {
    const heads = await this.elementBy(testId('kiln-tree-stack')).filter(
      async head => (await head.attribute('data-test-kiln-tree-stack')) === `${repo} ${name}`,
    )
    if (heads.length !== 1)
      throw new Error(`The tree has ${heads.length} heads "${name}" of ${repo}`)
    await heads[0]!.click()
  }

  /** Hides or shows the stacks of a repo of the tree. */
  async toggleRepo(repo: string): Promise<void> {
    const heads = await this.elementBy(testId('kiln-tree-repo')).filter(
      async head => (await head.attribute('data-test-kiln-tree-repo')) === repo,
    )
    if (heads.length !== 1) throw new Error(`The tree has ${heads.length} repo heads ${repo}`)
    await heads[0]!.click()
  }

  /** The text of the foot: the login, the time of the list and the points. */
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
