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
    onChange: (value: string) => void
  }
}> = <template>
  <div class='kiln-issue-point-field'>
    <Label for={{@id}}>{{@label}}</Label>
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
