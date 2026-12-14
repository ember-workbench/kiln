import { ChildHarness, ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** One event of the timeline of Conversation (FR-10). */
@Harness({ host: testId('kiln-timeline-item') })
export class TimelineItemHarness extends ComponentHarness {
  /** The person and the text, for example "joegaudet Restacked onto #224". */
  async line(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-timeline-line')).text())
  }

  /** The time of the event, as its `datetime`. */
  async time(): Promise<string | null> {
    return this.elementBy(testId('kiln-timeline-time')).attribute('datetime')
  }

  /** The time as the page says it, for example "1 d ago". */
  async ago(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-timeline-time')).text())
  }
}

/**
 * The Conversation tab of the PR frame (FR-10): the description and the timeline. The labels and
 * the assignees are in the Details tab of the inspector (board Main).
 */
@Harness({ host: testId('kiln-conversation') })
export class ConversationHarness extends ComponentHarness {
  @ChildHarness(TimelineItemHarness) accessor items!: TimelineItemHarness

  /** The text of the description, as Kiln shows it after its filter. */
  async description(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-pr-description')).text())
  }

  /** The address of the first link with this name in the tab, or null. A link with no address is no link. */
  async linkOf(name: string): Promise<string | null> {
    const link = this.elementBy(role('link', { name }))
    return (await link.count()) === 0 ? null : link.first().attribute('href')
  }

  /** Each event of the timeline: the person and the text. */
  async timeline(): Promise<string[]> {
    return this.items.map(item => item.line())
  }

  /** The first event whose line has this text. */
  async #item(text: string): Promise<TimelineItemHarness> {
    const [item] = await this.items.filter(async entry => (await entry.line()).includes(text))
    if (item === undefined) throw new Error(`The timeline has no event "${text}"`)
    return item
  }

  /** The time of the first event whose line has this text, as its `datetime`. */
  async timeOf(text: string): Promise<string | null> {
    return (await this.#item(text)).time()
  }

  /** The time of the first event whose line has this text, as the page says it. */
  async agoOf(text: string): Promise<string> {
    return (await this.#item(text)).ago()
  }

  /** The texts of the bodies of the reviews and the comments. */
  async bodies(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-timeline-body')).texts()).map(flat)
  }
}

/** The Commits tab of the PR frame (FR-11): each commit, and the line "Since your last review". */
@Harness({ host: testId('kiln-commits') })
export class CommitsHarness extends ComponentHarness {
  /** The commits, oldest first, with the line of the last review in its place. */
  async rows(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-commits-row')).texts()).map(flat)
  }

  /** Opens Files changed at one commit, by its short SHA. */
  async open(short: string): Promise<void> {
    await this.elementBy(role('link', { name: new RegExp(short) }))
      .first()
      .click()
  }

  /** True while Kiln compares the patches of a restacked pull request (DEC-21). */
  async isComparing(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-commits-comparing')).count()) > 0
  }
}

/** One job of the Checks tab, with its annotations and its log when it is open. */
@Harness({ host: testId('kiln-check-job') })
export class CheckJobHarness extends ComponentHarness {
  /** The name and the state, for example "lint passed". */
  async name(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-check-job-name')).text())
  }

  async isOpen(): Promise<boolean> {
    return (await this.self.attribute('data-open')) === 'true'
  }

  /** Opens or closes the details of the job. */
  async toggle(): Promise<void> {
    await this.elementBy(testId('kiln-check-job-toggle')).click()
  }

  /** The annotations, for example "packages/x.ts:40 title: message". */
  async annotations(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-check-annotation')).texts()).map(flat)
  }

  /** The lines of the log. */
  async log(): Promise<string[]> {
    return this.elementBy(testId('kiln-check-log-line')).texts()
  }

  /** The text in the place of the log, for example in the PWA. */
  async logNote(): Promise<string> {
    const note = this.elementBy(testId('kiln-check-log-note'))
    return (await note.count()) === 0 ? '' : flat(await note.text())
  }

  /** The address of the first link with this name in the job, or null. */
  async linkOf(name: string): Promise<string | null> {
    const link = this.elementBy(role('link', { name }))
    return (await link.count()) === 0 ? null : link.first().attribute('href')
  }
}

/** One workflow of the Checks tab, and its jobs. */
@Harness({ host: testId('kiln-check-group') })
export class CheckGroupHarness extends ComponentHarness {
  @ChildHarness(CheckJobHarness) accessor jobs!: CheckJobHarness

  async workflow(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-check-workflow')).text())
  }

  async jobNames(): Promise<string[]> {
    return this.jobs.map(job => job.name())
  }
}

/** The Checks tab of the PR frame (FR-11): the jobs by workflow, and a failed job open. */
@Harness({ host: testId('kiln-checks') })
export class ChecksHarness extends ComponentHarness {
  @ChildHarness(CheckGroupHarness) accessor groupList!: CheckGroupHarness
  @ChildHarness(CheckJobHarness) accessor jobs!: CheckJobHarness

  /** For example "1 failing, 3 passed". */
  async summary(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-checks-summary')).text())
  }

  /** Each workflow with its jobs, for example ['CI', ['lint passed', …]]. */
  async groups(): Promise<[string, string[]][]> {
    return this.groupList.map(async group => [await group.workflow(), await group.jobNames()])
  }

  /** The job whose name starts with this text. */
  async job(name: string): Promise<CheckJobHarness> {
    const [job] = await this.jobs.filter(async entry => (await entry.name()).startsWith(name))
    if (job === undefined) throw new Error(`There is no job "${name}"`)
    return job
  }
}
