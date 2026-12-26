import { ChildHarness, ComponentHarness, Harness, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The recurrence panel of a group: the bar labels and the change. */
export interface InsightRecurrenceSummary {
  /** For example "4 of 10". */
  before: string
  /** For example "1 of 10" or "None yet". */
  after: string
  /** For example "−67%" or "Not measured". */
  change: string
  /** The line under the change, for example "Counts start when #147 merges.". */
  note: string
}

/** What one group of the Coder insights screen shows (FR-23, board InsightsCoder). */
export interface InsightRowSummary {
  title: string
  /** For example "Check" or "Guide". */
  kind: string
  /** For example "Open", "Merged" or "Dismissed". */
  state: string
  /** The branch of the group, for example "insights/console-log-in-src". */
  branch: string
  /** For example "Why a check: ESLint finds it on each push …", or an empty text. */
  why: string
  /** Each evidence chip, for example `['#131 round 2', '#134 round 1']`. */
  evidence: string[]
  /** For example "4 pull requests · 4 branches · 4 fixed · 2026-11-18 to 2026-12-04". */
  facts: string
  /** The insight pull request link, for example "#147 Coder insights: no console.log in src". */
  pr: string
  /** The chip of the insight pull request, for example "Draft" or "Merged", or an empty text. */
  prChip: string
  /** The line under the insight pull request, for example "Open · checks pass · live from GitHub". */
  prNote: string
  recurrence: InsightRecurrenceSummary
}

/** One evidence finding of an open group. */
export interface InsightFindingSummary {
  /** For example "#131 round 2". */
  round: string
  text: string
  path: string
  /** For example "Fixed". */
  state: string
}

/** One group of the Coder insights screen. */
@Harness({ host: testId('kiln-insight-row') })
export class InsightRowHarness extends ComponentHarness {
  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-insight-title')).text())
  }

  async state(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-insight-state')).text())
  }

  async #optional(id: string): Promise<string> {
    const part = this.elementBy(testId(id))
    return (await part.count()) === 0 ? '' : flat(await part.text())
  }

  async summary(): Promise<InsightRowSummary> {
    return {
      title: await this.title(),
      kind: await this.#optional('kiln-insight-kind'),
      state: await this.state(),
      branch: await this.#optional('kiln-insight-branch'),
      why: await this.#optional('kiln-insight-why'),
      evidence: (await this.elementBy(testId('kiln-insight-evidence')).texts()).map(flat),
      facts: await this.#optional('kiln-insight-facts'),
      pr: await this.#optional('kiln-insight-pr'),
      prChip: await this.#optional('kiln-insight-pr-chip'),
      prNote: await this.#optional('kiln-insight-pr-note'),
      recurrence: {
        before: await this.#optional('kiln-insight-before'),
        after: await this.#optional('kiln-insight-after'),
        change: await this.#optional('kiln-insight-change'),
        note: await this.#optional('kiln-insight-recurrence-note'),
      },
    }
  }

  /** The words of the toggle of the findings, for example "Show 3 findings". */
  async toggleText(): Promise<string> {
    return this.#optional('kiln-insight-toggle')
  }

  /** Shows or hides the findings of the group. */
  async toggle(): Promise<void> {
    await this.elementBy(testId('kiln-insight-toggle')).click()
  }

  /** The findings that show, in order. An empty list when the group is closed. */
  async findings(): Promise<InsightFindingSummary[]> {
    const rounds = await this.elementBy(testId('kiln-insight-finding-round')).texts()
    const texts = await this.elementBy(testId('kiln-insight-finding-text')).texts()
    const paths = await this.elementBy(testId('kiln-insight-finding-path')).texts()
    const states = await this.elementBy(testId('kiln-insight-finding-state')).texts()
    return rounds.map((round, i) => ({
      round: flat(round),
      text: flat(texts[i] ?? ''),
      path: flat(paths[i] ?? ''),
      state: flat(states[i] ?? ''),
    }))
  }

  /** The replay line of an open check, or an empty text. */
  async replay(): Promise<string> {
    return this.#optional('kiln-insight-replay')
  }

  /** The note of a dismissed group, or an empty text. */
  async dismissed(): Promise<string> {
    return this.#optional('kiln-insight-dismissed')
  }
}

/** One tile of the screen: its name, value and note. */
export interface InsightTileSummary {
  name: string
  value: string
  note: string
}

/** "How a group becomes a fix": the inspector of the Coder insights screen (TP-10). */
@Harness({ host: testId('kiln-insights-how') })
class InsightsHowHarness extends ComponentHarness {
  async steps(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-insights-step')).texts()).map(flat)
  }
}

/**
 * The Coder insights screen of one repo (FR-23 of the ladders and insights PRD, board
 * InsightsCoder): the tabs of the Insights area, the tiles, the run bar, one card for each group,
 * and the steps of a fix.
 */
@Harness({ host: testId('kiln-coder-insights') })
export class CoderInsightsHarness extends ComponentHarness {
  @ChildHarness(InsightRowHarness) accessor groups!: InsightRowHarness

  /** The heading: "Insights". */
  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-coder-insights-title')).text())
  }

  /** The line over the heading, for example "joegaudet/harnessed · TEAM HAR". */
  async overline(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-coder-insights-overline')).text())
  }

  /** The tabs of the Insights area, for example `['Coder insights 4']`. */
  async tabs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-insights-tab')).texts()).map(flat)
  }

  async tiles(): Promise<InsightTileSummary[]> {
    const names = await this.elementBy(testId('kiln-insights-tile-name')).texts()
    const values = await this.elementBy(testId('kiln-insights-tile-value')).texts()
    const notes = await this.elementBy(testId('kiln-insights-tile-note')).texts()
    return names.map((name, i) => ({
      name: flat(name),
      value: flat(values[i] ?? ''),
      note: flat(notes[i] ?? ''),
    }))
  }

  /** Each change that has the colour of a measured change, for example `['−67%']`. */
  async measuredChanges(): Promise<string[]> {
    const measured = await this.elementBy(testId('kiln-insight-change')).filter(async change =>
      ((await change.attribute('class')) ?? '').includes('kiln-insight-change-measured'),
    )
    return Promise.all(measured.map(async change => flat(await change.text())))
  }

  /** The arguments of the run, for example `['days=60', 'prs=3']`. */
  async runArgs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-insights-run-arg')).texts()).map(flat)
  }

  /** Clicks "Run Coder insights". */
  async run(): Promise<void> {
    await this.elementBy(testId('kiln-insights-run')).click()
  }

  /** The count of the "Run Coder insights" buttons: 1 or 0. */
  async runButtons(): Promise<number> {
    return this.elementBy(testId('kiln-insights-run')).count()
  }

  /** The titles of the steps of "How a group becomes a fix": in the inspector (TP-10). */
  async steps(): Promise<string[]> {
    return new InsightsHowHarness(this._env).steps()
  }

  /** What each group shows, in the order of the screen: open, listed, merged, measured, dismissed. */
  async rows(): Promise<InsightRowSummary[]> {
    const out: InsightRowSummary[] = []
    for (const group of await this.groups.all()) out.push(await group.summary())
    return out
  }

  /** One group, by its title. */
  async group(title: string): Promise<InsightRowHarness> {
    for (const group of await this.groups.all()) if ((await group.title()) === title) return group
    throw new Error(`The screen has no group "${title}"`)
  }

  /** The state of one group, by its title. */
  async stateOf(title: string): Promise<string> {
    return (await this.group(title)).state()
  }

  /** The text in the place of the Run button, or an empty text. */
  async runNote(): Promise<string> {
    const note = this.elementBy(testId('kiln-coder-insights-run-note'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** Why the screen shows no group, or an empty text. */
  async message(): Promise<string> {
    const message = this.elementBy(testId('kiln-coder-insights-message'))
    return (await message.count()) === 0 ? '' : flat(await message.text())
  }
}
