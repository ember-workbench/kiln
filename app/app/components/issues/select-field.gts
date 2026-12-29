import type { TOC } from '@ember/component/template-only'
import { Label, NativeSelect } from '@ember-joinery/ember'

export interface Choice {
  value: string
  text: string
}

/** A label with a select. `@blank` is the text of the first choice, which has an empty value. */
const SelectField: TOC<{
  Args: {
    id: string
    label: string
    value: string
    choices: readonly Choice[]
    blank?: string
    disabled?: boolean
    /** Hides the label from sight, for a select whose choices say what it is: "Any assignee". */
    quiet?: boolean
    onChange: (value: string) => void
  }
  Element: HTMLDivElement
}> = <template>
  <div class='kiln-issue-point-field' ...attributes>
    <Label for={{@id}} class={{if @quiet 'kiln-sr-only'}}>{{@label}}</Label>
    <NativeSelect
      id={{@id}}
      @value={{@value}}
      @onValueChange={{@onChange}}
      disabled={{@disabled}}
      as |s|
    >
      {{#if @blank}}
        <s.Option @value=''>{{@blank}}</s.Option>
      {{/if}}
      {{#each @choices as |choice|}}
        <s.Option @value={{choice.value}}>{{choice.text}}</s.Option>
      {{/each}}
    </NativeSelect>
  </div>
</template>

export default SelectField
