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

/**
 * The page of one feature (design A of the plan "Kiln, pared down"): the steps Idea, PRD, ADRs
 * and Stack, the interview of the step, and at the Stack step the documents and the sessions.
 */
@Harness({ host: testId('kiln-interview') })
export class FeatureHarness extends ComponentHarness {
  /** Each step with its state: "Idea (now)", "PRD (later)", "ADRs (done)". */
  async steps(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-feature-step')).texts()).map(flat)
  }

  /** Opens a step that has an interview, or the Stack step. */
  async openStep(name: string): Promise<void> {
    await this.elementBy(role('button', { name: new RegExp(`^(\\d |✓ )?${name} `) })).click()
  }

  /** The button that starts the next interview of the feature, or an empty text. */
  async next(): Promise<string> {
    const button = this.elementBy(testId('kiln-feature-next'))
    return (await button.count()) === 0 ? '' : flat(await button.text())
  }

  async startNext(): Promise<void> {
    await this.elementBy(testId('kiln-feature-next')).click()
  }

  /** True when the interview shows a question card with choices. */
  async hasQuestion(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-interview-question')).count()) > 0
  }

  /**
   * Approves the write that waits. An answered approval stays in the chat with no button, so the
   * interview has one Approve button at most.
   */
  async approve(): Promise<void> {
    await this.elementBy(role('button', { name: 'Approve' })).click()
  }

  /** The documents of the Stack step: "Idea docs/ideas/…/index.html Approved". */
  async documents(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-feature-document')).texts()).map(flat)
  }

  /** The interviews of the feature, at the Stack step: "Idea interview", "PRD interview". */
  async sessions(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-feature-session')).texts()).map(flat)
  }
}

/** The documents of a feature, in the inspector: a tab for the idea, the PRD and the ADRs. */
@Harness({ host: testId('kiln-interview-draft') })
export class FeatureDocumentsHarness extends ComponentHarness {
  /** Each tab with its state: "Idea Approved", "PRD Not started", "ADRs 1 of 1". */
  async tabs(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-feature-tab')).texts()).map(flat)
  }

  async openTab(name: string): Promise<void> {
    await this.elementBy(role('radio', { name: new RegExp(`^${name} `) })).click()
  }

  /** The path of each document of the open tab. */
  async paths(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-interview-draft-path')).texts()).map(flat)
  }
}

/** The question card of an interview (board A2): the last question of Foreman, with its choices. */
@Harness({ host: testId('kiln-interview-question') })
export class InterviewQuestionHarness extends ComponentHarness {
  async prompt(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-interview-question-prompt')).text())
  }

  /** The reason for the question, or an empty text. */
  async why(): Promise<string> {
    const why = this.elementBy(testId('kiln-interview-question-why'))
    return (await why.count()) === 0 ? '' : flat(await why.text())
  }

  /** The place of the question in the interview ("4 of 9"), or an empty text. */
  async place(): Promise<string> {
    const count = this.elementBy(testId('kiln-interview-question-count'))
    return (await count.count()) === 0 ? '' : flat(await count.text())
  }

  /** Presses a key on the card: the number key of a choice answers the question. */
  async press(key: string): Promise<void> {
    await this.self.press(key)
  }

  /** Each choice with its number: "1 A skeleton row". */
  async choices(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-interview-choice')).texts()).map(flat)
  }

  /** Answers the question with a choice. */
  async choose(choice: string): Promise<void> {
    await this.elementBy(role('button', { name: new RegExp(`^\\d+ ${choice}$`) })).click()
  }
}
