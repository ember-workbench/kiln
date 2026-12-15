import { module, test } from 'qunit'
import { removeStaticShell } from 'kiln/static-shell'

/** A page with the static shell of index.html: its style in the head, its panes in the body. */
function pageWithShell(): Document {
  const doc = document.implementation.createHTMLDocument('Kiln')
  doc.head.innerHTML = '<style id="kiln-boot-style">.kiln-boot{display:flex}</style>'
  doc.body.innerHTML =
    '<div id="kiln-boot"><main aria-busy="true"></main></div><div id="app"></div>'
  return doc
}

// Board Loading A (the loading state, work item 1): the three panes of index.html show before
// the JavaScript runs, and the app removes them when it renders its own panes.
module('Unit | the static shell of index.html', function () {
  test('the app removes the panes and the style of the static shell', function (assert) {
    const doc = pageWithShell()

    assert.true(removeStaticShell(doc))

    assert.strictEqual(doc.getElementById('kiln-boot'), null)
    assert.strictEqual(doc.getElementById('kiln-boot-style'), null)
    assert.notStrictEqual(doc.getElementById('app'), null)
  })

  test('a page with no static shell (a test, a story) does not change', function (assert) {
    const doc = pageWithShell()
    removeStaticShell(doc)

    assert.false(removeStaticShell(doc))
    assert.notStrictEqual(doc.getElementById('app'), null)
  })
})
