import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { LinkTo } from '@ember/routing'
import type RouterService from '@ember/routing/router-service'
import {
  Badge,
  Breadcrumb,
  Button,
  Input,
  Item,
  ItemGroup,
  ToggleGroup,
} from '@ember-joinery/ember'
import ShellToolbar from 'kiln/components/shell/toolbar'
import { InterviewKind } from 'kiln/enums'
import type InterviewsService from 'kiln/services/interviews'

/**
 * The Interviews page (plan "Kiln, pared down", K-5): the form of a new interview with Foreman,
 * and the interviews that Kiln holds. The form has a kind and one line. The repo folder comes
 * from the folder dialog of the system, so the page has no path field.
 */
export default class Interviews extends Component {
  @service declare interviews: InterviewsService
  @service declare router: RouterService

  kinds = InterviewKind.values
  @tracked kind: InterviewKind = InterviewKind.Idea
  @tracked text = ''
  /** True while the folder dialog is open. */
  @tracked busy = false

  get blocked(): boolean {
    return this.busy || this.text.trim() === ''
  }

  pickKind = (value: string): void => {
    this.kind = InterviewKind.valueFor(value) ?? this.kind
  }

  setText = (event: Event): void => {
    this.text = (event.target as HTMLInputElement).value
  }

  start = async (event: Event): Promise<void> => {
    event.preventDefault()
    if (this.blocked) return
    this.busy = true
    try {
      const interview = await this.interviews.start(this.kind, this.text.trim())
      if (interview !== null) this.router.transitionTo('interview', interview.id)
    } finally {
      this.busy = false
    }
  }

  <template>
    <div class='kiln-page kiln-interviews-page' data-test-kiln-interviews>
      <ShellToolbar>
        <:default><Breadcrumb class='kiln-crumbs' as |b|>
            <b.List>
              <b.Item><b.Page data-test-kiln-title>Interviews</b.Page></b.Item>
            </b.List>
          </Breadcrumb></:default>
      </ShellToolbar>

      <div class='kiln-interviews-frame'>
        <section class='kiln-interviews'>
          <div class='kiln-interviews-head'>
            <h1>Interviews</h1>
            <p>Foreman asks you questions about an idea, then writes its page in your repo. Each
              write waits for your approval.</p>
          </div>

          <form class='kiln-interviews-form' aria-labelledby='iv-h-new' {{on 'submit' this.start}}>
            <h2 id='iv-h-new' class='kiln-interviews-eyebrow'>New interview</h2>
            <span class='kiln-interviews-label'>Start from</span>
            <ToggleGroup
              @type='single'
              @value={{this.kind.value}}
              @onValueChange={{this.pickKind}}
              aria-label='Start from'
              class='kiln-interviews-kinds'
              as |g|
            >
              {{#each this.kinds as |kind|}}
                <g.Item @value={{kind.value}} data-test-kiln-interview-kind>{{kind.label}}</g.Item>
              {{/each}}
            </ToggleGroup>
            <div class='kiln-interviews-field'>
              <label for='iv-text'>What do you want to build?</label>
              <Input
                id='iv-text'
                value={{this.text}}
                maxlength='200'
                autocomplete='off'
                {{on 'input' this.setText}}
              />
            </div>
            <Button type='submit' disabled={{this.blocked}}>Choose the repo and start</Button>
          </form>

          <section class='kiln-interviews-group' aria-labelledby='iv-h-list'>
            <h2 id='iv-h-list' class='kiln-interviews-eyebrow'>Interviews of this run</h2>
            {{#if this.interviews.list.length}}
              {{! Joinery ItemGroup: a short list with no sort and no selection, so a Lattice grid
              adds nothing. }}
              <ItemGroup class='kiln-interviews-list'>
                {{#each this.interviews.list as |interview|}}
                  <Item
                    role='listitem'
                    class='kiln-interview-row'
                    data-test-kiln-interview-row
                    as |i|
                  >
                    <i.Content>
                      <i.Title><Badge @variant='outline'>{{interview.stage}}</Badge>
                        <LinkTo
                          @route='interview'
                          @model={{interview.id}}
                        >{{interview.text}}</LinkTo></i.Title>
                      <i.Description
                        class='kiln-interview-folder'
                      >{{interview.folder}}</i.Description>
                    </i.Content>
                  </Item>
                {{/each}}
              </ItemGroup>
            {{else}}
              <p class='kiln-muted' data-test-kiln-interviews-empty>Kiln holds no interview. An
                interview stays until you close Kiln.</p>
            {{/if}}
          </section>
        </section>
      </div>
    </div>
  </template>
}
