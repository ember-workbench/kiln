import { ComponentHarness, Harness, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The polish signal of one pull request (FR-14 and FR-15 of the ladders and insights PRD): an icon
 * and a word, for example "Polish 81", with the count of rounds in its accessible name.
 */
@Harness({ host: testId('kiln-polish') })
export class PolishHarness extends ComponentHarness {
  /** The word that shows, for example "Polish 74, due" or "No rounds". */
  async word(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-polish-word')).text())
  }

  /** The accessible name: the word and the count of rounds, for example "Polish 81, 2 rounds". */
  async name(): Promise<string> {
    return flat(await this.self.text())
  }

  /** The value: none, ok or due. */
  async value(): Promise<string> {
    return (await this.self.attribute('data-value')) ?? ''
  }
}
