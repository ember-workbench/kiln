import Component from '@glimmer/component'
import { service } from '@ember/service'
import type { PlayContext } from '@jig-ts/harnessed'
import { StickPlansHarness } from '@kiln/test-support'
import StickPlans from 'kiln/components/story-stick/plans'
import type StackListService from 'kiln/services/stack-list'
import { withStick } from 'kiln/stories/seed'

/** The plans of the knowledge bases of the repos of the list. */
class PlansStage extends Component {
  @service('stack-list') declare stackList: StackListService

  <template>
    <div class='kiln-shell kiln-story'><StickPlans @repoLinks={{this.stackList.repoLinks}} /></div>
  </template>
}

/** Tracker FR-7: #/stick lists the two plans of the knowledge base of ember-lattice. */
export const story = {
  name: 'Kiln/StoryStick/The plans',
  setup: withStick(),
  play: async ({ env, step }: PlayContext) => {
    await step('Each plan has its repo and its count of work items', () =>
      new StickPlansHarness(env).plans.should.eql([
        'Lattice plan ember-workbench/ember-lattice · 2 work items',
        'The template is the configuration ember-workbench/ember-lattice · 11 work items',
      ]),
    )
  },
}

export const template = <template><PlansStage /></template>
