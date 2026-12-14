import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { Button, Dialog, Input, Label } from '@ember-joinery/ember'
import type TrackerService from 'kiln/services/tracker'

/**
 * The button "New issue" of the Issues board and its dialog: a title, then Create. The new issue
 * goes to Triage with no estimate, and its panel opens (Kiln Tracker FR-5). The team document
 * refuses a bad title, and the dialog shows the reason.
 */
export default class NewIssue extends Component {
  @service declare tracker: TrackerService

  @tracked open = false
  @tracked title = ''
  @tracked problem = ''

  setOpen = (open: boolean): void => {
    this.open = open
    if (open) {
      this.title = ''
      this.problem = ''
    }
  }

  show = (): void => this.setOpen(true)

  setTitle = (title: string): void => {
    this.title = title
  }

  create = (event: Event): void => {
    event.preventDefault()
    if (this.title.trim() === '') {
      this.problem = 'Give the issue a title.'
      return
    }
    let id = ''
    const done = this.tracker.change('a new issue', (team, author) => {
      id = team.createIssue({ title: this.title.trim() }, author)
    })
    if (!done) {
      this.problem = this.tracker.error ?? 'Kiln could not make the issue.'
      return
    }
    this.open = false
    this.tracker.select(id)
  }

  <template>
    <Button class='kiln-new-issue' {{on 'click' this.show}} data-test-kiln-new-issue>New issue</Button>
    <Dialog @name='new-issue' @open={{this.open}} @onOpenChange={{this.setOpen}} as |d|>
      <d.Content data-test-kiln-new-issue-dialog>
        <form class='kiln-new-issue-form' {{on 'submit' this.create}}>
          <d.Header>
            <d.Title>New issue</d.Title>
            <d.Description>The issue goes to Triage. Add its estimate after you make it.</d.Description>
          </d.Header>
          <div class='kiln-planning-field'>
            <Label for='kiln-new-issue-title'>Title</Label>
            <Input
              id='kiln-new-issue-title'
              @value={{this.title}}
              @onValueChange={{this.setTitle}}
            />
          </div>
          {{#if this.problem}}
            <p
              class='kiln-issue-problem'
              role='alert'
              data-test-kiln-new-issue-error
            >{{this.problem}}</p>
          {{/if}}
          <d.Footer @showCloseButton={{true}}>
            <Button type='submit'>Create</Button>
          </d.Footer>
        </form>
      </d.Content>
    </Dialog>
  </template>
}
