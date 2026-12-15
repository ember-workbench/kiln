import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { fn, hash } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { service } from '@ember/service'
import { htmlSafe, type SafeString } from '@ember/template'
import {
  Alert,
  Badge,
  Breadcrumb,
  Button,
  Card,
  Empty,
  Input,
  Label,
  NativeSelect,
  Tabs,
  Textarea,
} from '@ember-joinery/ember'
import { LatticeList } from '@ember-lattice/ember'
import { StateCategory } from '@kiln/tracker'
import {
  cycleLoad,
  cycles,
  inbox,
  initiatives,
  issueRows,
  ProjectHealth,
  projects,
  ProjectStatus,
  triageIssues,
  type IssueRow,
  type Project,
} from '@kiln/tracker-docs'
import { Flag } from 'kiln/enums'
import type ClockService from 'kiln/services/clock'
import type FlagsService from 'kiln/services/flags'
import type TrackerService from 'kiln/services/tracker'
import IssuePanel from 'kiln/components/issues/panel'
import { moveText } from 'kiln/components/issues/text'
import {
  cycleLine,
  HEALTH_NAMES,
  HEALTH_TONES,
  milestoneLine,
  projectLoad,
  STATUS_NAMES,
} from './text.ts'

const ROW_HEIGHT = 48
const NONE = ''
const idOf = (item: { id: string }) => item.id
const eq = (a: unknown, b: unknown) => a === b
const listStyle = (count: number): SafeString =>
  htmlSafe(`block-size: ${Math.min(count, 10) * ROW_HEIGHT}px`)

/** A list item of the inbox: a move of another actor on an issue that the person follows. */
interface InboxRow {
  id: string
  issue: string
  display: string
  title: string
  text: string
  unread: boolean
}

/**
 * Projects, cycles, triage and the inbox of a team (Kiln Tracker WI-22, FR-23). No design board
 * has these screens, so the page uses the look of the Issues board: its head, its cards and its
 * issue panel. Each write goes through the writers of `TeamDoc` with the undo of the person.
 */
export default class PlanningPage extends Component {
  @service declare tracker: TrackerService
  @service declare clock: ClockService
  @service declare flags: FlagsService

  @tracked tab = 'projects'
  /** The insights of a project (Tracker WI-23), behind the flag tracker.forecast. */
  get forecastOn(): boolean {
    return this.flags.on(Flag.Forecast)
  }

  /** The project that shows its milestones, its updates and its forms. */
  @tracked openProjectId: string | null = null
  @tracked form: Record<string, string> = {}

  get team() {
    void this.tracker.revision
    return this.tracker.team
  }

  get teamKey(): string {
    return this.team?.team().key ?? 'Team'
  }

  get login(): string {
    return this.tracker.source?.login ?? ''
  }

  get now(): number {
    return this.clock.clock.now()
  }

  get rows(): IssueRow[] {
    return this.team ? issueRows(this.team) : []
  }

  /* Projects ------------------------------------------------------------------------------- */

  get initiatives() {
    return this.team ? initiatives(this.team) : []
  }

  get projectGroups() {
    if (!this.team) return []
    const all = projects(this.team)
    const names = new Map(this.initiatives.map(i => [i.id, i.name]))
    const cards = all.map(project => this.#card(project))
    const groups = [...this.initiatives.map(i => i.id), NONE]
    return groups
      .map(id => ({
        name: id === NONE ? 'No initiative' : (names.get(id) ?? 'No initiative'),
        cards: cards.filter(card => (card.project.initiative ?? NONE) === id),
      }))
      .filter(group => group.cards.length > 0)
  }

  #card(project: Project) {
    const issues = this.rows.filter(
      row => row.project === project.name && row.category !== StateCategory.Canceled,
    )
    const medians = issues.reduce((sum, row) => sum + (row.estimate.median ?? 0), 0)
    const lead = project.lead ? `Lead ${project.lead}` : 'No lead'
    const last = project.updates[0]
    return {
      project,
      line: `${STATUS_NAMES.get(project.status)} · ${lead} · ${projectLoad(issues.length, medians)}`,
      update: last && {
        health: HEALTH_NAMES.get(last.health),
        tone: HEALTH_TONES.get(last.health),
        body: last.body,
      },
      open: project.id === this.openProjectId,
    }
  }

  get openProject(): Project | null {
    return this.team ? (projects(this.team).find(p => p.id === this.openProjectId) ?? null) : null
  }

  get statuses() {
    return ProjectStatus.values.map(status => ({
      value: status.value,
      name: STATUS_NAMES.get(status),
    }))
  }

  get healths() {
    return ProjectHealth.values.map(health => ({
      value: health.value,
      name: HEALTH_NAMES.get(health),
    }))
  }

  milestoneLine = milestoneLine
  healthName = (health: ProjectHealth) => HEALTH_NAMES.get(health)

  toggleProject = (id: string) => {
    this.openProjectId = this.openProjectId === id ? null : id
  }

  setForm = (name: string, value: string) => {
    this.form = { ...this.form, [name]: value }
  }

  #done(names: string[]) {
    this.form = Object.fromEntries(Object.entries(this.form).filter(([k]) => !names.includes(k)))
  }

  setStatus = (project: Project, value: string) => {
    this.tracker.change(`the status of ${project.name}`, (team, author) =>
      team.setProject(project.id, 'status', value, author),
    )
  }

  postUpdate = (project: Project, event: Event) => {
    event.preventDefault()
    const health = ProjectHealth.valueFor(this.form['health'] ?? '') ?? ProjectHealth.OnTrack
    const body = this.form['update'] ?? ''
    const done = this.tracker.change(`an update of ${project.name}`, (team, author) =>
      team.postUpdate(project.id, { health, body }, author),
    )
    if (done) this.#done(['update'])
  }

  addMilestone = (project: Project, event: Event) => {
    event.preventDefault()
    const name = this.form['milestone'] ?? ''
    const target = this.form['target'] || null
    const done = this.tracker.change(`the milestone ${name}`, (team, author) =>
      team.saveMilestone(project.id, { name, target }, author),
    )
    if (done) this.#done(['milestone', 'target'])
  }

  newInitiative = (event: Event) => {
    event.preventDefault()
    const name = this.form['initiative-name'] ?? ''
    const done = this.tracker.change(`the initiative ${name}`, (team, author) =>
      team.createInitiative({ name }, author),
    )
    if (done) this.#done(['initiative-name'])
  }

  newProject = (event: Event) => {
    event.preventDefault()
    const name = this.form['project-name'] ?? ''
    const initiative = this.form['project-initiative'] || null
    const done = this.tracker.change(`the project ${name}`, (team, author) =>
      team.createProject({ name, initiative }, author),
    )
    if (done) this.#done(['project-name'])
  }

  /* Cycles --------------------------------------------------------------------------------- */

  get cycles() {
    const team = this.team
    if (!team) return []
    return cycles(team).map(cycle => {
      const load = cycleLoad(team, cycle.name)
      return { cycle, line: cycleLine(cycle, load), over: load.over > 0 }
    })
  }

  newCycle = (event: Event) => {
    event.preventDefault()
    const name = this.form['cycle-name'] ?? ''
    const capacity = this.form['capacity'] ? Number(this.form['capacity']) : null
    const done = this.tracker.change(`the cycle ${name}`, (team, author) =>
      team.createCycle(
        { name, start: this.form['start'] ?? '', end: this.form['end'] ?? '', capacity },
        author,
      ),
    )
    if (done) this.#done(['cycle-name', 'start', 'end', 'capacity'])
  }

  /* Triage and the inbox ------------------------------------------------------------------- */

  get triage(): IssueRow[] {
    return this.team ? triageIssues(this.team) : []
  }

  /** The inbox, read once for each change of the document: the page reads it four times. */
  @cached
  get inbox(): InboxRow[] {
    return this.#readInbox()
  }

  #readInbox(): InboxRow[] {
    const team = this.team
    if (!team) return []
    const workflow = team.team().workflow
    const byId = new Map(this.rows.map(row => [row.id, row]))
    return inbox(team, this.login, this.now).flatMap(item => {
      const row = byId.get(item.issue)
      return row
        ? [
            {
              id: `${item.issue}/${item.event}`,
              issue: item.issue,
              display: row.display,
              title: row.title,
              text: moveText(item, workflow),
              unread: item.unread,
            },
          ]
        : []
    })
  }

  get unread(): number {
    return this.inbox.filter(item => item.unread).length
  }

  get selectedRow(): IssueRow | null {
    return this.rows.find(row => row.id === this.tracker.selected) ?? null
  }

  get selection(): ReadonlySet<string> {
    return new Set(this.tracker.selected ? [this.tracker.selected] : [])
  }

  get triageStyle(): SafeString {
    return listStyle(this.triage.length)
  }

  get inboxStyle(): SafeString {
    return listStyle(this.inbox.length)
  }

  onTriage = (selection: Set<string>) => {
    const [id] = selection
    if (id) this.tracker.select(id)
  }

  onInbox = (selection: Set<string>) => {
    const [id] = selection
    const item = this.inbox.find(entry => entry.id === id)
    if (item) this.tracker.select(item.issue)
  }

  markRead = () => {
    this.tracker.change('the read of the inbox', (team, author) => team.markRead(author))
  }

  pickTab = (value: string) => {
    this.tab = value
    this.tracker.select(null)
  }

  <template>
    <div class='kiln-page' data-test-kiln-planning>
      <ShellToolbar><Breadcrumb class='kiln-crumbs' as |b|>
          <b.List>
            <b.Item><LinkTo @route='issues' data-test-kiln-planning-issues>Issues</LinkTo></b.Item>
            <b.Separator>/</b.Separator>
            <b.Item><b.Page>{{this.teamKey}}</b.Page></b.Item>
          </b.List>
        </Breadcrumb></ShellToolbar>
      <section class='kiln-issues kiln-planning'>
        {{#if this.team}}

          <header class='kiln-issues-head'>
            <div class='kiln-issues-intro'>
              <p class='kiln-operate-eyebrow'>TEAM {{this.teamKey}}</p>
              <h1 class='kiln-title'>Projects and cycles</h1>
              <p class='kiln-muted'>Projects group issues by name. A cycle compares the medians of
                its issues with its capacity in points.</p>
            </div>
          </header>

          {{#if this.tracker.error}}
            <Alert @variant='destructive' class='kiln-error' as |alert|>
              <alert.Description
                data-test-kiln-planning-error
              >{{this.tracker.error}}</alert.Description>
            </Alert>
          {{/if}}

          <Tabs @value={{this.tab}} @onValueChange={{this.pickTab}} @name='planning' as |t|>
            <t.List>
              <t.Trigger @value='projects'>Projects</t.Trigger>
              <t.Trigger @value='cycles'>Cycles</t.Trigger>
              <t.Trigger @value='triage'>Triage
                {{#if this.triage.length}}<Badge
                    @variant='secondary'
                  >{{this.triage.length}}</Badge>{{/if}}</t.Trigger>
              <t.Trigger @value='inbox'>Inbox
                {{#if this.unread}}<Badge>{{this.unread}}</Badge>{{/if}}</t.Trigger>
            </t.List>

            <t.Content @value='projects'>
              {{! A few cards of different heights: Joinery cards, not a virtual Lattice list. }}
              <div class='kiln-planning-cards'>
                {{#each this.projectGroups as |group|}}
                  <section aria-label={{group.name}} class='kiln-planning-group'>
                    {{#each group.cards key='project.id' as |card|}}
                      <Card class='kiln-planning-card' data-test-kiln-project as |c|>
                        <c.Content class='kiln-planning-card-body'>
                          <span class='kiln-label'>{{group.name}}</span>
                          <h2 class='kiln-issues-h2'><Button
                              @variant='link'
                              aria-expanded={{if card.open 'true' 'false'}}
                              {{on 'click' (fn this.toggleProject card.project.id)}}
                            >{{card.project.name}}</Button></h2>
                          <span class='kiln-muted'>{{card.line}}</span>
                          {{#if card.update}}
                            <p><Badge
                                @variant='outline'
                                class='kiln-tone'
                                data-tone={{card.update.tone}}
                              >{{card.update.health}}</Badge>
                              {{card.update.body}}</p>
                          {{else}}
                            <p class='kiln-muted'>No update yet</p>
                          {{/if}}
                        </c.Content>
                      </Card>
                    {{/each}}
                  </section>
                {{/each}}
              </div>

              {{#if this.openProject}}
                {{#let this.openProject as |project|}}
                  <Card
                    class='kiln-planning-detail'
                    aria-label='The project {{project.name}}'
                    as |c|
                  >
                    <c.Content class='kiln-planning-card-body'>
                      <h2 class='kiln-issues-h2'>{{project.name}}</h2>
                      {{#if this.forecastOn}}
                        <LinkTo
                          @route='estimates'
                          @query={{hash project=project.name}}
                          class='kiln-insights-link'
                          data-test-kiln-project-insights
                        >Insights of {{project.name}}</LinkTo>
                      {{/if}}
                      <div class='kiln-planning-field'>
                        <Label for='kiln-project-status'>Status</Label>
                        <NativeSelect
                          id='kiln-project-status'
                          @value={{project.status.value}}
                          @onValueChange={{fn this.setStatus project}}
                          as |s|
                        >
                          {{#each this.statuses as |status|}}
                            <s.Option @value={{status.value}}>{{status.name}}</s.Option>
                          {{/each}}
                        </NativeSelect>
                      </div>

                      <h3 class='kiln-label'>Milestones</h3>
                      <ul class='kiln-planning-lines'>
                        {{#each project.milestones as |m|}}
                          <li data-test-kiln-milestone>{{this.milestoneLine m}}</li>
                        {{else}}
                          <li class='kiln-muted'>No milestones</li>
                        {{/each}}
                      </ul>
                      <form
                        class='kiln-planning-form'
                        {{on 'submit' (fn this.addMilestone project)}}
                      >
                        <div class='kiln-planning-field'>
                          <Label for='kiln-milestone-name'>Milestone</Label>
                          <Input
                            id='kiln-milestone-name'
                            @value={{this.form.milestone}}
                            @onValueChange={{fn this.setForm 'milestone'}}
                          />
                        </div>
                        <div class='kiln-planning-field'>
                          <Label for='kiln-milestone-target'>Target date</Label>
                          <Input
                            id='kiln-milestone-target'
                            type='date'
                            @value={{this.form.target}}
                            @onValueChange={{fn this.setForm 'target'}}
                          />
                        </div>
                        <Button @variant='outline' @size='sm' type='submit'>Add the milestone</Button>
                      </form>

                      <h3 class='kiln-label'>Updates</h3>
                      <ul class='kiln-planning-lines'>
                        {{#each project.updates as |u|}}
                          <li data-test-kiln-project-update>{{this.healthName u.health}}:
                            {{u.body}}
                            <span class='kiln-muted'>{{u.by}}</span></li>
                        {{else}}
                          <li class='kiln-muted'>No update yet</li>
                        {{/each}}
                      </ul>
                      <form class='kiln-planning-form' {{on 'submit' (fn this.postUpdate project)}}>
                        <div class='kiln-planning-field'>
                          <Label for='kiln-update-health'>Health</Label>
                          <NativeSelect
                            id='kiln-update-health'
                            @value={{if this.form.health this.form.health 'on-track'}}
                            @onValueChange={{fn this.setForm 'health'}}
                            as |s|
                          >
                            {{#each this.healths as |health|}}
                              <s.Option @value={{health.value}}>{{health.name}}</s.Option>
                            {{/each}}
                          </NativeSelect>
                        </div>
                        <div class='kiln-planning-field kiln-planning-wide'>
                          <Label for='kiln-update-body'>Update</Label>
                          <Textarea
                            id='kiln-update-body'
                            @value={{this.form.update}}
                            @onValueChange={{fn this.setForm 'update'}}
                          />
                        </div>
                        <Button @size='sm' type='submit'>Post the update</Button>
                      </form>
                    </c.Content>
                  </Card>
                {{/let}}
              {{/if}}

              <div class='kiln-planning-forms'>
                <form class='kiln-planning-form' {{on 'submit' this.newProject}}>
                  <div class='kiln-planning-field'>
                    <Label for='kiln-new-project'>New project</Label>
                    <Input
                      id='kiln-new-project'
                      @value={{this.form.project-name}}
                      @onValueChange={{fn this.setForm 'project-name'}}
                    />
                  </div>
                  <div class='kiln-planning-field'>
                    <Label for='kiln-project-initiative'>Initiative</Label>
                    <NativeSelect
                      id='kiln-project-initiative'
                      @value={{this.form.project-initiative}}
                      @onValueChange={{fn this.setForm 'project-initiative'}}
                      as |s|
                    >
                      <s.Option @value=''>No initiative</s.Option>
                      {{#each this.initiatives as |i|}}
                        <s.Option @value={{i.id}}>{{i.name}}</s.Option>
                      {{/each}}
                    </NativeSelect>
                  </div>
                  <Button @size='sm' type='submit'>Make the project</Button>
                </form>
                <form class='kiln-planning-form' {{on 'submit' this.newInitiative}}>
                  <div class='kiln-planning-field'>
                    <Label for='kiln-new-initiative'>New initiative</Label>
                    <Input
                      id='kiln-new-initiative'
                      @value={{this.form.initiative-name}}
                      @onValueChange={{fn this.setForm 'initiative-name'}}
                    />
                  </div>
                  <Button @variant='outline' @size='sm' type='submit'>Make the initiative</Button>
                </form>
              </div>
            </t.Content>

            <t.Content @value='cycles'>
              <div class='kiln-planning-cards'>
                {{#each this.cycles key='cycle.id' as |entry|}}
                  <Card class='kiln-planning-card' data-test-kiln-cycle as |c|>
                    <c.Content class='kiln-planning-card-body'>
                      <h2 class='kiln-issues-h2'>{{entry.cycle.name}}</h2>
                      <span
                        class={{if entry.over 'kiln-planning-over' 'kiln-muted'}}
                      >{{entry.line}}</span>
                    </c.Content>
                  </Card>
                {{else}}
                  <p class='kiln-muted'>The team has no cycles.</p>
                {{/each}}
              </div>
              <form class='kiln-planning-form' {{on 'submit' this.newCycle}}>
                <div class='kiln-planning-field'>
                  <Label for='kiln-new-cycle'>New cycle</Label>
                  <Input
                    id='kiln-new-cycle'
                    @value={{this.form.cycle-name}}
                    @onValueChange={{fn this.setForm 'cycle-name'}}
                  />
                </div>
                <div class='kiln-planning-field'>
                  <Label for='kiln-cycle-start'>Start</Label>
                  <Input
                    id='kiln-cycle-start'
                    type='date'
                    @value={{this.form.start}}
                    @onValueChange={{fn this.setForm 'start'}}
                  />
                </div>
                <div class='kiln-planning-field'>
                  <Label for='kiln-cycle-end'>End</Label>
                  <Input
                    id='kiln-cycle-end'
                    type='date'
                    @value={{this.form.end}}
                    @onValueChange={{fn this.setForm 'end'}}
                  />
                </div>
                <div class='kiln-planning-field'>
                  <Label for='kiln-cycle-capacity'>Capacity in points</Label>
                  <Input
                    id='kiln-cycle-capacity'
                    type='number'
                    min='1'
                    @value={{this.form.capacity}}
                    @onValueChange={{fn this.setForm 'capacity'}}
                  />
                </div>
                <Button @size='sm' type='submit'>Make the cycle</Button>
              </form>
            </t.Content>

            <t.Content @value='triage'>
              <div class='kiln-issues-columns'>
                <Card class='kiln-issues-group' as |c|>
                  <c.Header>
                    <h2 class='kiln-issues-h2'>Triage
                      <span class='kiln-muted'>Accept, decline or mark a duplicate.</span></h2>
                  </c.Header>
                  {{#if this.triage.length}}
                    <div class='kiln-issues-list' style={{this.triageStyle}}>
                      <LatticeList
                        @items={{this.triage}}
                        @label='Triage'
                        @role='listbox'
                        @getItemId={{idOf}}
                        @estimateSize={{48}}
                        @selection={{this.selection}}
                        @onSelectionChange={{this.onTriage}}
                        as |row|
                      >
                        <div
                          class='kiln-issue-row'
                          data-test-kiln-triage-issue
                          data-test-kiln-planning-issue
                        >
                          <span class='kiln-issue-key'>{{row.display}}</span>
                          <span class='kiln-issue-title'>{{row.title}}</span>
                        </div>
                      </LatticeList>
                    </div>
                  {{else}}
                    <c.Content><p class='kiln-muted'>No issue waits in triage.</p></c.Content>
                  {{/if}}
                </Card>
                {{#if this.selectedRow}}
                  <IssuePanel @row={{this.selectedRow}} @now={{this.now}} />
                {{/if}}
              </div>
            </t.Content>

            <t.Content @value='inbox'>
              <div class='kiln-issues-columns'>
                <Card class='kiln-issues-group' as |c|>
                  <c.Header class='kiln-planning-inbox-head'>
                    <h2 class='kiln-issues-h2'>Inbox
                      <span class='kiln-muted'>The moves on the issues that you follow.</span></h2>
                    <Button
                      @variant='outline'
                      @size='sm'
                      disabled={{eq this.unread 0}}
                      {{on 'click' this.markRead}}
                    >Mark all as read</Button>
                  </c.Header>
                  {{#if this.inbox.length}}
                    <div class='kiln-issues-list' style={{this.inboxStyle}}>
                      <LatticeList
                        @items={{this.inbox}}
                        @label='Inbox'
                        @role='listbox'
                        @getItemId={{idOf}}
                        @estimateSize={{48}}
                        @onSelectionChange={{this.onInbox}}
                        as |item|
                      >
                        <div
                          class='kiln-issue-row'
                          data-test-kiln-inbox-item
                          data-test-kiln-planning-issue
                        >
                          {{#if item.unread}}<Badge>Unread</Badge>{{/if}}
                          <span class='kiln-issue-key'>{{item.display}}</span>
                          <span class='kiln-issue-title'>{{item.title}}</span>
                          <span class='kiln-muted'>{{item.text}}</span>
                        </div>
                      </LatticeList>
                    </div>
                  {{else}}
                    <c.Content><p class='kiln-muted'>Nothing new on the issues that you follow.</p></c.Content>
                  {{/if}}
                </Card>
                {{#if this.selectedRow}}
                  <IssuePanel @row={{this.selectedRow}} @now={{this.now}} />
                {{/if}}
              </div>
            </t.Content>
          </Tabs>
        {{else}}
          <Empty class='kiln-empty' as |e|>
            <e.Header>
              <e.Title>You are in no team</e.Title>
              <e.Description>Ask an owner to add your GitHub login to a team.</e.Description>
            </e.Header>
          </Empty>
        {{/if}}
      </section>
    </div>
  </template>
}
