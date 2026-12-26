import { module, test } from 'qunit'
import { latticePlanPage } from '@kiln/host'
import { parsePrdPage } from 'kiln/prd-page'

module('Unit | the cards of a PRD page (FR-18)', function () {
  test('reads each article.req: the ID, the title with no ID, and the first paragraph', function (assert) {
    const cards = parsePrdPage(latticePlanPage())

    assert.deepEqual([...cards.reqs.keys()], ['FR-1', 'FR-3', 'NFR-1'])
    assert.deepEqual(cards.reqs.get('FR-1'), {
      id: 'FR-1',
      title: 'A virtual package',
      text: 'The grid renders only the rows in view & a buffer.',
      reqs: [],
      criteria: ['Given a grid'],
      tests: [''],
    })
  })

  test('reads the Given/When/Then criteria of a requirement, one line for each part', function (assert) {
    const html =
      '<article class="req" id="FR-3"><h3><span class="req-id">FR-3</span>Three browsers</h3><p>A suite runs.</p><ul class="ac"><li><b>Given</b> a suite<br><b>When</b> it runs<br><b>Then</b> it passes in <code>webkit</code><br></li><li><b>Given</b> a bad option<br><b>Then</b> it stops</li></ul></article>'

    assert.deepEqual(parsePrdPage(html).reqs.get('FR-3')?.criteria, [
      'Given a suite When it runs Then it passes in webkit',
      'Given a bad option Then it stops',
    ])
  })

  // skillsaw prd build: a criterion names its test with data-test="<path>#<scenario>".
  test('reads the test file of each criterion from data-test, and an empty text with none', function (assert) {
    const html =
      '<article class="req" id="FR-3"><h3><span class="req-id">FR-3</span>Three browsers</h3><p>A suite runs.</p><ul class="ac"><li data-test="packages/playwright/tests/driver.test.ts#three browsers"><b>Given</b> a suite</li><li><b>Given</b> a bad option</li></ul></article>'

    assert.deepEqual(parsePrdPage(html).reqs.get('FR-3')?.tests, [
      'packages/playwright/tests/driver.test.ts',
      '',
    ])
  })

  // The meta of skillsaw prd build: dd[data-meta] for the status, the owner and the update.
  test('reads the status, the owner and the date of the last update of the page', function (assert) {
    const html =
      '<header><dl class="meta"><div><dt>Status</dt><dd data-meta="status" data-status="approved"><span class="tag">Approved</span></dd></div><div><dt>Owner</dt><dd data-meta="owner">Joe Gaudet</dd></div><div><dt>Updated</dt><dd data-meta="updated"><time>2026-12-03</time></dd></div></dl></header>'

    assert.deepEqual(parsePrdPage(html).meta, {
      status: 'Approved',
      owner: 'Joe Gaudet',
      updated: '2026-12-03',
    })
    assert.deepEqual(parsePrdPage('<p>No meta</p>').meta, { status: '', owner: '', updated: '' })
  })

  test('reads each article.work: the ID, the title and the requirements of data-reqs', function (assert) {
    const cards = parsePrdPage(latticePlanPage())

    assert.deepEqual(cards.work.get('WI-8'), {
      id: 'WI-8',
      title: 'Port the virtualizer tests',
      text: 'The work of WI-8.',
      reqs: ['FR-3', 'NFR-1'],
      criteria: [],
      tests: [],
    })
  })

  test('reads each article.decision: the ID, the title with no ID, and the first paragraph (FR-19)', function (assert) {
    const cards = parsePrdPage(latticePlanPage())

    assert.deepEqual([...cards.decisions.keys()], ['DEC-2'])
    assert.deepEqual(cards.decisions.get('DEC-2'), {
      id: 'DEC-2',
      title: 'Port the tests first',
      text: 'The old tests show what the new virtualizer must do.',
      reqs: ['FR-3'],
      criteria: [],
      tests: [],
    })
  })

  test('runs no script of the page, and gives no card for a page with no cards', function (assert) {
    const cards = parsePrdPage('<script>window.prdRan = true</script><p>Hello</p>')

    assert.false('prdRan' in window)
    assert.strictEqual(cards.reqs.size, 0)
    assert.strictEqual(cards.work.size, 0)
  })
})
