import { module, test } from 'qunit'
import { codeSample } from 'docs-app/code-sample'

module('Unit | code sample', function () {
  test('a sample keeps its text, and each part has its kind', function (assert) {
    const code = 'import hmac\n# check\nif given("a"):\n    return 401'
    const element = codeSample('python', code)

    assert.strictEqual(element.textContent, code)
    assert.deepEqual(
      [...element.children].map(part => `${part.className} ${part.textContent}`),
      ['k import', 'c # check', 'k if', 'f given', 't "a"', 'k return', 'n 401'],
    )
  })
})
