import type { TOC } from '@ember/component/template-only'
import type { Group } from '@kiln/stacks'
import GroupHead from './group-head.gts'
import PrItem from './pr-item.gts'
import RepoHead from './repo-head.gts'
import { LANE_NODES, laneNodeOf } from './lane.ts'
import { repoBlocks } from './repo-blocks.ts'

/**
 * The Graph view (FR-6, board Graph A of TP-12): each group as a lane, top first, down to the
 * trunk of its base branch. Each row draws its part of the lane with CSS, so a row grows with its
 * text. The colour of a node is the next step of its pull request, and the key under the lanes
 * names each colour. The lane is a drawing, so it is hidden from the reader: the rows have the
 * text. One block for each repo with one header, and a band for each group (board Stacks).
 */
const Graph: TOC<{ Args: { groups: Group[] } }> = <template>
  <div class='kiln-graph'>
    {{#each (repoBlocks @groups) key='repo' as |block|}}
      <section class='kiln-repo-block' data-test-kiln-repo-block>
        <RepoHead @repoBlock={{block}} />
        {{#each block.groups key='key' as |group|}}
          <section class='kiln-stack-block kiln-lane-group' data-test-kiln-stack-lane>
            <GroupHead @group={{group}} />
            <ol class='kiln-prs kiln-lane'>
              {{#each group.members key='pr.id' as |member|}}
                <PrItem
                  @member={{member}}
                  @group={{group}}
                  @compact={{true}}
                  @node={{laneNodeOf member}}
                />
              {{/each}}
            </ol>
            <p class='kiln-base kiln-lane-trunk' data-test-kiln-lane-trunk>
              <span class='kiln-trunk' aria-hidden='true'></span><code>{{group.base}}</code>
            </p>
          </section>
        {{/each}}
      </section>
    {{/each}}
    <ul class='kiln-graph-key' aria-label='Key'>
      {{#each LANE_NODES as |node|}}
        <li data-test-kiln-graph-key-item>
          <span class='kiln-lane-dot' data-node={{node.value}} aria-hidden='true'></span>
          {{node.word}}
        </li>
      {{/each}}
    </ul>
  </div>
</template>

export default Graph
