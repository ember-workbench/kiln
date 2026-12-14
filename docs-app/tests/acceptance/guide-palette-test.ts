import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { role } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { PaletteHarness, ScribeHarness } from '@scribe-ts/test-support'

/** The page opens after the transition. */
const PAGE_TIMEOUT = 15000

module('Acceptance | guide palette', function (hooks) {
  setupApplicationTest(hooks)

  test('Mod+K opens the palette, and a hit opens its page', async function () {
    await visit('/')
    const palette = new PaletteHarness(ember())
    await palette.should.be.absent()

    await ScribeHarness.at(ember(), role('main')).self.press('ControlOrMeta+k')
    await palette.type('range check')
    await palette.labels.should.include('Forecasts and the range check')

    await palette.choose('Forecasts and the range check')
    await palette.should.be.absent()
    const title = ScribeHarness.at(ember(), role('heading', { level: 1 }))
    await title.self.waitFor('visible', { timeout: PAGE_TIMEOUT })
    await title.text.should.equal('Forecasts and the range check')
  })

  test('the search button opens the palette on a section of a page', async function () {
    await visit('/')
    await ScribeHarness.at(ember(), role('button', { name: /^Search/ })).self.click()
    const palette = new PaletteHarness(ember())
    await palette.type('Neon')
    await palette.labels.should.include('The database › Neon')
  })
})
