import { ComponentHarness, Harness, label, role, testId } from '@harnessed-ts/core'
import { gridRows } from './grid-rows'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The White label settings (three-pane plan TP-8, board Branding, `#/settings/white-label`):
 * the presets, the name, the logo, the accent, the paper, the 5 contrast checks, the config and
 * the preview. Each change shows on the whole app at once; Save keeps it for the team.
 */
@Harness({ host: testId('kiln-white-label') })
export class WhiteLabelHarness extends ComponentHarness {
  /** The names of the presets of "Start from". */
  async presets(): Promise<string[]> {
    return this.#texts('kiln-white-label-preset')
  }

  /** The pressed preset, or an empty text when the livery is not a preset. */
  async preset(): Promise<string> {
    const pressed = await this.elementBy(testId('kiln-white-label-preset')).filter(
      async item => (await item.attribute('aria-checked')) === 'true',
    )
    return pressed.length === 0 ? '' : flat(await pressed[0]!.text())
  }

  async pickPreset(name: string): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  async name(): Promise<string> {
    return this.elementBy(label('Name')).inputValue()
  }

  async fillName(name: string): Promise<void> {
    await this.elementBy(label('Name')).fill(name)
  }

  /** Picks a swatch of the accent or the paper by its name, for example "Yellow #eab308". */
  async pickSwatch(name: string): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** The pressed swatch of the accent and of the paper: ["Blue #2f5bd3", "Cool grey #f2f4f8"]. */
  async swatches(): Promise<string[]> {
    const pressed = await this.elementBy(testId('kiln-white-label-swatch')).filter(
      async item => (await item.attribute('aria-checked')) === 'true',
    )
    return Promise.all(pressed.map(async item => (await item.attribute('aria-label')) ?? ''))
  }

  async accent(): Promise<string> {
    return this.elementBy(label('Accent as a hex colour')).inputValue()
  }

  async fillAccent(hex: string): Promise<void> {
    await this.elementBy(label('Accent as a hex colour')).fill(hex)
  }

  /** The help of the hex field, for example the rule of a bad value. */
  async accentHelp(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-white-label-accent-help')).text())
  }

  /** Each row of the Lattice grid "Contrast checks": "Text on an accent button Aa 5.90:1 4.5:1 ✓ Pass". */
  async checks(): Promise<string[]> {
    return gridRows(this, 'Contrast checks')
  }

  /** The result note under the checks. */
  async verdict(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-white-label-verdict')).text())
  }

  /** The livery block of the config, as the code block shows it. */
  async config(): Promise<string> {
    return (await this.elementBy(testId('kiln-white-label-config')).text()).trim()
  }

  /** The mark of the Logo field: the first letter of the name, or an empty text with a logo. */
  async mark(): Promise<string> {
    const mark = this.elementBy(testId('kiln-white-label-mark'))
    return (await mark.count()) === 0 ? '' : flat(await mark.text())
  }

  /** The source of the logo image of the Logo field, or an empty text. */
  async logo(): Promise<string> {
    const logo = this.elementBy(testId('kiln-white-label-logo'))
    return (await logo.count()) === 0 ? '' : ((await logo.attribute('src')) ?? '')
  }

  async uploadLogo(file: File): Promise<void> {
    await this.elementBy(label('Upload an SVG or PNG')).upload(file)
  }

  async canSave(): Promise<boolean> {
    return this.elementBy(role('button', { name: 'Save for the team' })).isEnabled()
  }

  async save(): Promise<void> {
    await this.elementBy(role('button', { name: 'Save for the team' })).click()
  }

  async useKiln(): Promise<void> {
    await this.elementBy(role('button', { name: 'Use the Kiln look' })).click()
  }

  async #texts(id: string): Promise<string[]> {
    return (await this.elementBy(testId(id)).texts()).map(flat)
  }
}

/** The inspector of the White label settings: the preview and "Built on Kiln" (board Branding). */
@Harness({ host: testId('kiln-white-label-preview') })
export class WhiteLabelPreviewHarness extends ComponentHarness {
  /** The name in the mini app of the preview. */
  async name(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-white-label-preview-name')).text())
  }

  /** True when the sidebar shows "Built on Kiln" under a livery of another name. */
  async builtOn(): Promise<boolean> {
    return this.elementBy(role('checkbox')).isChecked()
  }

  async toggleBuiltOn(): Promise<void> {
    await this.elementBy(role('checkbox')).click()
  }
}
