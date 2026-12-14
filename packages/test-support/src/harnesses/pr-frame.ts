import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'
import { PolishHarness } from './polish'
import { PolishTabHarness } from './polish-tab'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The signals of the header of the PR frame. The rail has signals too, so this scopes them. */
@Harness({ host: testId('kiln-pr-frame-signals') })
class FrameSignalsHarness extends ComponentHarness {
  async words(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-signal')).texts()).map(flat)
  }

  get polish(): PolishHarness {
    return this.childHarness(PolishHarness)
  }
}

/** One pull request of the stack rail: its link and its mini ladder (FR-14, board PullRequest). */
@Harness({ host: testId('kiln-rail-item') })
class RailItemHarness extends ComponentHarness {
  async number(): Promise<string> {
    return /#\d+/.exec(await this.elementBy(testId('kiln-rail-pr')).text())?.[0] ?? ''
  }

  /** The line of the mini ladder, for example "87 · 3 rounds", and the count of its bars. */
  async ladder(): Promise<[string, number]> {
    const line = flat(await this.elementBy(testId('kiln-rail-ladder')).text())
    return [line, await this.elementBy(testId('kiln-rail-bar')).count()]
  }
}

/**
 * The PR frame (FR-9): the header of one pull request, its tabs, the stack rail and the plan
 * panel. The tabs are Conversation, Commits, Checks, Files changed and Polish (FR-16 of the
 * ladders and insights PRD).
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

  /** The place in the stack, for example "2 of 4 in stack #12", or an empty text. */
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
   * The words of the five signals of the header: review, checks, restack, state and polish. The
   * polish signal has its count of rounds in it, for example "Polish 81, 2 rounds".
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

  /**
   * The mini ladder of one pull request of the stack rail (FR-14, board PullRequest): its line and
   * the count of its bars, for example ["81 · 2 rounds", 2] or ["Not polished", 0].
   */
  async railLadder(number: number): Promise<[string, number]> {
    const items = await this.childHarness(RailItemHarness).filter(
      async item => (await item.number()) === `#${number}`,
    )
    if (items.length !== 1) throw new Error(`The rail has ${items.length} items #${number}`)
    return items[0]!.ladder()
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

  /** Opens a tab by its name, for example "Commits". */
  async openTab(name: string): Promise<void> {
    const tabs = await this.elementBy(testId('kiln-pr-tab')).filter(async tab =>
      flat(await tab.text()).startsWith(name),
    )
    if (tabs.length !== 1) throw new Error(`There are ${tabs.length} tabs "${name}"`)
    await tabs[0]!.click()
  }

  /** The heading of the stack rail, for example "Stack #5 · 4 pull requests". */
  async railTitle(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-rail-title')).text())
  }

  /** The pull requests of the stack rail, top first, for example "4/4 #231 Add row pinning". */
  async rail(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-rail-pr')).texts()).map(flat)
  }

  /** The number of the pull request that the rail marks as the current page, or an empty text. */
  async railCurrent(): Promise<string> {
    const current = await this.elementBy(testId('kiln-rail-pr')).filter(
      async link => (await link.attribute('aria-current')) === 'page',
    )
    if (current.length !== 1) return ''
    return /#\d+/.exec(await current[0]!.text())?.[0] ?? ''
  }

  /** Opens another pull request of the stack rail. */
  async selectInRail(number: number): Promise<void> {
    const links = await this.elementBy(testId('kiln-rail-pr')).filter(async link =>
      (await link.text()).includes(`#${number} `),
    )
    if (links.length !== 1) throw new Error(`The rail has ${links.length} links to #${number}`)
    await links[0]!.click()
  }

  /** Shows the last view again, with the Back link of the frame. */
  async back(): Promise<void> {
    await this.elementBy(testId('kiln-pr-frame-back')).click()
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

  /** The address of the link with this name, or null. */
  async linkOf(name: string): Promise<string | null> {
    const link = this.elementBy(role('link', { name }))
    return (await link.count()) === 0 ? null : link.first().attribute('href')
  }

  /** Clicks the button with this name. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).first().click()
  }

  /** The rows of the plan panel: the term and its value (FR-7 in the PR frame). */
  async plan(): Promise<[string, string][]> {
    const panel = this.elementBy(testId('kiln-plan-panel'))
    if ((await panel.count()) === 0) return []
    const terms = await this.elementBy(testId('kiln-links-term')).texts()
    const values = await this.elementBy(testId('kiln-links-value')).texts()
    return terms.map((term, i) => [flat(term), flat(values[i] ?? '')])
  }

  /**
   * The acceptance criteria of the plan panel (board PullRequest): the Given/When/Then criteria of
   * each requirement that the work item covers, from the PRD page of the plan.
   */
  async criteria(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-criterion')).texts()).map(flat)
  }

  /** The time of the last read over the frame, for example "Updated 20 s ago". */
  async updated(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-updated')).text())
  }

  /** The line over the title, for example "joegaudet/harnessed · stack #5 · 3 of 4". */
  async overline(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-overline')).text())
  }

  /** The state chip of the head, for example "To review". */
  async state(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-state-chip')).text())
  }

  /** The checks of the head, for example "12 checks passed". */
  async checksLine(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-frame-checks')).text())
  }

  /** The line under the rail: the base and the reviews to do, for example "main 2 to do: …". */
  async railTodo(): Promise<string> {
    const todo = this.elementBy(testId('kiln-rail-todo'))
    return (await todo.count()) === 0 ? '' : flat(await todo.text())
  }

  /** The tabs of the right column, for example `['Plan', 'Claude']`. */
  async planTabs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-tab')).texts()).map(flat)
  }

  /** Opens a tab of the right column. */
  async openPlanTab(name: string): Promise<void> {
    const tabs = await this.elementBy(testId('kiln-plan-tab')).filter(
      async tab => flat(await tab.text()) === name,
    )
    if (tabs.length !== 1) throw new Error(`There are ${tabs.length} plan tabs "${name}"`)
    await tabs[0]!.click()
  }

  /** The title of the plan card, for example "Plan of #144". */
  async planTitle(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-title')).text())
  }

  /** The work item of the plan card, for example "WI-3 The Playwright driver". */
  async workItem(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-work-item')).text())
  }

  /** The line under the work item: its PRD, its points, its blockers and its issue. */
  async workItemAbout(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-work-about')).text())
  }

  /** Each requirement that the work item covers, for example "FR-3 A suite runs …". */
  async covers(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-cover')).texts()).map(flat)
  }

  /** The test of each acceptance criterion: its file, or "No test yet". */
  async criteriaTests(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-criterion-test')).texts()).map(flat)
  }

  /** Each decision of the plan card, for example "ADR-0011 Drivers implement one interface.". */
  async decisions(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-decision')).texts()).map(flat)
  }

  /** The text of the Claude tab of the right column. */
  async claudeNote(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-claude-note')).text())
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

  /** True when the frame has the Back button: the desktop app, which has no Back of a browser. */
  async hasBack(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-pr-frame-back')).count()) > 0
  }

  /** The link to the stack page over the frame  /** The link to the stack page over the frame, for example "Stack #5 · Playwright driver", or ''. */
  async stackLink(): Promise<string> {
    const link = this.elementBy(testId('kiln-pr-frame-stack'))
    return (await link.count()) === 0 ? '' : flat(await link.text())
  }

  /** Opens the stack page with the link over the frame. */
  async openStack(): Promise<void> {
    await this.elementBy(testId('kiln-pr-frame-stack')).click()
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

  /**
   * The button of the stack menu, for example "Stack #12, 2 of 4", or an empty text. The menu
   * takes the place of the rail on a phone, and next to the file list (FR-24, FR-25).
   */
  async stackMenu(): Promise<string> {
    const menu = this.elementBy(testId('kiln-stack-menu'))
    return (await menu.count()) === 0 ? '' : flat(await menu.text())
  }

  /** Opens the stack menu: the rail shows under it. */
  async openStackMenu(): Promise<void> {
    await this.elementBy(testId('kiln-stack-menu')).click()
  }

  /** The layout of the frame: `phone`, `panes` or `desktop` (FR-24, FR-25). */
  async layout(): Promise<string | null> {
    return this.self.attribute('data-layout')
  }
}
