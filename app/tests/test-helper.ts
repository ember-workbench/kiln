import Application from 'kiln/app'
import config from 'kiln/config/environment'
import * as QUnit from 'qunit'
import { setApplication } from '@ember/test-helpers'
import { setup } from 'qunit-dom'
import { configure } from '@harnessed-ts/core'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit'
import { inShard, shardOf } from 'kiln/tests/helpers/shard'

// The harnessed matchers and the `should` assertions, once for all test files.
// `testId('x')` finds `data-test-x`.
install(QUnit)
// A `should` retries until it passes, for up to 5 seconds: a frame of the page can change what a
// harness reads after the app settles (the flex pass of a new Lattice grid, for example).
configure({ testIdAttribute: 'data-test-*', retryAssertions: true })

// The QUnit UI gives #qunit the role main. The page of an acceptance test has the main of Kiln
// too, and axe refuses two. The QUnit UI is not part of Kiln, so it loses the role.
QUnit.begin(() => document.getElementById('qunit')?.removeAttribute('role'))

// CI runs the tests in shards (`KILN_EMBER_SHARD` of testem.cjs). With no shard, each test runs.
const shard = shardOf(window.location.search)
if (shard)
  // QUnit 2.26 has `testFilter`; its types do not have it yet.
  Object.assign(QUnit.config, {
    testFilter: (info: { testId: string }) => inShard(info.testId, shard),
  })

export function start() {
  setApplication(Application.create(config.APP))
  setup(QUnit.assert)
  setupEmberOnerrorValidation()
  qunitStart()
}
