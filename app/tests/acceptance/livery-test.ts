import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource, kilnStack3Nodes, listAnswer, stack12Nodes } from '@kiln/host'
import { HAR_NOW, harTeam } from '@kiln/tracker-docs/testing'
import { IssuesHarness, ShellHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { clearLivery, cssColor, paintLivery } from 'kiln/tests/helpers/livery'
import { value } from 'kiln/tests/helpers/value'

const mix = (color: string, percent: number, other: string) =>
  cssColor(`color-mix(in oklab, ${color} ${percent}%, ${other})`)

/** The brand colours that a livery of this accent and paper gives (the livery() of the boards). */
const brandOf = (accent: string, paper: string) => ({
  mark: cssColor(accent),
  navCurrent: mix(accent, 13, '#fff'),
  navCurrentText: mix(accent, 72, '#000'),
  // A count is quiet (the app polish): it has the muted ink, not the accent.
  navCount: cssColor('#57534e'),
  sidebar: cssColor(paper),
  sidebarLine: mix(paper, 92, '#1c1917'),
})

// The livery tokens (TP-6 of the three-pane plan): each brand colour of each screen comes from
// the accent and the paper. The state colours do not change.
module('Acceptance | the livery tokens', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(clearLivery)

  const boardHost = () =>
    fakeHost().respond(
      'KilnList',
      listAnswer([...stack12Nodes(), ...kilnStack3Nodes()], { reviews: 2, inbox: 3 }),
    )

  test('with no livery, the sidebar has the Kiln look', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    const shell = new ShellHarness(ember())

    await value(async () => {
      const { mark, navCurrent, navCurrentText, navCount, sidebar, sidebarLine } =
        await shell.liveryColors()
      return { mark, navCurrent, navCurrentText, navCount, sidebar, sidebarLine }
    }).should.eql(brandOf('#b45309', '#f5f4f1'))
    await a11yAuditChecked()
  })

  test('the Acme livery paints the mark, the current link and the paper, and not the counts, of the sidebar', async function () {
    await startKiln(this.owner, boardHost())
    await visit('/')
    paintLivery('#2f5bd3', '#f2f4f8')
    const shell = new ShellHarness(ember())

    await value(async () => {
      const { mark, navCurrent, navCurrentText, navCount, sidebar, sidebarLine } =
        await shell.liveryColors()
      return { mark, navCurrent, navCurrentText, navCount, sidebar, sidebarLine }
    }).should.eql(brandOf('#2f5bd3', '#f2f4f8'))
    await a11yAuditChecked()
  })

  test('the Northwind livery paints the primary button and the selected row of Issues', async function () {
    const engine = yjsEngine({ now: () => HAR_NOW })
    const team = new MemoryTeamSource(harTeam(engine).doc, 'joegaudet')
    const host = fakeHost()
      .serve('GET', '/flags', 200, {
        generatedAt: '2026-12-07T12:00:00Z',
        flags: { 'tracker.issues': { value: true, variation: 'on' } },
      })
      .withTeam(team)
    await startKiln(this.owner, host, new FakeClock(HAR_NOW))
    await visit('/issues')
    await new IssuesHarness(ember()).open('HAR-62')
    paintLivery('#0f766e', '#eff5f3')
    const shell = new ShellHarness(ember())

    await value(async () => {
      const { primary, selectedRow, sidebar } = await shell.liveryColors()
      return { primary, selectedRow, sidebar }
    }).should.eql({
      primary: cssColor('#0f766e'),
      selectedRow: mix('#0f766e', 13, '#fff'),
      sidebar: cssColor('#eff5f3'),
    })
    await a11yAuditChecked()
  })
})
