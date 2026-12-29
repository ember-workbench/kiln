import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import { ActorKind } from '@kiln/tracker-docs'
import { HAR_NOW, HAR_PROJECT, harId, harTeam } from '@kiln/tracker-docs/testing'
import { IssuePanelHarness, IssuesHarness, PlanningHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'
import type TrackerService from 'kiln/services/tracker'

const engine = yjsEngine({ now: () => HAR_NOW })

const flags = (planning: boolean) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: {
    'tracker.issues': { value: true, variation: 'on' },
    'tracker.planning': { value: planning, variation: planning ? 'on' : 'off' },
  },
})

const ana = { actor: { kind: ActorKind.Person, id: 'ana' }, at: HAR_NOW - 1000 }

/** The team HAR, with the flag tracker.planning on or off, at `url`. */
async function openPlanning(
  owner: Parameters<typeof startKiln>[0],
  {
    planning = true,
    url = '/issues/planning',
    change = (_: ReturnType<typeof harTeam>) => {},
  } = {},
) {
  const doc = harTeam(engine)
  change(doc)
  const team = new MemoryTeamSource(doc.doc, 'joegaudet')
  const host = fakeHost().serve('GET', '/flags', 200, flags(planning)).withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit(url)
  const env = ember()
  return {
    team,
    page: new PlanningHarness(env),
    issues: new IssuesHarness(env),
    panel: new IssuePanelHarness(env),
  }
}

const field = (team: MemoryTeamSource, map: string, key: string) => () =>
  team.handle.map(map).get(key)

// Projects, cycles, triage and the inbox (Kiln Tracker WI-22, FR-23).
module(
  'Acceptance | Projects, cycles, triage and the inbox (Kiln Tracker WI-22)',
  function (hooks) {
    setupApplicationTest(hooks)

    test('with the flag tracker.planning off, the page goes to the issues', async function () {
      const { issues } = await openPlanning(this.owner, { planning: false })

      await value(() => currentURL()).should.equal('/issues')
      await issues.hasPlanningLink.should.equal(false)
      await a11yAuditChecked()
    })

    test('the issues link to the projects and the cycles', async function () {
      const { issues, page } = await openPlanning(this.owner, { url: '/issues' })

      await issues.openPlanning()
      await page.tabs.should.contain('Triage 1')
      await page.unread.should.equal(16)
      await a11yAuditChecked()
    })

    test('the projects show their initiative, lead, status, milestones and last update', async function () {
      const { page } = await openPlanning(this.owner)

      await page.projects.should.eql([
        'Browsers Playwright driver Started · Lead joegaudet · 5 issues · likely 18 days joegaudet/harnessed On track HAR-60 is ready to merge. HAR-61 and HAR-62 wait for review.',
        'No initiative Reporter Planned · Lead dokafor · No issues No update yet',
      ])
      await page.openProject('Playwright driver')
      await page.milestones.should.eql([
        'Chromium · by 2026-12-11',
        'WebKit and Firefox · by 2026-12-24',
      ])
      await a11yAuditChecked()
    })

    test('a person sets the status, posts an update and adds a milestone', async function () {
      const { page, team } = await openPlanning(this.owner)

      await page.openProject('Playwright driver')
      await page.setStatus('Paused')
      await value(field(team, 'projects', `${HAR_PROJECT}/status`)).should.equal('paused')
      await page.postUpdate('At risk', 'WebKit waits for a fix.')
      await page.updates.should.contain('At risk: WebKit waits for a fix. joegaudet')
      await page.addMilestone('Release', '2027-01-08')
      await page.milestones.should.contain('Release · by 2027-01-08')
      await a11yAuditChecked()
    })

    test('a person makes a project and an initiative', async function () {
      const { page } = await openPlanning(this.owner)

      await page.newInitiative('Reports')
      await page.newProject('HTML reporter', 'Reports', 'acme/reporter')
      await page.projects.should.contain(
        'Reports HTML reporter Planned · No lead · No issues acme/reporter No update yet',
      )
      await a11yAuditChecked()
    })

    test('a person ties a project to its repos, and a bad repo stays open', async function () {
      const { page, team } = await openPlanning(this.owner)
      const repos = field(team, 'projects', `${HAR_PROJECT}/repos`)

      await page.openProject('Playwright driver')
      await page.repos.should.eql(['joegaudet/harnessed'])
      await page.setRepos('kiln')
      await page.reposError.should.equal('Give each repo as owner/name, for example acme/app.')
      await value(repos).should.eql(['joegaudet/harnessed'])
      // A person can paste the address of the repo.
      await page.setRepos('https://github.com/acme/app.git, acme/site acme/app')
      await page.repos.should.eql(['acme/app', 'acme/site'])
      await value(repos).should.eql(['acme/app', 'acme/site'])
      await page.setRepos('')
      await page.repos.should.eql([])
      await a11yAuditChecked()
    })

    test('a person saves the repos, and a repo that a peer added at the same time stays', async function () {
      const { page, team } = await openPlanning(this.owner)
      const repos = field(team, 'projects', `${HAR_PROJECT}/repos`)
      const key = `${HAR_PROJECT}/repos`

      await page.openProject('Playwright driver')
      await page.typeRepos('acme/app')
      team.handle.map('projects').set(key, ['joegaudet/harnessed', 'acme/site'])
      await page.saveRepos()

      await value(repos).should.eql(['acme/site', 'acme/app'])
      await page.repos.should.eql(['acme/site', 'acme/app'])
    })

    test('each cycle shows its medians against its capacity', async function () {
      const { page } = await openPlanning(this.owner)

      await page.chooseTab('Cycles')
      await page.cycles.should.eql([
        'Cycle 3 2026-11-17 to 2026-11-30 · 5 issues · likely 21 of 24 days',
        'Cycle 4 2026-12-01 to 2026-12-14 · 5 issues · likely 18 of 24 days',
        'Cycle 5 2026-12-15 to 2026-12-28 · No issues · likely 0 of 24 days',
      ])
      await a11yAuditChecked()
    })

    test('a cycle of 30 days with likely days of 34 shows 4 days over (FR-23)', async function () {
      const { page } = await openPlanning(this.owner, {
        change: doc => {
          doc.createCycle(
            { name: 'Cycle 6', start: '2026-12-29', end: '2027-01-11', capacity: 30 },
            ana,
          )
          for (const median of [8, 8, 5, 13]) {
            const id = doc.createIssue(
              { title: `Work of ${median}`, estimate: { min: 1, median, max: 21 } },
              ana,
            )
            doc.set(id, 'cycle', 'Cycle 6', ana)
          }
        },
      })

      await page.chooseTab('Cycles')
      await page.cycles.should.contain(
        'Cycle 6 2026-12-29 to 2027-01-11 · 4 issues · likely 34 of 30 days · 4 days over',
      )
      await a11yAuditChecked()
    })

    test('a person makes a cycle, and the form refuses an end before the start', async function () {
      const { page } = await openPlanning(this.owner)

      await page.chooseTab('Cycles')
      await page.newCycle('Cycle 6', '2027-01-11', '2026-12-29', '30')
      await page.error.should.equal('Kiln cannot read this value.')
      await page.newCycle('Cycle 6', '2026-12-29', '2027-01-11', '30')
      await page.cycles.should.contain(
        'Cycle 6 2026-12-29 to 2027-01-11 · No issues · likely 0 of 30 days',
      )
      await a11yAuditChecked()
    })

    test('the panel shows the cycle of an issue with its medians, as the Issues board', async function () {
      const { page, panel } = await openPlanning(this.owner)

      await page.chooseTab('Triage')
      await page.openIssue('HAR-67')
      await panel.fields.should.contain('Cycle: No cycle')
      await page.chooseTab('Inbox')
      await page.openIssue('HAR-60')
      await panel.fields.should.contain('Cycle: Cycle 4')
      await a11yAuditChecked()
    })

    test('triage: decline an issue, with no estimate', async function () {
      const { page, panel, team } = await openPlanning(this.owner)

      await page.chooseTab('Triage')
      await page.triage.should.eql(['HAR-67 The rollout of fixtures.v2 halted: client errors 2.6%'])
      await page.openIssue('HAR-67')
      await panel.decline()
      await value(field(team, 'issues', `${harId(67)}/state`)).should.equal('canceled')
      await page.tabs.should.contain('Triage')
      await a11yAuditChecked()
    })

    test('triage: accept moves an issue to Backlog, with no estimate', async function () {
      const { page, panel, team } = await openPlanning(this.owner)

      await page.chooseTab('Triage')
      await page.openIssue('HAR-67')
      await panel.accept()
      await value(field(team, 'issues', `${harId(67)}/state`)).should.equal('backlog')
      await a11yAuditChecked()
    })

    test('triage: mark an issue as a duplicate of another', async function () {
      const { page, panel, team } = await openPlanning(this.owner)

      await page.chooseTab('Triage')
      await page.openIssue('HAR-67')
      await panel.markDuplicate('HAR-63')
      await value(field(team, 'issues', `${harId(67)}/state`)).should.equal('canceled')
      await value(
        () => team.handle.map('relations').get(`${harId(67)}/duplicate/${harId(63)}`) !== undefined,
      ).should.equal(true)
      await a11yAuditChecked()
    })

    test('triage: a duplicate of an issue with no key goes to that issue, not to another new one', async function () {
      let second = ''
      const { page, panel, team } = await openPlanning(this.owner, {
        change: doc => {
          doc.createIssue({ title: 'First' }, ana)
          second = doc.createIssue({ title: 'Second' }, { ...ana, at: ana.at + 1 })
        },
      })

      await page.chooseTab('Triage')
      await page.openIssue('HAR-67')
      await panel.markDuplicate('HAR-new Second')
      await value(
        () => team.handle.map('relations').get(`${harId(67)}/duplicate/${second}`) !== undefined,
      ).should.equal(true)
      await a11yAuditChecked()
    })

    test('the panel shows no Unsubscribe to the author, who follows the issue in any case', async function () {
      const { page, panel } = await openPlanning(this.owner)

      await page.chooseTab('Inbox')
      await page.openIssue('HAR-60')
      await panel.subscribers.should.equal('dokafor and joegaudet follow it.')
      await panel.subscribeButton.should.equal('')
      await a11yAuditChecked()
    })

    test('a refusal that does not come from the panel shows only on the page', async function () {
      const { page, panel } = await openPlanning(this.owner)

      await page.chooseTab('Triage')
      await page.openIssue('HAR-67')
      const tracker = this.owner.lookup('service:tracker') as TrackerService
      await value(() => tracker.move(harId(67), 'live', 'a move of the page')).should.equal(false)
      await page.error.should.equal(
        'In release and Live come from GitHub and Benchdog. A person does not move an issue there.',
      )
      await panel.error.should.equal('')
      await a11yAuditChecked()
    })

    test('the inbox lists the moves of others on the issues that the person follows', async function () {
      const { page } = await openPlanning(this.owner)

      await page.chooseTab('Inbox')
      await page.inbox.should.contain(
        'Unread HAR-60 The runner, on its own GitHub moved the issue to In review',
      )
      await page.markRead()
      await page.tabs.should.contain('Inbox')
      await page.unread.should.equal(0)
      await a11yAuditChecked()
    })

    test('the panel subscribes the person, and attaches an https link', async function () {
      const { page, panel, team } = await openPlanning(this.owner)

      await page.chooseTab('Triage')
      await page.openIssue('HAR-67')
      await panel.subscribers.should.equal('benchdog follows it.')
      await panel.subscribe()
      await panel.subscribers.should.equal('benchdog and joegaudet follow it.')
      await value(
        () => team.handle.map('subscriptions').get(`${harId(67)}/joegaudet`) !== undefined,
      ).should.equal(true)
      await panel.attach('Trace of the halt', 'http://example.com/trace')
      await panel.error.should.equal('Give a link that starts with https://.')
      await panel.attach('Trace of the halt', 'https://example.com/trace')
      await panel.attachments.should.eql(['Trace of the halt'])
      await a11yAuditChecked()
    })
  },
)
