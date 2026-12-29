import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { PaletteHarness } from '@scribe-ts/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import { DEFAULT_WORKFLOW, workflowWire } from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'
import { IssuePanelHarness, IssuesHarness, SearchHarness, ShellHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const engine = yjsEngine({ now: () => HAR_NOW })

const flags = (palette: boolean) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: {
    'tracker.issues': { value: true, variation: 'on' },
    'tracker.palette': { value: palette, variation: palette ? 'on' : 'off' },
  },
})

/** A recorded answer of `POST /scribe/search-results`: one issue of the team OPS. */
const OPS_ANSWER = {
  data: [
    {
      type: 'search-results',
      id: '0',
      attributes: {
        hits: [
          {
            id: 'ops-1',
            document: {
              id: 'ops-1',
              team: 'OPS',
              key: 'OPS-4',
              title: 'The fixtures flag is stale',
            },
            score: 1,
          },
        ],
        total: 1,
        totalExact: true,
        page: 1,
        perPage: 5,
        facets: {},
        tookMs: 1,
      },
    },
  ],
}

/** The issues of HAR, with the flag tracker.palette on or off. */
async function openPalette(owner: Parameters<typeof startKiln>[0], palette = true) {
  const doc = harTeam(engine)
  doc.addAlias('OLD-9', harId(55))
  const team = new MemoryTeamSource(doc.doc, 'joegaudet')
  const host = fakeHost()
    .serve('GET', '/flags', 200, flags(palette))
    .serve('POST', '/scribe/search-results', 200, OPS_ANSWER)
    .withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit('/issues')
  const env = ember()
  return {
    team,
    host,
    page: new IssuesHarness(env),
    palette: new PaletteHarness(env),
    panel: new IssuePanelHarness(env),
  }
}

const estimate = (team: MemoryTeamSource, n: number) => () =>
  team.handle.map('issues').get(`${harId(n)}/time`)

// The palette and search (Kiln Tracker WI-21, FR-22).
module('Acceptance | Palette and search (Kiln Tracker WI-21)', function (hooks) {
  setupApplicationTest(hooks)

  // The sidebar also opens its search with ⌘K. On the issues page with the palette, ⌘K is the
  // palette's: the page claims the keys, so only one dialog opens.
  test('with the palette on, ⌘K outside the list opens no search of the sidebar', async function () {
    const { palette } = await openPalette(this.owner)
    const shell = new ShellHarness(ember())

    await shell.press('ControlOrMeta+k')
    // The palette of the page opens. As in the tests above, it is audited with a search.
    await palette.type('est')

    await new SearchHarness(ember()).should.be.absent()
    // The panel has opened the first issue, so its commands show with the hit of the search.
    await palette.labels.should.eql([
      'Set the estimates of HAR-67',
      'Set the state of HAR-67',
      'OPS-4 The fixtures flag is stale',
    ])
    await a11yAuditChecked()
  })

  test('with the flag tracker.palette off, the page has no palette', async function () {
    const { page, palette } = await openPalette(this.owner, false)

    await page.hasPaletteButton.should.equal(false)
    await page.pressPaletteKey()
    await palette.should.be.absent()
    await a11yAuditChecked()
  })

  test('Mod+K on an open issue shows its commands (FR-22)', async function () {
    const { page, palette } = await openPalette(this.owner)
    await page.open('HAR-62')

    await page.pressPaletteKey()
    await palette.type('est')

    await palette.labels.should.include('Set the estimates of HAR-62')
    await a11yAuditChecked()
  })

  test('a command writes to the team document, and Mod+Z takes it back', async function () {
    const { page, palette, panel, team } = await openPalette(this.owner)
    await page.open('HAR-63')
    const before = estimate(team, 63)()

    await page.openPalette()
    await palette.choose('Set the estimates of HAR-63')
    await palette.stepTitle.should.equal('Set the estimates of HAR-63 › Type three times')
    await palette.type('2 5d 2w')
    await palette.choose('2, 5 and 14 days')

    await palette.should.be.absent()
    await value(estimate(team, 63)).should.eql({ min: 2, median: 5, max: 14 })
    await panel.estimate.should.equal('2 / 5 / 14')

    await page.undo()
    await value(estimate(team, 63)).should.eql(before)
  })

  test('a command sets the state of the issue from the workflow', async function () {
    const { page, palette, panel } = await openPalette(this.owner)
    await page.open('HAR-63')

    await page.openPalette()
    await palette.choose('Set the state of HAR-63')
    // GitHub and Benchdog move an issue to In release and Live, so a person cannot choose them.
    await palette.labels.should.include('In review')
    await palette.labels.should.not.include('In release')
    await palette.labels.should.not.include('Live')
    await palette.choose('In review')

    await panel.fields.should.include('State: In review')
  })

  test('the palette says why the document refused a command, and writes nothing', async function () {
    const { page, palette, team } = await openPalette(this.owner)
    await page.open('HAR-67')

    await page.openPalette()
    await palette.choose('Set the state of HAR-67')
    await palette.labels.should.include('Todo')
    // Another person deletes the state while the palette shows it.
    const workflow = DEFAULT_WORKFLOW.filter(state => state.id !== 'todo')
    team.handle.map('team').set('workflow', workflowWire(workflow))
    await palette.choose('Todo')

    await palette.error.should.include('The workflow of the team has no such state.')
    await value(() => team.handle.map('issues').get(`${harId(67)}/state`)).should.equal('triage')
    await a11yAuditChecked()
  })

  test('the commands set the priority, the assignee and the project', async function () {
    const { page, palette, panel, team } = await openPalette(this.owner)
    await page.open('HAR-63')

    await page.openPalette()
    await palette.choose('Set the priority of HAR-63')
    await palette.choose('Low')
    await page.openPalette()
    await palette.choose('Assign HAR-63')
    await palette.choose('joegaudet')

    await panel.fields.should.include('Assignee: joegaudet')
    await value(() => team.handle.map('issues').get(`${harId(63)}/priority`)).should.equal('low')
    await page.openPalette()
    await palette.choose('Set the project of HAR-63')
    await palette.choose('Reporter')
    await panel.fields.should.include('Project: Reporter')
  })

  test('with no network, search finds the issues of the local team and old keys (FR-22)', async function () {
    const { page, palette, panel, team, host } = await openPalette(this.owner)
    team.setOnline(false)

    await page.openPalette()
    await palette.type('fixtures')
    await palette.labels.should.include('HAR-63 The fixtures')
    await palette.labels.should.not.include('OPS-4 The fixtures flag is stale')

    await palette.type('OLD-9')
    await palette.labels.should.include('HAR-55 Split the runner from the reporter')

    await palette.choose('HAR-55 Split the runner from the reporter')
    await panel.key.should.equal('HAR-55')
    await value(() => host.serverCalls.includes('POST /scribe/search-results')).should.equal(false)
    await a11yAuditChecked()
  })

  test('online, a bad answer of the server does not stop the local search', async function () {
    const { page, palette, host } = await openPalette(this.owner)
    host.serve('POST', '/scribe/search-results', 200, { data: [{}] })

    await page.openPalette()
    await palette.type('fixtures')

    await palette.labels.should.include('HAR-63 The fixtures')
    await palette.labels.should.not.include('OPS-4 The fixtures flag is stale')
    await palette.error.should.equal(null)
  })

  test('online, search also finds the issues of the other teams on the server', async function () {
    const { page, palette, host } = await openPalette(this.owner)

    await page.openPalette()
    await palette.type('fixtures')

    await palette.labels.should.include('HAR-63 The fixtures')
    await palette.labels.should.include('OPS-4 The fixtures flag is stale')
    await value(() => host.serverBodies.at(-1)).should.eql({
      data: [
        {
          type: 'searches',
          attributes: {
            index: 'issues',
            query: {
              q: 'fixtures',
              perPage: 5,
              typo: false,
              filter: { field: 'team', op: 'neq', value: 'HAR' },
            },
          },
        },
      ],
    })
  })
})
