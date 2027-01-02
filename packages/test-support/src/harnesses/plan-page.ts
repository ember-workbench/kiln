import { ChildHarness, ComponentHarness, Harness, testId } from '@harnessed-ts/core'
import { gridRows } from './grid-rows'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** What one work item card of the Plan page shows (FR-19). */
export interface PlanItemSummary {
  /** The ID and the title, for example "WI-8 Port the virtualizer tests". */
  title: string
  /** The number of each pull request of the work item, for example `['#226', '#229']`. */
  prs: string[]
  /** The count of ladder lines: one for each pull request with a polish round. */
  ladders: number
}

/** One row of the section "Polish ladders of the plan" (board Plan). */
export interface PlanLadderRow {
  /** The ID and the title of the work item, for example "WI-1 The runner, on its own". */
  name: string
  /** The pull request and where its ladder is, for example "#141 · Up to date at 7d20b1e". */
  about: string
  /** The health with its change and the open chip, for example "71 → 86 +15 None open". */
  health: string
}

/** One work item card of the Plan page. */
@Harness({ host: testId('kiln-plan-page-item') })
export class PlanItemHarness extends ComponentHarness {
  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-page-item-title')).text())
  }

  async prs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-pr-number')).texts()).map(flat)
  }

  /** The count of ladder lines: one for each pull request with a polish round. */
  async ladders(): Promise<number> {
    return this.elementBy(testId('kiln-plan-page-ladder-line')).count()
  }

  /** The line of each pull request: its number and its state, for example "#141 Ready to merge". */
  async lines(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-page-pr-line')).texts()).map(flat)
  }

  /** The ladder line of each pull request, for example "86 after 2 rounds" or "No rounds yet". */
  async ladderLines(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-page-ladder-text')).texts()).map(flat)
  }

  /** The count of the full ladder strips that show: the card shows one when the user opens a line. */
  async strips(): Promise<number> {
    return this.elementBy(testId('kiln-ladder-strip')).count()
  }

  /** Opens the full ladder of the first pull request with a polish round. */
  async openLadder(): Promise<void> {
    await this.elementBy(testId('kiln-plan-page-ladder-line')).first().click()
  }

  /** The text that shows when the work item has no pull request, or an empty text. */
  async empty(): Promise<string> {
    const empty = this.elementBy(testId('kiln-plan-page-no-pr'))
    return (await empty.count()) === 0 ? '' : flat(await empty.text())
  }

  /** Opens the first pull request of the work item in the PR frame. */
  async openPr(): Promise<void> {
    await this.elementBy(testId('kiln-pr-title')).first().click()
  }

  async summary(): Promise<PlanItemSummary> {
    return { title: await this.title(), prs: await this.prs(), ladders: await this.ladders() }
  }
}

/** One row of the section "Polish ladders of the plan". */
@Harness({ host: testId('kiln-plan-page-polish-row') })
export class PlanLadderRowHarness extends ComponentHarness {
  async summary(): Promise<PlanLadderRow> {
    const part = async (id: string) => flat(await this.elementBy(testId(id)).text())
    return {
      name: await part('kiln-plan-page-polish-name'),
      about: await part('kiln-plan-page-polish-about'),
      health: await part('kiln-plan-page-polish-health'),
    }
  }
}

/**
 * The Plan page (FR-19 of the ladders and insights PRD): one plan with its work items, the pull
 * requests of each work item and their polish ladders.
 */
@Harness({ host: testId('kiln-plan-page') })
export class PlanPageHarness extends ComponentHarness {
  @ChildHarness(PlanItemHarness) accessor cards!: PlanItemHarness
  @ChildHarness(PlanLadderRowHarness) accessor ladderRows!: PlanLadderRowHarness

  /** The title of the plan. */
  async title(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-page-title')).text())
  }

  /** What each work item card shows, in plan order. */
  async items(): Promise<PlanItemSummary[]> {
    const out: PlanItemSummary[] = []
    for (const card of await this.cards.all()) out.push(await card.summary())
    return out
  }

  /** The card of one work item, by its ID. */
  async item(id: string): Promise<PlanItemHarness> {
    for (const card of await this.cards.all())
      if ((await card.title()).startsWith(`${id} `)) return card
    throw new Error(`The Plan page has no work item ${id}`)
  }

  /**
   * Each row of the Lattice grid "Requirements": the ID, the title, the work items, the pull
   * requests and their health, for example "FR-3 The tests of the virtualizer WI-8 #229 To review".
   */
  async requirements(): Promise<string[]> {
    return gridRows(this, 'Requirements')
  }

  /** Each row of the section "Polish ladders of the plan", in plan order. */
  async polishLadders(): Promise<PlanLadderRow[]> {
    const rows: PlanLadderRow[] = []
    for (const row of await this.ladderRows.all()) rows.push(await row.summary())
    return rows
  }

  /**
   * Each decision of the plan: the ADRs of its pull requests, then the decisions of the PRD page.
   * Its ID, its title, then what it covers, for example "DEC-1 Three browsers Covers FR-3. In #144.".
   */
  async decisions(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-page-decision')).texts()).map(flat)
  }

  /** Why the page shows no requirement and no decision from the PRD page, or an empty text. */
  async prdMessage(): Promise<string> {
    const message = this.elementBy(testId('kiln-plan-page-prd-message'))
    return (await message.count()) === 0 ? '' : flat(await message.text())
  }

  /** The crumbs, for example "Plans › joegaudet/harnessed › Playwright driver". */
  async crumbs(): Promise<string> {
    return (await this.elementBy(testId('kiln-plan-page-crumb')).texts()).map(flat).join(' › ')
  }

  /**
   * The line over the title: the kind, the status chip and the owner with the date of the last
   * update, for example "Product requirements Approved Joe Gaudet · updated 2026-12-03".
   */
  async overline(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-page-overline')).text())
  }

  /** The paragraph under the title. */
  async intro(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-page-intro')).text())
  }

  /** The line under the actions: the counts of the PRD and its epic, for example "9 FRs · 3 NFRs · 5 work items · epic HAR-58". */
  async meta(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-plan-page-meta')).text())
  }

  /** The note next to the heading of each section, for example "Lengths of time, not dates.", in order. */
  async notes(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-page-note')).texts()).map(flat)
  }

  /** Follows a link of the list "On this page". */
  async openSection(name: string): Promise<void> {
    const links = await this.elementBy(testId('kiln-plan-page-section-link')).filter(
      async link => flat(await link.text()) === name,
    )
    if (!links[0]) throw new Error(`The list "On this page" has no ${name}`)
    await links[0].click()
  }

  /** The addresses of the links of the list "On this page", with no address two times. */
  async sectionAddresses(): Promise<string[]> {
    const links = await this.elementBy(testId('kiln-plan-page-section-link')).filter(
      async () => true,
    )
    return [...new Set(await Promise.all(links.map(async a => (await a.attribute('href')) ?? '')))]
  }

  /** The links of the list "On this page", in order. */
  async sections(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-page-section-link')).texts()).map(flat)
  }

  /** The points of each work item card, for example "3 to 13 points, median 5". */
  async points(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-page-item-points')).texts()).map(flat)
  }

  /** The headline of the forecast, for example "What is left lands in 1 to 3 weeks, most likely 1.5.", or an empty text. */
  async forecast(): Promise<string> {
    const title = this.elementBy(testId('kiln-plan-forecast-title'))
    return (await title.count()) === 0 ? '' : flat(await title.text())
  }

  /** The lines under the headline of the forecast: the runs and the times, then the check of the ranges. */
  async forecastNotes(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-forecast-note')).texts()).map(flat)
  }

  /** The marks of the chart of the runs, for example `['P10 13', 'Median 18', 'P90 28']`. */
  async runMarks(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-runs-mark')).texts()).map(flat)
  }

  /** The count of the bars of the chart of the runs. */
  async runBins(): Promise<number> {
    return this.elementBy(testId('kiln-plan-runs-bin')).count()
  }

  /** Each row of the chance to land, for example "Within 2 weeks 71%". */
  async chances(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-plan-chance')).texts()).map(flat)
  }

  /** The item that sets the span most often, in words, or an empty text. */
  async driver(): Promise<string> {
    const driver = this.elementBy(testId('kiln-plan-driver'))
    return (await driver.count()) === 0 ? '' : flat(await driver.text())
  }

  /** The message of a plan that Kiln cannot show, or an empty text. */
  async message(): Promise<string> {
    const message = this.elementBy(testId('kiln-plan-page-message'))
    return (await message.count()) === 0 ? '' : flat(await message.text())
  }
}
