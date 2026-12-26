import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { settled, visit } from '@ember/test-helpers'
import type Owner from '@ember/owner'
import { ember } from '@harnessed-ts/ember'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import {
  latticeDocs,
  latticeLinksV3,
  linksAnswer,
  MemoryTeamSource,
  type FakeHost,
} from '@kiln/host'
import { ActorKind, TeamDoc } from '@kiln/tracker-docs'
import { PlanImportHarness } from '@kiln/test-support'
import { Flag } from 'kiln/enums'
import type FlagsService from 'kiln/services/flags'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const TEMPLATE = '/stick/joegaudet/ember-lattice/2026-12-04-template-configuration'
const PLAN = 'joegaudet/ember-lattice/prd/2026-12-04-template-configuration'

/** An empty team KLN in memory, as the server has it after its first sync. */
function emptyTeam(): MemoryTeamSource {
  const doc = new TeamDoc(yjsEngine({ now: () => 0 }).create())
  doc.createTeam({ name: 'Kiln' }, { actor: { kind: ActorKind.Person, id: 'joegaudet' }, at: 0 })
  doc.giveTeamKey('KLN')
  return new MemoryTeamSource(doc.doc, 'joegaudet')
}

function importHost(links: object = latticeLinksV3()): { host: FakeHost; team: MemoryTeamSource } {
  const team = emptyTeam()
  const host = fakeHost()
    .respond('KilnLinks', linksAnswer({ 'joegaudet/ember-lattice': latticeDocs(links) }))
    .withTeam(team)
  return { host, team }
}

async function start(owner: Owner, host: FakeHost, on = true) {
  ;(owner.lookup('service:flags') as FlagsService).use({
    [Flag.StoryStick.value]: true,
    [Flag.Import.value]: on,
  })
  await startKiln(owner, host)
  await visit(TEMPLATE)
  return new PlanImportHarness(ember())
}

/** The import IDs of the issues of the team, in order. */
const importsOf = (team: MemoryTeamSource) => () =>
  new TeamDoc(team.handle)
    .issues()
    .issues.map(issue => issue.import)
    .filter(Boolean)
    .sort()

// The import of a PRD into the team document (Kiln Tracker FR-14, WI-14), on the story stick of
// the plan, behind the flag tracker.import (release step 4).
module('Acceptance | import a plan into the team (Kiln Tracker WI-14)', function (hooks) {
  setupApplicationTest(hooks)

  test('with the flag off, the stick has no import', async function () {
    const { host } = importHost()
    const page = await start(this.owner, host, false)

    await page.present.should.equal(false)
    await a11yAuditChecked()
  })

  test('the owner imports the plan: each work item is an issue, and a second import makes no copy', async function () {
    const { host, team } = importHost()
    const page = await start(this.owner, host)
    await page.button.should.equal('Import into the team')

    await page.import()
    await page.report.should.eql([
      'Kiln imported 11 work items into KLN.',
      '11 new, 0 changed, 0 with no change.',
      '14 blockers.',
    ])
    const ids = await importsOf(team)()
    await value(() => ids.length).should.equal(11)
    await value(() => ids[0]).should.equal(`${PLAN}#WI-1`)

    await page.import()
    await page.report.should.eql([
      'Kiln imported 11 work items into KLN.',
      '0 new, 0 changed, 11 with no change.',
      '14 blockers.',
    ])
    await value(() => importsOf(team)().length).should.equal(11)
    await a11yAuditChecked()
  })

  test('the owner deletes the import', async function () {
    const { host, team } = importHost()
    const page = await start(this.owner, host)
    await page.import()

    await page.deleteImport()
    await page.report.should.eql(['Kiln deleted 11 issues of this plan.'])
    await value(importsOf(team)).should.eql([])
    await a11yAuditChecked()
  })

  test('after the owner leaves the page, the stick still offers to delete the import', async function () {
    const { host, team } = importHost()
    const page = await start(this.owner, host)
    await page.canDelete.should.equal(false)
    await page.import()

    await visit('/')
    await visit(TEMPLATE)
    await page.report.should.eql([])
    await page.canDelete.should.equal(true)

    await page.deleteImport()
    await page.report.should.eql(['Kiln deleted 11 issues of this plan.'])
    await page.canDelete.should.equal(false)
    await value(importsOf(team)).should.eql([])
    await a11yAuditChecked()
  })

  test('the report of an import does not show on another plan', async function () {
    const { host } = importHost()
    const page = await start(this.owner, host)
    await page.import()
    await page.report.should.have.length(3)

    await visit('/stick/joegaudet/ember-lattice/2026-12-01-lattice-plan')

    await page.present.should.equal(true)
    await page.report.should.eql([])
    await a11yAuditChecked()
  })

  // Two peers that import the same plan offline write two times of creation, and the server
  // refuses the update of one of them. So the import waits for the network.
  test('offline, the owner cannot import the plan', async function () {
    const { host, team } = importHost()
    const page = await start(this.owner, host)
    await page.canImport.should.equal(true)

    team.setOnline(false)
    await settled()
    await page.message.should.equal('Kiln is offline. Import the plan when Kiln is online again.')
    await page.canImport.should.equal(false)

    team.setOnline(true)
    await settled()
    await page.message.should.equal('')
    await page.canImport.should.equal(true)
    await a11yAuditChecked()
  })

  test('a plan that files its issues in another Kiln team cannot go into this team', async function () {
    const links = latticeLinksV3()
    const { host, team } = importHost({
      ...links,
      tracker: { kind: 'kiln', space: 'LAT', issueUrl: 'https://kiln.example/#/issues/{id}' },
    })
    const page = await start(this.owner, host)

    await page.message.should.equal(
      'This plan files its issues in the Kiln team LAT. Your team is KLN, so Kiln does not import it.',
    )
    await page.canImport.should.equal(false)
    await value(importsOf(team)).should.eql([])

    // Offline, the page still gives the reason that does not go away online.
    team.setOnline(false)
    await settled()
    await page.message.should.equal(
      'This plan files its issues in the Kiln team LAT. Your team is KLN, so Kiln does not import it.',
    )
    await a11yAuditChecked()
  })
})
