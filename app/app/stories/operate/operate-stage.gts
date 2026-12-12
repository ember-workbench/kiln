import Component from '@glimmer/component'
import { service } from '@ember/service'
import OperatePage from 'kiln/components/operate/index'
import type OperateService from 'kiln/services/operate'

/** Operate on the answer of the story host (`withOperate`). */
export default class OperateStage extends Component {
  @service declare operate: OperateService

  <template>
    <div class='kiln-shell kiln-story'>
      <OperatePage
        @state={{this.operate.state}}
        @answer={{this.operate.answer}}
        @error={{this.operate.error}}
        @busy={{this.operate.busy}}
        @onEnvironment={{this.operate.load}}
        @onControl={{this.operate.run}}
      />
    </div>
  </template>
}
