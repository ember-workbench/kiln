import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The feature cycles (Kiln Tracker WI-32, `#/insights/cycles`): the four metrics, the feature
 * now with its prediction, the check of the predictions and the cycles of the last 12
 * features. The 10 features most like the feature now are a Lattice grid: read them with
 * `GridHarness.named(env, 'The 10 Live features most like it')` of `@ember-lattice/test-support`.
 */
@Harness({ host: testId('kiln-cycles') })
export class CyclesHarness extends ComponentHarness {
  async #text(id: string): Promise<string> {
    const found = this.elementBy(testId(id))
    return (await found.count()) === 0 ? '' : flat(await found.text())
  }

  async #texts(id: string): Promise<string[]> {
    return (await this.elementBy(testId(id)).texts()).map(flat)
  }

  /** The team and the window, for example "Team HAR · the last 22 weeks". */
  async scope(): Promise<string> {
    return this.#text('kiln-cycles-scope')
  }

  /** The tabs of the Insights area, for example `['Feature cycles', 'Coder insights 4']`. */
  async tabs(): Promise<string[]> {
    return this.#texts('kiln-insights-tab')
  }

  /** The tab of the page now, for example "Feature cycles". */
  async currentTab(): Promise<string> {
    const current = await this.elementBy(testId('kiln-insights-tab')).filter(
      async tab => (await tab.attribute('aria-current')) === 'page',
    )
    return current.length === 1 ? flat(await current[0]!.text()) : ''
  }

  /** The title of the page with no answer, such as "No team", or an empty text. */
  async empty(): Promise<string> {
    return this.#text('kiln-cycles-empty')
  }

  /** The error of a read that failed, or an empty text. */
  async error(): Promise<string> {
    const alert = this.elementBy(role('alert'))
    return (await alert.count()) === 0 ? '' : flat(await alert.text())
  }

  /** Each metric card, for example "LIVE FEATURES 1.4 each week 31 features in 22 weeks". */
  async metrics(): Promise<string[]> {
    return this.#texts('kiln-cycles-metric')
  }

  /** The line under the halt rate: where the halts come from. */
  async coverage(): Promise<string> {
    return this.#text('kiln-cycles-coverage')
  }

  /** The flag of the feature now, or an empty text. */
  async now(): Promise<string> {
    return this.#text('kiln-cycles-now')
  }

  /** Each stage of the feature now, for example "Build 9 days". */
  async stages(): Promise<string[]> {
    return this.#texts('kiln-cycles-stage')
  }

  /** The signals of the feature now, in one line. */
  async signals(): Promise<string> {
    return this.#text('kiln-cycles-signals')
  }

  /** The prediction, for example "Live in 3 to 8 days, most likely 5". */
  async headline(): Promise<string> {
    return this.#text('kiln-cycles-headline')
  }

  /** The text under the prediction. */
  async note(): Promise<string> {
    return this.#text('kiln-cycles-note')
  }

  /** The summary of the chart of the runs, or an empty text. */
  async runs(): Promise<string> {
    const chart = this.elementBy(testId('kiln-cycles-runs'))
    return (await chart.count()) === 0 ? '' : ((await chart.attribute('aria-label')) ?? '')
  }

  /** The check of the predictions, for example "19 of 22 features went Live ...". */
  async check(): Promise<string> {
    return this.#text('kiln-cycles-check')
  }

  /** The note over the table of the 10 features most like the feature now. */
  async likeNote(): Promise<string> {
    return this.#text('kiln-cycles-like-note')
  }

  /** Each row of the chart of the cycles, for example "runner.split Benchdog 16 pts 10.9 d". */
  async cycles(): Promise<string[]> {
    return this.#texts('kiln-cycles-row')
  }

  /** The summary of the chart of the cycles. */
  async chart(): Promise<string> {
    const chart = this.elementBy(testId('kiln-cycles-chart'))
    return (await chart.count()) === 0 ? '' : ((await chart.attribute('aria-label')) ?? '')
  }

  /** The stages of the newest feature with no flag, in one line, or an empty text. */
  async noFlag(): Promise<string> {
    return this.#text('kiln-cycles-no-flag')
  }
}
