import { ComponentHarness, Harness, testId } from '@harnessed-ts/core'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** What a ladder strip shows, as one value for one `should`. */
export interface LadderStripSummary {
  /** The count of rounds and the level, for example "3 rounds · level medium". */
  rounds: string
  /** "Up to date at a1c9e02", "Stale: 2 commits after round 1" or "Restacked after round 2". */
  status: string
  /** Each bar: its health, its round and its open count, for example "7.6 Round 1 3 open". */
  bars: string[]
  /** For example "Health 6.8 → 8.7 +1.9". */
  health: string
  /** The open findings after the last round, for example "0 open". */
  open: string
  /** "Open the ladder", or "Run round 2" for a stale ladder. */
  action: string
}

/**
 * The ladder strip of a card (FR-14 and FR-15 of the ladders and insights PRD), as the design
 * canvas shows it: the rounds and the status, a bar for each round and a due bar, the health, the
 * open count and the action.
 */
@Harness({ host: testId('kiln-ladder-strip') })
export class LadderStripHarness extends ComponentHarness {
  async #text(id: string): Promise<string> {
    return flat(await this.elementBy(testId(id)).text())
  }

  /** The texts of the bars, the due bar last, with flat white space. */
  async bars(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-rung')).texts()).map(flat)
  }

  /** True when the strip shows a due round (FR-15). */
  async due(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-ladder-due')).count()) > 0
  }

  /** Clicks the action: "Open the ladder", or "Run round 2", which copies the command (FR-27). */
  async act(): Promise<void> {
    await this.elementBy(testId('kiln-ladder-action')).click()
  }

  /** The rounds, the status, the bars, the health, the open count and the action, as one value. */
  async summary(): Promise<LadderStripSummary> {
    return {
      rounds: await this.#text('kiln-ladder-rounds'),
      status: await this.#text('kiln-ladder-status'),
      bars: await this.bars(),
      health: await this.#text('kiln-ladder-health'),
      open: await this.#text('kiln-ladder-open'),
      action: await this.#text('kiln-ladder-action'),
    }
  }
}
