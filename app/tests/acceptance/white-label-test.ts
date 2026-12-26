import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, settled, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { setupToaster, ToasterHarness } from '@ember-joinery/test-support'
import { GridHarness } from '@ember-lattice/test-support'
import {
  ShellHarness,
  SidebarHarness,
  WhiteLabelHarness,
  WhiteLabelPreviewHarness,
} from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { cssColor } from 'kiln/tests/helpers/livery'
import { value } from 'kiln/tests/helpers/value'

const KILN_CHECKS = [
  'Links, tabs and the focus ring on the page Aa 5.02:1 4.5:1 ✓ Pass',
  'Text on an accent button Aa 5.02:1 4.5:1 ✓ Pass',
  'The selected row in the sidebar Aa 8.09:1 4.5:1 ✓ Pass',
  'Grey text on the paper Aa 6.36:1 4.5:1 ✓ Pass',
  'A label on an In review bar Aa 9.21:1 4.5:1 ✓ Pass',
]

const preview = () => new WhiteLabelPreviewHarness(ember())
const markColor = async () => (await new ShellHarness(ember()).liveryColors()).mark

async function openWhiteLabel(owner: Parameters<typeof startKiln>[0], host = fakeHost()) {
  await startKiln(owner, host)
  await visit('/')
  await new SidebarHarness(ember()).openSettings()
  return new WhiteLabelHarness(ember())
}

// The White label settings (TP-8 of the three-pane plan, FR-8, board Branding).
module('Acceptance | White label', function (hooks) {
  setupApplicationTest(hooks)
  setupToaster(hooks)

  test('the screen starts from the livery now: the presets, the fields, the checks and the config', async function () {
    const page = await openWhiteLabel(this.owner)

    await value(currentURL).should.equal('/settings/white-label')
    await new ShellHarness(ember()).toolbar.should.equal(
      'Settings / White label Use the Kiln look Save for the team',
    )
    await page.presets.should.eql(['Kiln', 'Acme Review', 'Northwind'])
    await page.preset.should.equal('Kiln')
    await page.name.should.equal('Kiln')
    await page.mark.should.equal('K')
    await page.accent.should.equal('#b45309')
    await page.swatches.should.eql(['Amber #b45309', 'Warm stone #f5f4f1'])
    await page.checks.should.eql(KILN_CHECKS)
    await GridHarness.named(ember(), 'Contrast checks').rowCount().should.equal(5)
    await page.verdict.should.equal('Each check passes. You can save this livery.')
    await page.canSave.should.equal(true)
    await preview().builtOn.should.equal(true)
    await page.config.should.equal(
      [
        '// .skillsaw/config.json',
        '{',
        '  "livery": {',
        '    "name": "Kiln",',
        '    "accent": "#b45309",',
        '    "paper": "#f5f4f1",',
        '    "logo": "assets/logo.svg"',
        '  }',
        '}',
      ].join('\n'),
    )
    await a11yAuditChecked()
  })

  test('a preset changes the whole app at once, and the app goes back when the person leaves with no save', async function () {
    const page = await openWhiteLabel(this.owner)
    const shell = new ShellHarness(ember())

    await page.pickPreset('Acme Review')
    await page.preset.should.equal('Acme Review')
    await shell.brand.should.equal('Acme Review')
    await preview().name.should.equal('Acme Review')
    await value(markColor).should.equal(cssColor('#2f5bd3'))
    await value(() => document.title).should.equal('Acme Review')
    await page.checks.should.eql([
      'Links, tabs and the focus ring on the page Aa 5.90:1 4.5:1 ✓ Pass',
      'Text on an accent button Aa 5.90:1 4.5:1 ✓ Pass',
      'The selected row in the sidebar Aa 8.88:1 4.5:1 ✓ Pass',
      'Grey text on the paper Aa 6.35:1 4.5:1 ✓ Pass',
      'A label on an In review bar Aa 8.72:1 4.5:1 ✓ Pass',
    ])
    await a11yAuditChecked()

    await visit('/')
    await shell.brand.should.equal('Kiln')
    await value(markColor).should.equal(cssColor('#b45309'))
  })

  test('Yellow fails three checks, and Save waits until each check passes', async function () {
    const page = await openWhiteLabel(this.owner)

    await page.pickSwatch('Yellow #eab308')
    await page.checks.should.eql([
      'Links, tabs and the focus ring on the page Aa 1.92:1 4.5:1 ✕ Fail',
      'Text on an accent button Aa 1.92:1 4.5:1 ✕ Fail',
      'The selected row in the sidebar Aa 4.15:1 4.5:1 ✕ Fail',
      'Grey text on the paper Aa 6.36:1 4.5:1 ✓ Pass',
      'A label on an In review bar Aa 13.27:1 4.5:1 ✓ Pass',
    ])
    await page.verdict.should.equal(
      '3 checks fail. Pick a darker accent or another paper. You cannot save until each check passes.',
    )
    await page.canSave.should.equal(false)

    await page.pickSwatch('Violet #7c3aed')
    await page.canSave.should.equal(true)
    await a11yAuditChecked()
  })

  test('the hex field takes # and six hex digits, and says so for another value', async function () {
    const page = await openWhiteLabel(this.owner)

    await page.fillAccent('#12')
    await page.accentHelp.should.equal(
      'Write the accent as # and six hex digits, for example #2f5bd3.',
    )
    await page.checks.should.eql(KILN_CHECKS)

    await page.fillAccent('#BE123C')
    await page.accentHelp.should.equal('Pick a colour, or write its hex value.')
    await page.swatches.should.eql(['Rose #be123c', 'Warm stone #f5f4f1'])
    await a11yAuditChecked()
  })

  test('the name changes the mark, the sidebar and the config', async function () {
    const page = await openWhiteLabel(this.owner)

    await page.fillName('Globex')
    await page.mark.should.equal('G')
    await new ShellHarness(ember()).brand.should.equal('Globex')
    await new SidebarHarness(ember()).mark.should.equal('G')
    await page.preset.should.equal('')
    await page.config.should.match(/"name": "Globex"/)
    await a11yAuditChecked()
  })

  test('a logo shows with no script, in the field and in the sidebar', async function () {
    const page = await openWhiteLabel(this.owner)
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><circle r="1"/></svg>'
    const clean = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>')}`

    await page.uploadLogo(new File([svg], 'logo.svg', { type: 'image/svg+xml' }))
    await page.logo.should.equal(clean)
    await page.mark.should.equal('')
    await new SidebarHarness(ember()).logo.should.equal(clean)
    await a11yAuditChecked()
  })

  test('a logo that Kiln reads after the person leaves changes nothing', async function () {
    const page = await openWhiteLabel(this.owner)
    const file = new File(['x'], 'logo.svg', { type: 'image/svg+xml' })
    let read = (_text: string) => {}
    const { text } = File.prototype
    File.prototype.text = () => new Promise(resolve => (read = resolve))
    try {
      await page.uploadLogo(file)
    } finally {
      File.prototype.text = text
    }
    await visit('/')
    read('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>')
    await settled()

    await new SidebarHarness(ember()).logo.should.equal('')
    await new ShellHarness(ember()).brand.should.equal('Kiln')
  })

  test('Save for the team sends the livery to the Kiln server, and the app keeps it', async function () {
    const host = fakeHost().serve('PUT', '/team/livery', 200, { ok: true })
    const page = await openWhiteLabel(this.owner, host)

    await page.pickPreset('Northwind')
    await preview().toggleBuiltOn()
    await page.save()
    await value(() => host.serverCalls.at(-1)).should.equal('PUT /team/livery')
    await value(() => host.serverBodies.at(-1)).should.eql({
      name: 'Northwind',
      accent: '#0f766e',
      paper: '#eff5f3',
      builtOnKiln: false,
    })
    await value(() => new ToasterHarness().titles).should.eql(['Saved the livery for the team.'])

    await visit('/')
    await new ShellHarness(ember()).brand.should.equal('Northwind')
    await value(markColor).should.equal(cssColor('#0f766e'))
    await a11yAuditChecked()
  })

  // The review found a race: the form took the Kiln look before the team livery came, so Save
  // could write the Kiln look over the team livery. The screen waits for the read now.
  test('a slow read of the team livery: the form starts from the team livery, not the Kiln look', async function () {
    const host = fakeHost().serve('GET', '/team/livery', 200, {
      name: 'Acme Review',
      accent: '#2f5bd3',
      paper: '#f2f4f8',
    })
    const server = host.kilnServer!
    let answer = () => {}
    const gate = new Promise<void>(resolve => (answer = resolve))
    host.kilnServer = {
      request: async (method, path, body) => {
        if (method === 'GET' && path === '/team/livery') await gate
        return server.request(method, path, body)
      },
    }
    await startKiln(this.owner, host)
    const visiting = visit('/settings/white-label')
    await new Promise(resolve => setTimeout(resolve, 100))
    answer()
    await visiting

    const page = new WhiteLabelHarness(ember())
    await page.name.should.equal('Acme Review')
    await page.accent.should.equal('#2f5bd3')
    await a11yAuditChecked()
  })

  test('with no Kiln server, Save keeps the livery until a reload, and says so', async function () {
    const page = await openWhiteLabel(this.owner)

    await page.pickPreset('Acme Review')
    await page.save()
    await value(() => new ToasterHarness().titles).should.eql([
      'Saved. Kiln keeps this livery until a reload: this build has no Kiln server.',
    ])
    await visit('/')
    await new ShellHarness(ember()).brand.should.equal('Acme Review')
    await a11yAuditChecked()
  })

  test('Use the Kiln look gives the Kiln preset, and "Built on Kiln" shows under another name', async function () {
    const page = await openWhiteLabel(this.owner)
    const sidebar = new SidebarHarness(ember())

    await page.pickPreset('Acme Review')
    await sidebar.builtOn.should.equal('Built on Kiln')
    await preview().toggleBuiltOn()
    await sidebar.builtOn.should.equal('')
    await page.useKiln()
    await page.preset.should.equal('Kiln')
    await new ShellHarness(ember()).brand.should.equal('Kiln')
    await sidebar.builtOn.should.equal('')
    await a11yAuditChecked()
  })
})
