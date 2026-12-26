import type { TOC } from '@ember/component/template-only'
import { htmlSafe } from '@ember/template'
import { Skeleton } from '@ember-joinery/ember'

const bar = (width: string, height: number) => htmlSafe(`width: ${width}; height: ${height}px`)

/** The boxes of the drawing of a stack. */
const BOXES = [1, 2, 3, 4]

/**
 * The skeleton of the inspector (board Loading A): a bar in the place of the title, then the
 * three parts of the panel of a stack: the drawing, the next step and the plan.
 */
const InspectorSkeleton: TOC<{ Element: HTMLElement }> = <template>
  <div class='kiln-inspector-skeleton' aria-hidden='true' data-test-kiln-inspector-skeleton>
    <div class='kiln-inspector-skeleton-head'>
      <Skeleton class='kiln-skeleton' style={{bar '96px' 14}} />
    </div>
    <div class='kiln-inspector-skeleton-cards'>
      <section class='kiln-inspector-skeleton-card' data-test-kiln-skeleton-card>
        {{#each BOXES key='@index'}}
          <Skeleton class='kiln-skeleton' style={{bar '100%' 40}} />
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
