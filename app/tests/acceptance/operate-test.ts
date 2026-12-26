import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { GridHarness } from '@ember-lattice/test-support'
import { FakeClock, OPERATE_NOW, operateAnswer, type FakeHost } from '@kiln/host'
import { FlagInspectorHarness, OperateHarness, ShellHarness } from '@kiln/test-support'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const ON = {
  generatedAt: '2026-12-06T21:00:00Z',
  flags: { 'tracker.operate': { value: true, variation: 'on' } },
}

/** A host with the Kiln server: the flags of an owner, and the answer of GET /operate. */
function operateHost(): FakeHost {
  return fakeHost().serve('GET', '/flags', 200, ON).serve('GET', '/operate', 200, operateAnswer())
}

const grid = () => GridHarness.named(ember(), 'The flags')

// Operate (Kiln Tracker FR-3, WI-6): the flags of each source, the rollout of Benchdog and its
// controls, the audit log and the flag sources, for the owners only. The Kiln server gives the
// flags of the user (FR-2): the flag tracker.operate shows Operate in the bar.
module('Acceptance | Operate (Kiln Tracker FR-3, WI-6)', function (hooks) {
  setupApplicationTest(hooks)

  test('with no Kiln server, each flag keeps its default and the bar has no Operate', async function () {
    const { host } = await startKiln(this.owner, fakeHost())
    await visit('/operate')

    await value(currentURL).should.equal('/')
    await new ShellHarness(ember()).nav.should.eql(['Stacks 1', 'Inbox', 'Review requests'])
    await value(() => host.serverCalls).should.eql([])
    await a11yAuditChecked()
  })

  test('an owner opens Operate from the bar, and sees each flag with its source and state', async function () {
    const { host } = await startKiln(this.owner, operateHost(), new FakeClock(OPERATE_NOW))
    await visit('/')
    const shell = new ShellHarness(ember())
    await shell.nav.should.eql(['Stacks 1', 'Inbox', 'Review requests', 'Operate 5 flags'])

    await shell.openNav('Operate')

    await value(currentURL).should.equal('/operate')
    await shell.navCurrent.should.equal('Operate')
    const page = new OperateHarness(ember())
    const inspector = new FlagInspectorHarness(ember())
    await page.eyebrow.should.equal(
      'BENCHDOG · 5 FLAGS · 1 ROLLOUT · WAFFLE · 3 FLAGS, READ ONLY · YOU SEE PRODUCTION',
    )
    await page.environment.should.equal('production')
    await grid().rowCount.should.equal(8)
    await grid().cell(0, 'flag').text.should.contain('driver.playwright')
    await grid().cell(0, 'source').text.should.equal('Benchdog')
    await grid().cell(0, 'who').text.should.equal('25% of actors')
    await grid().cell(0, 'state').text.should.equal('Rolling out')
    await grid().cell(4, 'state').text.should.equal('Stale')
    await grid().cell(5, 'source').text.should.equal('Waffle · read only')
    await grid().cell(6, 'who').text.should.equal('Nobody')
    // The row of a Waffle flag is one clean line: its note and its link are in the inspector.
    await page.selectedFlag.should.equal('driver.playwright')
    await inspector.head.should.equal('Benchdog · production')
    await inspector.who.should.equal('25% of actors')
    await inspector.steps.should.eql(['5% (done)', '25% (now)', '50% (next)', '100% (next)'])
    await inspector.controls.should.eql(['Step to 50%', 'Halt'])
    await inspector.guards.should.equal(
      'The guards of the plan halt the rollout by themselves when a metric goes past its limit.',
    )
    await page.audit.should.contain('flag.update driver.playwright 5% → 25% Kiln · 2 h ago')
    await page.filedCount.should.equal('1 open')
    await page.filed.should.eql([
      'OPS-4 Remove the flag reporter.html Team OPS · 1 day · filed by the stale-flag report Backlog',
    ])
    await page.flagSources.should.eql([
      'Benchdog Connected Control Step, halt and start again. Reports halts.',
      'Waffle Connected Read only By a read-only database role, polled every 5 minutes, last poll 2 min ago',
      'GitHub deployments Connected No flag Used for features with no flag. Live is the first good production deployment after the merge.',
    ])
    // The sidebar reads Operate for the count of its flags, and the page reads it again.
    await value(() => host.serverCalls).should.eql([
      'GET /flags',
      'GET /team/livery',
      'GET /operate',
      'GET /operate',
    ])
    await a11yAuditChecked()
  })

  // During an incident Halt must show at once: with no pick, the rollout flag is selected.
  test('with no pick, the inspector shows the flag that rolls out, also when it is not the first row', async function () {
    const answer = operateAnswer()
    const flags = answer['flags']
    if (!Array.isArray(flags)) throw new Error('The answer of Operate has no flags')
    flags.push(flags.shift())
    const host = fakeHost().serve('GET', '/flags', 200, ON).serve('GET', '/operate', 200, answer)
    await startKiln(this.owner, host, new FakeClock(OPERATE_NOW))
    await visit('/operate')

    await new OperateHarness(ember()).selectedFlag.should.equal('driver.playwright')
    await new FlagInspectorHarness(ember()).controls.should.eql(['Step to 50%', 'Halt'])
    await a11yAuditChecked()
  })

  // Two sources can have a flag with one key. Halt must not show on the flag that Kiln only reads.
  test('a read-only flag with the key of the rollout has no rollout card and no control', async function () {
    const answer = operateAnswer() as { flags: object[]; sources: object[] }
    const twin = { key: 'driver.playwright', source: 'launchdarkly', exposure: 1, groups: [] }
    answer.flags.unshift({ ...twin, status: 'on', link: null })
    answer.sources.push({
      kind: 'launchdarkly',
      connected: true,
      via: null,
      polledAt: null,
      error: null,
    })
    const host = fakeHost().serve('GET', '/flags', 200, ON).serve('GET', '/operate', 200, answer)
    await startKiln(this.owner, host, new FakeClock(OPERATE_NOW))
    await visit('/operate')
    const inspector = new FlagInspectorHarness(ember())
    // With no pick, the flag of the rollout is selected, not its twin in the first row.
    await inspector.head.should.equal('Benchdog · production')
    await inspector.controls.should.eql(['Step to 50%', 'Halt'])

    await new OperateHarness(ember()).selectFlag('driver.playwright')

    await inspector.head.should.equal('LaunchDarkly · production')
    await inspector.controls.should.eql([])
    await inspector.note.should.equal(
      'Kiln reads this flag from LaunchDarkly and cannot change it.',
    )
    await a11yAuditChecked()
  })

  test('a click on a Waffle flag shows its note and its link in the inspector', async function () {
    await startKiln(this.owner, operateHost(), new FakeClock(OPERATE_NOW))
    await visit('/operate')
    const page = new OperateHarness(ember())
    const inspector = new FlagInspectorHarness(ember())

    await page.selectFlag('flag:checkout.v2')

    await page.selectedFlag.should.equal('flag:checkout.v2')
    await inspector.head.should.equal('Waffle · production')
    await inspector.flag.should.equal('flag:checkout.v2')
    await inspector.state.should.equal('On for 25%')
    await inspector.who.should.equal('25% of users')
    await inspector.note.should.equal(
      'Waffle keeps no history. Kiln polls it every 5 minutes. Change this flag in the Django admin.',
    )
    await inspector.providerLink.should.equal(
      'Open in Django admin ↗ https://harnessed-web.example.com/admin/waffle/flag/',
    )
    await inspector.controls.should.eql([])
    await a11yAuditChecked()
  })

  test('an owner steps the rollout, and Operate shows the answer of the server', async function () {
    const host = operateHost().serve(
      'POST',
      '/operate/flags/driver.playwright/step?env=production',
      200,
      operateAnswer({ scenario: 'halted' }),
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const inspector = new FlagInspectorHarness(ember())

    await inspector.step()

    await value(() => host.serverCalls.at(-1)).should.equal(
      'POST /operate/flags/driver.playwright/step?env=production',
    )
    await inspector.steps.should.contain('Halted at 25% (halted)')
    await inspector.controls.should.eql(['Start again at 5%'])
    await a11yAuditChecked()
  })

  test('a control that the server refuses shows its error', async function () {
    const host = operateHost().serve(
      'POST',
      '/operate/flags/driver.playwright/halt?env=production',
      502,
      { error: 'Benchdog did not answer' },
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const page = new OperateHarness(ember())

    await new FlagInspectorHarness(ember()).halt()

    await page.error.should.equal('Benchdog did not answer')
    await new FlagInspectorHarness(ember()).flag.should.equal('driver.playwright')
    await a11yAuditChecked()
  })

  test('another environment shows its flags, and no control', async function () {
    const host = operateHost().serve(
      'GET',
      '/operate?env=beta',
      200,
      operateAnswer({ environment: 'beta' }),
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const page = new OperateHarness(ember())

    await page.chooseEnvironment('beta')

    await page.environment.should.equal('beta')
    await grid().rowCount.should.equal(5)
    const inspector = new FlagInspectorHarness(ember())
    await inspector.controls.should.eql([])
    await inspector.head.should.equal('Benchdog · beta')
    await inspector.notProduction.should.contain('Guarded rollouts run in production only')
    await a11yAuditChecked()
  })

  test('a user who is not an owner sees "Owners only" and no flag', async function () {
    // Benchdog turns tracker.operate on for the group owners only, so this user has it off.
    const host = fakeHost()
      .serve('GET', '/flags', 200, { generatedAt: ON.generatedAt, flags: {} })
      .serve('GET', '/operate', 403, { error: 'Owners only' })
    await startKiln(this.owner, host)

    await visit('/operate')

    await value(currentURL).should.equal('/operate')
    const page = new OperateHarness(ember())
    await page.empty.should.contain('Owners only')
    await page.eyebrow.should.equal('')
    await new ShellHarness(ember()).nav.should.eql(['Stacks 1', 'Inbox', 'Review requests'])
    await value(() => host.serverCalls).should.eql([
      'GET /flags',
      'GET /team/livery',
      'GET /operate',
    ])
    await a11yAuditChecked()
  })

  test('a control that the server refuses with a body of another shape shows the status', async function () {
    const host = operateHost().serve(
      'POST',
      '/operate/flags/driver.playwright/halt?env=production',
      502,
      { error: 7 },
    )
    await startKiln(this.owner, host)
    await visit('/operate')
    const page = new OperateHarness(ember())

    await new FlagInspectorHarness(ember()).halt()

    await page.error.should.equal('The server answered 502')
    await a11yAuditChecked()
  })
})
