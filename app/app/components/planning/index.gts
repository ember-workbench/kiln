import ShellToolbar from 'kiln/components/shell/toolbar'
import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { LinkTo } from '@ember/routing'
import { service } from '@ember/service'
import { Alert, Badge, Breadcrumb, Empty, Tabs } from '@ember-joinery/ember'
import { StateCategory } from '@kiln/tracker'
import {
  cycleLoad,
  cycles,
  inbox,
  initiatives,
  issueRows,
  ProjectHealth,
  projects,
  triageIssues,
  type IssueRow,
  type Project,
} from '@kiln/tracker-docs'
import { Flag } from 'kiln/enums'
import type ClockService from 'kiln/services/clock'
import type FlagsService from 'kiln/services/flags'
import type TrackerService from 'kiln/services/tracker'
import IssuePanel from 'kiln/components/issues/panel'
import type { Values } from 'kiln/components/issues/inline-edit'
import { moveText } from 'kiln/components/issues/text'
import { CycleCards, NewCycleForm, type CycleCard } from './cycles.gts'
import { InboxList, TriageList, type InboxRow } from './lists.gts'
import {
  NewProjectForms,
  ProjectDetail,
  ProjectGroups,
  type ProjectCardData,
  type ProjectGroup,
} from './projects.gts'
import {
  cycleLine,
  HEALTH_NAMES,
  HEALTH_TONES,
  projectLoad,
  readRepos,
  REPOS_WORDS,
  STATUS_NAMES,
} from './text.ts'

const NONE = ''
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

  get projectGroups(): ProjectGroup[] {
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

  #card(project: Project): ProjectCardData {
    const issues = this.rows.filter(
      row => row.project === project.name && row.category !== StateCategory.Canceled,
    )
    const medians = issues.reduce((sum, row) => sum + (row.estimate.median ?? 0), 0)
    const lead = project.lead ? `Lead ${project.lead}` : 'No lead'
    const last = project.updates[0]
    return {
      project,
      line: `${STATUS_NAMES.get(project.status)} · ${lead} · ${projectLoad(issues.length, medians)}`,
      repos: project.repos.join(', '),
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

  /**
   * Ties the project to its repos. Gives the reason of a refusal to the editor. A repo that a peer
   * added while this person typed stays.
   * shortcut: the repos are one key, so of two edits made offline one wins; use one key for each
   * repo when teams edit repos offline.
   */
  setRepos = (project: Project, { Repos: text = '' }: Values, { Repos = '' }: Values): string => {
    const typed = readRepos(text)
    if (!typed) return REPOS_WORDS
    const before = readRepos(Repos) ?? []
    const added = project.repos.filter(repo => !before.includes(repo) && !typed.includes(repo))
    const repos = [...added, ...typed]
    const done = this.tracker.change(`the repos of ${project.name}`, (team, author) =>
      team.setProject(project.id, 'repos', repos, author),
    )
    if (done) return ''
    const problem = this.tracker.error ?? REPOS_WORDS
    this.tracker.error = null
    return problem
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
    const repos = readRepos(this.form['project-repos'] ?? '')
    if (!repos) {
      this.tracker.error = REPOS_WORDS
      return
    }
    const done = this.tracker.change(`the project ${name}`, (team, author) =>
      team.createProject({ name, initiative, repos }, author),
    )
    if (done) this.#done(['project-name', 'project-repos'])
  }

  /* Cycles --------------------------------------------------------------------------------- */

  get cycles(): CycleCard[] {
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
              <p class='kiln-muted'>Projects group issues by name. A cycle compares the likely days
                of its issues with its capacity in days.</p>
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
              <ProjectGroups @groups={{this.projectGroups}} @onToggle={{this.toggleProject}} />

              {{#if this.openProject}}
                {{#let this.openProject as |project|}}
                  <ProjectDetail
                    @project={{project}}
                    @form={{this.form}}
                    @onField={{this.setForm}}
                    @forecast={{this.forecastOn}}
                    @onStatus={{this.setStatus}}
                    @onRepos={{this.setRepos}}
                    @onMilestone={{this.addMilestone}}
                    @onUpdate={{this.postUpdate}}
                  />
                {{/let}}
              {{/if}}

              <NewProjectForms
                @initiatives={{this.initiatives}}
                @form={{this.form}}
                @onField={{this.setForm}}
                @onProject={{this.newProject}}
                @onInitiative={{this.newInitiative}}
              />
            </t.Content>

            <t.Content @value='cycles'>
              <CycleCards @cycles={{this.cycles}} />
              <NewCycleForm
                @form={{this.form}}
                @onField={{this.setForm}}
                @onSubmit={{this.newCycle}}
              />
            </t.Content>

            <t.Content @value='triage'>
              <div class='kiln-issues-columns'>
                <TriageList
                  @rows={{this.triage}}
                  @selection={{this.selection}}
                  @onSelect={{this.onTriage}}
                />
                {{#if this.selectedRow}}
                  <IssuePanel @row={{this.selectedRow}} @now={{this.now}} />
                {{/if}}
              </div>
            </t.Content>

            <t.Content @value='inbox'>
              <div class='kiln-issues-columns'>
                <InboxList
                  @rows={{this.inbox}}
                  @unread={{this.unread}}
                  @onSelect={{this.onInbox}}
                  @onRead={{this.markRead}}
                />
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
