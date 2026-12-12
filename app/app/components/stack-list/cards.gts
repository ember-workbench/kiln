import type { TOC } from '@ember/component/template-only'
import { Card } from '@ember-joinery/ember'
import { GroupKind, type Group } from '@kiln/stacks'
import GroupHead from './group-head.gts'
import PrItem from './pr-item.gts'
import RailFoot from './rail-foot.gts'

/** A single pull request has no rail: it shows its base only. */
const isSingle = (group: Group) => group.kind === GroupKind.Single

/** The Cards view (FR-6): one card for each group, with its pull requests top first. */
const Cards: TOC<{ Args: { groups: Group[] } }> = <template>
  <div class='kiln-cards'>
    {{#each @groups key='key' as |group|}}
      <Card class='kiln-card' data-test-kiln-stack-card as |c|>
        <c.Header><GroupHead @group={{group}} /></c.Header>
        <c.Content>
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
        </c.Content>
      </Card>
    {{/each}}
  </div>
</template>

export default Cards
