import { module, test } from 'qunit'
import { setupTest } from 'ember-qunit'
import { Flag } from 'kiln/enums'
import { KILN_FLAGS, type default as FlagsService } from 'kiln/services/flags'
import type HostService from 'kiln/services/host'
import { demoTrackerOf, siteDemo } from 'kiln/stories/seed'
import { FakeHost } from '@kiln/host'

// The Benchdog flags of Kiln (Kiln Tracker FR-2). The Kiln server gives the payload of Benchdog
// for the user (WI-6). With no server, each flag keeps its default (off), and the demo of the
// site turns the story stick on.
module('Unit | the flags of Kiln (Tracker FR-2, WI-6)', function (hooks) {
  setupTest(hooks)

  test('has the flag of the story stick', function (assert) {
    assert.deepEqual(
      Flag.values.map(flag => flag.value),
      [
        'tracker',
        'tracker.story-stick',
        'tracker.operate',
        'tracker.issues',
        'tracker.import',
        'tracker.issue-stick',
        'tracker.cycles',
        'tracker.views',
        'tracker.palette',
        'tracker.planning',
        'tracker.forecast',
        'tracker.linear',
        'tracker.parity',
      ],
    )
  })

  test('declares each flag to Benchdog as a boolean', function (assert) {
    assert.deepEqual(
      KILN_FLAGS,
      Object.fromEntries(Flag.values.map(flag => [flag.value, { type: 'boolean' }])),
    )
  })

  test('has each flag off in the app', function (assert) {
    const flags = this.owner.lookup('service:flags') as FlagsService

    assert.false(flags.on(Flag.StoryStick))
  })

  test('turns a flag on from a Benchdog payload, and off again', function (assert) {
    const flags = this.owner.lookup('service:flags') as FlagsService

    flags.use({ [Flag.StoryStick.value]: true })
    assert.true(flags.on(Flag.StoryStick))

    flags.use({})
    assert.false(flags.on(Flag.StoryStick))
  })

  test('the flag tracker, when it is off, turns off each tracker flag', function (assert) {
    const flags = this.owner.lookup('service:flags') as FlagsService

    flags.use({ [Flag.Tracker.value]: false, [Flag.Issues.value]: true })
    assert.false(flags.on(Flag.Issues))

    flags.use({ [Flag.Tracker.value]: true, [Flag.Issues.value]: true })
    assert.true(flags.on(Flag.Issues))
  })

  test('the Kiln server turns off the tracker with the flag tracker', async function (assert) {
    const flags = this.owner.lookup('service:flags') as FlagsService
    const host = new FakeHost().serve('GET', '/flags', 200, {
      generatedAt: '2026-12-15T21:00:00Z',
      flags: {
        tracker: { value: false, variation: 'off' },
        'tracker.operate': { value: true, variation: 'on' },
      },
    })

    await flags.loadFrom(host)

    assert.false(flags.on(Flag.Operate))
  })

  test('reads the flags of the user from the Kiln server', async function (assert) {
    const flags = this.owner.lookup('service:flags') as FlagsService
    const host = new FakeHost().serve('GET', '/flags', 200, {
      generatedAt: '2026-12-06T21:00:00Z',
      flags: {
        'tracker.operate': { value: true, variation: 'on' },
        'tracker.story-stick': { value: false, variation: 'off' },
        'a.flag.of.another.version': { value: true, variation: 'on' },
      },
    })

    await flags.loadFrom(host)

    assert.true(flags.on(Flag.Operate))
    assert.false(flags.on(Flag.StoryStick))
    assert.deepEqual(host.serverCalls, ['GET /flags'])
  })

  test('keeps each flag when the build has no Kiln server, or when the server fails', async function (assert) {
    const flags = this.owner.lookup('service:flags') as FlagsService
    flags.use({ [Flag.StoryStick.value]: true })

    await flags.loadFrom(new FakeHost())
    await flags.loadFrom(new FakeHost().serve('GET', '/flags', 502, { error: 'down' }))
    await flags.loadFrom(new FakeHost().serve('GET', '/flags', 200, { flags: 'none' }))

    assert.true(flags.on(Flag.StoryStick))
    assert.false(flags.on(Flag.Operate))
  })

  test('Kiln starts without a wait for the Kiln server', async function (assert) {
    // The start asks for the flags and the livery of the team (TP-7). Neither one waits.
    const answers: ((value: { status: number; body: unknown }) => void)[] = []
    const host = new FakeHost()
    host.kilnServer = { request: () => new Promise(resolve => answers.push(resolve)) }
    const service = this.owner.lookup('service:host') as HostService

    await service.use(host)

    assert.strictEqual(service.host, host)
    // The server answers later, after the start.
    for (const answer of answers) answer({ status: 503, body: null })
  })

  test('the demo of the site turns the story stick on', async function (assert) {
    await (this.owner.lookup('service:host') as HostService).startDemo(siteDemo())

    assert.true((this.owner.lookup('service:flags') as FlagsService).on(Flag.StoryStick))
  })

  test('the demo of the site hides the tracker, and `?tracker=on` shows it', async function (assert) {
    assert.false(demoTrackerOf(''))
    assert.false(demoTrackerOf('?loading=first'))
    assert.true(demoTrackerOf('?tracker=on'))

    await (this.owner.lookup('service:host') as HostService).startDemo(siteDemo(null, false))

    const flags = this.owner.lookup('service:flags') as FlagsService
    assert.false(flags.on(Flag.StoryStick))
    assert.false(flags.on(Flag.Issues))
    assert.false(flags.on(Flag.Operate))
  })
})
