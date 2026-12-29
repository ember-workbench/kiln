import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { concat, fn } from '@ember/helper'
import { guidFor } from '@ember/object/internals'
import { on } from '@ember/modifier'
import { Button, Icon, Input, Label, NativeSelect } from '@ember-joinery/ember'
import { modifier } from 'ember-modifier'
import { Check, Pencil, X, type IconNode } from 'lucide'
import type { Choice } from './select-field.gts'

/** One control of an editor. Most fields have one. The estimate has three, and a link has two. */
export interface Part {
  name: string
  /** The value now. The editor starts with it. */
  value: string
  type?: 'text' | 'date' | 'url'
  inputmode?: 'decimal'
  placeholder?: string
  /** The choices of a select. With no choices, the control is an input. */
  choices?: readonly Choice[]
  /** The words of the empty choice, for example "No assignee". */
  blank?: string
}

export type Values = Readonly<Record<string, string>>

interface Signature {
  Args: {
    /** The name of the field, for example "State". */
    name: string
    parts: readonly Part[]
    /**
     * Writes the values. Gives the reason of a refusal, or an empty text when it is done.
     * `before` has the values from the time when the person started to type.
     */
    onSave: (values: Values, before: Values) => string
    /**
     * The name of a button beside the value that opens the editor, for a value that has links of
     * its own: a link cannot be in a button. Without it, the value is the button.
     */
    action?: string
    /** The icon and the words of that button. With no words, the icon has the name. */
    icon?: IconNode
    text?: string
  }
  Blocks: { default: [] }
}

const focusFirst = modifier((form: HTMLElement) => {
  form.querySelector<HTMLElement>('input, select')?.focus()
})

/**
 * A value of the issue panel that a person edits in place, as in Jira: a click on the value opens
 * its control. The check mark or Enter saves, and the cross or Escape rejects. A refused value
 * keeps the editor open, with the reason under it.
 */
export default class InlineEdit extends Component<Signature> {
  @tracked open = false
  /** Why the document refused the value, or an empty text. */
  @tracked problem = ''
  /** The parts that the person changed. The other parts follow the issue, also from a peer. */
  @tracked typed: Values = {}
  #before: Values = {}
  #focusBack = false

  get parts() {
    return this.args.parts.map((part, i) => ({
      ...part,
      id: `${guidFor(this)}-${i}`,
      now: this.typed[part.name] ?? part.value,
    }))
  }

  /** Three times need a label over each one. One control has the name of the field beside it. */
  get many(): boolean {
    return this.args.parts.length > 1
  }

  /** The focus goes back to the value after the editor closes. */
  returnFocus = modifier((button: HTMLElement) => {
    if (!this.#focusBack) return
    this.#focusBack = false
    button.focus()
  })

  start = () => {
    this.#before = {}
    this.typed = {}
    this.problem = ''
    this.open = true
  }

  close = () => {
    this.#focusBack = true
    this.typed = {}
    this.problem = ''
    this.open = false
  }

  set = (part: string, value: string) => {
    const now = this.args.parts.find(({ name }) => name === part)?.value ?? ''
    this.#before = { [part]: now, ...this.#before }
    this.typed = { ...this.typed, [part]: value }
  }

  save = (event: Event) => {
    event.preventDefault()
    const values = Object.fromEntries(this.parts.map(part => [part.name, part.now.trim()]))
    // The same value again is not an edit: nothing waits to sync.
    const changed = this.args.parts.some(part => values[part.name] !== part.value)
    const problem = changed ? this.args.onSave(values, this.#before) : ''
    if (problem) this.problem = problem
    else this.close()
  }

  onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    // Escape closes the editor only, not the drawer that has the panel on a phone.
    event.preventDefault()
    event.stopPropagation()
    this.close()
  }

  <template>
    {{#if this.open}}
      {{! The form takes Escape from its controls. }}
      {{! template-lint-disable no-invalid-interactive }}
      <form
        class='kiln-edit-form'
        aria-label={{concat 'Edit ' @name}}
        novalidate
        data-field={{@name}}
        data-test-kiln-edit-form
        {{on 'submit' this.save}}
        {{on 'keydown' this.onKey}}
        {{focusFirst}}
      >
        <div class='kiln-edit-parts' data-many={{if this.many 'true'}}>
          {{#each this.parts key='name' as |part|}}
            <div class='kiln-edit-part'>
              <Label for={{part.id}} class={{unless this.many 'kiln-sr-only'}}>{{part.name}}</Label>
              {{#if part.choices}}
                <NativeSelect
                  id={{part.id}}
                  data-control='select'
                  @value={{part.now}}
                  @onValueChange={{fn this.set part.name}}
                  as |s|
                >
                  {{#if part.blank}}
                    <s.Option @value='' data-test-kiln-edit-choice>{{part.blank}}</s.Option>
                  {{/if}}
                  {{#each part.choices as |choice|}}
                    <s.Option
                      @value={{choice.value}}
                      data-test-kiln-edit-choice
                    >{{choice.text}}</s.Option>
                  {{/each}}
                </NativeSelect>
              {{else}}
                <Input
                  id={{part.id}}
                  type={{if part.type part.type 'text'}}
                  inputmode={{part.inputmode}}
                  placeholder={{part.placeholder}}
                  autocomplete='off'
                  @value={{part.now}}
                  @onValueChange={{fn this.set part.name}}
                />
              {{/if}}
            </div>
          {{/each}}
        </div>
        <div class='kiln-edit-actions'>
          <Button
            type='submit'
            @variant='outline'
            @size='icon-sm'
            aria-label={{concat 'Save ' @name}}
          ><Icon @icon={{Check}} @size={{16}} /></Button>
          <Button
            type='button'
            @variant='outline'
            @size='icon-sm'
            aria-label={{concat 'Cancel ' @name}}
            {{on 'click' this.close}}
          ><Icon @icon={{X}} @size={{16}} /></Button>
        </div>
        {{#if this.problem}}
          <p class='kiln-issue-problem' role='alert' data-test-kiln-issue-error>{{this.problem}}</p>
        {{/if}}
      </form>
    {{else if @action}}
      {{yield}}
      <Button
        type='button'
        @variant='ghost'
        @size={{if @text 'sm' 'icon-sm'}}
        class='kiln-edit-action'
        aria-label={{unless @text @action}}
        data-field={{@name}}
        data-test-kiln-edit-open
        {{this.returnFocus}}
        {{on 'click' this.start}}
      ><Icon @icon={{if @icon @icon Pencil}} @size={{14}} />{{@text}}</Button>
    {{else}}
      <Button
        type='button'
        @variant='ghost'
        class='kiln-edit-value'
        title={{concat 'Edit ' @name}}
        data-field={{@name}}
        data-test-kiln-edit-open
        {{this.returnFocus}}
        {{on 'click' this.start}}
      ><span class='kiln-edit-text'>{{yield}}</span><Icon @icon={{Pencil}} @size={{14}} /></Button>
    {{/if}}
  </template>
}
