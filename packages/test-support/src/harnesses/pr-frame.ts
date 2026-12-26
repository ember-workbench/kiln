import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'
import { PolishHarness } from './polish'
import { PolishTabHarness } from './polish-tab'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The signals of the header of the PR frame, as pills (board Main). */
@Harness({ host: testId('kiln-pr-frame-signals') })
class FrameSignalsHarness extends ComponentHarness {
  async words(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-signal')).texts()).map(flat)
  }

  get polish(): PolishHarness {
    return this.childHarness(PolishHarness)
  }
}

/**
 * The PR frame (FR-9) in the three panes (board Main): the toolbar with the breadcrumb, the header
 * of one pull request and its tabs. The tabs are Conversation, Files changed, Checks, Commits,
 * Documents and Polish (FR-16 of the ladders and insights PRD). `PrInspectorHarness` reads the
 * inspector, because the shell shows it in its own pane.
 */
@Harness({ host: testId('kiln-pr-frame') })
export class PrFrameHarness extends ComponentHarness {
  /** The title of the pull request. */
  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-title')).text())
  }

  /** The number, for example "#226". */
  async number(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-number')).text())
  }

  /** The crumbs of the toolbar, for example `['ember-lattice', 'Stack #12', '#226 Port the …']`. */
  async crumbs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-crumb')).texts()).map(flat)
  }

  /** Opens the page of a crumb, for example "Stack #12". */
  async openCrumb(text: string): Promise<void> {
    await this.elementBy(role('link', { name: text }))
      .first()
      .click()
  }

  /** The link back to the stack in the toolbar of a phone, for example "Playwright driver". */
  async back(): Promise<string> {
    const back = this.elementBy(testId('kiln-pr-back'))
    return (await back.count()) === 0 ? '' : flat(await back.text())
  }

  /** Goes back to the stack with the link of the toolbar of a phone. */
  async goBack(): Promise<void> {
    await this.elementBy(testId('kiln-pr-back')).click()
  }

  /** The actions of the bar at the bottom of a phone, for example `['Open on GitHub', 'Refresh']`. */
  async bottomBar(): Promise<string[]> {
    const actions = await this.elementBy(testId('kiln-pr-bottom-action')).all()
    return Promise.all(
      actions.map(
        async action => (await action.attribute('aria-label')) ?? flat(await action.text()),
      ),
    )
  }

  /** The place in the stack, the pill of the toolbar: for example "2 of 4", or an empty text. */
  async position(): Promise<string> {
    const position = this.elementBy(testId('kiln-pr-frame-position'))
    return (await position.count()) === 0 ? '' : flat(await position.text())
  }

  /** The notice of the parts that Kiln cannot read (rebuild WI-6), or an empty text. */
  async notice(): Promise<string> {
    const notice = this.elementBy(testId('kiln-pr-frame-notice'))
    return (await notice.count()) === 0 ? '' : flat(await notice.text())
  }

  /** The author and the branches, as GitHub says them: "… wants to merge 4 commits into … from …". */
  async branches(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-branches')).text())
  }

  /**
   * The words of the signals of the header: review, checks, restack, state, and polish when the
   * pull request has rounds. The polish signal has its count of rounds in it, for example
   * "Polish 81, 2 rounds".
   */
  async signals(): Promise<string[]> {
    return this.childHarness(FrameSignalsHarness).words()
  }

  /** The polish signal of the header (FR-14). */
  get polish(): PolishHarness {
    return this.childHarness(FrameSignalsHarness).polish
  }

  /** The Polish tab (FR-16, FR-24 of the ladders and insights PRD). */
  get polishTab(): PolishTabHarness {
    return this.childHarness(PolishTabHarness)
  }

  /** Each tab with its count, for example "Commits 4". */
  async tabs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-tab')).texts()).map(flat)
  }

  /** The tab that is selected, with its count. */
  async selectedTab(): Promise<string> {
    const selected = await this.elementBy(testId('kiln-pr-tab')).filter(
      async tab => (await tab.attribute('aria-selected')) === 'true',
    )
    return selected.length === 1 ? flat(await selected[0]!.text()) : ''
  }

  /**
   * The rows that the tabs take, and true when the selected tab is whole in the row: a link to the
   * last tab scrolls the row to it. In-page driver only.
   */
  async tabRow(): Promise<{ rows: number; selectedShown: boolean }> {
    const tabs = globalThis.document?.querySelectorAll<HTMLElement>('[data-test-kiln-pr-tab]') ?? []
    const row = tabs[0]?.parentElement
    const selected = [...tabs].find(tab => tab.getAttribute('aria-selected') === 'true')
    if (!row || !selected) throw new Error('The frame has no selected tab')
    const [edge, box] = [row.getBoundingClientRect(), selected.getBoundingClientRect()]
    return {
      rows: new Set([...tabs].map(tab => tab.offsetTop)).size,
      selectedShown: box.left >= edge.left - 1 && box.right <= edge.right + 1,
    }
  }

  /** Opens a tab by its name, for example "Commits". */
  async openTab(name: string): Promise<void> {
    const tabs = await this.elementBy(testId('kiln-pr-tab')).filter(async tab =>
      flat(await tab.text()).startsWith(name),
    )
    if (tabs.length !== 1) throw new Error(`There are ${tabs.length} tabs "${name}"`)
    await tabs[0]!.click()
  }

  /** True while the frame reads another pull request, and still shows the last one. */
  async isBusy(): Promise<boolean> {
    return (await this.self.attribute('aria-busy')) === 'true'
  }

  /** The text of a pull request that the account cannot read, or of a read that failed. */
  async problem(): Promise<string> {
    const problem = this.elementBy(testId('kiln-pr-frame-problem'))
    return (await problem.count()) === 0 ? '' : flat(await problem.text())
  }

  /** The names of the buttons and links that the problem offers. */
  async offers(): Promise<string[]> {
    const offers = this.elementBy(testId('kiln-pr-frame-offer'))
    return (await offers.texts()).map(flat)
  }

  /** True when the frame has a button with this name. */
  async hasButton(name: string): Promise<boolean> {
    return (await this.elementBy(role('button', { name })).count()) > 0
  }

  /** The address of the link with this name, or null. */
  async linkOf(name: string): Promise<string | null> {
    const link = this.elementBy(role('link', { name }))
    return (await link.count()) === 0 ? null : link.first().attribute('href')
  }

  /** Clicks the button with this name. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).first().click()
  }

  /** The line over the title, for example "Pull request · joegaudet/harnessed". */
  async overline(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-overline')).text())
  }

  /** Each page of the Documents tab, with its group: "Polish reports Round 1 docs/…". */
  async documents(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-document')).texts()).map(flat)
  }

  /** Opens a page of the Documents tab by its title. */
  async openDocument(title: string): Promise<void> {
    const found = await this.elementBy(testId('kiln-document-link')).filter(
      async link => flat(await link.text()) === title,
    )
    if (found.length !== 1) throw new Error(`There are ${found.length} documents "${title}"`)
    await found[0]!.click()
  }

  /** The address of a page of the Documents tab, or null when its title is no link. */
  async documentLink(title: string): Promise<string | null> {
    const found = await this.elementBy(testId('kiln-document-link')).filter(
      async link => flat(await link.text()) === title,
    )
    if (!found[0]) throw new Error(`There is no document "${title}"`)
    return found[0].attribute('href')
  }

  /** The link chips of the header, in the two panes and on the phone. */
  async chips(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-link-chip')).texts()).map(flat)
  }

  /** Opens the links dialog with the chip of this text, for example "WI-8". */
  async openChip(text: string): Promise<void> {
    const chips = await this.elementBy(testId('kiln-link-chip')).filter(
      async chip => flat(await chip.text()) === text,
    )
    if (chips.length !== 1) throw new Error(`There are ${chips.length} chips "${text}"`)
    await chips[0]!.click()
  }

  /** The layout of the frame: `phone`, `panes` or `desktop` (FR-24, FR-25). */
  async layout(): Promise<string | null> {
    return this.self.attribute('data-layout')
  }
}

/**
 * The inspector of the PR frame (board Main): the tabs Plan, Review and Details. Plan has the
 * links of the pull request (FR-7). Review has the merge line and the reviewers. Details has the
 * author, the branches, the labels and the assignees.
 */
@Harness({ host: testId('kiln-pr-inspector') })
export class PrInspectorHarness extends ComponentHarness {
  /** The names of the tabs, for example `['Plan', 'Review', 'Details']`. */
  async tabs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-inspector-tab')).texts()).map(flat)
  }

  /** The name of the selected tab. */
  async selectedTab(): Promise<string> {
    const selected = await this.elementBy(testId('kiln-pr-inspector-tab')).filter(
      async tab => (await tab.attribute('aria-selected')) === 'true',
    )
    return selected.length === 1 ? flat(await selected[0]!.text()) : ''
  }

  /** Opens a tab by its name. */
  async openTab(name: string): Promise<void> {
    const tabs = await this.elementBy(testId('kiln-pr-inspector-tab')).filter(
      async tab => flat(await tab.text()) === name,
    )
    if (tabs.length !== 1) throw new Error(`There are ${tabs.length} inspector tabs "${name}"`)
    await tabs[0]!.click()
  }

  /** The rows of the Plan tab: the term and its value (FR-7). */
  async plan(): Promise<[string, string][]> {
    const terms = await this.elementBy(testId('kiln-links-term')).texts()
    const values = await this.elementBy(testId('kiln-links-value')).texts()
    return terms.map((term, i) => [flat(term), flat(values[i] ?? '')])
  }

  /** Why the pull request has a gap mark (FR-7), or an empty text. */
  async gap(): Promise<string> {
    const gap = this.elementBy(testId('kiln-pr-inspector-gap'))
    return (await gap.count()) === 0 ? '' : flat(await gap.text())
  }

  /** The merge line of the stack in the Review tab, or an empty text. */
  async mergeLine(): Promise<string> {
    const line = this.elementBy(testId('kiln-pr-inspector-merge'))
    return (await line.count()) === 0 ? '' : flat(await line.text())
  }

  /** The text of the reviewers in the Review tab. */
  async reviewers(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-inspector-reviewers')).text())
  }

  /** The rows of the Details tab: the term and its value. */
  async details(): Promise<[string, string][]> {
    const terms = await this.elementBy(testId('kiln-pr-detail-term')).texts()
    const values = await this.elementBy(testId('kiln-pr-detail-value')).texts()
    return terms.map((term, i) => [flat(term), flat(values[i] ?? '')])
  }

  /** The labels of the Details tab. */
  async labels(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-label')).texts()).map(flat)
  }

  /** The assignees of the Details tab. */
  async assignees(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-assignee')).texts()).map(flat)
  }

  /** The address of the link with this name, or null. */
  async linkOf(name: string): Promise<string | null> {
    const link = this.elementBy(role('link', { name }))
    return (await link.count()) === 0 ? null : link.first().attribute('href')
  }
}
