import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { PaletteHarness } from '@scribe-ts/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import { linkLinear } from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam } from '@kiln/tracker-docs/testing'
import { IssuePanelHarness, IssuesHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const engine = yjsEngine({ now: () => HAR_NOW })

const flags = (linear: boolean, palette = false) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: {
    'tracker.issues': { value: true, variation: 'on' },
    'tracker.linear': { value: linear, variation: linear ? 'on' : 'off' },
    'tracker.palette': { value: palette, variation: palette ? 'on' : 'off' },
  },
})

const LINEAR_WORDS =
  'Linear backs this team. Kiln sends each edit to Linear, so this team needs the network.'
const EDIT_PATH = `/teams/HAR/linear/issues/${harId(62)}`
const EDIT = `POST ${EDIT_PATH}`

/** The team HAR, backed by Linear. Only the server writes it. */
/** Sets the state of HAR-62 with the palette: a field that Kiln sends to Linear. */
async function setState(page: IssuesHarness, palette: PaletteHarness, state: string) {
  await page.openPalette()
  await palette.choose('Set the state of HAR-62')
  await palette.choose(state)
}

async function openLinear(owner: Parameters<typeof startKiln>[0], linear = true) {
  const doc = harTeam(engine)
  linkLinear(doc, { key: 'HAR', name: 'Harnessed', states: doc.team().workflow })
  const team = new MemoryTeamSource(doc.doc, 'joegaudet')
  const host = fakeHost()
    .serve('GET', '/flags', 200, flags(linear, true))
    .serve('POST', EDIT_PATH, 200, { key: 'HAR-62' })
    .withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit('/issues')
  const page = new IssuesHarness(ember())
  await page.open('HAR-62')
  return {
    host,
    team,
    page,
    palette: new PaletteHarness(ember()),
    panel: new IssuePanelHarness(ember()),
  }
}

// Linear-backed teams and imports (Kiln Tracker WI-24, FR-27).
module('Acceptance | Linear-backed teams (Kiln Tracker WI-24)', function (hooks) {
  setupApplicationTest(hooks)

  test('an edit of the state goes to Linear through the server, not into the local copy', async function () {
    const { host, page, palette, team } = await openLinear(this.owner)
    const state = () => team.handle.map('issues').get(`${harId(62)}/state`)
    const before = state()

    await page.linear.should.equal(
      'Linear backs this team Kiln sends each edit to Linear first. The issues change when Linear has the edit.',
    )
    await setState(page, palette, 'In review')

    await value(() => host.serverCalls).should.include(EDIT)
    await value(() => host.serverBodies.at(-1)).should.eql({ field: 'state', value: 'review' })
    // The server writes the answer of Linear into the team document, not the page.
    await value(state).should.equal(before)
    await page.error.should.equal('')
    await a11yAuditChecked()
  })

  test('an estimate stays in Kiln, with no call to Linear: Linear keeps points (D3)', async function () {
    const { host, page, panel, team } = await openLinear(this.owner)

    await panel.setEstimate('Likely', 8)

    await page.error.should.equal('')
    await value(() => host.serverCalls.includes(EDIT)).should.equal(false)
    await value(() => team.handle.map('issues').get(`${harId(62)}/time`)).should.eql({
      min: 3,
      median: 8,
      max: 13,
    })
    await a11yAuditChecked()
  })

  test('with no network, Kiln says that this team needs the network', async function () {
    const { host, page, palette, team } = await openLinear(this.owner)
    team.setOnline(false)
    await settled()

    await page.offline.should.equal(`Offline: this team needs the network ${LINEAR_WORDS}`)
    await setState(page, palette, 'In review')

    await palette.error.should.equal(LINEAR_WORDS)
    await value(() => host.serverCalls.includes(EDIT)).should.equal(false)
    await page.sync.should.equal('Offline')
    await a11yAuditChecked()
  })

  test('the server answers a refusal of Linear, and the page shows it', async function () {
    const { host, page, palette } = await openLinear(this.owner)
    host.serve('POST', EDIT_PATH, 502, {
      error: 'Linear: Authentication required, not authenticated',
    })

    await setState(page, palette, 'In review')

    await page.error.should.equal('Linear: Authentication required, not authenticated')
    await a11yAuditChecked()
  })

  test('with the flag off, the local copy refuses each edit, and Kiln sends nothing', async function () {
    const { host, page, palette } = await openLinear(this.owner, false)

    await page.linear.should.equal('')
    await setState(page, palette, 'In review')

    await palette.error.should.equal(LINEAR_WORDS)
    await value(() => host.serverCalls.includes(EDIT)).should.equal(false)
    await a11yAuditChecked()
  })

  test('a search for the old key of a Jira import opens the imported issue', async function () {
    const doc = harTeam(engine)
    // The server adds the old key of an import as an alias (WI-24).
    doc.addAlias('PROJ-7', harId(55))
    doc.addAlias('joegaudet/kiln#12', harId(62))
    const team = new MemoryTeamSource(doc.doc, 'joegaudet')
    const host = fakeHost()
      .serve('GET', '/flags', 200, flags(false, true))
      .serve('POST', '/scribe/search-results', 200, { data: [] })
      .withTeam(team)
    await startKiln(this.owner, host, new FakeClock(HAR_NOW))
    await visit('/issues')
    const page = new IssuesHarness(ember())
    const palette = new PaletteHarness(ember())
    team.setOnline(false)

    await page.openPalette()
    await palette.type('PROJ-7')
    await palette.labels.should.include('HAR-55 Split the runner from the reporter')
    await palette.choose('HAR-55 Split the runner from the reporter')

    await new IssuePanelHarness(ember()).key.should.equal('HAR-55')
    await a11yAuditChecked()
  })
})
