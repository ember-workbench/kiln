import { ComponentHarness, Harness, label, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The issue types, the custom fields, the templates and the rules of a team (Kiln Tracker
 * WI-26, `#/issues/settings`). Each tab has a list and, for an admin, a form to add an entry.
 */
@Harness({ host: testId('kiln-team-settings') })
export class TeamSettingsHarness extends ComponentHarness {
  async chooseTab(name: 'Types' | 'Fields' | 'Templates' | 'Rules'): Promise<void> {
    await this.elementBy(role('tab', { name })).click()
  }

  /** The note for a person who is not an admin, or an empty text. */
  async note(): Promise<string> {
    const note = this.elementBy(testId('kiln-settings-note'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** True when the page has a form to add an entry: an admin. */
  async hasForms(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-settings-form')).count()) > 0
  }

  /** Why the document refused the last form, or an empty text. */
  async error(): Promise<string> {
    const error = this.elementBy(testId('kiln-settings-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  async types(): Promise<string[]> {
    return this.#items('kiln-settings-type')
  }

  /** Each field: "Size · Select · S, M". */
  async fields(): Promise<string[]> {
    return this.#items('kiln-settings-field')
  }

  /** Each template: "Bug report · Bug · Bug:". */
  async templates(): Promise<string[]> {
    return this.#items('kiln-settings-template')
  }

  /** Each rule: "<name> · When an issue moves to <state>, set the <field> to <value>". */
  async rules(): Promise<string[]> {
    return this.#items('kiln-settings-rule')
  }

  async addType(name: string): Promise<void> {
    await this.elementBy(label('Name of the type')).fill(name)
    await this.elementBy(role('button', { name: 'Add the type' })).click()
  }

  /** Adds a field. `options` are the choices of a select field, with commas. */
  async addField(name: string, kind: string, options: string): Promise<void> {
    await this.elementBy(label('Name of the field')).fill(name)
    await this.elementBy(label('Kind')).selectOption(kind)
    await this.elementBy(label('Options')).fill(options)
    await this.elementBy(role('button', { name: 'Add the field' })).click()
  }

  async addTemplate(name: string, type: string, title: string): Promise<void> {
    await this.elementBy(label('Name of the template')).fill(name)
    await this.elementBy(label('Type of the template')).selectOption(type)
    await this.elementBy(label('Title of a new issue')).fill(title)
    await this.elementBy(role('button', { name: 'Add the template' })).click()
  }

  async addRule(name: string, state: string, field: string, value: string): Promise<void> {
    await this.elementBy(label('Name of the rule')).fill(name)
    await this.elementBy(label('When an issue moves to')).selectOption(state)
    await this.elementBy(label('Set the field')).selectOption(field)
    await this.elementBy(label('To the value')).fill(value)
    await this.elementBy(role('button', { name: 'Add the rule' })).click()
  }

  /** Makes a new issue from a template, with a title. */
  async useTemplate(name: string, title: string): Promise<void> {
    await this.elementBy(label('Template of the new issue')).selectOption(name)
    await this.elementBy(label('Title of the new issue')).fill(title)
    await this.elementBy(role('button', { name: 'Make the issue' })).click()
  }

  async #items(id: string): Promise<string[]> {
    return (await this.elementBy(testId(id)).texts()).map(flat)
  }
}
