import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { StackListHarness } from '@kiln/test-support'
import { fakeClipboard, startKiln } from 'kiln/tests/helpers/kiln'
import { stack5Host } from 'kiln/stories/seed'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

// The cards of Stack #5 of joegaudet/harnessed, the data set of the design canvas (board Main).
module('Acceptance | the ladder strip of each card (FR-14, FR-15, FR-27)', function (hooks) {
  setupApplicationTest(hooks)

  test('each card shows the ladder of the board: bars, health, open count and status', async function () {
    await startKiln(this.owner, stack5Host())
    await visit('/?view=cards')
    const cards = new StackListHarness(ember()).cards

    await cards.ladder(144).should.eql({
      rounds: '3 rounds · level medium',
      status: 'Up to date at a1c9e02',
      bars: ['52 Round 1 3 open', '89 Round 2 1 open', '100 Round 3 None open'],
      health: 'Health 36 → 100 +64',
      open: '0 open',
      action: 'Open the ladder',
    })
    await cards.ladder(142).should.eql({
      rounds: '1 round · level medium',
      status: 'Stale: 2 commits after round 1',
      bars: ['84 Round 1 1 open', '? Round 2 Due'],
      health: 'Health 79 → 84 +5',
      open: '1 open',
      action: 'Run round 2',
    })
    await cards.ladder(141).should.eql({
      rounds: '2 rounds · level low',
      status: 'Up to date at 7d20b1e',
      bars: ['80 Round 1 1 open', '86 Round 2 None open'],
      health: 'Health 71 → 86 +15',
      open: '0 open',
      action: 'Open the ladder',
    })
    await cards.covers(144).should.equal('covers FR-3, FR-4, FR-6')
    await cards.covers(142).should.equal('covers FR-2, FR-5')
    await cards.ladder(145).should.equal(null)
    await cards
      .noRounds(145)
      .should.equal(
        'No rounds yet. Run polish-once on feat/playwright-fixtures to start the ladder.',
      )
    await a11yAuditChecked()
  })

  test('"Run round 2" and "Copy the command" copy the polish-once command', async function () {
    await startKiln(this.owner, stack5Host())
    const writes = fakeClipboard(this.owner)
    await visit('/?view=cards')
    const cards = new StackListHarness(ember()).cards

    await cards.ladderAction(142)
    await cards.copyCommand(145)

    await value(() => writes).should.eql(['/polish-once pr=142', '/polish-once pr=145'])
    await a11yAuditChecked()
  })

  test('"Open the ladder" opens the Polish tab of the pull request', async function () {
    await startKiln(this.owner, stack5Host())
    await visit('/?view=cards')

    await new StackListHarness(ember()).cards.ladderAction(144)

    await value(() => currentURL()).should.equal('/pr/joegaudet/harnessed/144/polish')
    await a11yAuditChecked()
  })
})
