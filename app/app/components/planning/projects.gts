// The projects of the Planning page (Kiln Tracker WI-22, FR-23): the cards by initiative, the open
// project with its forms, and the forms of a new project and a new initiative.
import type { TOC } from '@ember/component/template-only'
import { array, fn, hash } from '@ember/helper'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import { Badge, Button, Card, Label, NativeSelect, Textarea } from '@ember-joinery/ember'
import { ProjectHealth, ProjectStatus, type Project } from '@kiln/tracker-docs'
import InlineEdit, { type Values } from 'kiln/components/issues/inline-edit'
import RepoLinks from 'kiln/components/issues/repo-links'
import Field, { type Form, type OnField } from './field.gts'
import { HEALTH_NAMES, milestoneLine, STATUS_NAMES } from './text.ts'

const STATUSES = ProjectStatus.values.map(status => ({
  value: status.value,
  name: STATUS_NAMES.get(status),
}))
const HEALTHS = ProjectHealth.values.map(health => ({
  value: health.value,
  name: HEALTH_NAMES.get(health),
}))
const healthName = (health: ProjectHealth) => HEALTH_NAMES.get(health)

/** A card of a project: its line and its last update. */
export interface ProjectCardData {
  project: Project
  line: string
  /** Its repos, or an empty text. */
  repos: string
  update: { health: string | undefined; tone: string | undefined; body: string } | undefined
  open: boolean
}

/** The projects of one initiative, or of none. */
export interface ProjectGroup {
  name: string
  cards: ProjectCardData[]
}

interface FormArgs {
  form: Form
  onField: OnField
  onSubmit: (event: Event) => void
}

const ProjectCard: TOC<{
  Args: { group: string; card: ProjectCardData; onToggle: (id: string) => void }
}> = <template>
  <Card class='kiln-planning-card' data-test-kiln-project as |c|>
    <c.Content class='kiln-planning-card-body'>
      <span class='kiln-label'>{{@group}}</span>
      <h2 class='kiln-issues-h2'><Button
          @variant='link'
          aria-expanded={{if @card.open 'true' 'false'}}
          {{on 'click' (fn @onToggle @card.project.id)}}
        >{{@card.project.name}}</Button></h2>
      <span class='kiln-muted'>{{@card.line}}</span>
      {{#if @card.repos}}<code class='kiln-planning-repos'>{{@card.repos}}</code>{{/if}}
      {{#if @card.update}}
        <p><Badge
            @variant='outline'
            class='kiln-tone'
            data-tone={{@card.update.tone}}
          >{{@card.update.health}}</Badge>
          {{@card.update.body}}</p>
      {{else}}
        <p class='kiln-muted'>No update yet</p>
      {{/if}}
    </c.Content>
  </Card>
</template>

/** A few cards of different heights: Joinery cards, not a virtual Lattice list. */
export const ProjectGroups: TOC<{
  Args: { groups: ProjectGroup[]; onToggle: (id: string) => void }
}> = <template>
  <div class='kiln-planning-cards'>
    {{#each @groups as |group|}}
      <section aria-label={{group.name}} class='kiln-planning-group'>
        {{#each group.cards key='project.id' as |card|}}
          <ProjectCard @group={{group.name}} @card={{card}} @onToggle={{@onToggle}} />
        {{/each}}
      </section>
    {{/each}}
  </div>
</template>

const StatusField: TOC<{
  Args: { project: Project; onStatus: (project: Project, value: string) => void }
}> = <template>
  <div class='kiln-planning-field'>
    <Label for='kiln-project-status'>Status</Label>
    <NativeSelect
      id='kiln-project-status'
      @value={{@project.status.value}}
      @onValueChange={{fn @onStatus @project}}
      as |s|
    >
      {{#each STATUSES as |status|}}
        <s.Option @value={{status.value}}>{{status.name}}</s.Option>
      {{/each}}
    </NativeSelect>
  </div>
</template>

const joined = (repos: readonly string[]) => repos.join(', ')

/** The repos of the project. The panel of each issue of the project links to them. */
const Repos: TOC<{
  Args: { project: Project; onRepos: (project: Project, values: Values, before: Values) => string }
}> = <template>
  <div class='kiln-planning-repo-row'>
    <InlineEdit
      @name='Repos'
      @parts={{array
        (hash name='Repos' value=(joined @project.repos) placeholder='acme/app, acme/site')
      }}
      @onSave={{fn @onRepos @project}}
      @action='Edit the repos'
    >{{#if @project.repos.length}}<RepoLinks @repos={{@project.repos}} />{{else}}<span
          class='kiln-muted'
        >No repos</span>{{/if}}</InlineEdit>
  </div>
</template>

const Milestones: TOC<{ Args: { project: Project } }> = <template>
  <ul class='kiln-planning-lines'>
    {{#each @project.milestones as |m|}}
      <li data-test-kiln-milestone>{{milestoneLine m}}</li>
    {{else}}
      <li class='kiln-muted'>No milestones</li>
    {{/each}}
  </ul>
</template>

const MilestoneForm: TOC<{ Args: FormArgs }> = <template>
  <form class='kiln-planning-form' aria-label='Add a milestone' {{on 'submit' @onSubmit}}>
    <Field
      @id='kiln-milestone-name'
      @label='Milestone'
      @name='milestone'
      @form={{@form}}
      @onField={{@onField}}
    />
    <Field
      @id='kiln-milestone-target'
      @label='Target date'
      @name='target'
      @form={{@form}}
      @onField={{@onField}}
      type='date'
    />
    <Button @variant='outline' @size='sm' type='submit'>Add the milestone</Button>
  </form>
</template>

const Updates: TOC<{ Args: { project: Project } }> = <template>
  <ul class='kiln-planning-lines'>
    {{#each @project.updates as |u|}}
      <li data-test-kiln-project-update>{{healthName u.health}}:
        {{u.body}}
        <span class='kiln-muted'>{{u.by}}</span></li>
    {{else}}
      <li class='kiln-muted'>No update yet</li>
    {{/each}}
  </ul>
</template>

const UpdateForm: TOC<{ Args: FormArgs }> = <template>
  <form class='kiln-planning-form' aria-label='Post an update' {{on 'submit' @onSubmit}}>
    <div class='kiln-planning-field'>
      <Label for='kiln-update-health'>Health</Label>
      <NativeSelect
        id='kiln-update-health'
        @value={{if @form.health @form.health 'on-track'}}
        @onValueChange={{fn @onField 'health'}}
        as |s|
      >
        {{#each HEALTHS as |health|}}
          <s.Option @value={{health.value}}>{{health.name}}</s.Option>
        {{/each}}
      </NativeSelect>
    </div>
    <div class='kiln-planning-field kiln-planning-wide'>
      <Label for='kiln-update-body'>Update</Label>
      <Textarea
        id='kiln-update-body'
        @value={{@form.update}}
        @onValueChange={{fn @onField 'update'}}
      />
    </div>
    <Button @size='sm' type='submit'>Post the update</Button>
  </form>
</template>

/** The open project: its status, its milestones, its updates and their forms. */
export const ProjectDetail: TOC<{
  Args: {
    project: Project
    form: Form
    onField: OnField
    forecast: boolean
    onStatus: (project: Project, value: string) => void
    onRepos: (project: Project, values: Values, before: Values) => string
    onMilestone: (project: Project, event: Event) => void
    onUpdate: (project: Project, event: Event) => void
  }
}> = <template>
  <Card class='kiln-planning-detail' aria-label='The project {{@project.name}}' as |c|>
    <c.Content class='kiln-planning-card-body'>
      <h2 class='kiln-issues-h2'>{{@project.name}}</h2>
      {{#if @forecast}}
        <LinkTo
          @route='estimates'
          @query={{hash project=@project.name}}
          class='kiln-insights-link'
          data-test-kiln-project-insights
        >Insights of {{@project.name}}</LinkTo>
      {{/if}}
      <StatusField @project={{@project}} @onStatus={{@onStatus}} />

      <h3 class='kiln-label'>Repos</h3>
      <Repos @project={{@project}} @onRepos={{@onRepos}} />

      <h3 class='kiln-label'>Milestones</h3>
      <Milestones @project={{@project}} />
      <MilestoneForm @form={{@form}} @onField={{@onField}} @onSubmit={{fn @onMilestone @project}} />

      <h3 class='kiln-label'>Updates</h3>
      <Updates @project={{@project}} />
      <UpdateForm @form={{@form}} @onField={{@onField}} @onSubmit={{fn @onUpdate @project}} />
    </c.Content>
  </Card>
</template>

/** The forms of a new project and of a new initiative. */
export const NewProjectForms: TOC<{
  Args: {
    initiatives: { id: string; name: string }[]
    form: Form
    onField: OnField
    onProject: (event: Event) => void
    onInitiative: (event: Event) => void
  }
}> = <template>
  <div class='kiln-planning-forms'>
    <form class='kiln-planning-form' aria-label='Make a project' {{on 'submit' @onProject}}>
      <Field
        @id='kiln-new-project'
        @label='New project'
        @name='project-name'
        @form={{@form}}
        @onField={{@onField}}
      />
      <div class='kiln-planning-field'>
        <Label for='kiln-project-initiative'>Initiative</Label>
        <NativeSelect
          id='kiln-project-initiative'
          @value={{@form.project-initiative}}
          @onValueChange={{fn @onField 'project-initiative'}}
          as |s|
        >
          <s.Option @value=''>No initiative</s.Option>
          {{#each @initiatives as |i|}}
            <s.Option @value={{i.id}}>{{i.name}}</s.Option>
          {{/each}}
        </NativeSelect>
      </div>
      <Field
        @id='kiln-project-repos'
        @label='Repos of the project'
        @name='project-repos'
        @form={{@form}}
        @onField={{@onField}}
        placeholder='acme/app, acme/site'
      />
      <Button @size='sm' type='submit'>Make the project</Button>
    </form>
    <form class='kiln-planning-form' aria-label='Make an initiative' {{on 'submit' @onInitiative}}>
      <Field
        @id='kiln-new-initiative'
        @label='New initiative'
        @name='initiative-name'
        @form={{@form}}
        @onField={{@onField}}
      />
      <Button @variant='outline' @size='sm' type='submit'>Make the initiative</Button>
    </form>
  </div>
</template>
