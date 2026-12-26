import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { WhiteLabelHarness, WhiteLabelPreviewHarness } from '@kiln/test-support'
import WhiteLabel from 'kiln/components/white-label'
import type LiveryService from 'kiln/services/livery'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'

// The reads of WhiteLabelHarness and WhiteLabelPreviewHarness on the screen itself, with no shell
// (the inspector then stays in place).
module('Integration | the White label harnesses', function (hooks) {
  setupRenderingTest(hooks)

  test('WhiteLabelHarness reads each part of the screen of a saved logo livery', async function () {
    const livery = this.owner.lookup('service:livery') as LiveryService
    livery.server = {
      name: 'Acme Review',
      accent: '#2f5bd3',
      paper: '#f2f4f8',
      logo: 'data:image/png;base64,iVBORw0KGgo=',
    }
    await render(<template><WhiteLabel /></template>)
    const page = new WhiteLabelHarness(ember())
    const preview = new WhiteLabelPreviewHarness(ember())

    await page.presets.should.eql(['Kiln', 'Acme Review', 'Northwind'])
    await page.preset.should.equal('Acme Review')
    await page.name.should.equal('Acme Review')
    await page.mark.should.equal('')
    await page.logo.should.equal('data:image/png;base64,iVBORw0KGgo=')
    await page.accent.should.equal('#2f5bd3')
    await page.accentHelp.should.equal('Pick a colour, or write its hex value.')
    await page.swatches.should.eql(['Blue #2f5bd3', 'Cool grey #f2f4f8'])
    await page.checks.should.have.length(5)
    await page.verdict.should.equal('Each check passes. You can save this livery.')
    await page.canSave.should.equal(true)
    await page.config.should.match(/"logo": "assets\/logo.svg"/)
    await preview.name.should.equal('Acme Review')
    await preview.builtOn.should.equal(true)
    await a11yAuditChecked()
  })
})
