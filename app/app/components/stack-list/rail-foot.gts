import type { TOC } from '@ember/component/template-only'
import { railFootOf, type Group } from '@kiln/stacks'

/**
 * The foot of the rail of a stack (board Main): "main at 3e9f0c2 · the stack needs no restack".
 * It says which pull requests need a restack, and leaves the clause out when Kiln does not know.
 */
const RailFoot: TOC<{ Args: { group: Group } }> = <template>
  {{#let (railFootOf @group) as |foot|}}
    <p class='kiln-rail-foot' data-test-kiln-rail-foot>
      <span class='kiln-rail-foot-dot' aria-hidden='true'></span>
      <span><code>{{foot.base}}</code>
        at
        <code>{{foot.oid}}</code>{{#if foot.note}} · {{foot.note}}{{/if}}</span>
    </p>
  {{/let}}
</template>

export default RailFoot
