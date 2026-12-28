import { ComponentHarness, Harness, label, nth, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * Projects, cycles, triage and the inbox of a team (Kiln Tracker WI-22, `#/issues/planning`).
 * Read the issue panel of the page with `IssuePanelHarness`.
 */
@Harness({ host: testId('kiln-planning') })
export class PlanningHarness extends ComponentHarness {
  /** The name of each tab, for example ["Projects", "Cycles", "Triage 1", "Inbox 3"]. */
  async tabs(): Promise<string[]> {
    return (await this.elementBy(role('tab')).texts()).map(flat)
  }

  /** Chooses a tab by the start of its name, for example "Inbox" for "Inbox 3". */
  async chooseTab(name: string): Promise<void> {
    await this.elementBy(role('tab', { name: new RegExp(`^${name}`) })).click()
  }

  /** The number of unread entries of the inbox. */
  async unread(): Promise<number> {
    const tab = flat(await this.elementBy(role('tab', { name: /^Inbox/ })).text())
    return Number(tab.replace('Inbox', '').trim() || 0)
  }

  /** Why the document refused the last form, or an empty text. */
  async error(): Promise<string> {
    const error = this.elementBy(testId('kiln-planning-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  /** Each project card: initiative, name, status, lead, issues and the last update. */
  async projects(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-project')).texts()).map(flat)
  }

  /** Opens the milestones, the updates and the forms of a project. */
  async openProject(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }

  /** Opens the insights of the estimates of the open project (Tracker WI-23). */
  async openInsights(): Promise<void> {
    await this.elementBy(testId('kiln-project-insights')).click()
  }

  /** The milestones of the open project, for example "Chromium · by 2026-12-11". */
  async milestones(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-milestone')).texts()).map(flat)
  }

  /** The updates of the open project, the newest first. */
  async updates(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-project-update')).texts()).map(flat)
  }

  async setStatus(status: string): Promise<void> {
    await this.elementBy(label('Status')).selectOption(status)
  }

  async postUpdate(health: string, body: string): Promise<void> {
    await this.elementBy(label('Health')).selectOption(health)
    await this.elementBy(label('Update')).fill(body)
    await this.elementBy(role('button', { name: 'Post the update' })).click()
  }

  async addMilestone(name: string, target: string): Promise<void> {
    await this.elementBy(label('Milestone')).fill(name)
    await this.elementBy(label('Target date')).fill(target)
    await this.elementBy(role('button', { name: 'Add the milestone' })).click()
  }

  async newInitiative(name: string): Promise<void> {
    await this.elementBy(label('New initiative')).fill(name)
    await this.elementBy(role('button', { name: 'Make the initiative' })).click()
  }

  /** The repos of the open project, for example ["joegaudet/harnessed"]. */
  async repos(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-project-repo')).texts()).map(flat)
  }

  /** Writes the repos of the open project, with a comma between two of them. */
  async setRepos(text: string): Promise<void> {
    await this.typeRepos(text)
    await this.saveRepos()
  }

  /** Types the repos of the open project, and saves nothing. */
  async typeRepos(text: string): Promise<void> {
    const input = this.elementBy(role('textbox', { name: 'Repos' }))
    if ((await input.count()) === 0)
      await this.elementBy(role('button', { name: 'Edit the repos' })).click()
    await input.fill(text)
  }

  /** The check mark of the repos. */
  async saveRepos(): Promise<void> {
    await this.elementBy(role('button', { name: 'Save Repos' })).click()
  }

  /** Why Kiln did not take the repos, or an empty text. */
  async reposError(): Promise<string> {
    const error = this.elementBy(testId('kiln-issue-error'))
    return (await error.count()) === 0 ? '' : flat(await error.text())
  }

  /** Makes a project in an initiative, with its repos if given. */
  async newProject(name: string, initiative: string, repos = ''): Promise<void> {
    await this.elementBy(label('New project')).fill(name)
    await this.elementBy(label('Initiative')).selectOption(initiative)
    await this.elementBy(label('Repos of the project')).fill(repos)
    await this.elementBy(role('button', { name: 'Make the project' })).click()
  }

  /** Each cycle: name, dates, issues and medians against the capacity. */
  async cycles(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-cycle')).texts()).map(flat)
  }

  async newCycle(name: string, start: string, end: string, capacity: string): Promise<void> {
    await this.elementBy(label('New cycle')).fill(name)
    await this.elementBy(label('Start')).fill(start)
    await this.elementBy(label('End')).fill(end)
    await this.elementBy(label('Capacity in days')).fill(capacity)
    await this.elementBy(role('button', { name: 'Make the cycle' })).click()
  }

  /** The issues that wait in Triage, as "HAR-67 <title>". */
  async triage(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-triage-issue')).texts()).map(flat)
  }

  /** Each entry of the inbox, the newest first. */
  async inbox(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-inbox-item')).texts()).map(flat)
  }

  async markRead(): Promise<void> {
    await this.elementBy(role('button', { name: 'Mark all as read' })).click()
  }

  /** Opens an issue of the triage or of the inbox in the panel: the first option with its key. */
  async openIssue(key: string): Promise<void> {
    await this.elementBy(nth(role('option', { name: new RegExp(`(^|\\s)${key}\\s`) }), 0)).click()
  }
}
