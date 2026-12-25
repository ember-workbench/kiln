import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { TimelineHarness } from '@ember-lattice/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import { ActorKind } from '@kiln/tracker-docs'
import { HAR_NOW, harTeam } from '@kiln/tracker-docs/testing'
import {
  IssuePanelHarness,
  IssuesHarness,
  IssueStickHarness,
  ShellHarness,
  StickInspectorHarness,
  StoryStickHarness,
} from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const engine = yjsEngine({ now: () => HAR_NOW })

const flags = (stick: boolean) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: {
    'tracker.issues': { value: true, variation: 'on' },
    'tracker.issue-stick': { value: stick, variation: stick ? 'on' : 'off' },
    'tracker.forecast': { value: true, variation: 'on' },
  },
})

const PROJECT = '/issues/stick?project=Playwright%20driver'

/** Starts Kiln with the team HAR in memory and the flag tracker.issue-stick on or off. */
async function startHar(owner: Parameters<typeof startKiln>[0], stick = true) {
  const team = new MemoryTeamSource(harTeam(engine).doc, 'joegaudet')
  const host = fakeHost().serve('GET', '/flags', 200, flags(stick)).withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  return team
}

const timeline = () => TimelineHarness.named(ember(), 'The story stick of Playwright driver')

// The story stick over the issues of a project or a cycle (Kiln Tracker WI-16, FR-16), with the
// forecast panel of the Plan board (FR-24, FR-25). Each edit is a write of the team document,
// with the undo of the person (FR-31).
module('Acceptance | the story stick over issues (Kiln Tracker WI-16)', function (hooks) {
  setupApplicationTest(hooks)

  test('with the flag off, the stick of a project shows the list', async function () {
    await startHar(this.owner, false)
    await visit(PROJECT)

    await value(currentURL).should.equal('/')
    await a11yAuditChecked()
  })

  test('the likely days of the sidebar show at most two decimals', async function () {
    const team = await startHar(this.owner)
    const { issueRows, TeamDoc } = await import('@kiln/tracker-docs')
    const doc = new TeamDoc(team.handle)
    const author = { actor: { kind: ActorKind.Person, id: 'dokafor' }, at: HAR_NOW, origin: 'peer' }
    for (const { id } of issueRows(doc))
      doc.set(id, 'time', { min: 1 / 24, median: 1 / 24, max: 1 / 24 }, author)
    await visit('/')

    const stick = (await new ShellHarness(ember()).nav()).find(link => link.startsWith('Story'))
    await value(() => stick).should.match(/^Story stick \d(\.\d\d?)? d$/)
    await a11yAuditChecked()
  })

  test('the stick of a project gives the forecast panel of the Plan board', async function () {
    await startHar(this.owner)
    await visit(PROJECT)

    const page = new IssueStickHarness(ember())
    await page.eyebrow.should.equal('Project · HAR')
    await page.title.should.equal('Playwright driver')
    await page.forecast.should.eql([
      'What is left lands in 1 to 2.5 weeks, most likely 1.5.',
      '2,000 seeded runs of the ranges, by blockers only. HAR takes 0.7 to 1.5 times its likely time to Live, most likely 1, from 28 Live issues.',
      '22 of 28 Live issues of HAR landed inside their range (79%). The target is 80%, so the range hints get wider.',
    ])
    await page.chances.should.eql(['1 week 20%', '2 weeks 83%', '3 weeks 96%'])
    await page.critical.should.equal(
      'HAR-62 sets the span in 100% of the runs: its range is 3 to 13 days. A smaller range for HAR-62 makes the forecast shorter.',
    )
    await page.histogram.should.match(/^Histogram of the end of the plan in 2,000 runs\./)
    await new StoryStickHarness(ember()).stats.should.eql([
      'Span 13 to 29 days, median 19',
      'The medians alone 16 days',
      'Work 18 days · done 0 · left 18',
    ])
    await timeline().groups.should.eql(['dokafor', 'agent-a', 'No one'])
    await a11yAuditChecked()
  })

  test('a drag of the end of HAR-63 from 3 to 8 sets its median to 8, and the span changes (FR-16)', async function () {
    await startHar(this.owner)
    await visit(PROJECT)
    const page = new IssueStickHarness(ember())

    await page.dragEnd('HAR-63', 5 * 20)

    const span = await timeline().barSpan('HAR-63')
    await value(() => span.end - span.start).should.equal(8)
    const stats = new StoryStickHarness(ember()).stats
    await stats.should.contain('The medians alone 21 days')
    // The range of the span changes too (FR-16): before the drag it was 13 to 29 days.
    await stats.should.not.contain('Span 13 to 29 days, median 19')
    await timeline().select('HAR-63')
    await page.edits.should.eql({ median: '8', lane: 'dokafor', blockers: ['HAR-64'] })
    await a11yAuditChecked()
  })

  test('Shift+Arrow on a bar steps its likely time by a half day, and Mod+Z takes it back', async function () {
    await startHar(this.owner)
    await visit(PROJECT)
    const page = new IssueStickHarness(ember())
    const bars = timeline()

    await bars.select('HAR-62')
    await bars.press('Shift+ArrowRight')
    await page.edits.should.eql({ median: '5.5', lane: 'agent-a', blockers: [] })

    await page.undo()
    await page.edits.should.eql({ median: '5', lane: 'agent-a', blockers: [] })
    await a11yAuditChecked()
  })

  test('the panel moves an issue to another lane and adds a blocker', async function () {
    await startHar(this.owner)
    await visit(PROJECT)
    const page = new IssueStickHarness(ember())

    await timeline().select('HAR-64')
    await page.edits.should.eql({ median: '2', lane: 'No one', blockers: ['HAR-63'] })

    await page.setLane('joegaudet')
    await timeline().groups.should.eql(['dokafor', 'agent-a', 'joegaudet'])

    await page.addBlocker('HAR-63')
    await new StickInspectorHarness(ember()).blockedBy.should.equal('HAR-62, HAR-63')
    await page.edits.should.eql({ median: '2', lane: 'joegaudet', blockers: [] })
    await page.setMedian(5)
    await page.edits.should.eql({ median: '5', lane: 'joegaudet', blockers: [] })
    await a11yAuditChecked()
  })

  test('the stick of a cycle, and an empty project', async function () {
    await startHar(this.owner)
    await visit('/issues/stick?cycle=Cycle%203')
    const page = new IssueStickHarness(ember())
    await page.eyebrow.should.equal('Cycle · HAR')
    await page.title.should.equal('Cycle 3')
    // HAR-55, HAR-59 and three older Live issues: likely 21 of 24 days, as on the board.
    await TimelineHarness.named(ember(), 'The story stick of Cycle 3').barCount.should.equal(5)

    await visit('/issues/stick?project=Nothing')
    await page.empty.should.equal('No issue to place HAR has no open issue in Nothing.')
    await a11yAuditChecked()
  })

  test('the plan of an issue opens its stick', async function () {
    await startHar(this.owner)
    await visit('/issues')
    await new IssuesHarness(ember()).open('HAR-62')

    await new IssuePanelHarness(ember()).openPlan()

    await value(currentURL).should.equal(PROJECT)
    await new IssueStickHarness(ember()).title.should.equal('Playwright driver')
    await a11yAuditChecked()
  })

  test('an estimate in hours shows at most two decimals in the panel and in the forecast', async function () {
    const team = await startHar(this.owner)
    const { issueRows, TeamDoc } = await import('@kiln/tracker-docs')
    const doc = new TeamDoc(team.handle)
    const author = { actor: { kind: ActorKind.Person, id: 'dokafor' }, at: HAR_NOW, origin: 'peer' }
    for (const { id } of issueRows(doc))
      doc.set(id, 'time', { min: 4 / 24, median: 8 / 24, max: 20 / 24 }, author)
    await visit(PROJECT)

    await new StickInspectorHarness(ember()).estimates.should.eql([
      '0.17 optimistic',
      '0.33 likely',
      '0.83 pessimistic',
    ])
    await new IssueStickHarness(ember()).critical.should.match(
      / its range is 0\.17 to 0\.83 days\./,
    )
    await a11yAuditChecked()
  })
})
