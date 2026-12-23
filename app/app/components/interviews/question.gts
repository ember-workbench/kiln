import Component from '@glimmer/component'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { modifier } from 'ember-modifier'
import { Button } from '@ember-joinery/ember'
import type { Question } from 'kiln/components/interviews/question-text'

interface Choice {
  number: number
  text: string
}

/**
 * The number keys of the card (board A2): the key 2 answers with the second choice. The page
 * hears the keys, so the card needs no focus. A key in a text field is text, not an answer.
 */
const numberKeys = modifier((element: HTMLElement, [choose]: [(number: number) => void]) => {
  const page = element.ownerDocument
  const pressed = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if ((event.target as Element | null)?.closest('input, textarea, select, [contenteditable]'))
      return
    if (/^[1-9]$/.test(event.key)) choose(Number(event.key))
  }
  page.addEventListener('keydown', pressed)
  return () => page.removeEventListener('keydown', pressed)
})

interface Signature {
  Args: { question: Question; onChoose: (choice: string) => void }
}

/**
 * The question card of an interview (board A2): the question of Foreman, its reason, and one
 * button for each choice. A click on a choice, or its number key, is the answer.
 */
export default class InterviewQuestion extends Component<Signature> {
  get choices(): Choice[] {
    return this.args.question.choices.map((text, index) => ({ number: index + 1, text }))
  }

  byNumber = (number: number): void => {
    const choice = this.choices[number - 1]
    if (choice) this.args.onChoose(choice.text)
  }

  <template>
    {{! No Joinery or Lattice part is a question with choices: a group of Joinery buttons. }}
    <div
      class='kiln-interview-question'
      role='group'
      aria-labelledby='iv-question'
      data-test-kiln-interview-question
      {{numberKeys this.byNumber}}
    >
      <p class='kiln-interviews-eyebrow'>Foreman asks{{#if @question.count}}
          ·
          <span data-test-kiln-interview-question-count>{{@question.count}}</span>{{/if}}</p>
      <p
        id='iv-question'
        class='kiln-interview-question-prompt'
        data-test-kiln-interview-question-prompt
      >
        {{@question.prompt}}</p>
      {{#if @question.why}}
        <p class='kiln-muted' data-test-kiln-interview-question-why>Why I ask:
          {{@question.why}}</p>
      {{/if}}
      {{#each this.choices as |choice|}}
        <Button
          @variant='outline'
          class='kiln-interview-choice'
          aria-keyshortcuts='{{choice.number}}'
          data-test-kiln-interview-choice
          {{on 'click' (fn @onChoose choice.text)}}
        ><span class='kiln-interview-choice-number'>{{choice.number}}</span>
          <span>{{choice.text}}</span></Button>
      {{/each}}
      <p class='kiln-muted'>Press the number of a choice, or write your own answer in the message
        field.</p>
    </div>
  </template>
}
