import { module, test } from 'qunit'
import { entriesOf, loadOnce } from 'docs-app/guide-palette'

const PAGE = `import { DOCS } from 'docs-app/pages'

<template>
  <article class='guide-prose'>
    <h1>The tracker</h1>
    <p>It holds <strong>the issues</strong> of a <a href={{DOCS}}>plan</a>.</p>

    <h2>What is built</h2>
    <p>The engine.</p>

    <h3>The schedule</h3>
  </article>
</template>`

module('Unit | guide palette', function () {
  test('a page gives one entry, and each h2 and h3 one more', function (assert) {
    assert.deepEqual(entriesOf('tracker', PAGE), [
      {
        id: '/tracker',
        title: 'The tracker',
        page: 'The tracker',
        text: 'It holds the issues of a plan.',
      },
      {
        id: '/tracker#what-is-built',
        title: 'What is built',
        page: 'The tracker',
        text: 'The engine.',
      },
      { id: '/tracker#the-schedule', title: 'The schedule', page: 'The tracker', text: '' },
    ])
  })

  test('the index page is the root of the guide', function (assert) {
    assert.strictEqual(entriesOf('index', '<h1>The Kiln guide</h1>')[0]?.id, '/')
  })

  test('a heading that a page repeats gets a new anchor, as GitHub gives it', function (assert) {
    const page = '<h1>Flags</h1><h2>Setup</h2><h2>Setup</h2><h3>Setup</h3>'
    assert.deepEqual(
      entriesOf('flags', page).map(entry => entry.id),
      ['/flags', '/flags#setup', '/flags#setup-1', '/flags#setup-2'],
    )
  })

  test('the index loads one time, and again after a load that failed', async function (assert) {
    const loads = [
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve('index'),
      () => Promise.resolve('second'),
    ]
    const load = loadOnce(() => loads.shift()!())

    await assert.rejects(load(), /offline/)
    assert.deepEqual(await Promise.all([load(), load()]), ['index', 'index'])
    assert.strictEqual(loads.length, 1)
  })
})
