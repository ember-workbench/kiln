import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { BoardHarness, ListHarness } from '@ember-lattice/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource, type FakeHost } from '@kiln/host'
import { ActorKind } from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'
import { IssuePanelHarness, IssuesHarness, NewIssueHarness, ShellHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'
import type TrackerService from 'kiln/services/tracker'

const ON = {
  generatedAt: '2026-12-07T12:00:00Z',
  flags: { 'tracker.issues': { value: true, variation: 'on' } },
}

const engine = yjsEngine({ now: () => HAR_NOW })

/** A host with the flag tracker.issues on and the team HAR in memory. */
function issuesHost(): { host: FakeHost; team: MemoryTeamSource } {
  const team = new MemoryTeamSource(harTeam(engine).doc, 'joegaudet')
  return { host: fakeHost().serve('GET', '/flags', 200, ON).withTeam(team), team }
}

async function openIssues(owner: Parameters<typeof startKiln>[0], key?: string) {
  const { host, team } = issuesHost()
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit('/issues')
  const page = new IssuesHarness(ember())
  if (key) await page.open(key)
  return { host, team, page, panel: new IssuePanelHarness(ember()) }
}

// The issue list and the issue panel (Kiln Tracker WI-13), as the Issues design board has them,
// on the local copy of the team document: three estimates, the stages and the history, the
// effect on the plan, the board, and the edits that wait to sync (FR-9 to FR-12, FR-31).
module('Acceptance | Issues (Kiln Tracker WI-13)', function (hooks) {
  setupApplicationTest(hooks)

  test('with the flag off, #/issues shows the list and the bar has no Issues', async function () {
    const team = new MemoryTeamSource(harTeam(engine).doc, 'joegaudet')
    await startKiln(this.owner, fakeHost().withTeam(team), new FakeClock(HAR_NOW))
    await visit('/issues')

    await value(currentURL).should.equal('/')
    await new ShellHarness(ember()).nav.should.eql(['Stacks 1', 'Inbox', 'Review requests'])
    await a11yAuditChecked()
  })

  test('a person opens the issues from the bar, grouped by state', async function () {
    const { host } = issuesHost()
    await startKiln(this.owner, host, new FakeClock(HAR_NOW))
    await visit('/')
    const shell = new ShellHarness(ember())
    await shell.nav.should.eql(['Stacks 1', 'Inbox', 'Review requests', 'Issues 9'])

    await shell.openNav('Issues')

    await value(currentURL).should.equal('/issues')
    const page = new IssuesHarness(ember())
    await page.title.should.equal('HAR · Harnessed')
    await page.sync.should.equal('Synced')
    await page.offline.should.equal('')
    await page.view.should.equal('List')
    await page.glance.should.eql([
      'In flight 6 issues Likely 23 days in total. 1 issue waits in triage.',
    ])
    await page.groups.should.eql([
      'Triage 1',
      'In progress 1 · likely 3 days',
      'In review 3 · likely 13 days',
      'Todo 2 · likely 7 days',
      'In release 1 · likely 3 days',
      'Live 1 · likely 5 days',
    ])
    await ListHarness.named(ember(), 'In review', 'listbox').itemCount.should.equal(3)
    await page.rows.should.contain(
      '!! High HAR-62 The Playwright driver 5 d 3–13 A Assignee: agent-a',
    )
    await page.rows.should.contain(
      '!!! Urgent HAR-67 The rollout of fixtures.v2 halted: client errors 2.6% – No assignee',
    )
    await a11yAuditChecked()
  })

  test('the panel shows the three estimates, the stages, the blockers and the effect on the plan', async function () {
    const { page, panel } = await openIssues(this.owner, 'HAR-62')

    await ListHarness.named(ember(), 'In review', 'listbox').selectedIds.should.eql([harId(62)])
    await panel.key.should.equal('HAR-62')
    await panel.title.should.equal('The Playwright driver')
    await panel.estimate.should.equal('3 / 5 / 13')
    // The hint of a size is behind the flag tracker.forecast (forecast-test.ts).
    await panel.hint.should.equal('')
    await panel.stages.should.eql([
      'In progress 3 days (done)',
      'In review 2 days so far (now)',
      'Merged (next)',
      'In release (next)',
      'Live (next)',
    ])
    await panel.fields.should.eql([
      'State: In review',
      'Priority: High',
      'Assignee: agent-a',
      'Blocked by: HAR-61 The driver interface · In review',
      'Blocks: HAR-63 The fixtures · In progress HAR-64 The guide of the driver · Todo',
      'Project: Playwright driver joegaudet/harnessed',
      'Flag: driver.playwright',
      'Cycle: Cycle 4',
    ])
    await panel.effect.should.equal(
      'Effect on the plan This range moves the plan end by 0 to 8 days. It is on the critical path.',
    )
    await panel.activity.should.eql([
      '2 d ago agent-a moved the issue to In review',
      '5 d ago agent-a moved the issue to In progress',
      '5 d ago joegaudet moved the issue to Todo',
      '6 d ago joegaudet made the issue',
    ])

    await panel.openRelated('HAR-64')
    await panel.key.should.equal('HAR-64')
    await panel.effect.should.equal(
      'Effect on the plan This range moves the plan end by 0 to 2 days. It has 1 day of slack.',
    )
    await page.title.should.equal('HAR · Harnessed')
    await a11yAuditChecked()
  })

  test('with no issue open, the panel opens the first issue of the list', async function () {
    const { panel } = await openIssues(this.owner)

    await panel.key.should.equal('HAR-67')
    await panel.title.should.equal('The rollout of fixtures.v2 halted: client errors 2.6%')
    await a11yAuditChecked()
  })

  // The default issue only shows: the peers learn of an issue when the user picks it.
  test('the panel shows the first issue, and tells the peers nothing until the user picks a row', async function () {
    const { page, panel, team } = await openIssues(this.owner)
    const openNow = () => team.handle.awareness.getLocalState()?.['issue'] ?? null

    await panel.key.should.equal('HAR-67')
    await value(openNow).should.equal(null)
    await page.open('HAR-62')
    await value(openNow).should.equal(harId(62))
    await a11yAuditChecked()
  })

  test('after the user closes the panel, a visit does not open an issue again', async function () {
    const { team } = await openIssues(this.owner)
    ;(this.owner.lookup('service:tracker') as TrackerService).select(null)
    await visit('/')
    await visit('/issues')

    await new ShellHarness(ember()).inspectorLabel.should.equal('Issue')
    await value(() => team.handle.awareness.getLocalState()?.['issue'] ?? null).should.equal(null)
    await a11yAuditChecked()
  })

  test('with no issue open, the panel opens the issue that another person has open', async function () {
    const { host, team } = issuesHost()
    team.handle.awareness.applyRemoteState('peer-1', { user: 'agent-a', issue: harId(62) })
    await startKiln(this.owner, host, new FakeClock(HAR_NOW))
    await visit('/issues')

    await new IssuePanelHarness(ember()).key.should.equal('HAR-62')
    await new IssuePanelHarness(ember()).presence.should.equal('You and agent-a edit now')
    await a11yAuditChecked()
  })

  test('New issue makes an issue in Triage with no estimate, and opens its panel', async function () {
    const { page, panel } = await openIssues(this.owner)

    await page.newIssue('Cache the browsers')

    await panel.title.should.equal('Cache the browsers')
    await panel.key.should.equal('HAR-new')
    await panel.fields.should.contain('State: Triage')
    await page.groups.should.contain('Triage 2')
    await a11yAuditChecked()
  })

  test('New issue asks for a title, and the dialog says so', async function () {
    const { page, panel } = await openIssues(this.owner)

    await page.newIssue('   ')

    await new NewIssueHarness(ember()).error.should.equal('Give the issue a title.')
    await panel.key.should.equal('HAR-67')
    await a11yAuditChecked()
  })

  test('an issue takes one time of the estimate, and the form refuses an optimistic time over the likely time', async function () {
    const { panel, team } = await openIssues(this.owner, 'HAR-67')

    await panel.fields.should.contain('Project: No project')
    // The hint is behind tracker.forecast; the story Kiln/Issues/An issue in triage shows it.
    await panel.hint.should.equal('')
    await panel.estimate.should.equal('')
    await panel.startEstimate()
    await panel.setEstimate('Likely', 3)
    await panel.setEstimate('Optimistic', 5)

    await panel.error.should.equal('The optimistic time must not be over the likely time.')
    await panel.estimate.should.equal('5 / 3 / –')
    await value(() => team.handle.map('issues').get(`${harId(67)}/time`)).should.eql({
      min: null,
      median: 3,
      max: null,
    })
    await a11yAuditChecked()
  })

  test('an estimate takes days, hours and weeks, and keeps days (D2)', async function () {
    const { panel, team } = await openIssues(this.owner, 'HAR-67')
    await panel.startEstimate()

    await panel.setEstimate('Optimistic', '12h')
    await panel.setEstimate('Likely', '2d')
    await panel.setEstimate('Pessimistic', '1w')

    await panel.estimate.should.equal('0.5 / 2 / 7')
    await value(() => team.handle.map('issues').get(`${harId(67)}/time`)).should.eql({
      min: 0.5,
      median: 2,
      max: 7,
    })
    await panel.setEstimate('Likely', 'soon')
    await panel.error.should.equal('Give a time: a number of days, or 6h, 2d or 1w.')
    await panel.estimate.should.equal('0.5 / soon / 7')
    await a11yAuditChecked()
  })

  test('an edit with no network waits in the local copy, and the panel says so (FR-12)', async function () {
    const { page, panel, team } = await openIssues(this.owner, 'HAR-62')
    team.setOnline(false)
    await settled()

    await panel.setEstimate('Likely', 8)

    await page.sync.should.equal('Offline · 1 edit waits')
    await page.offline.should.equal(
      'Offline: 1 edit waits to sync You edit the local copy. Kiln sends the estimate of HAR-62 when the network comes back.',
    )
    await panel.waits.should.equal('Waits to sync')
    await panel.estimate.should.equal('3 / 8 / 13')

    team.setOnline(true)
    await settled()
    await page.sync.should.equal('Synced')
    await page.offline.should.equal('')
    await panel.waits.should.equal('')
    await a11yAuditChecked()
  })

  test('undo takes back only the change of this person (FR-31)', async function () {
    const { page, panel, team } = await openIssues(this.owner, 'HAR-62')
    const { TeamDoc } = await import('@kiln/tracker-docs')
    await panel.setEstimate('Likely', 8)
    new TeamDoc(team.handle).set(harId(62), 'title', 'The driver for Playwright', {
      actor: { kind: ActorKind.Person, id: 'dokafor' },
      at: HAR_NOW,
      origin: 'peer',
    })
    await settled()
    // The person leaves the time field for the list: Mod+Z in a field is the undo of the field.
    await page.open('HAR-62')

    await page.undo()

    await panel.estimate.should.equal('3 / 5 / 13')
    await panel.title.should.equal('The driver for Playwright')
    await page.redo()
    await panel.estimate.should.equal('3 / 8 / 13')
    await a11yAuditChecked()
  })

  test('the panel, the row and the card show who else has the issue open (FR-31), and the assignee gets no second avatar', async function () {
    const { page, panel, team } = await openIssues(this.owner, 'HAR-62')
    team.handle.awareness.applyRemoteState('peer-1', { user: 'agent-a', issue: harId(62) })
    await settled()

    await panel.presence.should.equal('You and agent-a edit now')
    await page.rows.should.contain(
      '!! High HAR-62 The Playwright driver 5 d 3–13 A Assignee: agent-a Open now: agent-a',
    )
    await page.chooseView('Board')
    await page.rows.should.contain(
      'The Playwright driver !! High HAR-62 5 d 3–13 Open now: agent-a A Assignee: agent-a',
    )
    // A person who is not the assignee has an avatar of their own.
    team.handle.awareness.applyRemoteState('peer-2', { user: 'dokafor', issue: harId(62) })
    await settled()
    await page.rows.should.contain(
      'The Playwright driver !! High HAR-62 5 d 3–13 Open now: agent-a D Open now: dokafor A Assignee: agent-a',
    )
    await a11yAuditChecked()
  })

  test('when GET /teams fails, the page says that the server does not answer, not that the user is in no team', async function () {
    const { host } = issuesHost()
    host.tracker = {
      openTeam: async () => {
        throw new Error('GET /teams answered 503')
      },
    }
    await startKiln(this.owner, host, new FakeClock(HAR_NOW))
    await visit('/issues')

    await value(currentURL).should.equal('/issues')
    await new IssuesHarness(ember()).empty.should.equal(
      'The Kiln server does not answer Kiln cannot read your teams now. Open this page again to try again.',
    )
    await a11yAuditChecked()
  })

  test('the board moves an issue to another state, and keeps In release and Live for Benchdog', async function () {
    const { page, panel, team } = await openIssues(this.owner)
    await page.chooseView('Board')

    await page.view.should.equal('Board')
    await page.boardNote.should.equal(
      '1 issue waits in triage and is not on the board yet. Open the issue',
    )
    const board = BoardHarness.named(ember(), 'Board of the issues by state')
    await board.lanes.should.eql([
      'backlog',
      'todo',
      'started',
      'review',
      'done',
      'in-release',
      'live',
    ])
    await board.cardsIn('todo').should.eql([harId(64), harId(65)])

    await board.drag(harId(64), 'started', 0)
    await board.cardsIn('started').should.eql([harId(64), harId(63)])
    await value(() => team.handle.map('issues').get(`${harId(64)}/state`)).should.equal('started')

    await board.drag(harId(65), 'live', 0)
    await page.error.should.equal(
      'In release and Live come from GitHub and Benchdog. A person does not move an issue there.',
    )
    await board.cardsIn('todo').should.eql([harId(65)])

    await page.open('HAR-64')
    await panel.fields.should.contain('State: In progress')
    await a11yAuditChecked()
  })
  test('Enter on a card opens its issue', async function () {
    const { page, panel } = await openIssues(this.owner)
    await page.chooseView('Board')

    await page.openWithEnter('HAR-64')

    await panel.key.should.equal('HAR-64')
    await a11yAuditChecked()
  })

  test('a drop between two cards with the same rank moves the card (FR-21)', async function () {
    const { page, team } = await openIssues(this.owner)
    const { TeamDoc } = await import('@kiln/tracker-docs')
    // Two people who are offline can give the same rank to two issues.
    const peer = {
      actor: { kind: ActorKind.Person, id: 'dokafor' },
      at: HAR_NOW,
      origin: 'peer',
    } as const
    const doc = new TeamDoc(team.handle)
    doc.set(harId(65), 'rank', doc.issue(harId(64))!.rank, peer)
    await settled()
    await page.chooseView('Board')
    const board = BoardHarness.named(ember(), 'Board of the issues by state')
    await board.cardsIn('todo').should.eql([harId(64), harId(65)])

    await board.drag(harId(63), 'todo', 1)

    await page.error.should.equal('')
    await board.cardsIn('todo').should.contain(harId(63))
    await a11yAuditChecked()
  })

  test('one issue in flight is "1 issue"', async function () {
    const { page, team } = await openIssues(this.owner)
    const { inFlight, issueRows, TeamDoc } = await import('@kiln/tracker-docs')
    const { StateCategory } = await import('@kiln/tracker')
    const doc = new TeamDoc(team.handle)
    const author = {
      actor: { kind: ActorKind.Person, id: 'dokafor' },
      at: HAR_NOW,
      origin: 'peer',
    } as const
    const canceled = doc.team().workflow.find(s => s.category === StateCategory.Canceled)!.id
    for (const row of issueRows(doc))
      if (inFlight(doc).count > 1 && row.category !== StateCategory.Triage)
        doc.move(row.id, canceled, author)
    await settled()

    await page.glance.should.eql([
      'In flight 1 issue Likely 5 days in total. 1 issue waits in triage.',
    ])
    await a11yAuditChecked()
  })
})
