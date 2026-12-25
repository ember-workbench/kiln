import { module, test } from 'qunit'
import type { AgentEvent } from '@foreman-ts/core'
import { InterviewKind } from 'kiln/enums'
import { Feature } from 'kiln/services/interviews'

const PATH = 'docs/ideas/2026-12-16-virtual-scroll/index.html'

const write = (toolCall: string, content: string) =>
  ({ type: 'tool-call', toolCall, name: 'Write', arguments: { file_path: PATH, content } }) as never
const result = (toolCall: string, ok: boolean) =>
  ({ type: 'tool-result', toolCall, outcome: { ok } }) as never as AgentEvent

const shown = (feature: Feature) =>
  feature.documents.map(({ html, approved }) => ({ html, approved }))

// The documents of a feature follow the writes of Foreman (design A of "Kiln, pared down").
module('Unit | the documents of a feature', function () {
  test('a denied first write leaves no document', function (assert) {
    const feature = new Feature('1', '/repo', 'Virtual scroll')
    feature.see(write('a', 'one'))
    assert.deepEqual(shown(feature), [{ html: 'one', approved: false }])
    feature.see(result('a', false))
    assert.deepEqual(shown(feature), [])
  })

  test('a denied change of an approved page keeps the approved page', function (assert) {
    const feature = new Feature('1', '/repo', 'Virtual scroll')
    feature.see(write('a', 'one'))
    feature.see(result('a', true))
    feature.see(write('b', 'two'))
    assert.deepEqual(shown(feature), [{ html: 'two', approved: false }])

    feature.see(result('b', false))

    assert.deepEqual(shown(feature), [{ html: 'one', approved: true }])
    assert.true(feature.done(InterviewKind.Idea))
    assert.strictEqual(feature.next, InterviewKind.Prd)
  })

  test('a restart in the middle of a change keeps the page that is in the repo', function (assert) {
    const feature = new Feature('1', '/repo', 'Virtual scroll')
    feature.see(write('a', 'one'))
    feature.see(result('a', true))
    feature.see(write('b', 'two'))

    const kept = Feature.from('kept-1', JSON.parse(JSON.stringify(feature)))!

    assert.deepEqual(shown(kept), [{ html: 'one', approved: true }])
    kept.see(write('c', 'three'))
    kept.see(result('c', false))
    assert.deepEqual(shown(kept), [{ html: 'one', approved: true }])
  })

  test('two writes of one page: the last one that the user approves is the page', function (assert) {
    const feature = new Feature('1', '/repo', 'Virtual scroll')
    feature.see(write('a', 'one'))
    feature.see(write('b', 'two'))
    feature.see(result('a', true))
    assert.deepEqual(shown(feature), [{ html: 'two', approved: false }])
    feature.see(result('b', false))
    assert.deepEqual(shown(feature), [{ html: 'one', approved: true }])
  })

  test('two writes of one page: the denial of the first one keeps the second one', function (assert) {
    const feature = new Feature('1', '/repo', 'Virtual scroll')
    feature.see(write('a', 'one'))
    feature.see(write('b', 'two'))
    feature.see(result('a', false))
    assert.deepEqual(shown(feature), [{ html: 'two', approved: false }])
    feature.see(result('b', true))
    assert.deepEqual(shown(feature), [{ html: 'two', approved: true }])
  })

  test('two writes of one page: the approval of the first one after the denial of the second one', function (assert) {
    for (const old of [null, 'zero']) {
      const feature = new Feature('1', '/repo', 'Virtual scroll')
      if (old !== null) {
        feature.see(write('z', old))
        feature.see(result('z', true))
      }
      feature.see(write('a', 'one'))
      feature.see(write('b', 'two'))
      feature.see(result('b', false))
      feature.see(result('a', true))
      assert.deepEqual(shown(feature), [{ html: 'one', approved: true }])
    }
  })

  test('a write of a turn that the user stopped does not come back', function (assert) {
    const feature = new Feature('1', '/repo', 'Virtual scroll')
    feature.see(write('a', 'one'))
    feature.see(write('b', 'two'))
    feature.see(result('b', true))
    assert.deepEqual(shown(feature), [{ html: 'two', approved: true }])
    feature.see(write('c', 'three'))
    feature.see(result('c', false))
    assert.deepEqual(shown(feature), [{ html: 'two', approved: true }])
  })
})
