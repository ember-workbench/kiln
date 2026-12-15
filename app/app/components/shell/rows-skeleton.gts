import type { TOC } from '@ember/component/template-only'
import { htmlSafe } from '@ember/template'
import { Skeleton } from '@ember-joinery/ember'

/** The rows: a title bar and a shorter line of words, of different widths (board Loading A). */
const ROWS = [
  [52, 30],
  [64, 26],
  [46, 34],
  [58, 28],
  [40, 22],
  [60, 32],
].map(([title, meta]) => ({
  title: htmlSafe(`width: ${title}%; height: 13px`),
  meta: htmlSafe(`width: ${meta}%; height: 10px`),
}))

/**
 * Skeleton rows for a page that waits for its data: the issues while the team room opens, and
 * Operate while the Kiln server answers. The bars are those of board Loading A. A screen reader
 * hears only `@status`.
 */
const RowsSkeleton: TOC<{ Args: { status: string }; Element: HTMLElement }> = <template>
  <div class='kiln-rows-skeleton' data-test-kiln-rows-skeleton ...attributes>
    <p class='kiln-sr-only' role='status'>{{@status}}</p>
    <ul class='kiln-rows-skeleton-list' aria-hidden='true'>
      {{#each ROWS as |row|}}
        <li class='kiln-rows-skeleton-row'>
          <Skeleton class='kiln-skeleton kiln-skeleton-pos' />
          <div class='kiln-skeleton-lines'>
            <Skeleton class='kiln-skeleton' style={{row.title}} />
            <Skeleton class='kiln-skeleton' style={{row.meta}} />
          </div>
        </li>
      {{/each}}
    </ul>
  </div>
</template>

export default RowsSkeleton
