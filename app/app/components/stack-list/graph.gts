import type { TOC } from '@ember/component/template-only'
import type { Group, Member } from '@kiln/stacks'
import GroupHead from './group-head.gts'
import PrItem from './pr-item.gts'
import RepoHead from './repo-head.gts'
import { repoBlocks } from './repo-blocks.ts'

/** The height of one row of a lane, in px. The CSS of `.kiln-lane .kiln-pr` uses the same. */
const ROW = 56
const X = 12

const height = (group: Group) => group.members.length * ROW + 12
const cy = (index: number) => index * ROW + ROW / 2
const trunkY = (group: Group) => group.members.length * ROW
const lineTo = (index: number, group: Group) =>
  `M${X} ${cy(index)}V${index === group.members.length - 1 ? trunkY(group) : cy(index + 1)}`
const nodeClass = (member: Member) => (member.green ? 'kiln-node kiln-node-green' : 'kiln-node')

/**
 * The Graph view (FR-6): each group as a lane, top first, on the trunk of its base branch. The
 * lane is a drawing next to the rows, so it is hidden from the reader; the rows have the text.
 * TP-11: in the look of board Stacks, one block for each repo with one header, and a band for
 * each group. The four signals of a row follow its title.
 */
const Graph: TOC<{ Args: { groups: Group[] } }> = <template>
  <div class='kiln-graph'>
    {{#each (repoBlocks @groups) key='repo' as |block|}}
      <section class='kiln-repo-block' data-test-kiln-repo-block>
        <RepoHead @block={{block}} />
        {{#each block.groups key='key' as |group|}}
          <section class='kiln-stack-block kiln-lane-group' data-test-kiln-stack-lane>
            <GroupHead @group={{group}} />
            <div class='kiln-lane'>
              <svg
                class='kiln-lane-svg'
                width='32'
                height={{height group}}
                viewBox='0 0 32 {{height group}}'
                aria-hidden='true'
              >
                {{#each group.members as |_member index|}}
                  <path class='kiln-edge' d={{lineTo index group}} />
                {{/each}}
                <rect class='kiln-trunk' x='2' y={{trunkY group}} width='28' height='8' rx='4' />
                {{#each group.members as |member index|}}
                  <circle
                    class={{nodeClass member}}
                    cx='12'
                    cy={{cy index}}
                    r='6'
                    data-test-kiln-lane-node
                  />
                {{/each}}
              </svg>
              <ol class='kiln-prs'>
                {{#each group.members key='pr.id' as |member|}}
                  <PrItem @member={{member}} @group={{group}} @compact={{true}} />
                {{/each}}
              </ol>
            </div>
            <p class='kiln-base'><code>{{group.base}}</code></p>
          </section>
        {{/each}}
      </section>
    {{/each}}
  </div>
</template>

export default Graph
