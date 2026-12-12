import Component from '@glimmer/component'
import { service } from '@ember/service'
import CyclesPage from 'kiln/components/cycles/index'
import type CyclesService from 'kiln/services/cycles'

/** The feature cycles on the answer of the story host (`withCycles`). */
export default class CyclesStage extends Component {
  @service declare cycles: CyclesService

  <template>
    <div class='kiln-shell kiln-story'>
      <CyclesPage
        @state={{this.cycles.state}}
        @answer={{this.cycles.answer}}
        @error={{this.cycles.error}}
      />
    </div>
  </template>
}
