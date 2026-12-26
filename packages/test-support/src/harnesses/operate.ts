import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * Operate (Kiln Tracker FR-3, WI-6, `#/operate`): the summary line, the environment, the flags,
 * the issues that Benchdog filed, the audit log and the flag sources. The flags are a Lattice
 * grid: read them with `GridHarness.named(env, 'The flags')` of `@ember-lattice/test-support`.
 * Read the selected flag with `FlagInspectorHarness`.
 */
@Harness({ host: testId('kiln-operate') })
export class OperateHarness extends ComponentHarness {
  /** The summary line, for example "BENCHDOG · 5 FLAGS · 1 ROLLOUT · YOU SEE PRODUCTION". */
  async eyebrow(): Promise<string> {
    const eyebrow = this.elementBy(testId('kiln-operate-eyebrow'))
    return (await eyebrow.count()) === 0 ? '' : flat(await eyebrow.text())
  }

  /** The title of the page with no flag, such as "Owners only", or an empty text. */
  async empty(): Promise<string> {
    const empty = this.elementBy(testId('kiln-operate-empty'))
    return (await empty.count()) === 0 ? '' : flat(await empty.text())
  }

  /** The selected environment. */
  async environment(): Promise<string> {
    const pressed = await this.elementBy(role('radio')).filter(
      async radio => (await radio.attribute('aria-checked')) === 'true',
    )
    return pressed[0] ? flat(await pressed[0].text()) : ''
  }

  /** Selects an environment by its name. */
  async chooseEnvironment(name: string): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** The key of each flag in the table, in order. */
  async flags(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-operate-flag-key')).texts()).map(flat)
  }

  /** The key of the selected flag in the table (its row is tinted), or an empty text. */
  async selectedFlag(): Promise<string> {
    const keys = await this.elementBy(testId('kiln-operate-flag-key')).filter(
      async key => (await key.attribute('data-selected')) === 'true',
    )
    return keys[0] ? flat(await keys[0].text()) : ''
  }

  /** Selects a flag with a click on its row. */
  async selectFlag(key: string): Promise<void> {
    const keys = await this.elementBy(testId('kiln-operate-flag-key')).filter(
      async candidate => flat(await candidate.text()) === key,
    )
    if (!keys[0]) throw new Error(`No flag ${key} in the table`)
    await keys[0].click()
  }

  /** The error of the last control, or an empty text. */
  async error(): Promise<string> {
    const error = this.elementBy(testId('kiln-operate-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  /** Each entry of the audit log, for example "flag.update driver.playwright 5% → 25% Kiln · 2 h ago". */
  async audit(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-operate-audit')).texts()).map(flat)
  }

  /** The count of the card "Issues that Benchdog filed", for example "1 open". */
  async filedCount(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-operate-filed-count')).text())
  }

  /** Each issue that Benchdog filed, for example "OPS-4 Remove the flag reporter.html ...". */
  async filed(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-operate-filed')).texts()).map(flat)
  }

  /** Each row of the panel Flag sources. */
  async flagSources(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-operate-flag-source')).texts()).map(flat)
  }
}

/**
 * The inspector of Operate (board Operate): the selected flag, its state, who gets it, its issue,
 * and for a Benchdog rollout the card with its steps and its controls Step and Halt. A read-only
 * flag has the note and the link to its provider.
 */
@Harness({ host: testId('kiln-operate-inspector') })
export class FlagInspectorHarness extends ComponentHarness {
  /** The head, for example "Benchdog · production". */
  async head(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-operate-inspector-head')).text())
  }

  /** The key of the flag. */
  async flag(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-operate-flag-name')).text())
  }

  /** The state of the flag, for example "Rolling out". */
  async state(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-operate-flag-state')).text())
  }

  /** Who gets the flag, for example "25% of actors". */
  async who(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-operate-who')).text())
  }

  /** The issue of the flag, for example "HAR-62 The Playwright driver", or "None". */
  async issue(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-operate-issue')).text())
  }

  /** The steps of the rollout, and the state of each, for example "25% (now)". */
  async steps(): Promise<string[]> {
    const steps = await this.elementBy(testId('kiln-operate-step')).all()
    return Promise.all(
      steps.map(
        async step => `${flat(await step.text())} (${(await step.attribute('data-state')) ?? ''})`,
      ),
    )
  }

  /** The text about the guards, or an empty text when the flag has no rollout card. */
  async guards(): Promise<string> {
    const guards = this.elementBy(testId('kiln-operate-guards'))
    return (await guards.count()) === 0 ? '' : flat(await guards.text())
  }

  /** The text of each control of the rollout that is on the page. */
  async controls(): Promise<string[]> {
    const ids = ['step-button', 'halt', 'restart']
    const texts: string[] = []
    for (const id of ids) {
      const button = this.elementBy(testId(`kiln-operate-${id}`))
      if ((await button.count()) > 0) texts.push(flat(await button.text()))
    }
    return texts
  }

  async step(): Promise<void> {
    await this.elementBy(testId('kiln-operate-step-button')).click()
  }

  async halt(): Promise<void> {
    await this.elementBy(testId('kiln-operate-halt')).click()
  }

  async restart(): Promise<void> {
    await this.elementBy(testId('kiln-operate-restart')).click()
  }

  /** The note of a read-only flag, or an empty text. */
  async note(): Promise<string> {
    const note = this.elementBy(testId('kiln-operate-note'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** The link of a read-only flag to its provider: its text and its address, or an empty text. */
  async providerLink(): Promise<string> {
    const link = this.elementBy(testId('kiln-operate-provider-link'))
    if ((await link.count()) === 0) return ''
    return `${flat(await link.text())} ${(await link.attribute('href')) ?? ''}`
  }

  /** The words about the guards of a flag in an environment with no rollout, or an empty text. */
  async notProduction(): Promise<string> {
    const alert = this.elementBy(testId('kiln-operate-not-production'))
    return (await alert.count()) === 0 ? '' : flat(await alert.text())
  }
}
