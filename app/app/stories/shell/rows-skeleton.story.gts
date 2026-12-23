import type { PlayContext } from '@jig-ts/harnessed'
import { RowsSkeletonHarness } from '@kiln/test-support'
import RowsSkeleton from 'kiln/components/shell/rows-skeleton'

/** The skeleton rows of a page that waits for its data: the issues, and Operate. */
export const story = {
  name: 'Kiln/Shell/Rows skeleton',
  play: async ({ env, step }: PlayContext) => {
    await step('A screen reader hears the status', () =>
      new RowsSkeletonHarness(env).status.should.equal('Kiln reads the flags.'),
    )
  },
}

export const template = <template>
  <div class='kiln-shell kiln-story'>
    <h1>Operate</h1>
    <RowsSkeleton @status='Kiln reads the flags.' />
  </div>
</template>
