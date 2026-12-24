import type { TOC } from '@ember/component/template-only'
import { fn, get } from '@ember/helper'
import { Input, Label } from '@ember-joinery/ember'

/** The text of each field of the page, by its name. */
export type Form = Record<string, string>
/** Keeps the text of a field. */
export type OnField = (name: string, value: string) => void

/** A field of a form: its label and its input. The page keeps the text. */
const Field: TOC<{
  Element: HTMLInputElement
  Args: { id: string; label: string; name: string; form: Form; onField: OnField }
}> = <template>
  <div class='kiln-planning-field'>
    <Label for={{@id}}>{{@label}}</Label>
    <Input
      id={{@id}}
      @value={{get @form @name}}
      @onValueChange={{fn @onField @name}}
      ...attributes
    />
  </div>
</template>

export default Field
