import { ChildHarness, ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'
import { LadderStripHarness, type LadderStripSummary } from './ladder-strip'
import { ListSkeletonHarness, ListStateHarness } from './loading'

/** The names of the three views of the list (FR-6). */
export type ViewName = 'Tree' | 'Cards' | 'Graph'

/** One pull request of a group, in the Cards and the Graph views. */
@Harness({ host: testId('kiln-pr') })
export class PrItemHarness extends ComponentHarness {
  /** The number, for example "#229". */
  async number(): Promise<string> {
    return (await this.elementBy(testId('kiln-pr-number')).text()).trim()
  }

  /** The words of the four signals: review, checks, restack and state, with flat white space. */
  async signals(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-signal')).texts()).map(t =>
      t.replace(/\s+/g, ' ').trim(),
    )
  }

  /**
   * The header of the card (board Main): the state, the checks, the lines, the author and the
   * age, for example "To review 12 checks +412 −38 dokafor · 2 h ago". A Graph lane has none.
   */
  async head(): Promise<string> {
    const head = this.elementBy(testId('kiln-pr-head'))
    return (await head.count()) === 0 ? '' : (await head.text()).replace(/\s+/g, ' ').trim()
  }

  /** The ladder strip of the card (FR-14, FR-15). */
  get ladderStrip(): LadderStripHarness {
    return this.childHarness(LadderStripHarness)
  }

  /** What the ladder strip shows, or null when the pull request has no ladder (FR-13). */
  async ladder(): Promise<LadderStripSummary | null> {
    if ((await this.elementBy(testId('kiln-ladder-strip')).count()) === 0) return null
    return this.ladderStrip.summary()
  }

  /** The text of the box of a pull request with no polish round, or null with a ladder. */
  async noRounds(): Promise<string | null> {
    const box = this.elementBy(testId('kiln-ladder-empty-text'))
    if ((await box.count()) === 0) return null
    return (await box.text()).replace(/\s+/g, ' ').trim()
  }

  /** The requirements that the work items cover, for example "covers FR-2, FR-5", or ''. */
  async covers(): Promise<string> {
    const covers = this.elementBy(testId('kiln-covers'))
    return (await covers.count()) === 0 ? '' : (await covers.text()).trim()
  }

  /** Clicks "Copy the command" in the box of a pull request with no polish round (FR-27). */
  async copyCommand(): Promise<void> {
    await this.elementBy(testId('kiln-ladder-copy')).click()
  }

  /** The text of the line under the title, with flat white space. */
  async meta(): Promise<string> {
    return (await this.elementBy(testId('kiln-pr-meta')).text()).replace(/\s+/g, ' ').trim()
  }

  /** The texts of the link chips, for example `['LAT-42', 'WI-8', 'ADR-0003']` (FR-7). */
  async chips(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-link-chip')).texts()).map(t => t.trim())
  }

  /** Opens the links dialog with the first chip. */
  async openLinks(): Promise<void> {
    await this.elementBy(testId('kiln-link-chip')).first().click()
  }

  /** Opens the pull request in the PR frame, with a click on its title (FR-9). */
  async open(): Promise<void> {
    await this.elementBy(testId('kiln-pr-title')).click()
  }

  /** The words of the signals that show. The phone layout hides a signal with nothing to do. */
  async shownSignals(): Promise<string[]> {
    const shown = await this.elementBy(testId('kiln-signal')).filter(signal => signal.isVisible())
    return Promise.all(shown.map(async signal => (await signal.text()).trim()))
  }

  /**
   * The number of lines of text that the pull request takes: the title, the number and branch,
   * and each row of signals or of the parts of the header. A line is a top position.
   */
  async lineCount(): Promise<number> {
    const parts = [
      this.elementBy(testId('kiln-pr-title')),
      this.elementBy(testId('kiln-pr-meta')),
      ...(await this.elementBy(testId('kiln-signal')).filter(signal => signal.isVisible())),
      ...(await this.elementBy(testId('kiln-pr-head-part')).all()),
    ]
    const tops = await Promise.all(parts.map(async part => (await part.boundingBox()).y))
    // A badge and a word on one line can differ by a few px: a new line is 8 px lower or more.
    const lines: number[] = []
    for (const top of tops.sort((a, b) => a - b))
      if (lines.length === 0 || top - lines[lines.length - 1]! >= 8) lines.push(top)
    return lines.length
  }
}

/** The parts that a group has in each view: its label, its merge line and its pull requests. */
abstract class GroupHarness extends ComponentHarness {
  @ChildHarness(PrItemHarness) accessor prs!: PrItemHarness

  /** The name of the group: its plan, for example "Lattice plan", or "Stack #12" with no plan. */
  async label(): Promise<string> {
    return (await this.elementBy(testId('kiln-group-label')).text()).trim()
  }

  /** The words after the name, for example "ember-lattice, stack #12 into main". */
  async place(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-group-place')).text())
  }

  /** Opens the stack page of a GitHub stack: its label is a link (FR-17). */
  async openStack(): Promise<void> {
    await this.elementBy(testId('kiln-stack-link')).click()
  }

  /** The text of the merge line, for example "Ready to merge: #224". */
  async mergeLine(): Promise<string> {
    return (await this.elementBy(testId('kiln-merge-line')).text()).trim()
  }

  /** The numbers of the pull requests, top first, for example `['#231', '#229']`. */
  async numbers(): Promise<string[]> {
    return this.prs.map(pr => pr.number())
  }

  /** The words of the signals of one pull request: review, checks, restack and state. */
  async signals(number: number): Promise<string[]> {
    return (await prOf(this.prs, number)).signals()
  }

  /** The header of the card of one pull request, for example "Draft Checks run +10 −2 …". */
  async head(number: number): Promise<string> {
    return (await prOf(this.prs, number)).head()
  }

  /**
   * The foot of the rail, for example "main at 3e9f0c2 · the stack needs no restack", or an
   * empty text: a single pull request has no rail.
   */
  async railFoot(): Promise<string> {
    const foot = this.elementBy(testId('kiln-rail-foot'))
    return (await foot.count()) === 0 ? '' : (await foot.text()).replace(/\s+/g, ' ').trim()
  }

  /** What the ladder strip of one pull request shows, or null with no ladder (FR-14, FR-15). */
  async ladder(number: number): Promise<LadderStripSummary | null> {
    return (await prOf(this.prs, number)).ladder()
  }

  /** The text of the no-rounds box of one pull request, or null when it has a ladder. */
  async noRounds(number: number): Promise<string | null> {
    return (await prOf(this.prs, number)).noRounds()
  }

  /** The requirements that the work items of one pull request cover, or ''. */
  async covers(number: number): Promise<string> {
    return (await prOf(this.prs, number)).covers()
  }

  /** Clicks the action of the ladder strip of one pull request (FR-27). */
  async ladderAction(number: number): Promise<void> {
    await (await prOf(this.prs, number)).ladderStrip.act()
  }

  /** Clicks "Copy the command" of one pull request with no polish round (FR-27). */
  async copyCommand(number: number): Promise<void> {
    await (await prOf(this.prs, number)).copyCommand()
  }

  /** The texts of the link chips of one pull request (FR-7). */
  async chips(number: number): Promise<string[]> {
    return (await prOf(this.prs, number)).chips()
  }

  /** Opens the links dialog of one pull request. */
  async openLinks(number: number): Promise<void> {
    await (await prOf(this.prs, number)).openLinks()
  }

  /** The plan line of the group, for example "Plan: Lattice plan WI-7, WI-8 · Project". */
  async planLine(): Promise<string> {
    const lines = await this.elementBy(testId('kiln-plan-line')).texts()
    return lines.map(line => line.replace(/\s+/g, ' ').trim()).join(' | ')
  }
}

/** The one pull request with this number. */
async function prOf(prs: PrItemHarness, number: number): Promise<PrItemHarness> {
  const found = await prs.filter(async pr => (await pr.number()) === `#${number}`)
  if (found.length !== 1) throw new Error(`There are ${found.length} pull requests #${number}`)
  return found[0]!
}

/** One group in the Cards view. */
@Harness({ host: testId('kiln-stack-card') })
export class StackCardHarness extends GroupHarness {}

/** One group in the Graph view: the lane of its pull requests, and their rows. */
@Harness({ host: testId('kiln-stack-lane') })
export class StackLaneHarness extends GroupHarness {
  /** The number of nodes on the lane. The lane is a drawing, so it is hidden from the reader. */
  async nodeCount(): Promise<number> {
    return this.elementBy(testId('kiln-lane-node')).count()
  }

  /**
   * The kind of each node, top first (board Graph A): `ready`, `fail`, `restack` or `wait`. The
   * colour of a node is the next step of its pull request.
   */
  async nodes(): Promise<(string | null)[]> {
    const nodes = await this.elementBy(testId('kiln-lane-node')).all()
    return Promise.all(nodes.map(node => node.attribute('data-node')))
  }

  /** The base branch at the trunk of the lane, for example "main". */
  async trunk(): Promise<string> {
    return (await this.elementBy(testId('kiln-lane-trunk')).text()).replace(/\s+/g, ' ').trim()
  }

  /** The second line of one pull request: the branch and the link words, with flat white space. */
  async meta(number: number): Promise<string> {
    return (await prOf(this.prs, number)).meta()
  }
}

/** The stack list: the view switch, the notice, and the groups in each view (FR-5, FR-6). */
/** The Tree view of the list (FR-6): a Lattice treegrid. `GridHarness` reads its rows. */
@Harness({ host: testId('kiln-tree') })
export class TreeHarness extends ComponentHarness {
  /**
   * The inner width of the Tree in CSS px. The box of the harnessed Query API has the scale of the
   * test container, so this reads the page: it works only with an in-page driver.
   */
  async width(): Promise<number> {
    const tree = globalThis.document?.querySelector('[data-test-kiln-tree]')
    return tree?.clientWidth ?? 0
  }

  /**
   * The text of each row of the Tree that does not hold its content: a part of the row goes above
   * or below it, over the next row. An empty list when each row holds its content. This reads the
   * page: it works only with an in-page driver.
   */
  async overflowingRows(): Promise<string[]> {
    const tree = globalThis.document?.querySelector('[data-test-kiln-tree]')
    // The head of the table is for a screen reader: it has no height.
    const rows = [...(tree?.querySelectorAll<HTMLElement>('.lt-row:not(.lt-header-row)') ?? [])]
    return rows
      .filter(row => {
        const box = row.getBoundingClientRect()
        return [...row.querySelectorAll('*')].some(part => {
          const rect = part.getBoundingClientRect()
          return rect.height > 0 && (rect.top < box.top - 1 || rect.bottom > box.bottom + 1)
        })
      })
      .map(row => (row.textContent ?? '').replace(/\s+/g, ' ').trim())
  }

  /**
   * The width of the smallest title of a pull request in the Tree, in CSS px. This reads the page:
   * it works only with an in-page driver.
   */
  async smallestTitle(): Promise<number> {
    const tree = globalThis.document?.querySelector('[data-test-kiln-tree]')
    const titles = [...(tree?.querySelectorAll<HTMLElement>('[data-test-kiln-pr-title]') ?? [])]
    if (titles.length === 0) throw new Error('The Tree has no title of a pull request')
    return Math.min(...titles.map(title => title.offsetWidth))
  }

  /** The text of the first cell of each row, for example "Stack #12 · 4 pull requests into main …". */
  async rows(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-tree-cell')).texts()).map(flat)
  }

  /**
   * The size of each row of a pull request, as [height of the row, share of the first cell that the
   * title can take, lines of the title]. This reads the page: in-page driver only.
   */
  async rowSizes(): Promise<{ height: number; title: number; lines: number }[]> {
    const tree = globalThis.document?.querySelector<HTMLElement>('[data-test-kiln-tree]')
    if (!tree) throw new Error('The page has no Tree')
    return [...tree.querySelectorAll<HTMLElement>('.lt-row')].flatMap(row => {
      const title = row.querySelector<HTMLElement>('[data-test-kiln-pr-title]')
      const room = title?.parentElement
      if (!title || !room) return []
      const lines = Math.round(title.offsetHeight / 20)
      return [{ height: row.offsetHeight, title: room.offsetWidth, lines }]
    })
  }

  /** The number of rows of pull requests that are whole in the window of the Tree. In-page only. */
  async wholeRows(): Promise<number> {
    const tree = globalThis.document?.querySelector<HTMLElement>('[data-test-kiln-tree]')
    if (!tree) throw new Error('The page has no Tree')
    const box = tree.getBoundingClientRect()
    return [...tree.querySelectorAll('.lt-row')].filter(row => {
      const { top, bottom } = row.getBoundingClientRect()
      const isPr = row.querySelector('[data-test-kiln-pr-title]') !== null
      return isPr && top >= box.top - 1 && bottom <= box.bottom + 1
    }).length
  }

  /**
   * The words of each signal of the Tree with their colour and weight, for example `{ 'Checks fail':
   * 'rgb(185, 28, 28) 500' }`. This reads the page: in-page driver only.
   */
  async signalLooks(): Promise<Record<string, string>> {
    const signals = globalThis.document?.querySelectorAll('[data-test-kiln-tree] .kiln-signal')
    return Object.fromEntries(
      [...(signals ?? [])].map(signal => {
        const { color, fontWeight } = globalThis.getComputedStyle(signal)
        return [flat(signal.textContent ?? ''), `${color} ${fontWeight}`]
      }),
    )
  }

  /** The node of the rail of each row, top first: `ready`, `fail`, `restack` or `wait`. */
  async rail(): Promise<(string | null)[]> {
    const nodes = await this.elementBy(testId('kiln-rail')).all()
    return Promise.all(nodes.map(node => node.attribute('data-node')))
  }

  /** The text of the first cell of the selected row, or an empty text. */
  async selectedRow(): Promise<string> {
    const cells = await this.elementBy(testId('kiln-tree-cell')).filter(
      async cell => (await cell.attribute('data-selected')) === 'true',
    )
    return cells.length === 1 ? flat(await cells[0]!.text()) : ''
  }

  /** Selects the row whose first cell starts with this text, with a click: the inspector shows it. */
  async select(text: string): Promise<void> {
    const cells = await this.elementBy(testId('kiln-tree-cell')).filter(async cell =>
      flat(await cell.text()).startsWith(text),
    )
    if (cells.length !== 1) throw new Error(`The Tree has ${cells.length} rows "${text}"`)
    await cells[0]!.click()
  }

  /**
   * The text of each line of the Tree that the row cuts with an ellipsis, because it is wider than
   * the row. This reads the page: it works only with an in-page driver.
   */
  async cutLines(): Promise<string[]> {
    const tree = globalThis.document?.querySelector('[data-test-kiln-tree]')
    const parts = [...(tree?.querySelectorAll<HTMLElement>('.lt-row *') ?? [])]
    return parts
      .filter(part => globalThis.getComputedStyle(part).textOverflow === 'ellipsis')
      .filter(part => part.scrollWidth > part.clientWidth + 1)
      .map(part => (part.textContent ?? '').replace(/\s+/g, ' ').trim())
  }
}

@Harness({ host: testId('kiln-stack-list') })
export class StackListHarness extends ComponentHarness {
  /** The skeleton of the first read (board Loading A). */
  @ChildHarness(ListSkeletonHarness) accessor skeleton!: ListSkeletonHarness
  /** The state of the list in the toolbar (board Loading B). */
  @ChildHarness(ListStateHarness) accessor state!: ListStateHarness
  @ChildHarness(StackCardHarness) accessor cards!: StackCardHarness
  @ChildHarness(StackLaneHarness) accessor lanes!: StackLaneHarness
  /** Each pull request of the list, in each view: the Tree has them only in the phone layout. */
  @ChildHarness(PrItemHarness) accessor prs!: PrItemHarness

  /** The key of the Graph view (board Graph A): the name of each kind of node. */
  async graphKey(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-graph-key-item')).texts()).map(t =>
      t.replace(/\s+/g, ' ').trim(),
    )
  }

  /** Selects a view with the switch. */
  async selectView(name: ViewName): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** The view that the switch shows as selected. */
  async selectedView(): Promise<string> {
    const radios = await this.elementBy(role('radio')).filter(
      async radio => (await radio.attribute('aria-checked')) === 'true',
    )
    return radios.length === 1 ? (await radios[0]!.text()).trim() : ''
  }

  /** The layout of the list: `phone` under 600 CSS px (FR-24), else `wide`. */
  async layout(): Promise<string | null> {
    return this.self.attribute('data-layout')
  }

  /** The view that shows now: `tree`, `cards` or `graph`. */
  async shownView(): Promise<string | null> {
    return this.self.attribute('data-view')
  }

  /**
   * The switch item that has the focus, or null. The harnessed Query API has no focus read, so
   * this reads the page: it works only with an in-page driver.
   */
  async focusedView(): Promise<string | null> {
    const active = globalThis.document?.activeElement
    if (!active || active.getAttribute('role') !== 'radio') return null
    if (!active.closest('[data-test-kiln-view-switch]')) return null
    return active.textContent?.trim() ?? null
  }

  /** The texts of the link chips of one pull request, in the Cards or the Graph view (FR-7). */
  async chipsOf(number: number): Promise<string[]> {
    return (await prOf(this.prs, number)).chips()
  }

  /** Opens the links dialog of one pull request, in the Cards or the Graph view. */
  async openLinksOf(number: number): Promise<void> {
    await (await prOf(this.prs, number)).openLinks()
  }

  /** Opens one pull request in the PR frame, in the Cards or the Graph view (FR-9). */
  async openPr(number: number): Promise<void> {
    await (await prOf(this.prs, number)).open()
  }

  /** The text of each Coder insights badge of the list, for example `['1 insight']` (FR-25). */
  async insightBadges(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-insight-badge')).texts()).map(flat)
  }

  /**
   * The text of each repo header of the Cards or the Graph view, for example
   * "joegaudet/kiln 2 pull requests" (TP-11): each repo has one header.
   */
  async repoHeads(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-repo-head')).texts()).map(flat)
  }

  /** The label of each Coder insights link of the list, with no badge (FR-23). */
  async insightLinks(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-insights-link-label')).texts()).map(flat)
  }

  /**
   * For each Coder insights link of the list, true when Tab reaches it: it has no tabindex -1
   * (NFR-8).
   */
  async insightLinksInTabOrder(): Promise<boolean[]> {
    const out: boolean[] = []
    for (const link of await this.elementBy(testId('kiln-insights-link')).all())
      out.push((await link.attribute('tabindex')) !== '-1')
    return out
  }

  /** Opens the Coder insights screen with the first Coder insights link of the list (FR-23). */
  async openInsights(): Promise<void> {
    await this.elementBy(testId('kiln-insights-link')).first().click()
  }

  /** Reads the list again, with the Refresh button. */
  async refresh(): Promise<void> {
    await this.elementBy(role('button', { name: 'Refresh' })).click()
  }

  /** True when Refresh is disabled: the first read of the list runs (board Loading A). */
  async refreshDisabled(): Promise<boolean> {
    return (
      (await this.elementBy(role('button', { name: 'Refresh' })).attribute('disabled')) !== null
    )
  }

  /** True when the bar of 2 px under the toolbar runs: Kiln updates the list (board Loading B). */
  async progress(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-list-progress')).count()) > 0
  }

  /** True when the list section says that it is busy (aria-busy): a read runs with no list. */
  async busy(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-list-section')).attribute('aria-busy')) === 'true'
  }

  /** True when the toolbar has the switch of the views: only Stacks has it (DEC-4). */
  async hasViewSwitch(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-view-switch')).count()) > 0
  }

  /** The notice of the bar when 100 points or less remain (NFR-6). */
  async pointsLow(): Promise<string> {
    return (await this.elementBy(testId('kiln-list-points-low')).text()).replace(/\s+/g, ' ').trim()
  }

  /** The error of the last read, for example "The list did not refresh: Bad credentials". */
  async error(): Promise<string> {
    const error = this.elementBy(testId('kiln-list-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  /** The notice above the groups, for example the notice of a list with no stack data. */
  async notice(): Promise<string> {
    return (await this.elementBy(testId('kiln-list-notice')).text()).trim()
  }

  /** The text of an empty list. */
  async emptyText(): Promise<string> {
    return (await this.elementBy(testId('kiln-list-empty')).text()).replace(/\s+/g, ' ').trim()
  }
}

/**
 * The links dialog of a pull request (FR-7): its issue, its work items, the ADRs and the project,
 * or the reason of a gap mark. The dialog is in the portal of the app, so it is a root harness.
 */
@Harness({ host: testId('kiln-links-dialog') })
export class LinksDialogHarness extends ComponentHarness {
  /** For example "#226 Port the virtualizer test file". */
  async title(): Promise<string> {
    return flat(await this.elementBy(role('heading')).first().text())
  }

  /** The repo and the place in the stack, for example "joegaudet/ember-lattice · Stack #12, 2/4". */
  async hint(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-links-hint')).text())
  }

  /** Each row of the list: the term and its value, as the reader hears them. */
  async rows(): Promise<[string, string][]> {
    const terms = await this.elementBy(testId('kiln-links-term')).texts()
    const values = await this.elementBy(testId('kiln-links-value')).texts()
    return terms.map((term, i) => [flat(term), flat(values[i] ?? '')])
  }

  /** Why the pull request has a gap mark, or an empty text. */
  async gap(): Promise<string> {
    const gap = this.elementBy(testId('kiln-links-gap'))
    return (await gap.count()) === 0 ? '' : flat(await gap.text())
  }

  /** What the last action did, for example "Copied the links as Markdown.". */
  async status(): Promise<string> {
    return flat(await this.elementBy(role('status')).text())
  }

  /** The address of the link with this name, or null when there is no such link. */
  async linkOf(name: string): Promise<string | null> {
    const link = this.elementBy(role('link', { name }))
    return (await link.count()) === 0 ? null : link.first().attribute('href')
  }

  /** Clicks the button with this name. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).first().click()
  }

  /** Closes the dialog with its Close button. */
  async close(): Promise<void> {
    await this.elementBy(role('button', { name: 'Close' }))
      .first()
      .click()
  }

  /** True while the dialog shows. */
  async isOpen(): Promise<boolean> {
    return (await this.self.count()) > 0
  }
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The panel of the stack list: the drawing of the selected stack, its next step with the Merge
 * button, and its plan.
 */
@Harness({ host: testId('kiln-stack-inspector') })
export class StackInspectorHarness extends ComponentHarness {
  /** The name of the stack, for example "Lattice plan", or "Stack #12" with no plan. */
  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stack-inspector-title')).text())
  }

  /** The number of the stack or the repo beside the name, for example "#12", or an empty text. */
  async place(): Promise<string> {
    const place = this.elementBy(testId('kiln-stack-inspector-place'))
    return (await place.count()) === 0 ? '' : flat(await place.text())
  }

  /** The boxes of the drawing, top first, for example `['#229 Checks fail', '#224 Ready to merge']`. */
  async drawing(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-drawing-box')).texts()).map(flat)
  }

  /** The base branch under the drawing, for example "main", or an empty text with no stack. */
  async drawingBase(): Promise<string> {
    const base = this.elementBy(testId('kiln-drawing-base'))
    return (await base.count()) === 0 ? '' : flat(await base.text())
  }

  /** The Merge button of the panel, for example "Merge #224", or an empty text with no button. */
  async mergeLabel(): Promise<string> {
    const merge = this.elementBy(testId('kiln-stack-merge'))
    return (await merge.count()) === 0 ? '' : flat(await merge.text())
  }

  /** Merges the pull request at the base with the button of the panel. */
  async merge(): Promise<void> {
    await this.elementBy(testId('kiln-stack-merge')).click()
  }

  /** The next step, for example "Merge #224, then restack #226 on main." */
  async nextStep(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stack-inspector-next')).text())
  }

  /** The plan, for example "Plan Lattice plan Work items WI-7, WI-8 Issues LAT-41", or an empty text. */
  async plan(): Promise<string> {
    const plan = this.elementBy(testId('kiln-stack-inspector-plan'))
    return (await plan.count()) === 0 ? '' : flat(await plan.text())
  }

  /** Opens the Plan page with the link of the plan card (DEC-5). */
  async openPlan(): Promise<void> {
    await this.elementBy(testId('kiln-stack-inspector-plan-link')).click()
  }
}
