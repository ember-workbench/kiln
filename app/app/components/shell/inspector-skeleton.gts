import type { TOC } from '@ember/component/template-only'
import { htmlSafe } from '@ember/template'
import { Skeleton } from '@ember-joinery/ember'

const bar = (width: string, height: number) => htmlSafe(`width: ${width}; height: ${height}px`)

/** The widths of the words under the three counts. */
const TILES = ['44px', '44px', '58px']

/**
 * The skeleton of the inspector (board Loading A): a bar in the place of the title, then the
 * three cards of a stack summary: the counts, the next step and the plan.
 */
const InspectorSkeleton: TOC<{ Element: HTMLElement }> = <template>
  <div class='kiln-inspector-skeleton' aria-hidden='true' data-test-kiln-inspector-skeleton>
    <div class='kiln-inspector-skeleton-head'>
      <Skeleton class='kiln-skeleton' style={{bar '96px' 14}} />
    </div>
    <div class='kiln-inspector-skeleton-cards'>
      <section
        class='kiln-inspector-skeleton-card kiln-inspector-skeleton-tiles'
        data-test-kiln-skeleton-card
      >
        {{#each TILES as |width|}}
          <div class='kiln-inspector-skeleton-tile'>
            <Skeleton class='kiln-skeleton' style={{bar '22px' 24}} />
            <Skeleton class='kiln-skeleton' style={{bar width 10}} />
          </div>
        {{/each}}
      </section>
      <section class='kiln-inspector-skeleton-card' data-test-kiln-skeleton-card>
        <Skeleton class='kiln-skeleton' style={{bar '74px' 10}} />
        <Skeleton class='kiln-skeleton' style={{bar '100%' 12}} />
        <Skeleton class='kiln-skeleton' style={{bar '88%' 12}} />
        <Skeleton class='kiln-skeleton' style={{bar '52%' 12}} />
      </section>
      <section class='kiln-inspector-skeleton-card' data-test-kiln-skeleton-card>
        <Skeleton class='kiln-skeleton' style={{bar '40px' 10}} />
        <Skeleton class='kiln-skeleton' style={{bar '70%' 12}} />
      </section>
    </div>
  </div>
</template>

export default InspectorSkeleton
