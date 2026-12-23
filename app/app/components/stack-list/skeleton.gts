import type { TOC } from '@ember/component/template-only'
import { htmlSafe } from '@ember/template'
import { Skeleton } from '@ember-joinery/ember'

/** One bar of the skeleton: its width and height, as board Loading A draws it. */
const bar = (width: string, height: number) => htmlSafe(`width: ${width}; height: ${height}px`)

/** The rows of each group: bars of different widths, so they read as rows of text. */
const GROUPS = [
  { band: bar('46%', 13), rows: [row(58, 34), row(64, 30), row(48, 36), row(54, 28)] },
  { band: bar('38%', 13), rows: [row(62, 32), row(44, 26)] },
].map((group, index) => ({ ...group, index }))

function row(title: number, meta: number) {
  return { title: bar(`${title}%`, 13), meta: bar(`${meta}%`, 10) }
}

const COLUMNS = ['Pull request', 'Review', 'Checks', 'Restack', 'State']

/**
 * The skeleton of the list (board Loading A): the head of the table and two groups of bars while
 * Kiln reads the list for the first time. The bars are Joinery Skeletons with the shimmer of the
 * board (no shimmer with prefers-reduced-motion). A screen reader hears only the status.
 */
const ListSkeleton: TOC<{ Element: HTMLElement }> = <template>
  <div class='kiln-list-skeleton' data-test-kiln-list-skeleton ...attributes>
    <p class='kiln-sr-only' role='status'>Kiln reads your pull requests from GitHub.</p>
    <table class='kiln-skeleton-table' aria-hidden='true'>
      <thead>
        <tr>
          {{#each COLUMNS as |column|}}
            <th data-test-kiln-skeleton-column>{{column}}</th>
          {{/each}}
        </tr>
      </thead>
      {{#each GROUPS as |group|}}
        <tbody>
          <tr class='kiln-skeleton-band'>
            <td colspan='5'><Skeleton class='kiln-skeleton' style={{group.band}} /></td>
          </tr>
          {{#each group.rows as |r|}}
            <tr data-test-kiln-skeleton-row data-group={{group.index}}>
              <td>
                <div class='kiln-skeleton-pr'>
                  <Skeleton class='kiln-skeleton kiln-skeleton-pos' />
                  <div class='kiln-skeleton-lines'>
                    <Skeleton class='kiln-skeleton' style={{r.title}} />
                    <Skeleton class='kiln-skeleton' style={{r.meta}} />
                  </div>
                </div>
              </td>
              <td><Skeleton class='kiln-skeleton' style={{bar '104px' 12}} /></td>
              <td><Skeleton class='kiln-skeleton' style={{bar '86px' 12}} /></td>
              <td><Skeleton class='kiln-skeleton' style={{bar '92px' 12}} /></td>
              <td><Skeleton class='kiln-skeleton kiln-skeleton-pill' /></td>
            </tr>
          {{/each}}
        </tbody>
      {{/each}}
    </table>
  </div>
</template>

export default ListSkeleton
