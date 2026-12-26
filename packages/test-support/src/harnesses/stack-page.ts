import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The plan panel of the stack page: the PRD card, the requirements and the decisions. */
@Harness({ host: testId('kiln-stack-plan') })
class StackPlanHarness extends ComponentHarness {
  /** True when the page shows the plan panel. */
  async hasPlanPanel(): Promise<boolean> {
    return (await this.count()) === 1
  }

  /** The accessible name of the progress bar of the PRD card. */
  async progress(): Promise<string> {
    return (await this.elementBy(testId('kiln-stack-progress')).attribute('aria-label')) ?? ''
  }

  /**
   * Each work item row of the PRD card: the ID, the title, the pull request and its state, for
   * example "WI-3 The Playwright driver #144 To review".
   */
  async workItems(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-item')).texts()).map(flat)
  }

  /** Each requirement chip and its state, for example `FR-7 draft` or `FR-8 none`. */
  async requirements(): Promise<string[]> {
    const out: string[] = []
    for (const chip of await this.elementBy(testId('kiln-plan-req')).all())
      out.push(`${flat(await chip.text())} ${(await chip.attribute('data-state')) ?? ''}`.trim())
    return out
  }

  /** The count of covered requirements, for example "7 of 9 covered". */
  async coverage(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-coverage')).text())
  }

  /** The requirements with no pull request and their work items, for example "FR-8 and FR-9 wait on WI-5.", or an empty text. */
  async waiting(): Promise<string> {
    const note = this.elementBy(testId('kiln-plan-req-wait'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** Each decision of the stack, for example "DEC-2 The runner owns the browser … #141, #142". */
  async decisions(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-decision')).texts()).map(flat)
  }

  /** Clicks "Open the plan" of the PRD card. */
  async openPlan(): Promise<void> {
    await this.elementBy(testId('kiln-stack-open-plan')).click()
  }

  /** The message of the plan panel when it cannot show the plan, or an empty text. */
  async planMessage(): Promise<string> {
    const message = this.elementBy(testId('kiln-stack-plan-message'))
    return (await message.count()) === 0 ? '' : flat(await message.text())
  }

  /** The status chip of the PRD card, for example "Approved", or an empty text. */
  async prdStatus(): Promise<string> {
    const chip = this.elementBy(testId('kiln-stack-prd-status'))
    return (await chip.count()) === 0 ? '' : flat(await chip.text())
  }

  /** The line under the title of the PRD card. */
  async prdSource(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stack-prd-source')).text())
  }
}

/**
 * The stack page (FR-17 and FR-18 of the ladders and insights PRD, board Main): the crumbs, the
 * name of the stack and its chips, the four tiles, the pull requests of the stack, and the plan
 * panel with the PRD card, the requirements and the decisions.
 */
@Harness({ host: testId('kiln-stack-page') })
export class StackPageHarness extends ComponentHarness {
  /** The plan of the stack: in the inspector of the three panes (TP-10), so not in the page. */
  get #plan(): StackPlanHarness {
    return new StackPlanHarness(this._env)
  }

  /** The crumbs, for example "Stacks › joegaudet/harnessed › Stack #5". */
  async crumbs(): Promise<string> {
    const texts = await this.elementBy(testId('kiln-stack-crumb')).texts()
    return texts.map(flat).join(' › ')
  }

  /** The name of the stack: the title of its PRD, or "Stack #n". */
  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stack-title')).text())
  }

  /** The line over the name, for example "Stack #12 · 4 pull requests · base main". */
  async overline(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stack-overline')).text())
  }

  /** The chips under the name, for example `['PRD · Playwright driver', 'HAR-58']`. */
  async chips(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stack-chip')).texts()).map(flat)
  }

  /** Each tile, its name then its value, for example "Plan 1 to 3 weeks most likely 1.5". */
  async tiles(): Promise<string[]> {
    const names = await this.elementBy(testId('kiln-stack-tile-name')).texts()
    const values = await this.elementBy(testId('kiln-stack-tile-value')).texts()
    return names.map((name, i) => flat(`${name} ${values[i] ?? ''}`))
  }

  /** The note under the value of each tile, for example "Review #142, then review #144." */
  async notes(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stack-tile-note')).texts()).map(flat)
  }

  /** Clicks the link of the Plan tile: "See the forecast" or "See the plan". */
  async openForecast(): Promise<void> {
    await this.elementBy(testId('kiln-stack-tile-link')).click()
  }

  /** The number of each pull request of the stack, top first. */
  async prs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-number')).texts()).map(flat)
  }

  /**
   * The header of each card, top first: the state, the checks, the lines, the author and the
   * age, for example "To review 12 checks +412 −38 dokafor · 2 h ago".
   */
  async heads(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-head')).texts()).map(flat)
  }

  /** The foot of the rail, for example "main at 3e9f0c2 · the stack needs no restack". */
  async railFoot(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-rail-foot')).text())
  }

  /** True when the page shows the plan panel. */
  async hasPlanPanel(): Promise<boolean> {
    return this.#plan.hasPlanPanel()
  }

  /** The accessible name of the progress bar of the PRD card. */
  async progress(): Promise<string> {
    return this.#plan.progress()
  }

  /**
   * Each work item row of the PRD card: the ID, the title, the pull request and its state, for
   * example "WI-3 The Playwright driver #144 To review".
   */
  async workItems(): Promise<string[]> {
    return this.#plan.workItems()
  }

  /** Each requirement chip and its state, for example `FR-7 draft` or `FR-8 none`. */
  async requirements(): Promise<string[]> {
    return this.#plan.requirements()
  }

  /** The count of covered requirements, for example "7 of 9 covered". */
  async coverage(): Promise<string> {
    return this.#plan.coverage()
  }

  /** The requirements with no pull request and their work items, for example "FR-8 and FR-9 wait on WI-5.", or an empty text. */
  async waiting(): Promise<string> {
    return this.#plan.waiting()
  }

  /** Each decision of the stack, for example "DEC-2 The runner owns the browser … #141, #142". */
  async decisions(): Promise<string[]> {
    return this.#plan.decisions()
  }

  /** Clicks "Open the plan" of the PRD card. */
  async openPlan(): Promise<void> {
    return this.#plan.openPlan()
  }

  /** The message of the plan panel when it cannot show the plan, or an empty text. */
  async planMessage(): Promise<string> {
    return this.#plan.planMessage()
  }

  /** The buttons of the header, for example `['Refresh', 'Open on GitHub', 'Merge #141']`. */
  async actions(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stack-action')).texts()).map(flat)
  }

  /** The address of "Merge #n" when it opens the merge box of GitHub, else an empty text. */
  async mergeUrl(): Promise<string> {
    return (await this.elementBy(testId('kiln-stack-merge')).attribute('href')) ?? ''
  }

  /** Clicks "Merge #n": the demo merges the bottom pull request in its store (TP-9). */
  async merge(): Promise<void> {
    await this.elementBy(testId('kiln-stack-merge')).click()
  }

  /** The place on the rail of the pull request to review next, for example "3/4", or an empty text. */
  async current(): Promise<string> {
    const marks = await this.elementBy(testId('kiln-pos')).filter(
      async mark => (await mark.attribute('data-current')) === 'true',
    )
    return marks.length === 1 ? flat(await marks[0]!.text()) : ''
  }

  /** The status chip of the PRD card, for example "Approved", or an empty text. */
  async prdStatus(): Promise<string> {
    return this.#plan.prdStatus()
  }

  /** The line under the title of the PRD card. */
  async prdSource(): Promise<string> {
    return this.#plan.prdSource()
  }

  /** The items of the view switch of the stack, for example `['Ladders', 'Graph', 'Tree']`. */
  async views(): Promise<string[]> {
    // The view switch is the one radio group of the page.
    return (await this.elementBy(role('radio')).texts()).map(flat)
  }

  /** The selected item of the view switch. */
  async view(): Promise<string> {
    const radios = await this.elementBy(role('radio')).filter(
      async radio => (await radio.attribute('aria-checked')) === 'true',
    )
    return radios.length === 1 ? flat(await radios[0]!.text()) : ''
  }

  /** Selects a view of the stack with the switch. */
  async chooseView(name: string): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** The view of the stack that shows now: `ladders`, `graph` or `tree`. */
  async shown(): Promise<string> {
    return (await this.elementBy(testId('kiln-stack-main')).attribute('data-view')) ?? ''
  }

  /**
   * The number of tiles in each row, for example `[2, 2]`: the four cards go two by two. In-page
   * driver only.
   */
  async tileRows(): Promise<number[]> {
    const tiles = globalThis.document?.querySelectorAll<HTMLElement>('[data-test-kiln-stack-tile]')
    const rows = new Map<number, number>()
    for (const tile of tiles ?? []) rows.set(tile.offsetTop, (rows.get(tile.offsetTop) ?? 0) + 1)
    return [...rows.values()]
  }

  /** The count of columns: 2 when the plan panel is next to the stack, 1 when it is below. */
  async columns(): Promise<number> {
    const main = await this.elementBy(testId('kiln-stack-main')).boundingBox()
    const plan = await this.#plan.self.boundingBox()
    return plan.y >= main.y + main.height - 1 ? 1 : 2
  }
}
