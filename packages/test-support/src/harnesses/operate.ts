import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * Operate (Kiln Tracker FR-3, WI-6, `#/operate`): the line over the title, the rollout that runs
 * now and its controls, the audit log and the flag sources. The flags are a Lattice grid: read
 * them with `GridHarness.named(env, 'The flags')` of `@ember-lattice/test-support`.
 */
@Harness({ host: testId('kiln-operate') })
export class OperateHarness extends ComponentHarness {
  /** The line over the title, for example "BENCHDOG · 5 FLAGS · 1 ROLLOUT". */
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

  /** The source chip of each flag, in the order of the grid. */
  async sources(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-operate-source')).texts()).map(flat)
  }

  /** The link of each read-only flag to its provider. */
  async providerLinks(): Promise<string[]> {
    const links = await this.elementBy(testId('kiln-operate-provider-link')).all()
    return Promise.all(links.map(async link => (await link.attribute('href')) ?? ''))
  }

  /** The key of the rollout in the health card, or "No rollout". */
  async rollout(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-operate-rollout')).text())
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
