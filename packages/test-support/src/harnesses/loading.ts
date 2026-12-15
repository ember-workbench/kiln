import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The skeleton of the list (board Loading A): the table head, a band for each group and the bars
 * of each row, while Kiln reads the list for the first time. A screen reader hears its status.
 */
@Harness({ host: testId('kiln-list-skeleton') })
export class ListSkeletonHarness extends ComponentHarness {
  /** The visually hidden status, for example "Kiln reads your pull requests from GitHub.". */
  async status(): Promise<string> {
    return flat(await this.elementBy(role('status')).text())
  }

  /** The column heads of the table, for example `['Pull request', 'Review', …]`. */
  async columns(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-skeleton-column')).texts()).map(flat)
  }

  /** The number of rows of each group, for example `[4, 2]`. Each row names its group. */
  async rows(): Promise<number[]> {
    const counts: number[] = []
    for (const row of await this.elementBy(testId('kiln-skeleton-row')).all()) {
      const group = Number(await row.attribute('data-group'))
      counts[group] = (counts[group] ?? 0) + 1
    }
    return counts
  }

  /** True when the bars shimmer: false with prefers-reduced-motion. Reads the page. */
  async shimmers(): Promise<boolean> {
    const bar = globalThis.document?.querySelector('[data-test-kiln-list-skeleton] .kiln-skeleton')
    return bar !== null && bar !== undefined && getComputedStyle(bar).animationName !== 'none'
  }
}

/** The skeleton of the inspector (board Loading A): a bar for the title and three cards. */
@Harness({ host: testId('kiln-inspector-skeleton') })
export class InspectorSkeletonHarness extends ComponentHarness {
  /** The number of cards. */
  async cards(): Promise<number> {
    return this.elementBy(testId('kiln-skeleton-card')).count()
  }
}

/** Skeleton rows of a page that waits for its data: the issues and Operate. */
@Harness({ host: testId('kiln-rows-skeleton') })
export class RowsSkeletonHarness extends ComponentHarness {
  /** The visually hidden status, for example "Kiln reads the flags.". */
  async status(): Promise<string> {
    return flat(await this.elementBy(role('status')).text())
  }
}

/**
 * The state of the list in the toolbar (board Loading B): "From 9:02 AM · Kiln updates the list"
 * while Kiln updates the last list, then "Updated just now". The bar of 2 px under the toolbar
 * runs while the update runs.
 */
@Harness({ host: testId('kiln-list-state') })
export class ListStateHarness extends ComponentHarness {
  /** The text of the status, for example "Updated just now". */
  async status(): Promise<string> {
    return flat(await this.elementBy(role('status')).text())
  }

  /** True when the spinner of the status runs: Kiln updates the list now. */
  async running(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-list-spinner')).count()) > 0
  }
}
