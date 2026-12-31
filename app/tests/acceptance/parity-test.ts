import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { FakeClock, MemoryTeamSource } from '@kiln/host'
import {
  ActorKind,
  customFields,
  FieldKind,
  issueTypes,
  Priority,
  TeamRole,
  type TeamDoc,
} from '@kiln/tracker-docs'
import { HAR_NOW, harId, harTeam, ME } from '@kiln/tracker-docs/testing'
import { IssuePanelHarness, IssuesHarness, TeamSettingsHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const engine = yjsEngine({ now: () => HAR_NOW })
const me = { actor: { kind: ActorKind.Person, id: ME }, at: HAR_NOW - 1000 }

const flags = (parity: boolean) => ({
  generatedAt: '2026-12-07T12:00:00Z',
  flags: {
    'tracker.issues': { value: true, variation: 'on' },
    'tracker.views': { value: true, variation: 'on' },
    'tracker.parity': { value: parity, variation: parity ? 'on' : 'off' },
  },
})

interface Open {
  parity?: boolean
  url?: string
  /** The role of joegaudet in HAR. */
  role?: TeamRole
  change?: (doc: TeamDoc) => void
}

/** The team HAR with a type Bug and the fields Size (S, M) and Website. */
async function openParity(
  owner: Parameters<typeof startKiln>[0],
  { parity = true, url = '/issues', role = TeamRole.Admin, change = () => {} }: Open = {},
) {
  const doc = harTeam(engine)
  doc.setRole(ME, TeamRole.Admin)
  doc.defineType({ name: 'Bug' }, me)
  doc.defineField({ name: 'Size', kind: FieldKind.Select, options: ['S', 'M'] }, me)
  doc.defineField({ name: 'Website', kind: FieldKind.Url, options: [] }, me)
  change(doc)
  doc.setRole(ME, role === TeamRole.Member ? null : role)
  const team = new MemoryTeamSource(doc.doc, ME)
  const host = fakeHost().serve('GET', '/flags', 200, flags(parity)).withTeam(team)
  await startKiln(owner, host, new FakeClock(HAR_NOW))
  await visit(url)
  const env = ember()
  return {
    doc,
    team,
    issues: new IssuesHarness(env),
    panel: new IssuePanelHarness(env),
    settings: new TeamSettingsHarness(env),
  }
}

const fieldId = (doc: TeamDoc, name: string) => customFields(doc).find(f => f.name === name)!.id

// The parity rows of step 10 (Kiln Tracker WI-26, FR-29).
module('Acceptance | Types, fields, templates and rules (Kiln Tracker WI-26)', function (hooks) {
  setupApplicationTest(hooks)

  test('with the flag tracker.parity off, the panel has no fields and settings go to the issues', async function () {
    const { issues, panel } = await openParity(this.owner, { parity: false })

    await issues.open('HAR-60')
    await panel.hasCustomFields.should.equal(false)
    await issues.hasSettingsLink.should.equal(false)
    await visit('/issues/settings')
    await value(() => currentURL()).should.equal('/issues')
    await a11yAuditChecked()
  })

  test('a person edits the type and a custom field in the panel, and a bad value stays open (FR-29)', async function () {
    const { issues, panel, team, doc } = await openParity(this.owner, { role: TeamRole.Member })
    const website = fieldId(doc, 'Website')
    const type = issueTypes(doc)[0]!

    await issues.open('HAR-60')
    await panel.edit('Size', 'M')
    await panel.edit('Website', 'http://acme.test')
    await panel.error.should.equal('Website needs an https link.')
    await panel.editing.should.eql(['Website'])
    await value(() => team.handle.map('values').get(`${harId(60)}/${website}`)).should.equal(
      undefined,
    )
    await panel.type('Website', 'https://acme.test')
    await panel.confirmEdit('Website')
    await panel.edit('Type', type.name)

    await panel.fields.should.contain('Size: M')
    await panel.fields.should.contain('Website: https://acme.test')
    await value(() => team.handle.map('issues').get(`${harId(60)}/type`)).should.equal(type.id)
    // The values are of this issue only.
    await issues.open('HAR-61')
    await panel.fields.should.contain('Size: None')
    await a11yAuditChecked()
  })

  test('the view filters on a custom field (FR-29)', async function () {
    const { issues } = await openParity(this.owner, {
      change: doc => {
        const size = customFields(doc).find(f => f.name === 'Size')!.id
        doc.setValue(harId(60), size, 'M', me)
        doc.setValue(harId(61), size, 'S', me)
      },
    })

    await issues.setFieldFilter('Size: M')
    await issues.rows.should.have.length(1)
    await value(async () => (await issues.rows()).join(' ')).should.include('HAR-60')
    await a11yAuditChecked()
  })

  test('an admin adds a type, a field, a template and a rule (FR-29)', async function () {
    const { issues, settings, team } = await openParity(this.owner)

    await issues.openSettings()
    await value(() => currentURL()).should.equal('/issues/settings')
    await settings.types.should.eql(['Bug'])
    await settings.addType('Chore')
    await settings.types.should.eql(['Bug', 'Chore'])

    await settings.chooseTab('Fields')
    await settings.addField('Customer', 'Text', '')
    await settings.fields.should.contain('Customer · Text')

    await settings.chooseTab('Templates')
    await settings.addTemplate('Bug report', 'Bug', 'Bug: ')
    await settings.templates.should.eql(['Bug report · Bug · Bug:'])

    await settings.chooseTab('Rules')
    await settings.addRule('Review to joegaudet', 'In review', 'Assignee', 'joegaudet')
    await settings.rules.should.eql([
      'Review to joegaudet · When an issue moves to In review, set the assignee to joegaudet',
    ])
    await value(() => [...team.handle.map('rules').entries()].length).should.equal(1)
    await a11yAuditChecked()
  })

  test('a new issue comes from a template (FR-29)', async function () {
    let bug = ''
    const { settings, team } = await openParity(this.owner, {
      url: '/issues/settings',
      change: doc => {
        bug = issueTypes(doc)[0]!.id
        doc.saveTemplate(
          { name: 'Bug report', type: bug, title: 'Bug: ', priority: Priority.High, labels: [] },
          me,
        )
      },
    })

    await settings.chooseTab('Templates')
    await settings.useTemplate('Bug report', 'Bug: the login fails')
    // The new issue has the type and the priority of the template, not only the title.
    const made = () => {
      const issues = team.handle.map('issues')
      const [key] = [...issues.entries()].find(([, v]) => v === 'Bug: the login fails') ?? ['none/']
      const id = key.split('/')[0]!
      return ['title', 'type', 'priority'].map(field => issues.get(`${id}/${field}`))
    }
    await value(made).should.eql(['Bug: the login fails', bug, Priority.High.value])
    await a11yAuditChecked()
  })

  test('a member reads the settings, and only an admin changes them', async function () {
    const { settings } = await openParity(this.owner, {
      url: '/issues/settings',
      role: TeamRole.Member,
    })

    await settings.note.should.equal(
      'Only an admin of the team changes its issue types, fields, templates and rules.',
    )
    await settings.hasForms.should.equal(false)
    await a11yAuditChecked()
  })
})
