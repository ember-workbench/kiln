import { ComponentHarness, Harness, label, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The issues of a team (Kiln Tracker WI-13, `#/issues`): the line over the title, the sync chip,
 * the offline alert, the cards of the team and the groups of the list. Each group is a Lattice
 * listbox, and the board is a Lattice board: read them with `ListHarness.named(env, 'In review',
 * 'listbox')` and `BoardHarness.named(env, 'Board of the issues by state')` of
 * `@ember-lattice/test-support`. Read the panel with `IssuePanelHarness`.
 */
@Harness({ host: testId('kiln-issues') })
export class IssuesHarness extends ComponentHarness {
  /** The line over the title, for example "TEAM HAR · 9 ISSUES · 1 IN TRIAGE". */
  async eyebrow(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issues-eyebrow')).text())
  }

  async title(): Promise<string> {
    return flat(await this.elementBy(role('heading', { level: 1 })).text())
  }

  /** The text of the page with no team, or an empty text. */
  async empty(): Promise<string> {
    const empty = this.elementBy(testId('kiln-issues-empty'))
    return (await empty.count()) === 0 ? '' : flat(await empty.text())
  }

  /** The sync chip: "Synced", "Syncing" or "Offline · 2 edits wait". */
  async sync(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issues-sync')).text())
  }

  /** The offline alert, or an empty text. */
  async offline(): Promise<string> {
    const alert = this.elementBy(testId('kiln-issues-offline'))
    return (await alert.count()) === 0 ? '' : flat(await alert.text())
  }

  /** The note of a Linear-backed team, or an empty text (FR-27). */
  async linear(): Promise<string> {
    const note = this.elementBy(testId('kiln-issues-linear'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** The text of each card of the team at a glance. */
  async glance(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-issues-glance')).texts()).map(flat)
  }

  /** The view now: "List" or "Board". */
  async view(): Promise<string> {
    const pressed = await this.elementBy(role('radio')).filter(
      async radio => (await radio.attribute('aria-checked')) === 'true',
    )
    return pressed[0] ? flat(await pressed[0].text()) : ''
  }

  async chooseView(name: 'List' | 'Board' | 'Table' | 'Sheet'): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** The name of each view of the View switch, for example ["List", "Board"]. */
  async viewChoices(): Promise<string[]> {
    return (await this.elementBy(role('radio')).texts()).map(flat)
  }

  /** True when the tools of the saved views show: the flag tracker.views (Tracker WI-20). */
  async hasViewTools(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-issues-view-tools')).count()) > 0
  }

  /** The name of each saved view in the menu, the first is "All issues" (Tracker WI-20). */
  async savedViews(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-saved-view-option')).texts()).map(flat)
  }

  /** The name of the saved view now. */
  async savedView(): Promise<string> {
    const [selected = ''] = await this.elementBy(label('Saved view')).selectedOptions()
    const options = await this.elementBy(testId('kiln-saved-view-option')).filter(
      async option => (await option.attribute('value')) === selected,
    )
    return options[0] ? flat(await options[0].text()) : ''
  }

  async chooseSavedView(name: string): Promise<void> {
    await this.elementBy(label('Saved view')).selectOption(name)
  }

  /** Types the name of a view, and does not save it. */
  async typeViewName(name: string): Promise<void> {
    await this.elementBy(label('Name of the view')).fill(name)
  }

  /** Saves the view now with a name, for "Only me" or for "The team". */
  async saveView(name: string, scope: 'Only me' | 'The team'): Promise<void> {
    await this.elementBy(label('Name of the view')).fill(name)
    await this.elementBy(label('Save for')).selectOption(scope)
    await this.elementBy(role('button', { name: 'Save view' })).click()
  }

  /** Deletes the saved view now. */
  async deleteView(): Promise<void> {
    await this.elementBy(role('button', { name: 'Delete view' })).click()
  }

  /** Keeps only the issues with one value of a field, or "Any". */
  async setFilter(field: 'Assignee' | 'Priority' | 'Cycle', value: string): Promise<void> {
    await this.elementBy(label(`${field} filter`)).selectOption(value)
  }

  /** The groups of the list: State, Assignee, Priority, Project or Cycle. */
  async setGroup(value: string): Promise<void> {
    await this.elementBy(label('Group by')).selectOption(value)
  }

  /** The swimlanes of the board: None, Assignee, Priority, Project or Cycle. */
  async setSwimlanes(value: string): Promise<void> {
    await this.elementBy(label('Swimlanes')).selectOption(value)
  }

  /** Shows or hides a column of the table and of the sheet. */
  async toggleColumn(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }

  /** The line of the sheet over the selected rows, for example "3 issues selected". */
  async selectedCount(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issues-selected')).text())
  }

  /** Sets one field of each selected row of the sheet. */
  async bulkSet(field: 'State' | 'Priority' | 'Assignee', value: string): Promise<void> {
    await this.elementBy(label(`Set the ${field.toLowerCase()}`)).selectOption(value)
  }

  /** What the last bulk edit changed and refused, or an empty text. */
  async bulkReport(): Promise<string> {
    const report = this.elementBy(testId('kiln-issues-bulk-report'))
    return (await report.count()) === 0 ? '' : flat(await report.text())
  }

  /** The title of each group of the list, with its note, for example "Triage 1, with no estimate". */
  async groups(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-issues-group')).texts()).map(flat)
  }

  /** The text of each row of the list, in order: priority, key, title, chip, estimate and assignee. */
  async rows(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-issue-row')).texts()).map(flat)
  }

  /** Opens an issue in the panel: a click on its row or its card. */
  async open(key: string): Promise<void> {
    const rows = await this.elementBy(testId('kiln-issue-row')).filter(async row =>
      flat(await row.text()).includes(` ${key} `),
    )
    if (!rows[0]) throw new Error(`No row of the issue ${key}`)
    await rows[0].click()
  }

  /** Why the document refused the last edit, for example a move to Live, or an empty text. */
  async error(): Promise<string> {
    const error = this.elementBy(testId('kiln-issues-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  /** The line over the board. */
  async boardNote(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issues-board-note')).text())
  }

  /** True when the link to the projects and the cycles shows: the flag tracker.planning. */
  async hasPlanningLink(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-issues-planning')).count()) > 0
  }

  /** Opens the projects, the cycles, the triage and the inbox (Tracker WI-22). */
  async openPlanning(): Promise<void> {
    await this.elementBy(testId('kiln-issues-planning')).click()
  }

  /** True when the link to the settings of the team shows: the flag tracker.parity. */
  async hasSettingsLink(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-issues-settings')).count()) > 0
  }

  /** Opens the types, fields, templates and rules of the team (Tracker WI-26). */
  async openSettings(): Promise<void> {
    await this.elementBy(testId('kiln-issues-settings')).click()
  }

  /** Keeps only the issues with one value of a custom field, for example "Size: M", or "Any". */
  async setFieldFilter(value: string): Promise<void> {
    await this.elementBy(label('Field filter')).selectOption(value)
  }

  /** True when the link to the insights of the estimates shows: the flag tracker.forecast. */
  async hasInsightsLink(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-issues-insights')).count()) > 0
  }

  /** Opens the insights of the estimates of the team (Tracker WI-23). */
  async openInsights(): Promise<void> {
    await this.elementBy(testId('kiln-issues-insights')).click()
  }

  /** True when the button of the palette shows: the flag tracker.palette (Tracker WI-21). */
  async hasPaletteButton(): Promise<boolean> {
    return (await this.elementBy(role('button', { name: /Search or run a command/ })).count()) > 0
  }

  /** Opens the command palette with its button. Read it with `PaletteHarness` of Scribe. */
  async openPalette(): Promise<void> {
    await this.elementBy(role('button', { name: /Search or run a command/ })).click()
  }

  /** Presses Mod+K on the page: ⌘K on macOS, Ctrl+K elsewhere, as the palette reads it. */
  async pressPaletteKey(): Promise<void> {
    const mac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')
    await this.self.press(mac ? 'Meta+k' : 'Control+k')
  }

  /** Presses Mod+Z (undo) or Mod+Shift+Z (redo) on the page. */
  async undo(): Promise<void> {
    await this.self.press('Control+z')
  }

  async redo(): Promise<void> {
    await this.self.press('Control+Shift+z')
  }
}

/** The issue panel (Kiln Tracker WI-13): the fields, the stages, the effect and the activity. */
@Harness({ host: testId('kiln-issue-panel') })
export class IssuePanelHarness extends ComponentHarness {
  /**
   * True when the panel has the form of the type and the custom fields (Tracker WI-26). Read the
   * form with `FormHarness` of `@ember-formwright/test-support`: its name is `issue-fields`.
   */
  async hasCustomFields(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-issue-custom-fields')).count()) > 0
  }

  async key(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issue-key')).text())
  }

  async title(): Promise<string> {
    return flat(await this.elementBy(role('heading', { level: 2 })).text())
  }

  /** The line of the other people on the issue, or an empty text. */
  async presence(): Promise<string> {
    const line = this.elementBy(testId('kiln-issue-presence'))
    return (await line.count()) === 0 ? '' : flat(await line.text())
  }

  /** "Waits to sync" when an edit of this issue waits, or an empty text (FR-12). */
  async waits(): Promise<string> {
    const badge = this.elementBy(testId('kiln-issue-waits'))
    return (await badge.count()) === 0 ? '' : flat(await badge.text())
  }

  /** Each field of the list of the panel as "Name: value", for example "State: In review". */
  async fields(): Promise<string[]> {
    const names = await this.elementBy(testId('kiln-issue-field-name')).texts()
    const values = await this.elementBy(testId('kiln-issue-field-value')).texts()
    return names.map((name, i) => `${flat(name)}: ${flat(values[i] ?? '')}`)
  }

  /** The three estimate fields as "3 / 5 / 13", or an empty text with no fields. */
  async estimate(): Promise<string> {
    const names = ['Minimum', 'Median', 'Maximum']
    if ((await this.elementBy(label('Minimum')).count()) === 0) return ''
    const values = await Promise.all(
      names.map(async name => (await this.elementBy(label(name)).selectedOptions())[0] ?? ''),
    )
    // The empty option has the value '' and the text '–'.
    return values.map(value => flat(value) || '–').join(' / ')
  }

  /** Shows the three fields of an issue with no estimate. */
  async startEstimate(): Promise<void> {
    await this.elementBy(role('button', { name: 'Set an estimate' })).click()
  }

  /** Picks a number in one estimate field. */
  async setEstimate(field: 'Minimum' | 'Median' | 'Maximum', points: number): Promise<void> {
    await this.elementBy(label(field)).selectOption(String(points))
  }

  /** The hint under the estimate, or an empty text with the flag tracker.forecast off. */
  async hint(): Promise<string> {
    const hint = this.elementBy(testId('kiln-issue-hint'))
    return (await hint.count()) === 0 ? '' : flat(await hint.text())
  }

  /** Why the document refused the last edit, or an empty text. */
  async error(): Promise<string> {
    const error = this.elementBy(testId('kiln-issue-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  /** Each stage with its days and its state, for example "In review 2 days so far (now)". */
  async stages(): Promise<string[]> {
    return this.elementBy(testId('kiln-issue-stage')).map(
      async stage => `${flat(await stage.text())} (${(await stage.attribute('data-state')) ?? ''})`,
    )
  }

  /** Opens the issue of a "Blocked by" or "Blocks" link. */
  async openRelated(key: string): Promise<void> {
    await this.elementBy(role('button', { name: new RegExp(`^${key} `) })).click()
  }

  /** Opens the story stick of the plan of the issue (Tracker WI-16). */
  async openPlan(): Promise<void> {
    await this.elementBy(testId('kiln-issue-plan-link')).click()
  }

  /** The text of the card "Effect on the plan", or an empty text. */
  async effect(): Promise<string> {
    const effect = this.elementBy(testId('kiln-issue-effect'))
    return (await effect.count()) === 0 ? '' : flat(await effect.text())
  }

  /** Accepts an issue out of Triage, to Backlog (Tracker WI-22). */
  async accept(): Promise<void> {
    await this.elementBy(role('button', { name: 'Accept' })).click()
  }

  /** Declines an issue of Triage: it moves to Canceled. */
  async decline(): Promise<void> {
    await this.elementBy(role('button', { name: 'Decline' })).click()
  }

  /**
   * Marks the issue as a duplicate of the first choice whose text starts with `choice` (a key, or
   * a key and a title: "HAR-new Second"), and moves it to Canceled.
   */
  async markDuplicate(choice: string): Promise<void> {
    const start = new RegExp(`^${choice.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
    const value = await this.elementBy(role('option', { name: start })).attribute('value')
    await this.elementBy(label('Duplicate of')).selectOption(value ?? '')
    await this.elementBy(role('button', { name: 'Mark as duplicate' })).click()
  }

  /** Who follows the issue, for example "benchdog and joegaudet follow it." */
  async subscribers(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-issue-subscribers')).text())
  }

  /** The text of the Subscribe or Unsubscribe button, or '' when the panel has none. */
  async subscribeButton(): Promise<string> {
    const button = this.elementBy(role('button', { name: /^(Subscribe|Unsubscribe)$/ }))
    return (await button.count()) === 0 ? '' : flat(await button.text())
  }

  /** Subscribes the person, or unsubscribes the person when the person follows the issue. */
  async subscribe(): Promise<void> {
    await this.elementBy(role('button', { name: /^(Subscribe|Unsubscribe)$/ })).click()
  }

  /** The title of each attachment of the issue. */
  async attachments(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-issue-attachment')).texts()).map(flat)
  }

  async attach(title: string, url: string): Promise<void> {
    await this.elementBy(label('Link title')).fill(title)
    await this.elementBy(label('Link URL')).fill(url)
    await this.elementBy(role('button', { name: 'Attach the link' })).click()
  }

  /** Each entry of the activity, newest first, for example "2 d ago Agent … moved …". */
  async activity(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-issue-activity')).texts()).map(flat)
  }
}
