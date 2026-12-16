import { ComponentHarness, Harness, label, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The Interviews page (plan "Kiln, pared down", K-5, `#/interviews`): the form of a new
 * interview with Foreman, and the interviews that Kiln holds.
 */
@Harness({ host: testId('kiln-interviews') })
export class InterviewsHarness extends ComponentHarness {
  /** The pressed kind: "Idea" or "PRD". */
  async kind(): Promise<string> {
    const pressed = await this.elementBy(testId('kiln-interview-kind')).filter(
      async item => (await item.attribute('aria-checked')) === 'true',
    )
    return pressed.length === 0 ? '' : flat(await pressed[0]!.text())
  }

  async pickKind(name: string): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** Writes the one line that Foreman starts from. */
  async fillText(text: string): Promise<void> {
    await this.elementBy(label('What do you want to build?')).fill(text)
  }

  /** True when the start button is not disabled. */
  async canStart(): Promise<boolean> {
    return (await this.#start().attribute('disabled')) === null
  }

  /** Picks the repo folder in the dialog of the system, and starts the interview. */
  async start(): Promise<void> {
    await this.#start().click()
  }

  /** Each interview: "Idea Virtual scroll for long lists /Users/joegaudet/dev/ember-lattice". */
  async interviews(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-interview-row')).texts()).map(flat)
  }

  /** The text in the place of the list when Kiln holds no interview, or an empty text. */
  async empty(): Promise<string> {
    const note = this.elementBy(testId('kiln-interviews-empty'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** Opens the interview with this line. */
  async open(text: string): Promise<void> {
    await this.elementBy(role('link', { name: text })).click()
  }

  #start() {
    return this.elementBy(role('button', { name: 'Choose the repo and start' }))
  }
}

/**
 * The draft page of an interview, in the inspector (plan "Kiln, pared down", K-6): the page that
 * Foreman asks to write, in a sandboxed frame, before the user approves the write.
 */
@Harness({ host: testId('kiln-interview-draft') })
export class InterviewDraftHarness extends ComponentHarness {
  /** The path of the page in the repo, or an empty text with no page. */
  async path(): Promise<string> {
    return this.#text('kiln-interview-draft-path')
  }

  /** The text in the place of the page while Foreman has none, or an empty text. */
  async note(): Promise<string> {
    return this.#text('kiln-interview-draft-note')
  }

  /** The document that the frame shows, or an empty text with no page. */
  async doc(): Promise<string> {
    const frame = this.elementBy(testId('kiln-interview-draft-frame'))
    return (await frame.count()) === 0 ? '' : ((await frame.attribute('srcdoc')) ?? '')
  }

  /** The value of the `sandbox` attribute of the frame: empty for a frame that runs no script. */
  async sandbox(): Promise<string | null> {
    return this.elementBy(testId('kiln-interview-draft-frame')).attribute('sandbox')
  }

  async #text(id: string): Promise<string> {
    const element = this.elementBy(testId(id))
    return (await element.count()) === 0 ? '' : flat(await element.text())
  }
}
