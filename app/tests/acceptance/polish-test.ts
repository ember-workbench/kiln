import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { polishRest } from '@kiln/host'
import { PrFrameHarness, StackListHarness } from '@kiln/test-support'
import { callsOf, fakeHost, startKiln, withPolish } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const tree = () => GridHarness.named(ember(), 'Created pull requests', [], 'treegrid')

async function usePolish(
  owner: Owner,
  rest: ReadonlyArray<readonly [string, { data: unknown } | Error]> = polishRest(),
) {
  return (await startKiln(owner, withPolish(fakeHost(), rest))).host
}

// The rows of the Tree: 0 the repo, 1 Stack #12, then #231, #229, #226 and #224.
module('Acceptance | the polish ladder strip and signal (FR-14, FR-15, NFR-8)', function (hooks) {
  setupApplicationTest(hooks)

  test('the list reads one ladders query, then one compare call for each ladder (FR-14, NFR-6)', async function () {
    const host = await usePolish(this.owner)

    await visit('/')

    // The ladder is on the card of the pull request, not in a fifth column of the Tree.
    await tree().columnIds.should.eql(['pr', 'review', 'checks', 'restack', 'state'])
    await a11yAuditChecked()
    await value(() => callsOf(host).slice(-3)).should.eql([
      'KilnLadders joegaudet',
      `${polishRest()[1]![0]} joegaudet`,
      `${polishRest()[0]![0]} joegaudet`,
    ])
  })

  test('#226 rebased onto a new base says Restacked, with no due round (FR-14, FR-15)', async function () {
    await usePolish(this.owner)
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.cards.ladder(226).should.eql({
      rounds: '2 rounds',
      status: 'Restacked after round 2',
      bars: ['72 Round 1 1 open', '81 Round 2 1 open'],
      health: 'Health 64 → 81 +17',
      open: '1 open',
      action: 'Open the ladder',
    })
    // FR-13: a pull request with no ladder has the box with the command, and no error.
    await list.cards.ladder(231).should.equal(null)
    await list.cards
      .noRounds(231)
      .should.equal('No rounds yet. Run polish-once on virtual/pinning to start the ladder.')
    // The ladder is a strip on the card, not a part of its header.
    await list.cards.head(229).should.equal('To review 1 failing +10 −2 joegaudet · 4 h ago')
    await a11yAuditChecked()
  })

  test('#229 with one commit after its last round says Stale and shows a due round (FR-15)', async function () {
    await usePolish(this.owner)
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.cards.ladder(229).should.eql({
      rounds: '1 round',
      status: 'Stale: 1 commit after round 1',
      bars: ['74 Round 1 1 open', '? Round 2 Due'],
      health: 'Health 70 → 74 +4',
      open: '1 open',
      action: 'Run round 2',
    })
    await a11yAuditChecked()
  })

  test('a compare call that fails shows the strip with no stale mark (FR-15)', async function () {
    await usePolish(
      this.owner,
      polishRest().map(([operation]) => [operation, new Error('Not Found')] as const),
    )
    await visit('/?view=cards')
    const list = new StackListHarness(ember())

    await list.cards.ladder(229).should.eql({
      rounds: '1 round',
      status: 'Last round at b229001',
      bars: ['74 Round 1 1 open'],
      health: 'Health 70 → 74 +4',
      open: '1 open',
      action: 'Open the ladder',
    })
    await a11yAuditChecked()
  })

  test('a lane row of the Graph view has no room for the ladder: the card shows it (FR-14)', async function () {
    await usePolish(this.owner)
    await visit('/?view=graph')
    const list = new StackListHarness(ember())

    await list.lanes.ladder(229).should.equal(null)
    await list.lanes.noRounds(231).should.equal(null)
    await a11yAuditChecked()
  })

  test('the header of the PR frame shows the polish signal, and the rail a mini ladder (FR-14)', async function () {
    await usePolish(this.owner)
    await visit('/?view=cards')

    await new StackListHarness(ember()).openPr(229)

    const frame = new PrFrameHarness(ember())
    await frame.polish.word.should.equal('Polish 74, due')
    await frame.polish.name.should.equal('Polish 74, due, 1 round')
    // The review and the state are the chip of the head, and the checks its own line (board
    // PullRequest). #229 is up to date, so the head has no restack signal.
    await frame.state.should.equal('To review')
    await frame.checksLine.should.equal('1 failing')
    await frame.signals.should.eql(['Polish 74, due, 1 round'])
    await frame.railLadder(226).should.eql(['81 · restacked', 2])
    await frame.railLadder(229).should.eql(['74 · stale', 1])
    await frame.railLadder(231).should.eql(['Not polished', 0])
    await a11yAuditChecked()
  })
})
