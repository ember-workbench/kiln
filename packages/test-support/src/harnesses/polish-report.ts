import { ComponentHarness, Harness, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The polish report of a round (FR-16 of the ladders and insights PRD, board PolishReport): the
 * Kiln chrome, and the report page of the knowledge base in a sandboxed frame. A harness cannot
 * read inside the frame, so it reads the attributes of the frame.
 */
@Harness({ host: testId('kiln-polish-report') })
export class PolishReportHarness extends ComponentHarness {
  /** The text of each crumb, for example "Stack #5". */
  async crumbs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-polish-report-crumb')).texts()).map(flat)
  }

  /** The title, for example "The polish report of round 3". */
  async title(): Promise<string> {
    return this.#text('kiln-polish-report-title')
  }

  /** The line under the title: where polish-once committed the page. */
  async where(): Promise<string> {
    return this.#text('kiln-polish-report-where')
  }

  /** The name of each item of the round switch, for example "Round 1". */
  async rounds(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-polish-report-round')).texts()).map(flat)
  }

  /** The name of the round switch item with `aria-pressed="true"` (board PolishReport), or ''. */
  async selectedRound(): Promise<string> {
    const on = await this.elementBy(testId('kiln-polish-report-round')).filter(
      async item => (await item.attribute('aria-pressed')) === 'true',
    )
    return on.length === 1 ? flat(await on[0]!.text()) : ''
  }

  /** Selects a round with the round switch. */
  async openRound(round: number): Promise<void> {
    const found = await this.elementBy(testId('kiln-polish-report-round')).filter(
      async item => flat(await item.text()) === `Round ${round}`,
    )
    if (found.length !== 1) throw new Error(`There are ${found.length} items Round ${round}`)
    await found[0]!.click()
  }

  /** Clicks "Back to the Polish tab". */
  async back(): Promise<void> {
    await this.elementBy(testId('kiln-polish-report-back')).click()
  }

  /** The address of "Open in the knowledge base", or null. */
  async knowledgeBaseLink(): Promise<string | null> {
    const link = this.elementBy(testId('kiln-polish-report-kb'))
    return (await link.count()) === 0 ? null : link.attribute('href')
  }

  /** The note about the sandboxed frame. */
  async note(): Promise<string> {
    return this.#text('kiln-polish-report-note')
  }

  /** The message when Kiln cannot show the report, or an empty text. */
  async message(): Promise<string> {
    return this.#text('kiln-polish-report-message')
  }

  /** The `sandbox` attribute of the frame (an empty text allows nothing), or null with no frame. */
  async frameSandbox(): Promise<string | null> {
    const frame = this.elementBy(testId('kiln-polish-report-frame'))
    return (await frame.count()) === 0 ? null : frame.attribute('sandbox')
  }

  /** The HTML that the frame shows (its `srcdoc`), or null with no frame. */
  async frameDocument(): Promise<string | null> {
    const frame = this.elementBy(testId('kiln-polish-report-frame'))
    return (await frame.count()) === 0 ? null : frame.attribute('srcdoc')
  }

  async #text(id: string): Promise<string> {
    const element = this.elementBy(testId(id))
    return (await element.count()) === 0 ? '' : flat(await element.text())
  }
}
