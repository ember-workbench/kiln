import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import { Badge, Tabs } from '@ember-joinery/ember'
import type { Place, PrFrame } from '@kiln/pr'
import { Tab, type FrameLayout } from 'kiln/enums'
import Checks from './checks.gts'
import Commits from './commits.gts'
import Conversation from './conversation.gts'
import Documents from './documents.gts'
import Files from './files.gts'
import PolishTab from './polish.gts'

const is = (a: Tab, b: Tab) => a === b

export interface TabItem {
  tab: Tab
  /** The value of the tab: the key of each item, and the value of the Tabs component. */
  id: string
  count: number
  models: [string, string, number, string]
}

interface PanelArgs {
  frame: PrFrame
  range: string | null
  layout: FrameLayout
  onRange: (range: string) => void
  place: Place | null
  onPlace: (place: Place) => void
}

/** The content of a tab of the PR frame. */
const TabPanel: TOC<{ Args: PanelArgs & { tab: Tab } }> = <template>
  {{#if (is @tab Tab.Conversation)}}
    <Conversation @frame={{@frame}} />
  {{else if (is @tab Tab.Commits)}}
    <Commits @frame={{@frame}} />
  {{else if (is @tab Tab.Checks)}}
    <Checks @frame={{@frame}} />
  {{else if (is @tab Tab.Polish)}}
    <PolishTab @frame={{@frame}} />
  {{else if (is @tab Tab.Documents)}}
    <Documents @frame={{@frame}} />
  {{else}}
    <Files
      @frame={{@frame}}
      @range={{@range}}
      @layout={{@layout}}
      @onRange={{@onRange}}
      @place={{@place}}
      @onPlace={{@onPlace}}
    />
  {{/if}}
</template>

/** The tabs of the PR frame: each tab is a link of the route. */
const FrameTabs: TOC<{ Args: PanelArgs & { tabs: TabItem[]; selected: string } }> = <template>
  <Tabs @value={{@selected}} @activationMode='manual' @name='pr' class='kiln-pr-tabset' as |t|>
    <div {{t.list variant='line'}} class='kiln-pr-tabs' aria-label='Pull request'>
      {{#each @tabs key='id' as |tab|}}
        <LinkTo @route='pr' @models={{tab.models}} data-test-kiln-pr-tab {{t.trigger value=tab.id}}>
          {{tab.tab.label}}
          <Badge @variant='secondary' class='kiln-count'>{{tab.count}}</Badge>
        </LinkTo>
      {{/each}}
    </div>
    {{#each @tabs key='id' as |tab|}}
      <t.Content @value={{tab.id}} class='kiln-pr-panel'>
        <TabPanel
          @tab={{tab.tab}}
          @frame={{@frame}}
          @range={{@range}}
          @layout={{@layout}}
          @onRange={{@onRange}}
          @place={{@place}}
          @onPlace={{@onPlace}}
        />
      </t.Content>
    {{/each}}
  </Tabs>
</template>

export default FrameTabs
