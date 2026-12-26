import { ComponentHarness, Harness, label, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The plans of the story stick (Kiln Tracker FR-7, `#/stick`): one link for each plan of the
 * knowledge bases of the repos of the list.
 */
@Harness({ host: testId('kiln-stick-plans') })
export class StickPlansHarness extends ComponentHarness {
  /** Each plan, for example "The template is the configuration joegaudet/ember-lattice · 11 work items". */
  async plans(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stick-plan')).texts()).map(flat)
  }

  /** True when skeleton items show: Kiln reads the list and the links (board Loading A). */
  async loading(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-stick-plans-skeleton')).count()) > 0
  }

  /** The text of the page with no plan, or an empty text. */
  async empty(): Promise<string> {
    const empty = this.elementBy(testId('kiln-stick-plans-empty'))
    return (await empty.count()) === 0 ? '' : flat(await empty.text())
  }

  /** Opens the story stick of a plan by its title. */
  async open(title: string): Promise<void> {
    const plans = await this.elementBy(testId('kiln-stick-plan')).filter(async plan =>
      flat(await plan.text()).startsWith(`${title} `),
    )
    if (plans.length !== 1) throw new Error(`There are ${plans.length} plans "${title}"`)
    await plans[0]!.click()
  }
}

/**
 * The story stick of one plan (Kiln Tracker FR-7): the choices of the toolbar, the stats line,
 * the message of a loop, the legend and the panel of the selected bar. The bars are a Lattice
 * timeline: read them with `TimelineHarness` of `@ember-lattice/test-support`.
 */
@Harness({ host: testId('kiln-stick') })
export class StoryStickHarness extends ComponentHarness {
  /** The title of the plan. */
  async plan(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stick-plan-title')).text())
  }

  /** The link "Story stick" of the breadcrumb: it opens the list of the plans. */
  async openPlans(): Promise<void> {
    await this.elementBy(role('link', { name: 'Story stick' })).click()
  }

  /**
   * The selected choice of each group of the toolbar, for example
   * `['One bar at a time in each lane', '2', 'What is left']`. The lanes show only in the lane
   * mode.
   */
  async choices(): Promise<string[]> {
    const selected = await this.elementBy(role('radio')).filter(
      async radio => (await radio.attribute('aria-checked')) === 'true',
    )
    return Promise.all(selected.map(async radio => flat(await radio.text())))
  }

  /** Selects a choice of the toolbar by its name, for example "What is left" or "2". */
  async choose(name: string): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** The label of the lane choice, for example "Lanes of Render", or an empty text. */
  async lanesLabel(): Promise<string> {
    const label = this.elementBy(testId('kiln-stick-lanes-label'))
    return (await label.count()) === 0 ? '' : flat(await label.text())
  }

  /** The parts of the stats line, for example "The medians alone 34 points". */
  async stats(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stick-stat')).texts()).map(flat)
  }

  /** The message of a loop of blockers, or an empty text. */
  async loop(): Promise<string> {
    const loop = this.elementBy(testId('kiln-stick-loop'))
    return (await loop.count()) === 0 ? '' : flat(await loop.text())
  }

  /** The message of a plan that the stick cannot draw, or an empty text. */
  async notice(): Promise<string> {
    const notice = this.elementBy(testId('kiln-stick-notice'))
    return (await notice.count()) === 0 ? '' : flat(await notice.text())
  }

  /** The names of the legend. */
  async legend(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stick-key')).texts()).map(flat)
  }
}

/**
 * The panel of the selected bar (board Stick): the inspector of the story stick, or a block of the
 * Plan page. Its key and lane, its title and state, the three estimates, the lines of the reasons,
 * what blocks it, and where the plan ends.
 */
@Harness({ host: testId('kiln-stick-why') })
export class StickInspectorHarness extends ComponentHarness {
  /** The head: the key and the lane, for example "WI-7 · Data and UI", or "Work item". */
  async place(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stick-place')).text())
  }

  /** The title of the bar, or "Select a bar" when no bar is selected. */
  async name(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stick-name')).text())
  }

  /** The state of the bar, for example "To do". */
  async state(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stick-state')).text())
  }

  /** The three estimates of the selected bar, for example `['3 minimum', '5 median', '13 maximum']`. */
  async estimates(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stick-estimate')).texts()).map(flat)
  }

  /** The lines of the reasons: why it ends there, why it starts there, its slack and its share. */
  async lines(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-stick-line')).texts()).map(flat)
  }

  /** The blockers of the bar, for example "WI-4", or "None". */
  async blockedBy(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stick-blocked-by')).text())
  }

  /** The items that the bar blocks, for example "WI-9, WI-10", or "None". */
  async blocks(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stick-blocks')).text())
  }

  /** The card "The plan ends": the range of the span and its median. */
  async planEnds(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-stick-plan-ends')).text())
  }

  /** The link of the selected bar to its issue, for example "Open HAR-62", or an empty text. */
  async issueLink(): Promise<string> {
    const link = this.elementBy(testId('kiln-stick-issue'))
    return (await link.count()) === 0 ? '' : flat(await link.text())
  }
}

/**
 * The import of the plan into the team of the user (Kiln Tracker FR-14), on the story stick: the
 * import button, the report of the last import or delete, and the message of a plan that goes
 * to another team.
 */
@Harness({ host: testId('kiln-stick') })
export class PlanImportHarness extends ComponentHarness {
  /** True when the stick shows the import. */
  async present(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-plan-import')).count()) > 0
  }

  /** The text of the import button, for example "Import into the team". */
  async button(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-import-button')).text())
  }

  /** True when the import button is on. */
  async canImport(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-plan-import-button')).attribute('disabled')) === null
  }

  async import(): Promise<void> {
    await this.elementBy(testId('kiln-plan-import-button')).click()
  }

  /** True when the stick shows Delete the import. */
  async canDelete(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-plan-import-delete')).count()) > 0
  }

  async deleteImport(): Promise<void> {
    await this.elementBy(testId('kiln-plan-import-delete')).click()
  }

  /** Each line of the report of the last import or delete. */
  async report(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-import-line')).texts()).map(flat)
  }

  /** Why Kiln does not import the plan, or an empty text. */
  async message(): Promise<string> {
    const message = this.elementBy(testId('kiln-plan-import-message'))
    return (await message.count()) === 0 ? '' : flat(await message.text())
  }
}

/**
 * The story stick over the issues of a project or a cycle (Kiln Tracker WI-16, FR-16): the
 * forecast panel of the Plan board, and the edits of a bar. The stats, the legend and the reasons
 * of the selected bar are those of `StoryStickHarness`. The bars are a Lattice timeline: read and
 * select them with `TimelineHarness`.
 */
@Harness({ host: testId('kiln-issue-stick') })
export class IssueStickHarness extends ComponentHarness {
  /** The line over the title, for example "Project · HAR". */
  async eyebrow(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issue-stick-eyebrow')).text())
  }

  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issue-stick-title')).text())
  }

  /** The text of a stick with no issue, or an empty text. */
  async empty(): Promise<string> {
    const empty = this.elementBy(testId('kiln-issue-stick-empty'))
    return (await empty.count()) === 0 ? '' : flat(await empty.text())
  }

  /** The three lines of the forecast: when what is left lands, the method and the range check. */
  async forecast(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-forecast-line')).texts()).map(flat)
  }

  /** The chance to land by each count of weeks, for example "2 weeks 71%". */
  async chances(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-forecast-chance')).texts()).map(flat)
  }

  /** The line of the item that sets the span most often, or an empty text. */
  async critical(): Promise<string> {
    const line = this.elementBy(testId('kiln-forecast-critical'))
    return (await line.count()) === 0 ? '' : flat(await line.text())
  }

  /** The summary of the bars of the plan end (the name of the histogram). */
  async histogram(): Promise<string> {
    return (await this.elementBy(testId('kiln-forecast-histogram')).attribute('aria-label')) ?? ''
  }

  /** The likely days, the lane and the blocker choices of the panel of the selected bar. */
  async edits(): Promise<{ median: string; lane: string; blockers: string[] }> {
    const chosen = async (name: string) =>
      (await this.elementBy(label(name)).selectedOptions())[0] ?? ''
    const blockers = (await this.elementBy(testId('kiln-stick-blocker-option')).texts()).map(flat)
    const median = await this.elementBy(label('Likely')).inputValue()
    return { median, lane: await chosen('Lane'), blockers }
  }

  /** Types the likely time of the selected bar, for example 3 or "2d", and leaves the field. */
  async setMedian(time: number | string): Promise<void> {
    const input = this.elementBy(label('Likely'))
    await input.fill(String(time))
    await input.blur()
  }

  async setLane(lane: string): Promise<void> {
    await this.elementBy(label('Lane')).selectOption(lane)
  }

  async addBlocker(key: string): Promise<void> {
    await this.elementBy(label('Add a blocker')).selectOption(key)
  }

  /** Why the document refused the last edit, or an empty text. */
  async error(): Promise<string> {
    const error = this.elementBy(testId('kiln-issue-stick-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  /** Presses Mod+Z (undo) on the page. */
  async undo(): Promise<void> {
    await this.self.press('Control+z')
  }

  /**
   * Drags the end of the bar of `key` by `px` with the pointer. The Query API has no pointer
   * events, so this works only with an in-page driver (`@harnessed-ts/ember`, `@harnessed-ts/dom`).
   */
  async dragEnd(key: string, px: number): Promise<void> {
    const bar = globalThis.document
      ?.querySelector(`[data-test-kiln-issue-stick] [data-bar-id="${CSS.escape(key)}"]`)
      ?.querySelector<HTMLElement>('.lt-timeline-bar')
    if (!bar) throw new Error(`IssueStickHarness: the bar "${key}" is not rendered.`)
    const { right, top } = bar.getBoundingClientRect()
    const at = (clientX: number) => ({ bubbles: true, clientX, clientY: top + 2, pointerId: 1 })
    bar.dispatchEvent(new PointerEvent('pointerdown', at(right - 2)))
    document.dispatchEvent(new PointerEvent('pointerup', at(right - 2 + px)))
    // The next read of the harness waits for the render of the edit.
    await this.self.count()
  }
}
