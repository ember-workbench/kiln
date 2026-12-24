// The cycles of the Planning page (Kiln Tracker WI-22, FR-23): the load of each one, and the form
// of a new cycle.
import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Button, Card } from '@ember-joinery/ember'
import type { Cycle } from '@kiln/tracker-docs'
import Field, { type Form, type OnField } from './field.gts'

/** A card of a cycle: its line, and true when its load is over its capacity. */
export interface CycleCard {
  cycle: Cycle
  line: string
  over: boolean
}

export const CycleCards: TOC<{ Args: { cycles: CycleCard[] } }> = <template>
  <div class='kiln-planning-cards'>
    {{#each @cycles key='cycle.id' as |entry|}}
      <Card class='kiln-planning-card' data-test-kiln-cycle as |c|>
        <c.Content class='kiln-planning-card-body'>
          <h2 class='kiln-issues-h2'>{{entry.cycle.name}}</h2>
          <span class={{if entry.over 'kiln-planning-over' 'kiln-muted'}}>{{entry.line}}</span>
        </c.Content>
      </Card>
    {{else}}
      <p class='kiln-muted'>The team has no cycles.</p>
    {{/each}}
  </div>
</template>

export const NewCycleForm: TOC<{
  Args: { form: Form; onField: OnField; onSubmit: (event: Event) => void }
}> = <template>
  <form class='kiln-planning-form' {{on 'submit' @onSubmit}}>
    <Field
      @id='kiln-new-cycle'
      @label='New cycle'
      @name='cycle-name'
      @form={{@form}}
      @onField={{@onField}}
    />
    <Field
      @id='kiln-cycle-start'
      @label='Start'
      @name='start'
      @form={{@form}}
      @onField={{@onField}}
      type='date'
    />
    <Field
      @id='kiln-cycle-end'
      @label='End'
      @name='end'
      @form={{@form}}
      @onField={{@onField}}
      type='date'
    />
    <Field
      @id='kiln-cycle-capacity'
      @label='Capacity in days'
      @name='capacity'
      @form={{@form}}
      @onField={{@onField}}
      type='number'
      min='1'
    />
    <Button @size='sm' type='submit'>Make the cycle</Button>
  </form>
</template>
