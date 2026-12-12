import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { ShellHarness, StackListHarness, TreeHarness } from '@kiln/test-support'
import { atWidth, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const VIEWS = ['tree', 'cards', 'graph'] as const

module('Acceptance | the phone layout of the list (FR-24)', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  for (const view of VIEWS) {
    test(`at 390 CSS px, the ${view} view has the phone layout, and nothing scrolls to the side`, async function () {
      await startKiln(this.owner)
      await visit(`/?view=${view}`)
      await atWidth(390)
      const list = new StackListHarness(ember())

      await list.layout.should.equal('phone')
      await new ShellHarness(ember()).scrollsSideways.should.be.false()
      await list.prs.count.should.equal(4)
      await a11yAuditChecked()
    })

    test(`at 466 CSS px (the cover screen of the iPhone Duo), each pull request of the ${view} view takes three lines`, async function () {
      await startKiln(this.owner)
      await visit(`/?view=${view}`)
      await atWidth(466)
      const list = new StackListHarness(ember())

      await list.layout.should.equal('phone')
      await value(() => list.prs.map(pr => pr.lineCount())).should.eql([3, 3, 3, 3])
      await new ShellHarness(ember()).scrollsSideways.should.be.false()
    })
  }

  test('on a phone, the one column of the Tree fills the width, also after a refresh', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const list = new StackListHarness(ember())
    const tree = new TreeHarness(ember())
    const column = GridHarness.named(ember(), 'Created pull requests', [], 'treegrid').header(
      'Pull request',
    )
    // The column fills the Tree. A scrollbar of the grid can take up to 20 px.
    const fills = async () => {
      const width = await tree.width()
      await column.width.should.be.above(width - 21)
      await column.width.should.be.below(width + 1)
    }

    await fills()
    await list.refresh()
    await fills()
    await atWidth(360)
    await fills()
    await a11yAuditChecked()
  })

  // A repo row and a stack row stick under the header, so they have the one row height of the
  // grid. Their text must stay in that height: a line that wraps goes over the next row.
  test('on a phone, each repo row and stack row of the Tree holds its text', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(390)
    const tree = new TreeHarness(ember())

    await value(() => tree.overflowingRows()).should.eql([])
    // At 390 CSS px, the merge line and the plan line show whole.
    await value(() => tree.cutLines()).should.eql([])
    await atWidth(340)
    await value(() => tree.overflowingRows()).should.eql([])
    await a11yAuditChecked()
  })

  test('on a phone, the header of a card keeps each part whole (FR-24, board Main)', async function () {
    await startKiln(this.owner)
    await visit('/?view=cards')
    await atWidth(390)
    const prs = await new StackListHarness(ember()).prs.all()

    await prs[0]!.head.should.equal('Draft Checks run +10 −2 joegaudet · 4 h ago')
    await prs[2]!.head.should.equal('Approved 4 checks +10 −2 joegaudet · 4 h ago')
    await new StackListHarness(ember()).cards.railFoot.should.equal(
      'main at 3e9f0c2 · #226 needs a restack',
    )
    await a11yAuditChecked()
  })

  test('at 1,280 CSS px, the list has the wide layout', async function () {
    await startKiln(this.owner)
    await visit('/')
    await atWidth(1280)

    await new StackListHarness(ember()).layout.should.equal('wide')
  })
})
