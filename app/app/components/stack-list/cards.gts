import type { TOC } from '@ember/component/template-only'
import { GroupKind, type Group } from '@kiln/stacks'
import GroupHead from './group-head.gts'
import PrItem from './pr-item.gts'
import RailFoot from './rail-foot.gts'
import RepoHead from './repo-head.gts'
import { repoBlocks } from './repo-blocks.ts'

/** A single pull request has no rail: it shows its base only. */
const isSingle = (group: Group) => group.kind === GroupKind.Single

/**
 * The Cards view (FR-6) in the look of board Stacks (TP-11): one block for each repo with one
 * header, a band for each group, then a row for each pull request, top first, with its signals
 * next to its title and its polish ladder under it. No board draws this view: it uses the rows,
 * the bands and the type of board Stacks.
 */
const Cards: TOC<{ Args: { groups: Group[] } }> = <template>
  <div class='kiln-cards'>
    {{#each (repoBlocks @groups) key='repo' as |block|}}
      <section class='kiln-repo-block' data-test-kiln-repo-block>
        <RepoHead @repoBlock={{block}} />
        {{#each block.groups key='key' as |group|}}
          <section class='kiln-stack-block' data-test-kiln-stack-card>
            <GroupHead @group={{group}} />
            <ol class='kiln-prs'>
              {{#each group.members key='pr.id' as |member|}}
                <PrItem @member={{member}} @group={{group}} />
              {{/each}}
            </ol>
            {{#if (isSingle group)}}
              <p class='kiln-base'><code>{{group.base}}</code></p>
            {{else}}
              <RailFoot @group={{group}} />
            {{/if}}
          </section>
        {{/each}}
      </section>
    {{/each}}
  </div>
</template>

export default Cards
