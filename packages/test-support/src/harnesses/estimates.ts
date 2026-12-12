import { ComponentHarness, Harness, label, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The insights of the estimates (Kiln Tracker WI-23, `#/insights/estimates`): the range check,
 * the progress of the projects and the cycles, and the flow of the states. The sizes are a
 * Lattice grid: read them with `GridHarness.named(env, 'The build time and the ship time of each
 * size')` of `@ember-lattice/test-support`.
 */
@Harness({ host: testId('kiln-estimates') })
export class EstimatesHarness extends ComponentHarness {
  async #texts(id: string): Promise<string[]> {
    return (await this.elementBy(testId(id)).texts()).map(flat)
  }

  /** The scope and its Live issues, for example "Team HAR · 28 Live issues". */
  async scope(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-estimates-scope')).text())
  }

  /** The words of the range check. */
  async check(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-estimates-check')).text())
  }

  /** Each project, for example "Playwright driver 0 of 18 points done · 18 left · 5 issues". */
  async projects(): Promise<string[]> {
    return this.#texts('kiln-estimates-project')
  }

  /** Each cycle, in the words of a project. */
  async cycles(): Promise<string[]> {
    return this.#texts('kiln-estimates-cycle')
  }

  /** The issues in each state now, for example "In review 3". */
  async flow(): Promise<string[]> {
    return this.#texts('kiln-estimates-flow')
  }

  /** Chooses the scope: "The whole team" or the name of a project. */
  async chooseScope(name: string): Promise<void> {
    await this.elementBy(label('Scope')).selectOption(name)
  }
}
