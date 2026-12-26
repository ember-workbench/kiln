import type { TOC } from '@ember/component/template-only'
import { LinkTo } from '@ember/routing'
import { modifier } from 'ember-modifier'
import { Badge, Tabs } from '@ember-joinery/ember'
import type { Place, PrFrame } from '@kiln/pr'
import { FrameLayout, Tab } from 'kiln/enums'
import Checks from './checks.gts'
import Commits from './commits.gts'
import Conversation from './conversation.gts'
import Documents from './documents.gts'
import Files from './files.gts'
import PolishTab from './polish.gts'

const is = <T,>(a: T, b: T) => a === b

export interface TabItem {
  tab: Tab
  /** The words of the tab: a phone has the short name of Files. */
  label: string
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
    <Conversation @frame={{@frame}} @phone={{is @layout FrameLayout.Phone}} />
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

/**
 * The tabs are one row that scrolls when they do not fit (FR-24): a link to the last tab scrolls the
 * row to it. The counts of the tabs come after the first render and make them wider, so the row
 * looks again when a tab or the row changes its size. It moves the row only, never the page.
 */
const showSelected = modifier((row: HTMLElement, [selected]: [string]) => {
  const show = () => {
    const tab = row.querySelector<HTMLElement>(`[data-tab='${selected}']`)
    if (tab === null) return
    row.scrollLeft = tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2
  }
  const observer = new ResizeObserver(show)
  observer.observe(row)
  for (const tab of row.children) observer.observe(tab)
  show()
  return () => observer.disconnect()
})

/** The tabs of the PR frame: each tab is a link of the route. */
const FrameTabs: TOC<{ Args: PanelArgs & { tabs: TabItem[]; selected: string } }> = <template>
  <Tabs @value={{@selected}} @activationMode='manual' @name='pr' class='kiln-pr-tabset' as |t|>
    <div
      {{t.list variant='line'}}
      class='kiln-pr-tabs'
      aria-label='Pull request'
      {{showSelected @selected}}
    >
      {{#each @tabs key='id' as |tab|}}
        <LinkTo
          @route='pr'
          @models={{tab.models}}
          data-tab={{tab.id}}
          data-test-kiln-pr-tab
          {{t.trigger value=tab.id}}
        >
          {{tab.label}}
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
