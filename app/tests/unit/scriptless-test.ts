import { module, test } from 'qunit'
import { scriptless } from 'kiln/components/polish-report'

// The report page in the sandboxed frame (FR-16): the sandbox runs no script, and Chrome logs an
// error for each script that it blocks, so Kiln removes them first (three-pane plan TP-9).
module('Unit | the report page with no script (TP-9)', function () {
  test('removes each script and each event attribute, and keeps the rest', function (assert) {
    const page = scriptless(
      '<!doctype html><html><head><script>alert(1)</script><style>p{color:red}</style></head>' +
        '<body><p onclick="alert(2)" class="a">Round 3</p><script src="x.js"></script></body></html>',
    )
    assert.strictEqual(
      page,
      '<!doctype html><html><head><style>p{color:red}</style></head><body><p class="a">Round 3</p></body></html>',
    )
  })
})
